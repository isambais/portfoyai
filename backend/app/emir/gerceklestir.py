"""Bekleyen emirleri gerçekleştirir: emir gününden sonraki ilk gerçek fiyatlı günün kapanışında (FR-035, FR-129).

Çalıştırma (backend/ klasöründe):  python -m app.emir.gerceklestir
Fiyat güncellemesi (python -m app.fiyat.guncelle) bittiğinde bu iş kendiliğinden çalışır. Tekrar çalıştırmak
güvenlidir: yalnız 'pending' emirler işlenir; fiyatı henüz gelmeyen emir beklemeye devam eder.

Her gerçekleşen emir için (FR-036):
  rebalances  kind = 'manual', gerçekleşme günü, eski/yeni ağırlıklar, maliyet, işlem öncesi değer
  trades      tek satır: al/sat, miktar, t+1 kapanış fiyatı, komisyon, kayma
  holdings    miktar ve ortalama maliyet güncellenir · portfolios.cash güncellenir
Reddedilme: alışta nakit yetmezse, satışta miktar yetmezse (başka bir emir önce gerçekleşmişse).
"""
import asyncio
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.guvenlik import simdi
from app.emir import hesap
from app.modeller import Emir, Islem, Portfoy, Pozisyon, Uygulama, Varlik

SIFIR = Decimal('0')


async def _agirliklar(db: AsyncSession, p: Portfoy, gun: date) -> tuple[dict, Decimal]:
    """Portföyün gün kapanışına göre ağırlıkları ({sembol: ağırlık, 'NAKIT': …}) ve toplam değeri."""
    poz = (await db.execute(select(Pozisyon, Varlik.symbol).join(Varlik, Varlik.id == Pozisyon.asset_id)
                            .where(Pozisyon.portfolio_id == p.id))).all()
    fiyat = await hesap.son_fiyatlar(db, [x.Pozisyon.asset_id for x in poz], gun)
    deger = {s: x.quantity * fiyat[x.asset_id][1] for x, s in poz if x.asset_id in fiyat}
    toplam = p.cash + sum(deger.values(), SIFIR)
    if toplam <= 0:
        return {'NAKIT': 1.0}, toplam
    w = {s: round(float(v / toplam), 6) for s, v in sorted(deger.items()) if v > 0}
    w['NAKIT'] = round(float(p.cash / toplam), 6)
    return w, toplam


async def _uygula(db: AsyncSession, e: Emir, gun: date, fiyat: Decimal) -> str:
    p = await db.get(Portfoy, e.portfolio_id, with_for_update=True)
    poz = await db.get(Pozisyon, (e.portfolio_id, e.asset_id), with_for_update=True)
    eski_w, deger_once = await _agirliklar(db, p, gun)

    if e.side == 'buy':
        if p.cash < e.amount_try:
            return 'Yetersiz nakit'
        s = hesap.alis(e.amount_try, fiyat)
        if s.miktar <= 0:
            return 'Tutar, bir birimin en küçük payına bile yetmiyor'
        if poz is None:
            poz = Pozisyon(portfolio_id=p.id, asset_id=e.asset_id, quantity=SIFIR, avg_cost_try=None)
            db.add(poz)
        eski_q, eski_ort = poz.quantity, poz.avg_cost_try or SIFIR
        poz.quantity = eski_q + s.miktar
        poz.avg_cost_try = ((eski_q * eski_ort - s.nakit_degisimi) / poz.quantity).quantize(hesap.BIRIM)
    else:
        if poz is None or poz.quantity < e.quantity:
            return 'Yetersiz miktar'
        s = hesap.satis(e.quantity, fiyat)
        poz.quantity -= s.miktar
    poz.updated_at = simdi()
    p.cash += s.nakit_degisimi
    if poz.quantity == 0:
        await db.delete(poz)
    await db.flush()

    yeni_w, _ = await _agirliklar(db, p, gun)
    u = Uygulama(portfolio_id=p.id, recommendation_id=None, kind='manual', executed_on=gun,
                 old_weights=eski_w, new_weights=yeni_w, total_cost_try=s.maliyet,
                 value_before_try=deger_once.quantize(hesap.KURUS))
    db.add(u)
    await db.flush()
    db.add(Islem(rebalance_id=u.id, asset_id=e.asset_id, side=e.side, quantity=s.miktar, price_try=fiyat,
                 commission_try=s.komisyon, slippage_try=s.kayma, tax_try=SIFIR))
    e.status, e.executed_on, e.rebalance_id, e.closed_at = 'executed', gun, u.id, simdi()
    return ''


async def _bildir(db: AsyncSession, e: Emir, gun: date, neden: str) -> None:
    from app.bildirim.olustur import ekle, tl
    from app.modeller import Varlik
    s = (await db.get(Varlik, e.asset_id)).symbol
    yon = 'Al' if e.side == 'buy' else 'Sat'
    ne = tl(e.amount_try) if e.amount_try is not None else f'{e.quantity.normalize():f} birim'
    if neden:
        await ekle(db, e.portfolio_id, 'system', f'Emrin reddedildi: {yon} {s}', f'{ne} · {neden}. Nakit ya da miktar serbest bırakıldı.', '/islemler')
    else:
        await ekle(db, e.portfolio_id, 'system', f'Emrin gerçekleşti: {yon} {s}',
                   f'{ne} · {gun:%d.%m.%Y} kapanış fiyatıyla.', '/islemler')


async def bekleyenleri_gerceklestir(db: AsyncSession) -> dict:
    """Fiyatı gelmiş bütün bekleyen emirleri, gerçekleşme günü ve verilme sırasına göre uygular."""
    bekleyen = list(await db.scalars(select(Emir).where(Emir.status == 'pending').order_by(Emir.created_at)))
    hazir = []
    for e in bekleyen:
        g = await hesap.gerceklesme_gunu(db, e.asset_id, e.order_date)
        if g:
            hazir.append((g[0], e.created_at, e.id, g[1]))
    hazir.sort(key=lambda x: (x[0], x[1]))
    sayac = {'gerceklesen': 0, 'reddedilen': 0, 'bekleyen': len(bekleyen) - len(hazir)}
    for gun, _, eid, fiyat in hazir:
        e = await db.get(Emir, eid, with_for_update=True, populate_existing=True)
        if e is None or e.status != 'pending':          # bu arada iptal edildiyse
            continue
        neden = await _uygula(db, e, gun, fiyat)
        if neden:
            await db.rollback()                         # yarım kalan değişiklik yok
            e = await db.get(Emir, eid, populate_existing=True)
            e.status, e.reject_reason, e.executed_on, e.closed_at = 'rejected', neden, None, simdi()
            sayac['reddedilen'] += 1
        else:
            sayac['gerceklesen'] += 1
        await _bildir(db, e, gun, neden)
        await db.commit()
    return sayac


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await bekleyenleri_gerceklestir(db)
    finally:
        await motor.dispose()
    print(f"Emirler · gerçekleşen: {s['gerceklesen']} · reddedilen: {s['reddedilen']} · "
          f"fiyat bekleyen: {s['bekleyen']}")


if __name__ == '__main__':
    asyncio.run(_ana())
