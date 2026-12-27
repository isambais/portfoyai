"""Günlük fiyat güncellemesi: Yahoo → veri hattı kuralları → prices_daily (FR-091 – 094, FR-104, FR-105).

Çalıştırma (backend/ klasöründe):  python -m app.fiyat.guncelle
Ne zaman: her iş günü BIST kapanışından sonra (ör. 19:00). Tekrar çalıştırmak güvenlidir.

Adımlar
  1. Pencere: her varlığın gerçek fiyatlı son gününün en eskisinden 45 gün geri (son 400 gün içinde
     fiyatı olan varlıklar). Böylece bir gün Yahoo'dan gelmeyen varlık sonraki çalıştırmada tamamlanır.
  2. Yahoo'dan çekim: 10'arlık gruplar, sırayla, aralarda 2 sn. Yahoo istek sınırına takılınca bazı kodlar
     boş döner: gelmeyenler artan aralarla iki tur daha istenir; yarısından azı gelirse deneme başarısız sayılır ve 5 dk sonra tekrarlanır (FR-104).
  3. Ham çekim data/raw/gunluk/<zaman>/ klasörüne SHA-256 ile yazılır; üzerine yazılmaz (NFR-022, NFR-023).
  4. Takvim, temizlik, +1 gün kaydırma: donustur.py (defter 02 ile aynı kurallar).
  5. Zincirleme: yeni seri, kayıtlı GERÇEK fiyata son ortak günde bağlanır (Yahoo'nun temettü/bölünmede
     geçmişi yeniden ölçeklemesi seviyeyi bozmaz).
  6. Yazılanlar: son kayıtlı günden sonraki günler + daha önce 'filled' kalmış ama şimdi gerçek fiyatı gelen
     günler. Yahoo'dan HİÇ gelmeyen varlık için yeni gün yazılmaz (eski fiyat ileriye kopyalanmaz).
     Limit testini aşan hisse günü 'suspect' olur (işlem yapılmaz) ve data_quality_issues'a yazılır.
"""
import asyncio
import hashlib
import json
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable

import numpy as np
import pandas as pd

from app.fiyat import depo
from app.fiyat.donustur import genis, limit_ihlalleri, sicrama_isaretleri, takvim, try_cevir, zincirle

HAM_KOK = depo.PROJE / 'data' / 'raw' / 'gunluk'
GERI_GUN = 45            # pencere payı: zincir için ortak gün + ileri doldurma tohumu
AKTIF_GUN = 400          # son gerçek fiyatı bundan eski varlık (borsadan çıkmış) pencereyi uzatmaz
DENEME, BEKLE_SN = 3, 300
TUR, TUR_BEKLE_SN = 3, 20
GRUP, GRUP_ARA_SN = 10, 2.0   # 68 kod → 7 grup, aralarda 2 sn
KAPANIS_SAATI = 19       # bu saatten önce bugünün Yahoo çubuğu kesin kapanış sayılmaz
ORTUSME_ESIGI = 0.02     # zincirlemeden sonra örtüşen günlerde %2'den büyük fark → bilgi amaçlı işaret


def _yahoo_tek(kodlar: list[str], bas: date, bit: date, grup: int = GRUP, ara_sn: float = GRUP_ARA_SN) -> pd.DataFrame:
    """Kodları küçük gruplar hâlinde, sırayla ve aralarda bekleyerek ister (Yahoo istek sınırına takılmamak için)."""
    parcalar = []
    for i in range(0, len(kodlar), grup):
        if i:
            time.sleep(ara_sn)
        parcalar.append(_yahoo_grup(kodlar[i:i + grup], bas, bit))
    parcalar = [p for p in parcalar if not p.empty]
    return pd.concat(parcalar, ignore_index=True) if parcalar else pd.DataFrame(
        columns=['date', 'ticker', 'adj_close', 'close', 'volume'])


def _yahoo_grup(kodlar: list[str], bas: date, bit: date) -> pd.DataFrame:
    import yfinance as yf
    df = yf.download(kodlar, start=bas.isoformat(), end=bit.isoformat(), auto_adjust=False, actions=False,
                     progress=False, group_by='column', threads=False)
    parca = []
    for t in kodlar:
        if df is None or df.empty:
            break
        if not isinstance(df.columns, pd.MultiIndex):      # eski yfinance: tek kodda düz sütunlar
            d = df if len(kodlar) == 1 else None
        else:
            try:
                d = df.xs(t, axis=1, level=1)
            except (KeyError, TypeError, ValueError):
                d = None
        if d is None or 'Close' not in d:
            continue
        d = d.dropna(subset=['Close'])
        if d.empty:
            continue
        idx = pd.DatetimeIndex(d.index)
        if idx.tz is not None:
            idx = idx.tz_localize(None)
        parca.append(pd.DataFrame({'date': idx.normalize(), 'ticker': t, 'adj_close': d['Adj Close'].to_numpy(),
                                   'close': d['Close'].to_numpy(), 'volume': d['Volume'].fillna(0).to_numpy()}))
    return pd.concat(parca, ignore_index=True) if parca else pd.DataFrame(
        columns=['date', 'ticker', 'adj_close', 'close', 'volume'])


def yahoo_indir(kodlar: list[str], bas: date, bit: date, tur: int = TUR, bekle_sn: int = TUR_BEKLE_SN) -> pd.DataFrame:
    """Yahoo'dan günlük veri → uzun tablo. Gelmeyen kodlar artan aralarla yeniden istenir."""
    parcalar, kalan = [], list(kodlar)
    for i in range(tur):
        d = _yahoo_tek(kalan, bas, bit)
        if not d.empty:
            parcalar.append(d)
        kalan = [k for k in kalan if k not in set(d.ticker)]
        if not kalan:
            break
        if i < tur - 1:
            time.sleep(bekle_sn * (i + 1))
    alinan = len(kodlar) - len(kalan)
    if alinan < len(kodlar) / 2:
        raise RuntimeError(f'Yahoo istek sınırı: {len(kodlar)} koddan yalnız {alinan} geldi')
    return pd.concat(parcalar, ignore_index=True)


def ham_kaydet(ham: pd.DataFrame, kok: Path) -> str:
    """Ham çekimi zaman damgalı yeni bir klasöre yazar; var olan klasörün üzerine yazmaz."""
    ad = datetime.now().strftime('%Y-%m-%d_%H%M%S')
    klasor, n = kok / ad, 1
    while klasor.exists():                      # aynı saniyede ikinci çekim: yeni ad, üzerine yazma yok
        n += 1
        klasor = kok / f'{ad}_{n}'
    klasor.mkdir(parents=True)
    dosya = klasor / 'fiyatlar.parquet'
    ham.to_parquet(dosya, index=False)
    ozet = hashlib.sha256(dosya.read_bytes()).hexdigest()
    (klasor / 'manifest.json').write_text(json.dumps(dict(
        kaynak='yfinance', satir=len(ham), varlik=int(ham.ticker.nunique()),
        ilk=str(ham.date.min().date()), son=str(ham.date.max().date()), sha256=ozet,
        cekildi=datetime.now().isoformat(timespec='seconds')), indent=2, ensure_ascii=False), encoding='utf-8')
    try:
        return dosya.relative_to(depo.PROJE).as_posix()
    except ValueError:
        return str(dosya)


def yeni_gunler(ham: pd.DataFrame, harita: pd.DataFrame, eski: pd.DataFrame, eski_gercek: pd.DataFrame,
                son: pd.Timestamp) -> dict:
    """Saf hesap (veritabanı yok): yazılacak satırlar ve bulunan sorunlar.

    ham: Yahoo uzun tablosu · harita: yahoo → asset_id, tur, para · eski/eski_gercek: kayıtlı pencere
    son: veritabanındaki son gün. Döner: satirlar [(asset_id, gün, close, close_try, quality)], sorunlar, ek bilgi.
    """
    ham = ham[ham.ticker.isin(harita.index)].copy()
    ham['asset_type'] = ham.ticker.map(harita.tur)
    gelen = set(ham.ticker)
    cal = takvim(ham)
    w = genis(ham, cal)

    eski_gercek = eski_gercek.reindex_like(eski).astype('boolean').fillna(False).astype(bool)
    eski_ok = eski.where(eski_gercek)                         # zincir yalnız gerçek fiyata bağlanır
    w_z, carpan, fark = zincirle(w, eski_ok)

    tum_idx = eski.index.union(cal)
    sutun = [t for t in harita.index if t in w_z.columns or t in eski.columns]
    yeni = w_z.reindex(index=tum_idx, columns=sutun)
    k_ok = eski_ok.reindex(index=tum_idx, columns=sutun)
    k_tum = eski.reindex(index=tum_idx, columns=sutun)
    # Seviye önceliği: kayıtlı gerçek fiyat > yeni çekim > kayıtlı doldurulmuş değer; boşluk ileri doldurulur
    tam = k_ok.combine_first(yeni).combine_first(k_tum).ffill()
    gelmeyen = [t for t in sutun if t not in gelen]
    tam.loc[tam.index > son, gelmeyen] = np.nan               # gelmeyen varlığın eski fiyatı ileri taşınmaz

    g_kayit = eski_gercek.reindex(index=tum_idx, columns=sutun, fill_value=False).astype(bool)
    g_yeni = yeni.notna()
    gercek = g_kayit | g_yeni

    # Yazılacak (gün, varlık): son günden sonraki her değer + kayıtta gerçek olmayıp şimdi gerçeği gelenler
    yaz = pd.DataFrame(False, index=tum_idx, columns=sutun)
    yaz.loc[tum_idx > son] = True
    eski_gun = np.asarray(tum_idx <= son)[:, None]
    degisti = (tam.round(6) != k_tum.round(6)) & tam.notna()
    yaz |= (~g_kayit) & (g_yeni | degisti) & eski_gun          # 'filled' yer tutucular yeniden hesaplanır
    yaz &= tam.notna()

    hisseler = [t for t in sutun if harita.tur.get(t) == 'stock']
    ihlal = limit_ihlalleri(tam, gercek, hisseler)
    ihlal = ihlal[[bool(yaz.at[d, t]) for d, t in zip(ihlal.date, ihlal.ticker)]] if len(ihlal) else ihlal
    sicrama = sicrama_isaretleri(tam, {t: harita.tur[t] for t in sutun})
    sicrama = sicrama[[bool(yaz.at[d, t]) for d, t in zip(sicrama.date, sicrama.ticker)]] if len(sicrama) else sicrama

    usd = [t for t in sutun if harita.para.get(t) == 'USD']
    try_px = try_cevir(tam, usd)
    supheli = set(zip(ihlal.date, ihlal.ticker))

    satirlar = []
    for t in sutun:
        aid = int(harita.at[t, 'asset_id'])
        for d in tum_idx[yaz[t].to_numpy()]:
            v, vt = tam.at[d, t], try_px.at[d, t]
            if pd.isna(vt):
                continue
            kalite = 'suspect' if (d, t) in supheli else ('ok' if gercek.at[d, t] else 'filled')
            satirlar.append((aid, d.date(), float(v), float(vt), kalite))

    sorunlar = []
    for r in ihlal.itertuples():
        sorunlar.append((int(harita.at[r.ticker, 'asset_id']), r.date.date(), 'jump',
                         dict(tur='limit_asimi', gun=r.gun, degisim=round(float(np.expm1(r.logr)), 4))))
    for r in sicrama.itertuples():
        sorunlar.append((int(harita.at[r.ticker, 'asset_id']), r.date.date(), 'jump',
                         dict(tur='buyuk_sicrama', degisim=round(r.degisim, 4), esik=r.esik)))
    for t, f in fark.items():
        if f > ORTUSME_ESIGI:
            sorunlar.append((int(harita.at[t, 'asset_id']), son.date(), 'jump',
                             dict(tur='ortusme_farki', en_buyuk_fark=round(f, 4), carpan=round(float(carpan[t]), 6))))
    doldurulan = sum(1 for _, d, *_ in satirlar if d <= son.date())
    return dict(satirlar=satirlar, sorunlar=sorunlar, yeni_gun=int((cal > son).sum()), doldurulan=doldurulan,
                eksik=sorted(set(harita.index) - gelen))


async def pencere_basi(b, harita: pd.DataFrame, son: date) -> date:
    """Her varlığın gerçek fiyatlı son gününün en eskisi − 45 gün (yalnız son 400 günde fiyatı olanlar)."""
    son_ok = await depo.son_gercek_gunler(b)
    aktif = [d for d in son_ok.values() if d >= son - timedelta(days=AKTIF_GUN)]
    return min([son, *aktif]) - timedelta(days=GERI_GUN)


async def guncelle(b, indir: Callable = yahoo_indir, bugun: date | None = None, ham_kok: Path = HAM_KOK,
                   bekle_sn: int = BEKLE_SN) -> dict:
    """Bir güncelleme turu. indir ve ham_kok testlerde sahte veriyle değiştirilir."""
    bugun = bugun or date.today()
    son = await depo.son_gun(b)
    if son is None:
        raise RuntimeError('Önce geçmiş fiyatları yükleyin: python -m app.fiyat.gecmis_yukle')
    harita = await depo.varlik_haritasi(b)
    bas = await pencere_basi(b, harita, son)
    run_id = await depo.cekim_ac(b)

    ham, hata = None, None
    for deneme in range(1, DENEME + 1):
        try:
            ham = indir(list(harita.index), bas, bugun + timedelta(days=1))
            break
        except Exception as e:                      # ağ / Yahoo hatası: 5 dk sonra tekrar (FR-104)
            hata = f'{type(e).__name__}: {e}'[:300]
            if deneme < DENEME:
                time.sleep(bekle_sn)
    if ham is None:
        await depo.cekim_kapat(b, run_id, 'failed', 0, deneme=DENEME, hata=hata)
        return dict(durum='failed', hata=hata)

    if datetime.now().hour < KAPANIS_SAATI and bugun == date.today():
        ham = ham[ham.date < pd.Timestamp(bugun)]   # seans sürerken gelen günün çubuğu kapanış değildir
    raw_path = ham_kaydet(ham, ham_kok)
    eski, eski_gercek = await depo.kayitli(b, harita, bas)
    sonuc = yeni_gunler(ham, harita, eski, eski_gercek, pd.Timestamp(son))

    kayitlar = [(a, d, depo.ondalik(c), depo.ondalik(ct), q, run_id) for a, d, c, ct, q in sonuc['satirlar']]
    n = await depo.satirlari_yaz(b, kayitlar)
    await depo.sorun_yaz(b, run_id, sonuc['sorunlar'])
    durum = 'partial' if sonuc['eksik'] else 'ok'
    not_ = f"Yahoo'da gelmeyen: {', '.join(sonuc['eksik'])}" if sonuc['eksik'] else None
    await depo.cekim_kapat(b, run_id, durum, n, deneme=deneme, hata=not_, raw_path=raw_path)
    return dict(durum=durum, eklenen=n, yeni_gun=sonuc['yeni_gun'], doldurulan=sonuc['doldurulan'],
                sorun=len(sonuc['sorunlar']), eksik=sonuc['eksik'], onceki_son=son, pencere=bas, ham=raw_path)


async def _ana():
    print('· Fiyatlar Yahoo\'dan çekiliyor (gruplar hâlinde; istek sınırı olursa yeniden denenir)…', flush=True)
    b = await depo.baglan()
    try:
        s = await guncelle(b)
        yeni_son = await depo.son_gun(b)
    finally:
        await b.close()
    if s['durum'] == 'failed':
        print('❌ Fiyat çekimi başarısız (sonraki çalıştırmada tamamlanır):', s['hata'])
    else:
        print(f"Durum: {s['durum']} · pencere {s['pencere']} → · önceki son gün {s['onceki_son']} → şimdi {yeni_son}")
        print(f"Yeni işlem günü: {s['yeni_gun']} · yazılan satır: {s['eklenen']} "
              f"(boşluğu doldurulan eski gün: {s['doldurulan']}) · işaretlenen sorun: {s['sorun']}")
        if s['eksik']:
            print("Yahoo'da gelmeyen varlık:", ', '.join(s['eksik']))
        print('Ham çekim:', s['ham'])
    print('· Makro veri (EVDS)…', flush=True)
    # Makro (TÜFE, fonlama, kur): EVDS'e ulaşılamazsa fiyat/emir işleri yine de devam eder
    try:
        from app.makro.guncelle import _ana as makro_guncelle
        await makro_guncelle()
    except Exception as e:
        print(f'⚠ Makro güncellenemedi ({type(e).__name__}); grafikte enflasyon/Sharpe son bilinen veriyle hesaplanır')
    print('· Temettüler (haftada bir)…', flush=True)
    try:
        from app.fiyat.temettu import _ana as temettu_guncelle
        await temettu_guncelle()
    except Exception as e:                                 # noqa: BLE001 — temettü verisi gelmezse zincir devam eder
        print(f'  ! temettüler güncellenemedi: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Otomatik para ekleme…', flush=True)
    # FR-032: vadesi gelen otomatik eklemeler, emirlerden ÖNCE (eklenen para aynı gün kullanılabilsin)
    from app.portfoy.otomatik import _ana as otomatik_para
    await otomatik_para()
    print('· Onaylanan öneriler…', flush=True)
    from app.oneri.uygula import _ana as onerileri_uygula
    try:
        await onerileri_uygula()
    except Exception as e:                                 # noqa: BLE001 — zincirin kalanı yine çalışsın
        print(f'  ! onaylı öneriler uygulanamadı: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Bekleyen emirler…', flush=True)
    # Fiyatlar geldi → bekleyen al/sat emirlerini t+1 kapanışıyla gerçekleştir (FR-035)
    from app.emir.gerceklestir import _ana as emirleri_gerceklestir
    await emirleri_gerceklestir()
    print('· Düzenli yatırım, şartlı emirler, temettü…', flush=True)
    # Bugünün kapanışıyla: talimat günü gelenler, eşiği geçen şartlı emirler, yeni temettüler → yarın kapanışta emir
    try:
        from app.emir.talimatlar import _ana as talimatlar
        await talimatlar()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! talimatlar çalışmadı: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Yeni öneriler…', flush=True)
    from app.oneri.uret import _ana as oneri_uret
    try:
        await oneri_uret()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! öneri üretimi hata verdi: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Fiyat alarmları…', flush=True)
    # FR-100: yeni fiyatlarla eşiği geçen kişisel alarmlar çalar (bildirim merkezine yazılır, push aşağıda gider)
    from app.api.alarmlar import _ana as alarm_kontrol
    try:
        await alarm_kontrol()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! fiyat alarmları kontrol edilemedi: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Bildirimler…', flush=True)
    from app.bildirim.gonder import _ana as bildirim_gonder
    try:
        await bildirim_gonder()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! bildirimler gönderilemedi: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Canlı model izleme…', flush=True)
    try:
        from app.izleme.model import _ana as izleme
        await izleme()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! canlı izleme hesaplanamadı: {type(e).__name__}: {e}'.splitlines()[0], flush=True)
    print('· Günlük portföy değerleri…', flush=True)
    # Emirler uygulandı → portföylerin günlük değerleri (grafik ve risk kartları için)
    from app.portfoy.anlik import _ana as anliklari_yaz
    await anliklari_yaz()
    print('· Kriz alarmı, günlük özet, haftalık e-posta…', flush=True)
    # Portföy değerleri yazıldı → bugünün değişimiyle özetler; ardından bunları da gönder
    try:
        from app.bildirim.ozetler import _ana as ozetler
        await ozetler()
        await bildirim_gonder()
    except Exception as e:                                 # noqa: BLE001
        print(f'  ! zamanlı bildirimler üretilemedi: {type(e).__name__}: {e}'.splitlines()[0], flush=True)


if __name__ == '__main__':
    asyncio.run(_ana())
