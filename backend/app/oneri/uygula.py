"""Onaylanan öneriyi uygular: onay gününden SONRAKİ ilk işlem günü kapanışında (FR-034, FR-035, FR-036).

Çalıştırma (backend/ klasöründe):  python -m app.oneri.uygula   (günlük güncellemede kendiliğinden)

Hedef: önerilen ağırlıklar. Gerçekleşme günü değer V hesaplanır; maliyet (%0,25) düşüldükten sonraki değer
V' = V − c × Σ|hedef − mevcut| üzerinden hedef tutarlar bulunur. O gün gerçek fiyatı olmayan varlığa dokunulmaz.
Önce satışlar (nakit gelir), sonra alışlar; nakit yetmezse alışlar orantılı küçültülür (nakit hiç eksiye düşmez).
Sonuç: rebalances (kind = 'applied', recommendation_id) + her al/sat için trades satırı.
"""
import asyncio
from datetime import date
from decimal import ROUND_DOWN, Decimal

from sqlalchemy import select, text

from app.core.guvenlik import simdi
from app.emir import hesap
from app.emir.gerceklestir import _agirliklar
from app.modeller import Islem, Portfoy, Pozisyon, Uygulama

SIFIR, BIR_TL = Decimal('0'), Decimal('1')


async def _gun_fiyatlari(db, gun: date, ids: list[int]) -> dict[int, tuple[Decimal, str]]:
    rows = await db.execute(text('SELECT asset_id, close_try, quality FROM prices_daily WHERE is_current '
                                 'AND trade_date = :g AND asset_id = ANY(:ids)'), {'g': gun, 'ids': ids})
    return {a: (Decimal(c), q) for a, c, q in rows}


async def uygula_bir(db, rid, onay_gunu: date) -> str:
    gun = await db.scalar(text(
        "SELECT min(p.trade_date) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE a.symbol = 'XU100' AND p.is_current AND p.trade_date > :g"), {'g': onay_gunu})
    if gun is None:
        return 'bekliyor'
    r = (await db.execute(text('SELECT portfolio_id, status, edited_weights FROM recommendations WHERE id = :r'),
                          {'r': rid})).first()
    p = await db.get(Portfoy, r.portfolio_id, with_for_update=True)
    duzenli = r.status == 'edited' and r.edited_weights            # v1.11: kullanıcı paylarını değiştirdiyse onlar uygulanır
    if duzenli:
        hedef = {int(a): Decimal(str(w)) / 100 for a, w in r.edited_weights.items()}
    else:
        hedef = {a: Decimal(w) / 100 for a, w in (await db.execute(text(
            'SELECT asset_id, weight FROM recommendation_weights WHERE recommendation_id = :r'), {'r': rid})).all()}
    poz = {x.asset_id: x for x in await db.scalars(select(Pozisyon).where(Pozisyon.portfolio_id == p.id)
                                                    .with_for_update())}
    ids = sorted(set(hedef) | set(poz))
    son = await hesap.son_fiyatlar(db, ids, gun)
    bugun_f = await _gun_fiyatlari(db, gun, ids)
    eski_w, V = await _agirliklar(db, p, gun)

    H = {a: poz[a].quantity * son[a][1] if a in poz and a in son else SIFIR for a in ids}
    islem_yapilir = {a for a in ids if bugun_f.get(a, (None, ''))[1] == 'ok'}
    c = hesap.ORAN
    tahmini = sum((abs(hedef.get(a, SIFIR) * V - H[a]) for a in islem_yapilir), SIFIR)
    V_net = V - c * tahmini
    fark = {a: hedef.get(a, SIFIR) * V_net - H[a] for a in islem_yapilir}

    satirlar, maliyet = [], SIFIR
    for a, d in fark.items():                                  # önce satışlar
        if d < -BIR_TL and a in poz:
            fiyat = bugun_f[a][0]
            q = min(poz[a].quantity, (-d / fiyat).quantize(hesap.BIRIM, rounding=ROUND_DOWN))
            if q <= 0:
                continue
            s = hesap.satis(q, fiyat)
            poz[a].quantity -= q
            p.cash += s.nakit_degisimi
            maliyet += s.maliyet
            satirlar.append((a, 'sell', s))
    alislar = {a: d * (1 + c) for a, d in fark.items() if d > BIR_TL}
    gereken = sum(alislar.values(), SIFIR)
    olcek = min(Decimal('1'), p.cash / gereken) if gereken > 0 else Decimal('1')
    for a, tutar in alislar.items():                           # sonra alışlar
        tutar = (tutar * olcek).quantize(hesap.KURUS, rounding=ROUND_DOWN)
        if tutar < hesap.EN_AZ_TUTAR:
            continue
        s = hesap.alis(tutar, bugun_f[a][0])
        if s.miktar <= 0 or -s.nakit_degisimi > p.cash:
            continue
        if a not in poz:
            poz[a] = Pozisyon(portfolio_id=p.id, asset_id=a, quantity=SIFIR, avg_cost_try=None)
            db.add(poz[a])
        x = poz[a]
        eski_q, eski_ort = x.quantity, x.avg_cost_try or SIFIR
        x.quantity = eski_q + s.miktar
        x.avg_cost_try = ((eski_q * eski_ort - s.nakit_degisimi) / x.quantity).quantize(hesap.BIRIM)
        p.cash += s.nakit_degisimi
        maliyet += s.maliyet
        satirlar.append((a, 'buy', s))
    for x in poz.values():
        x.updated_at = simdi()
        if x.quantity == 0 and x in db:
            await db.delete(x)
    await db.flush()

    yeni_w, _ = await _agirliklar(db, p, gun)
    u = Uygulama(portfolio_id=p.id, recommendation_id=rid, kind='edited' if duzenli else 'applied', executed_on=gun, old_weights=eski_w,
                 new_weights=yeni_w, total_cost_try=maliyet, value_before_try=V.quantize(hesap.KURUS))
    db.add(u)
    await db.flush()
    from app.bildirim.olustur import ekle, tl
    await ekle(db, p.id, 'rec_change', 'Onayladığın öneri uygulandı',
               f'{len(satirlar)} işlem · {gun:%d.%m.%Y} kapanış fiyatıyla · masraf {tl(maliyet)}.', '/islemler')
    for a, yon, s in satirlar:
        db.add(Islem(rebalance_id=u.id, asset_id=a, side=yon, quantity=s.miktar, price_try=s.fiyat,
                     commission_try=s.komisyon, slippage_try=s.kayma, tax_try=SIFIR))
    return 'uygulandi'


async def onaylilari_uygula(db) -> dict:
    """Onaylanmış (applied) ama henüz işlem kaydı olmayan öneriler."""
    rows = (await db.execute(text(
        "SELECT r.id, r.decided_at FROM recommendations r WHERE r.status IN ('applied', 'edited') "
        'AND NOT EXISTS (SELECT 1 FROM rebalances b WHERE b.recommendation_id = r.id) ORDER BY r.decided_at'))).all()
    sayac = {'uygulandi': 0, 'bekliyor': 0}
    for rid, karar in rows:
        s = await uygula_bir(db, rid, karar.astimezone(hesap.ISTANBUL).date())
        sayac[s] += 1
        await db.commit()
    return sayac


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await onaylilari_uygula(db)
    finally:
        await motor.dispose()
    print(f"Onaylı öneriler · uygulanan: {s['uygulandi']} · fiyat bekleyen: {s['bekliyor']}")


if __name__ == '__main__':
    asyncio.run(_ana())
