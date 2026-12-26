"""Kendiliğinden verilen emirler: düzenli yatırım, şartlı emirler (limit, zarar durdur, kâr al), temettü (v1.15).

Günlük zincirde bekleyen emirler gerçekleştikten SONRA çalışır (python -m app.fiyat.guncelle). Bugünün kapanış
fiyatına bakar; verdiği emirler her zamanki gibi bir sonraki iş günü kapanışında gerçekleşir (FR-035).
Tekrar çalıştırmak güvenlidir: düzenli talimatın bir sonraki günü ileri alınır, şartlı emir bir kez tetiklenir,
aynı temettü bir kez eklenir.
"""
import asyncio
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import text

from app.bildirim.olustur import ekle, tl
from app.emir import hesap
from app.modeller import Emir, Portfoy

SIFIR = Decimal('0')
KOSUL = {'limit_buy': 'le', 'stop_loss': 'le', 'limit_sell': 'ge', 'take_profit': 'ge'}
AD = {'limit_buy': 'Şartlı alış', 'limit_sell': 'Şartlı satış', 'stop_loss': 'Zarar durdur', 'take_profit': 'Kâr al'}


def sonraki_gun(siklik: str, gun: int, sonra: date) -> date:
    """`sonra`dan SONRAKİ ilk talimat günü. Haftalık: gun 1–5 (Pzt–Cum). Aylık: ayın gun. günü (1–28)."""
    if siklik == 'weekly':
        d = sonra + timedelta(days=1)
        while d.weekday() != gun - 1:
            d += timedelta(days=1)
        return d
    y, m = sonra.year, sonra.month
    if sonra.day >= gun:
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return date(y, m, gun)


async def emir_ver(db, p: Portfoy, asset_id: int, yon: str, bugun: date, tutar: Decimal | None = None,
                   miktar: Decimal | None = None) -> tuple[Emir | None, str]:
    """Kullanıcı yerine emir verir (aynı kurallar: bekleyen emirler düşülmüş nakit/miktar). (emir, hata)."""
    fiyat = (await hesap.son_fiyatlar(db, [asset_id])).get(asset_id)
    if fiyat is None:
        return None, 'Fiyat yok'
    nakit, eldeki = await hesap.kullanilabilir(db, p.id, p.cash)
    if yon == 'al':
        if tutar is None or tutar < hesap.EN_AZ_TUTAR:
            return None, 'Tutar en az 10 TL olmalı'
        if tutar > nakit:
            return None, f'Yetersiz nakit (kullanılabilir {tl(max(nakit, SIFIR))})'
        e = Emir(portfolio_id=p.id, asset_id=asset_id, side='buy', amount_try=tutar, quantity=None, order_date=bugun)
    else:
        var = eldeki.get(asset_id, SIFIR)
        miktar = min(miktar, var) if miktar is not None else var
        if miktar <= 0:
            return None, 'Satılacak miktar yok'
        e = Emir(portfolio_id=p.id, asset_id=asset_id, side='sell', amount_try=None, quantity=miktar, order_date=bugun)
    db.add(e)
    await db.flush()
    return e, ''


async def _sembol(db, asset_id: int) -> str:
    return await db.scalar(text('SELECT symbol FROM assets WHERE id = :a'), {'a': asset_id})


async def duzenli(db, bugun: date) -> dict:
    sayac = {'verilen': 0, 'atlanan': 0}
    rows = (await db.execute(text(
        'SELECT r.id, r.portfolio_id, r.asset_id, r.amount_try, r.frequency, r.day FROM recurring_orders r '
        'JOIN portfolios p ON p.id = r.portfolio_id WHERE r.active AND r.next_date <= :g AND p.deleted_at IS NULL '
        'ORDER BY r.next_date FOR UPDATE OF r'), {'g': bugun})).all()
    for r in rows:
        p = await db.get(Portfoy, r.portfolio_id, with_for_update=True)
        s = await _sembol(db, r.asset_id)
        e, hata = await emir_ver(db, p, r.asset_id, 'al', bugun, tutar=r.amount_try)
        sonuc = 'Emir verildi' if e else hata
        await db.execute(text('UPDATE recurring_orders SET next_date = :n, last_run = :g, last_result = :s WHERE id = :i'),
                         {'n': sonraki_gun(r.frequency, r.day, bugun), 'g': bugun, 's': sonuc[:120], 'i': r.id})
        if e:
            sayac['verilen'] += 1
            await ekle(db, p.id, 'system', f'Düzenli yatırım: {s} alış emri verildi',
                       f'{tl(r.amount_try)} · bir sonraki iş günü kapanışında gerçekleşir.', '/islemler')
        else:
            sayac['atlanan'] += 1
            await ekle(db, p.id, 'system', f'Düzenli yatırım yapılamadı: {s}', f'{hata}. Bir sonraki tarihte yeniden denenir.',
                       '/talimat')
    return sayac


async def sartli(db, bugun: date) -> dict:
    sayac = {'tetiklenen': 0, 'basarisiz': 0}
    rows = (await db.execute(text(
        "SELECT c.id, c.portfolio_id, c.asset_id, c.kind, c.trigger_price, c.amount_try, c.quantity, c.created_at "
        "FROM conditional_orders c JOIN portfolios p ON p.id = c.portfolio_id "
        "WHERE c.status = 'active' AND p.deleted_at IS NULL FOR UPDATE OF c"))).all()
    fiyat = await hesap.son_fiyatlar(db, list({r.asset_id for r in rows}), bugun)
    for r in rows:
        f = fiyat.get(r.asset_id)
        if f is None or f[0] < r.created_at.astimezone(hesap.ISTANBUL).date():   # yalnız kurulduktan sonraki kapanışlar
            continue
        kapanis = f[1]
        if not (kapanis <= r.trigger_price if KOSUL[r.kind] == 'le' else kapanis >= r.trigger_price):
            continue
        p = await db.get(Portfoy, r.portfolio_id, with_for_update=True)
        s = await _sembol(db, r.asset_id)
        yon = 'al' if r.kind == 'limit_buy' else 'sat'
        e, hata = await emir_ver(db, p, r.asset_id, yon, bugun, tutar=r.amount_try, miktar=r.quantity)
        await db.execute(text('UPDATE conditional_orders SET status = :st, order_id = :o, triggered_on = :g, note = :n WHERE id = :i'),
                         {'st': 'triggered' if e else 'failed', 'o': e.id if e else None, 'g': bugun, 'n': hata or None, 'i': r.id})
        baslik = f'{AD[r.kind]} tetiklendi: {s}'
        if e:
            sayac['tetiklenen'] += 1
            await ekle(db, p.id, 'system', baslik,
                       f'Kapanış {tl(kapanis)} (eşik {tl(r.trigger_price)}). {"Alış" if yon == "al" else "Satış"} emri verildi; '
                       'bir sonraki iş günü kapanışında gerçekleşir.', '/islemler')
        else:
            sayac['basarisiz'] += 1
            await ekle(db, p.id, 'system', baslik, f'Kapanış {tl(kapanis)} eşiğe geldi ama emir verilemedi: {hata}.', '/emir-kurali')
    return sayac


async def temettu(db, bugun: date) -> dict:
    sayac = {'eklenen': 0, 'yeniden': 0}
    portfoyler = (await db.execute(text(
        "SELECT id, dividend_mode, dividend_since, created_at FROM portfolios WHERE deleted_at IS NULL AND kind = 'virtual' "
        "AND dividend_mode <> 'off' FOR UPDATE"))).all()
    for pr in portfoyler:
        bas = max(pr.dividend_since or bugun, pr.created_at.astimezone(hesap.ISTANBUL).date())
        temettuler = (await db.execute(text(
            'SELECT d.asset_id, a.symbol, a.tradable, d.ex_date, d.amount_try FROM dividends d JOIN assets a ON a.id = d.asset_id '
            'WHERE d.ex_date >= :b AND d.ex_date <= :g AND d.asset_id IN '
            '(SELECT t.asset_id FROM trades t JOIN rebalances r ON r.id = t.rebalance_id WHERE r.portfolio_id = :p '
            'UNION SELECT asset_id FROM gifts WHERE to_portfolio_id = :p) '
            'AND NOT EXISTS (SELECT 1 FROM dividend_payments x WHERE x.portfolio_id = :p AND x.asset_id = d.asset_id '
            'AND x.ex_date = d.ex_date) ORDER BY d.ex_date'), {'b': bas, 'g': bugun, 'p': pr.id})).all()
        for t in temettuler:
            adet = Decimal(await db.scalar(text(
                "SELECT coalesce(sum(CASE WHEN t.side = 'buy' THEN t.quantity ELSE -t.quantity END), 0) FROM trades t "
                'JOIN rebalances r ON r.id = t.rebalance_id WHERE r.portfolio_id = :p AND t.asset_id = :a AND r.executed_on < :e'),
                {'p': pr.id, 'a': t.asset_id, 'e': t.ex_date}))
            adet += Decimal(await db.scalar(text(
                'SELECT coalesce(sum(CASE WHEN to_portfolio_id = :p THEN quantity ELSE -quantity END), 0) FROM gifts '
                "WHERE asset_id = :a AND (to_portfolio_id = :p OR from_portfolio_id = :p) "
                "AND (created_at AT TIME ZONE 'Europe/Istanbul')::date < :e"), {'p': pr.id, 'a': t.asset_id, 'e': t.ex_date}))
            tutar = (adet * Decimal(t.amount_try)).quantize(hesap.KURUS)
            if adet <= 0 or tutar <= 0:
                continue
            p = await db.get(Portfoy, pr.id, with_for_update=True)
            p.cash += tutar
            await db.flush()
            e = None
            if pr.dividend_mode == 'reinvest' and t.tradable and tutar >= hesap.EN_AZ_TUTAR:
                e, _ = await emir_ver(db, p, t.asset_id, 'al', bugun, tutar=tutar)
            await db.execute(text(
                'INSERT INTO dividend_payments (portfolio_id, asset_id, ex_date, quantity, amount_try, order_id) '
                'VALUES (:p, :a, :e, :q, :t, :o)'),
                {'p': pr.id, 'a': t.asset_id, 'e': t.ex_date, 'q': adet, 't': tutar, 'o': e.id if e else None})
            sayac['eklenen'] += 1
            sayac['yeniden'] += 1 if e else 0
            await ekle(db, pr.id, 'system', f'{t.symbol} temettüsü: {tl(tutar)}',
                       f'{adet.normalize():f} adet × {tl(t.amount_try)} nakde eklendi'
                       + ('; aynı hisseye alış emri verildi.' if e else '.'), '/temettu')
    return sayac


async def hepsi(db, bugun: date | None = None) -> dict:
    bugun = bugun or hesap.bugun()
    s = {'duzenli': await duzenli(db, bugun), 'sartli': await sartli(db, bugun), 'temettu': await temettu(db, bugun)}
    await db.commit()
    return s


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await hepsi(db)
    finally:
        await motor.dispose()
    print(f"Talimatlar · düzenli: {s['duzenli']['verilen']} emir ({s['duzenli']['atlanan']} atlandı) · "
          f"şartlı: {s['sartli']['tetiklenen']} tetiklendi ({s['sartli']['basarisiz']} başarısız) · "
          f"temettü: {s['temettu']['eklenen']} eklendi ({s['temettu']['yeniden']} yeniden yatırıldı)", flush=True)


if __name__ == '__main__':
    asyncio.run(_ana())
