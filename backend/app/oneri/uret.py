"""Günlük öneri üretimi: her sanal portföy için, portföyün seçtiği modelle (FR-053 – FR-057, NFR-032).

Çalıştırma (backend/ klasöründe):  python -m app.oneri.uret
Günlük güncellemede, emirler ve onaylı öneriler uygulandıktan SONRA kendiliğinden çalışır. Tekrar güvenli.

Maks-Sharpe tabanlı demo, her BIST işlem günü için bir öneri saklar. Dağılım farkı (Σ|w − w₀|) 0,10'dan
küçükse öneri görünür, yeniden dağılım bildirimi gönderilmez. Yeni öneri gelince bekleyen eski öneri 'expired' olur.
"""
import asyncio
import json
from datetime import date, timedelta
from decimal import Decimal

import pandas as pd
from sqlalchemy import select, text

from app.core.ayarlar import ayarlar
from app.emir import hesap
from app.modeller import Portfoy, PortfoyEvreni, Pozisyon, Varlik
from app.oneri import markowitz, modeller, tkan
from app.oneri.risk import KATSAYI

BANT = 0.10
GERI_GUN = 400          # 252 işlem günü için takvim günü payı
EN_AZ_VARLIK = 3        # tek varlık sınırı %40 → toplamı %100 yapmak için en az 3 varlık gerekir


def yuzdeye(w: dict[int, float]) -> dict[int, float]:
    """Ağırlıkları kuruşu kuruşuna %100 toplayan, 2 ondalıklı yüzdelere çevirir (en büyük kalan yöntemi).
    Şemadaki kontrol toplamın tam %100 olmasını ister; tek tek yuvarlamak 66 varlıkta 0,3 puan sapabilir."""
    toplam = sum(w.values())
    ham = {a: v / toplam * 10000 for a, v in w.items()}            # yüzde × 100 (baz puan)
    taban = {a: int(v) for a, v in ham.items()}
    eksik = 10000 - sum(taban.values())
    for a in sorted(ham, key=lambda a: -(ham[a] - taban[a])):  # kalan baz puanlar, %40'ı aşmadan
        if eksik <= 0:
            break
        if taban[a] < 4000:
            taban[a] += 1
            eksik -= 1
    return {a: b / 100 for a, b in taban.items()}


async def son_bist_gunu(db) -> date | None:
    return await db.scalar(text("SELECT max(p.trade_date) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                                "WHERE a.symbol = 'XU100' AND p.is_current"))


async def fiyat_gecmisi(db, ids: list[int], gun: date) -> pd.DataFrame:
    """Şüpheli ('suspect': limit dışı sıçrama) satırlar modele girmez; o gün önceki fiyatla doldurulur."""
    rows = await db.execute(text(
        "SELECT asset_id, trade_date, close_try FROM prices_daily WHERE is_current AND quality <> 'suspect' "
        'AND asset_id = ANY(:ids) AND trade_date BETWEEN :b AND :g'), {'ids': ids, 'b': gun - timedelta(days=GERI_GUN), 'g': gun})
    df = pd.DataFrame(rows.all(), columns=['a', 'd', 'p'])
    if df.empty:
        return pd.DataFrame()
    df['p'] = df.p.astype(float)
    return df.pivot(index='d', columns='a', values='p').sort_index().ffill()


async def mevcut_agirlik(db, p: Portfoy, gun: date) -> tuple[dict[int, float], float]:
    poz = list(await db.scalars(select(Pozisyon).where(Pozisyon.portfolio_id == p.id)))
    f = await hesap.son_fiyatlar(db, [x.asset_id for x in poz], gun)
    deger = {x.asset_id: float(x.quantity * f[x.asset_id][1]) for x in poz if x.asset_id in f}
    V = float(p.cash) + sum(deger.values())
    return ({a: v / V for a, v in deger.items()} if V > 0 else {}), V


def aciklama(w: dict[str, float], nakit: float, risk: str, kod: str = 'maks_sharpe') -> str:
    ilk = sorted(w.items(), key=lambda x: -x[1])[:3]
    paylar = ', '.join(f'{s} %{v * 100:.1f}'.replace('.', ',') for s, v in ilk if v > 0)
    giris = ('Yapay zekâ modeli son 3 ayın fiyat hareketlerine bakarak bu dağılımı seçti. Model deneme aşamasında. '
             if kod == 'sac_tkan' else
             f'Son 1 yılın fiyatlarına bakarak {risk} profiline uygun, riski dengeli bir dağılım hazırlandı. ')
    return (giris +
            f'En büyük paylar: {paylar}.' +
            (f' Nakit %{nakit * 100:.1f}'.replace('.', ',') + ' (bir yatırıma en fazla %40).' if nakit > 0.005 else '') +
            ' Geçmiş sonuçlar geleceği garanti etmez; yatırım tavsiyesi değildir.')


async def portfoy_icin(db, p: Portfoy, gun: date, ids: dict[str, int]) -> str:
    await db.refresh(p, with_for_update=True)
    if p.deleted_at is not None:
        return 'silindi'
    kod = modeller.portfoy_modeli(p.model_config)
    if kod not in {'maks_sharpe', 'sac_tkan'}:
        return 'model_hazir_degil'
    # Model değişince süresi dolan bugünkü öneri silinir: yeni model aynı gün öneri verebilsin (günde tek öneri kuralı)
    await db.execute(text("DELETE FROM recommendations r WHERE r.portfolio_id = :p AND r.rec_date = :gun AND r.status = 'expired' "
                          'AND NOT EXISTS (SELECT 1 FROM rebalances b WHERE b.recommendation_id = r.id)'), {'p': p.id, 'gun': gun})
    var = await db.scalar(text('SELECT 1 FROM recommendations WHERE portfolio_id = :p AND rec_date = :gun'),
                          {'p': p.id, 'gun': gun})
    if var:
        return 'bugun_var'
    evren = (await db.execute(select(Varlik.id, Varlik.symbol).join(PortfoyEvreni, PortfoyEvreni.asset_id == Varlik.id)
                              .where(PortfoyEvreni.portfolio_id == p.id, Varlik.tradable))).all()
    px = await fiyat_gecmisi(db, [a for a, _ in evren], gun)
    if px.empty:
        print(f'  · {p.name}: evrendeki varlıkların son 400 günde fiyatı yok', flush=True)
        return 'fiyat_yok'
    sembol = dict(evren)
    px = px.dropna(axis=1, how='all')
    if px.shape[1] < EN_AZ_VARLIK:
        print(f'  · {p.name}: evrende {len(evren)} varlık, fiyatı olan {px.shape[1]} → öneri için en az '
              f'{EN_AZ_VARLIK} gerekir ({", ".join(sorted(sembol.values()))})', flush=True)
        return 'yetersiz_evren'                            # %40 sınırıyla %100'e ulaşılamaz
    risk, test_cozuldu = (await db.execute(text(
        'SELECT risk_profile, EXISTS (SELECT 1 FROM risk_assessments WHERE user_id = users.id) '
        'FROM users WHERE id = :uid'), {'uid': p.user_id})).one()
    katsayi = KATSAYI[risk]
    ayr = markowitz.maks_sharpe_ayrinti(px, katsayi)
    if kod == 'sac_tkan':
        # Yapay zekâ modeli dağılımı kendisi seçer; getiri/oynaklık/korelasyon açıklaması aynı geçmişten hesaplanır.
        ai = await tkan.oner(db, gun, list(px.columns), (await mevcut_agirlik(db, p, gun))[0])
        if isinstance(ai, str):
            print(f'  · {p.name}: yapay zekâ modeli öneri üretemedi ({ai})', flush=True)
            return ai
        ayr = {**ayr, 'w': ai.reindex(px.columns).fillna(0.0), 'yontem': 'yapay_zeka'}
    w = ayr['w']
    w = w[w > 1e-6]
    if len(w) < EN_AZ_VARLIK or abs(float(w.sum()) - 1) > 1e-3:
        print(f'  · {p.name}: model yalnız {len(w)} varlığa ağırlık verdi (toplam {float(w.sum()):.3f})', flush=True)
        return 'yetersiz_evren'
    yuzde = yuzdeye({a: float(v) for a, v in w.items()})
    w = pd.Series({a: v / 100 for a, v in yuzde.items()})
    w0, V = await mevcut_agirlik(db, p, gun)
    hepsi = set(w.index) | set(w0)
    fark = sum(abs(float(w.get(a, 0)) - w0.get(a, 0)) for a in hepsi)
    await db.execute(text("UPDATE recommendations SET status = 'expired' WHERE portfolio_id = :p AND status = 'pending'"),
                     {'p': p.id})
    agirlik_s = {sembol[a]: float(v) for a, v in w.items() if v > 0}
    rid = await db.scalar(text(
        "INSERT INTO recommendations (portfolio_id, rec_date, model_version_id, risk_profile, confidence, explanation, "
        "agent_contrib, expected_cost_try) VALUES (:p, :d, :m, :r, 'medium', :e, CAST(:c AS jsonb), :k) RETURNING id"),
        dict(p=p.id, d=gun, m=ids[kod], r=risk,
             e=aciklama(agirlik_s, max(0.0, 1 - float(w.sum())), risk, kod),
             c=json.dumps(dict(model=kod, fark=round(fark, 4), kucuk_degisiklik=fark < BANT, risk_katsayisi=katsayi,
                               varsayilan_profil=not test_cozuldu, aciklama=markowitz.aciklama_verisi(ayr, sembol))),
             k=Decimal(str(round(fark * V * float(hesap.ORAN), 2)))))
    for a in hepsi:
        await db.execute(text(
            'INSERT INTO recommendation_weights (recommendation_id, asset_id, prev_weight, weight) VALUES (:r, :a, :p, :w)'),
            dict(r=rid, a=a, p=min(100.0, round(w0.get(a, 0) * 100, 2)), w=yuzde.get(a, 0.0)))
    # FR-135: aynı günün temkinli / dengeli / cesur karışımları (öneri ekranında "Karışımını seç")
    for profil, kat in ({} if kod == 'sac_tkan' else KATSAYI).items():   # yapay zekâ modeli risk profili almaz
        ayr_p = ayr if profil == risk else markowitz.maks_sharpe_ayrinti(px, kat)
        wp = ayr_p['w'][ayr_p['w'] > 1e-6]
        if len(wp) < EN_AZ_VARLIK or abs(float(wp.sum()) - 1) > 1e-3:
            continue
        yp = yuzdeye({a: float(v) for a, v in wp.items()})
        pf = markowitz.aciklama_verisi(ayr_p, sembol).get('portfoy') or {}
        await db.execute(text(
            'INSERT INTO recommendation_variants (recommendation_id, risk_profile, weights, volatility, expected_return) '
            'VALUES (:r, :p, CAST(:w AS jsonb), :v, :g)'),
            dict(r=rid, p=profil, w=json.dumps({sembol[a]: v for a, v in yp.items() if v > 0}),
                 v=pf.get('oynaklik'), g=pf.get('getiri')))
    # FR-113: bildirim eşiği, önerinin küçük değişiklik etiketinden bağımsızdır.
    if fark > ayarlar().oneri_bildirim_esigi:
        from app.bildirim.olustur import ekle
        await ekle(db, p.id, 'rec_change', f'Yeni öneri: {p.name}',
                   f'Model portföyünün %{round(fark * 50)}\'ini yeniden dağıtmayı öneriyor. İncele, onayla ya da reddet.', f'/oneri/{p.id}')
    return 'uretildi'


async def aciklamalari_tamamla(db) -> int:
    """Açıklama verisi eklenmeden (İP7 öncesi) üretilmiş önerilere, öneri günündeki fiyatlarla ayrıntı ekler."""
    rows = (await db.execute(text(
        "SELECT r.id, r.portfolio_id, r.rec_date FROM recommendations r WHERE NOT (r.agent_contrib ? 'aciklama')"))).all()
    for rid, pid, gun in rows:
        evren = (await db.execute(select(Varlik.id, Varlik.symbol).join(PortfoyEvreni, PortfoyEvreni.asset_id == Varlik.id)
                                  .where(PortfoyEvreni.portfolio_id == pid))).all()
        px = await fiyat_gecmisi(db, [a for a, _ in evren], gun)
        if px.empty:
            continue
        d = markowitz.aciklama_verisi(markowitz.maks_sharpe_ayrinti(px.dropna(axis=1, how='all')), dict(evren))
        await db.execute(text("UPDATE recommendations SET agent_contrib = agent_contrib || jsonb_build_object('aciklama', "
                              "CAST(:d AS jsonb)) WHERE id = :r"), {'d': json.dumps(d), 'r': rid})
    await db.commit()
    return len(rows)


async def _son_oneriyi_eskit(db, pid, gun: date) -> None:
    """Hatalı günün önerisi yoksa, önceki son öneriyi ve ağırlıklarını koru (FR-112)."""
    await db.execute(select(Portfoy.id).where(Portfoy.id == pid).with_for_update())
    await db.execute(text(
        'UPDATE recommendations SET is_stale = true WHERE id = (SELECT id FROM recommendations '
        'WHERE portfolio_id = :p ORDER BY rec_date DESC LIMIT 1) AND rec_date < :gun'),
        {'p': pid, 'gun': gun})


async def hepsini_uret(db) -> dict:
    gun = await son_bist_gunu(db)
    if gun is None:
        return {'uretildi': 0}
    ids = await modeller.kaydet(db)
    await aciklamalari_tamamla(db)
    sayac: dict[str, int] = {}
    await db.commit()
    pids = list(await db.scalars(select(Portfoy.id).where(Portfoy.deleted_at.is_(None), Portfoy.kind == 'virtual')))
    for pid in pids:                                       # her portföy ayrı işlem: biri hata verirse diğerleri sürer
        try:
            s = await portfoy_icin(db, await db.get(Portfoy, pid), gun, ids)
            if s in {'fiyat_yok', 'yetersiz_evren', 'model_hazir_degil'}:
                await _son_oneriyi_eskit(db, pid, gun)
            await db.commit()
        except Exception as e:                             # noqa: BLE001
            await db.rollback()
            print(f'  ! öneri üretilemedi ({pid}): {type(e).__name__}: {e}'.splitlines()[0], flush=True)
            try:
                await _son_oneriyi_eskit(db, pid, gun)
                await db.commit()
            except Exception as stale_error:                # noqa: BLE001
                await db.rollback()
                print(f'  ! son öneri güncellenemedi ({pid}): {type(stale_error).__name__}', flush=True)
            s = 'hata'
        sayac[s] = sayac.get(s, 0) + 1
    return sayac


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await hepsini_uret(db)
    finally:
        await motor.dispose()
    print('Öneriler ·', ', '.join(f'{k}: {v}' for k, v in s.items()) or 'portföy yok')


if __name__ == '__main__':
    asyncio.run(_ana())
