"""Portföyünün durumu: gerçek verilerden sade dilde kısa bulgular (UC-18 portföy sağlık kontrolü).

Pozisyonlar, son 1 yılın performansı (enflasyon, BIST 100) ve kullanıcının risk profili birlikte okunur; her bulgu
kısa bir başlık, bir cümle açıklama ve varsa yapılabilecek bir şey (eylem) taşır. Yatırım tavsiyesi değildir.
"""
import uuid
from decimal import Decimal
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.emirler import pozisyonlar
from app.api.performans import performans_al
from app.api.risk import BILGI, _dagilim
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['performans'])
TEK_SINIR = 0.40          # FR-045 ile aynı: tek varlık payı
NAKIT_FAZLA = 0.50
ZARAR_ESIGI = -10.0       # % (pozisyon kâr/zarar yüzdesi)


class Bulgu(BaseModel):
    tur: Literal['iyi', 'uyari', 'bilgi']
    baslik: str
    metin: str
    # Basınca ne olur: al (Al/Sat alış), sat (Al/Sat satış, varlik ile), varlik (varlık sayfası), oneri (AI önerisi),
    # risk (risk testi), risk_katki (Riskini ne artırıyor?), nerede (Paramı nerede tutsam?), para (Cüzdan)
    eylem: Literal['al', 'sat', 'varlik', 'oneri', 'risk', 'risk_katki', 'nerede', 'para', 'islemler'] | None = None
    eylem_ad: str | None = None      # düğmede yazan kısa metin
    varlik: str | None = None        # eylemin ilgili olduğu varlık (sat / varlik)


class Durum(BaseModel):
    dikkat: int               # 'uyari' sayısı
    bulgular: list[Bulgu]


def _yuzde(x: float) -> str:
    return f"%{abs(x) * 100:.1f}".replace('.', ',').replace(',0', '')


@router.get('/durum', response_model=Durum, summary='Portföyünün durumu: sade dilde kısa bulgular (UC-18)')
async def durum(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    poz = await pozisyonlar(portfoy_id, k, db)                  # sahiplik burada denetlenir
    perf = await performans_al(portfoy_id, '1Y', k, db)
    toplam = float(poz.toplam_deger)
    nakit = float(poz.nakit)
    b: list[Bulgu] = []

    if not poz.pozisyonlar:
        b.append(Bulgu(tur='bilgi', baslik='Henüz yatırım yok',
                       metin='Paranın hepsi nakitte. İlk alımını yap ya da AI önerisini uygula.', eylem='al', eylem_ad='İlk alımını yap'))
    elif toplam > 0:
        oran = nakit / toplam
        if oran >= NAKIT_FAZLA:
            b.append(Bulgu(tur='uyari', baslik=f'Paranın {_yuzde(oran)} kadarı nakitte',
                           metin='Nakit kazandırmaz; fiyatlar arttıkça değeri düşer.', eylem='al', eylem_ad='Nakdini yatır'))
        buyuk = max(poz.pozisyonlar, key=lambda x: x.agirlik or 0)
        if (buyuk.agirlik or 0) > TEK_SINIR:
            b.append(Bulgu(tur='uyari', baslik=f'Paranın {_yuzde(buyuk.agirlik)} kadarı {buyuk.varlik} içinde',
                           metin=f'Tek varlığa bu kadar bağlı kalmak riskli. {_yuzde(TEK_SINIR)} altı daha güvenli.',
                           eylem='sat', eylem_ad='Bir kısmını sat', varlik=buyuk.varlik))
        elif len(poz.pozisyonlar) >= 3:
            b.append(Bulgu(tur='iyi', baslik='Paran dağılmış',
                           metin=f'{len(poz.pozisyonlar)} varlığın var, hiçbiri {_yuzde(TEK_SINIR)} üstünde değil.'))
        kotu = min((x for x in poz.pozisyonlar if x.kar_zarar_yuzde is not None), key=lambda x: x.kar_zarar_yuzde,
                   default=None)
        if kotu and kotu.kar_zarar_yuzde <= ZARAR_ESIGI:
            b.append(Bulgu(tur='uyari', baslik=f'{kotu.varlik} %{abs(kotu.kar_zarar_yuzde):.0f} zararda',
                           metin='Aldığın fiyatın altında. Satmadan önce neden düştüğüne bak.',
                           eylem='varlik', eylem_ad='Grafiğine bak', varlik=kotu.varlik))

    if perf.reel_getiri is not None and perf.getiri is not None and perf.enflasyon_getiri is not None:
        if perf.reel_getiri >= 0:
            b.append(Bulgu(tur='iyi', baslik='Enflasyonu geçtin',
                           metin=f'Son 1 yıl: paran {_yuzde(perf.getiri)}, fiyatlar {_yuzde(perf.enflasyon_getiri)}.'))
        else:
            b.append(Bulgu(tur='uyari', baslik='Enflasyonun gerisinde kaldın',
                           metin=f'Son 1 yıl: paran {_yuzde(perf.getiri)}, fiyatlar {_yuzde(perf.enflasyon_getiri)}.',
                           eylem='nerede', eylem_ad='Seçenekleri karşılaştır'))
    if perf.getiri is not None and perf.xu100_getiri is not None:
        fark = perf.getiri - perf.xu100_getiri
        b.append(Bulgu(tur='iyi' if fark >= 0 else 'bilgi',
                       baslik='BIST 100\'ün önündesin' if fark >= 0 else 'BIST 100\'ün gerisindesin',
                       metin=f'Son 1 yılda fark {_yuzde(fark)}.',
                       **({} if fark >= 0 else {'eylem': 'risk_katki', 'eylem_ad': 'Riskine bak'})))

    testli = await db.scalar(text('SELECT count(*) FROM risk_assessments WHERE user_id = :u'), {'u': k.id})
    if not testli:
        b.append(Bulgu(tur='bilgi', baslik='Risk testi yapılmadı',
                       metin='2 dakikalık test; öneriler sana göre ayarlansın.', eylem='risk', eylem_ad='Teste başla'))
    elif poz.pozisyonlar and toplam > 0 and k.risk_profile in BILGI:
        hedef = _dagilim().get(k.risk_profile, {}).get('Hisse')
        hisse = sum(float(x.deger or 0) for x in poz.pozisyonlar if x.tur == 'stock') / toplam
        if hedef is not None and abs(hisse - hedef) >= 0.20:
            ad = BILGI[k.risk_profile][0]
            b.append(Bulgu(tur='bilgi', baslik='Hisse payın profiline uymuyor',
                           metin=f'{ad} profil için ortalama {_yuzde(hedef)}, sende {_yuzde(hisse)}.', eylem='oneri', eylem_ad='AI önerisine bak'))

    # ── Son yaptıkların: bekleyen öneri, bekleyen / reddedilen emirler, yeni gerçekleşen işlemler ──
    # (Durum her açılışta bunlardan yeniden kurulur; uygulamada ne yaparsan bir sonraki açılışta yansır.)
    gun = hesap.bugun()
    oneri = (await db.execute(text(
        "SELECT rec_date FROM recommendations WHERE portfolio_id = :p AND status = 'pending' AND NOT is_stale "
        'ORDER BY rec_date DESC LIMIT 1'), {'p': portfoy_id})).first()
    if oneri:
        b.append(Bulgu(tur='bilgi', baslik='Yeni AI önerisi hazır', metin='Uygula, düzenle ya da reddet; karar senin.',
                       eylem='oneri', eylem_ad='Öneriyi incele'))
    bekleyen = await db.scalar(text("SELECT count(*) FROM orders WHERE portfolio_id = :p AND status = 'pending'"),
                               {'p': portfoy_id}) or 0
    if bekleyen:
        b.append(Bulgu(tur='bilgi', baslik=f'{bekleyen} emrin bekliyor',
                       metin='Sonraki iş günü kapanışında gerçekleşir. İstersen iptal edebilirsin.',
                       eylem='islemler', eylem_ad='Emirlere bak'))
    red = await db.scalar(text(
        "SELECT count(*) FROM orders WHERE portfolio_id = :p AND status = 'rejected' AND closed_at >= now() - interval '3 days'"),
        {'p': portfoy_id}) or 0
    if red:
        b.append(Bulgu(tur='uyari', baslik=f'{red} emrin gerçekleşmedi',
                       metin='Nakit ya da miktar yetmedi veya fiyat gelmedi. Nedenini işlemlerde gör.',
                       eylem='islemler', eylem_ad='Nedenine bak'))
    yeni = await db.scalar(text(
        'SELECT count(*) FROM trades t JOIN rebalances r ON r.id = t.rebalance_id '
        'WHERE r.portfolio_id = :p AND r.executed_on >= :g'), {'p': portfoy_id, 'g': gun - timedelta(days=3)}) or 0
    if yeni:
        b.append(Bulgu(tur='iyi', baslik=f'Son 3 günde {yeni} işlem gerçekleşti',
                       metin='Portföyün güncellendi; yeni dağılım aşağıda.', eylem='islemler', eylem_ad='İşlemlere bak'))

    sira = {'uyari': 0, 'bilgi': 1, 'iyi': 2}
    b.sort(key=lambda x: sira[x.tur])
    return Durum(dikkat=sum(x.tur == 'uyari' for x in b), bulgular=b)


# ── Satış simülatörü: "şunu satarsam ne olur?" — emir vermeden önce (masraf, kâr/zarar, sonraki dağılım) ──
class SatisIstegi(BaseModel):
    varlik: str
    oran: float = Field(gt=0, le=1)          # pozisyonun ne kadarı (0,25 · 0,5 · 1)


class SonrakiPay(BaseModel):
    varlik: str                              # 'NAKIT' dahil
    once: float
    sonra: float


class SatisSonucu(BaseModel):
    varlik: str
    ad: str
    miktar: Decimal
    son_fiyat: Decimal
    son_fiyat_gunu: date
    brut: Decimal
    masraf: Decimal                          # komisyon + kayma
    eline_gecen: Decimal
    kar_zarar: Decimal | None                # aldığın fiyata göre (masraf düşülmüş)
    kar_zarar_yuzde: float | None
    paylar: list[SonrakiPay]                 # satıştan önce / sonra
    not_: str


@router.post('/satis-simulasyonu', response_model=SatisSonucu, summary='Satmadan önce: eline geçen, masraf, kâr/zarar, yeni dağılım')
async def satis_simulasyonu(portfoy_id: uuid.UUID, istek: SatisIstegi, k: Kullanici = Depends(aktif_kullanici),
                            db: AsyncSession = Depends(oturum_al)):
    poz = await pozisyonlar(portfoy_id, k, db)
    x = next((p for p in poz.pozisyonlar if p.varlik.upper() == istek.varlik.upper()), None)
    if x is None:
        raise HTTPException(404, 'Bu varlık portföyünde yok.')
    if x.son_fiyat is None or x.son_fiyat_gunu is None:
        raise HTTPException(409, 'Bu varlığın güncel fiyatı yok.')
    miktar = (x.miktar * Decimal(str(istek.oran))).quantize(hesap.BIRIM, rounding='ROUND_DOWN') if istek.oran < 1 else x.miktar
    if miktar <= 0:
        raise HTTPException(422, 'Satılacak miktar çok küçük.')
    s = hesap.satis(miktar, x.son_fiyat)
    kz = kzy = None
    if x.ort_maliyet:
        maliyet_bazi = miktar * x.ort_maliyet
        kz = (s.nakit_degisimi - maliyet_bazi).quantize(hesap.KURUS)
        kzy = round(float(kz / maliyet_bazi) * 100, 2) if maliyet_bazi else None
    toplam_once = poz.toplam_deger
    toplam_sonra = toplam_once - s.maliyet                      # masraf kadar azalır
    degerler = {p.varlik: p.deger or Decimal(0) for p in poz.pozisyonlar}
    once = {**degerler, 'NAKIT': poz.nakit}
    sonra = {**degerler, x.varlik: degerler[x.varlik] - s.brut, 'NAKIT': poz.nakit + s.nakit_degisimi}
    pay = lambda d, t: round(float(d / t), 4) if t > 0 else 0.0  # noqa: E731
    paylar = [SonrakiPay(varlik=v, once=pay(once[v], toplam_once), sonra=pay(max(sonra[v], Decimal(0)), toplam_sonra))
              for v in sorted(once, key=lambda v: -once[v])]
    return SatisSonucu(varlik=x.varlik, ad=x.ad, miktar=miktar, son_fiyat=x.son_fiyat, son_fiyat_gunu=x.son_fiyat_gunu,
                       brut=s.brut, masraf=s.maliyet, eline_gecen=s.nakit_degisimi, kar_zarar=kz, kar_zarar_yuzde=kzy,
                       paylar=paylar,
                       not_='Son kapanış fiyatıyla tahmindir. Satış emri verirsen bir sonraki iş günü kapanışında gerçekleşir.')


# ── Temettülerim: elindeki hisselerin son 12 ayda ödediği temettü ve sana düşen tahmini pay ──
AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


class TemettuSatiri(BaseModel):
    varlik: str
    ad: str
    miktar: Decimal
    son_12_ay: Decimal            # hisse başı TL
    verim: float | None           # son 12 ay / son fiyat
    sana_yillik: Decimal          # son 12 ay × elindeki adet (tahmini)
    son_odeme: date | None
    son_tutar: Decimal | None
    genelde: str | None           # "Mayıs" — son 3 yılda en sık ödediği ay
    odemedi: bool                 # son 3 yılda hiç ödemedi


class Temettu(BaseModel):
    toplam_yillik: Decimal
    verim: float | None           # toplam / hisselerin değeri
    hisseler: list[TemettuSatiri]
    veri_var: bool                # temettü tablosunda hiç kayıt var mı
    not_: str


@router.get('/temettu', response_model=Temettu, summary='Elindeki hisselerin temettüleri ve sana düşen tahmini pay')
async def temettu(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    poz = await pozisyonlar(portfoy_id, k, db)
    hisse = [p for p in poz.pozisyonlar if p.tur == 'stock']
    veri_var = bool(await db.scalar(text('SELECT EXISTS (SELECT 1 FROM dividends)')))
    rows = (await db.execute(text(
        'SELECT a.symbol, d.ex_date, d.amount_try FROM dividends d JOIN assets a ON a.id = d.asset_id '
        "WHERE a.symbol = ANY(:s) AND d.ex_date >= current_date - interval '3 years' ORDER BY d.ex_date"),
        {'s': [p.varlik for p in hisse]})).all()
    gecmis: dict[str, list[tuple[date, Decimal]]] = {}
    for s_, g, t in rows:
        gecmis.setdefault(s_, []).append((g, t))
    bugun_ = date.today()
    satirlar, toplam, deger = [], Decimal(0), Decimal(0)
    for p in hisse:
        g = gecmis.get(p.varlik, [])
        son12 = sum((t for d, t in g if (bugun_ - d).days <= 365), Decimal(0))
        aylar = [d.month for d, _ in g]
        genelde = AYLAR[max(set(aylar), key=aylar.count) - 1] if aylar else None
        sana = (son12 * p.miktar).quantize(Decimal('0.01'))
        toplam += sana
        deger += p.deger or 0
        satirlar.append(TemettuSatiri(
            varlik=p.varlik, ad=p.ad, miktar=p.miktar, son_12_ay=son12.quantize(Decimal('0.0001')),
            verim=round(float(son12 / p.son_fiyat), 4) if p.son_fiyat else None, sana_yillik=sana,
            son_odeme=g[-1][0] if g else None, son_tutar=g[-1][1].quantize(Decimal('0.0001')) if g else None,
            genelde=genelde, odemedi=not g))
    satirlar.sort(key=lambda x: -x.sana_yillik)
    return Temettu(toplam_yillik=toplam, verim=round(float(toplam / deger), 4) if deger > 0 else None, hisseler=satirlar,
                   veri_var=veri_var,
                   not_='Son 12 ayın ödemelerine göre tahmindir; şirketler her yıl aynı temettüyü dağıtmayabilir.')


# ── Gelecekte ne olur?: bugünkü dağılımla, geçmiş ayların gerçek getirilerinden 2.000 olası gelecek ──
SIM = 2000
EN_AZ_AY = 24


class GelecekYil(BaseModel):
    yil: int
    kotu: float                   # %10'luk dilim
    orta: float                   # medyan
    iyi: float                    # %90'lık dilim
    yatirilan: float


class Gelecek(BaseModel):
    bugun: float
    aylik: float
    yillar: list[GelecekYil]      # 0..yıl
    kayip_olasiligi: float        # sonunda yatırdığından az olma olasılığı
    ay_sayisi: int                # kaç aylık geçmişten örneklendi
    donem: str                    # "2021–2026"
    not_: str


@router.get('/gelecek', response_model=Gelecek, summary='Bugünkü dağılımla gelecekte ne olabilir (geçmiş aylardan simülasyon)')
async def gelecek(portfoy_id: uuid.UUID, yil: int = Query(5, ge=1, le=20), aylik: float = Query(0, ge=0, le=1_000_000),
                  k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    import numpy as np
    import pandas as pd
    poz = await pozisyonlar(portfoy_id, k, db)
    toplam = float(poz.toplam_deger)
    agirlik = {p.varlik: float(p.deger or 0) / toplam for p in poz.pozisyonlar if toplam > 0 and p.deger}
    nakit_pay = float(poz.nakit) / toplam if toplam > 0 else 1.0
    getiri = None
    if agirlik:
        rows = (await db.execute(text(
            'SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id '
            "WHERE a.symbol = ANY(:s) AND p.is_current AND p.quality <> 'suspect' "
            "AND p.trade_date >= current_date - interval '6 years'"), {'s': list(agirlik)})).all()
        if rows:
            df = pd.DataFrame(rows, columns=['s', 'g', 'f'])
            df['g'] = pd.to_datetime(df['g'])
            ay = df.pivot_table(index='g', columns='s', values='f').astype(float).resample('ME').last()
            r = ay.pct_change().dropna(how='any')
            if len(r) >= EN_AZ_AY and set(agirlik) <= set(r.columns):
                getiri = r[list(agirlik)]
    if agirlik and getiri is None:
        raise HTTPException(409, 'Varlıklarının en az 2 yıllık ortak fiyat geçmişi yok; tahmin yapılamıyor.')
    rng = np.random.default_rng(42)                           # aynı girdi → aynı sonuç
    ay_n = yil * 12
    if getiri is not None:
        w = np.array([agirlik[c] for c in getiri.columns])
        aylik_getiri = getiri.values @ w                      # nakit payı getirisiz
        ornek = aylik_getiri[rng.integers(0, len(aylik_getiri), size=(SIM, ay_n))]
    else:
        ornek = np.zeros((SIM, ay_n))
    v = np.full(SIM, toplam)
    yillar = [GelecekYil(yil=0, kotu=round(toplam, 2), orta=round(toplam, 2), iyi=round(toplam, 2), yatirilan=round(toplam, 2))]
    for m in range(ay_n):
        v = (v + aylik) * (1 + ornek[:, m])
        if (m + 1) % 12 == 0:
            q = np.percentile(v, [10, 50, 90])
            yillar.append(GelecekYil(yil=(m + 1) // 12, kotu=round(float(q[0]), 2), orta=round(float(q[1]), 2),
                                     iyi=round(float(q[2]), 2), yatirilan=round(toplam + aylik * (m + 1), 2)))
    yatirilan = toplam + aylik * ay_n
    donem = f'{getiri.index[0].year}–{getiri.index[-1].year}' if getiri is not None else '—'
    return Gelecek(bugun=round(toplam, 2), aylik=aylik, yillar=yillar,
                   kayip_olasiligi=round(float((v < yatirilan).mean()), 3), ay_sayisi=0 if getiri is None else len(getiri),
                   donem=donem,
                   not_=(f'Bugünkü dağılımın (nakit %{nakit_pay * 100:.0f}) {donem} arasındaki gerçek aylık getirilerinden '
                         f'{SIM} olası gelecek çizildi. TL olarak; enflasyon düşülmedi. Geçmiş geleceği garanti etmez.'))
