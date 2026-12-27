"""Zamanlı bildirimler: kriz alarmı, günlük özet, haftalık e-posta (FR-102, FR-114, FR-117).

Günlük zincirin sonunda, portföy değerleri yazıldıktan SONRA çalışır (python -m app.fiyat.guncelle).
Her biri tekrar güvenlidir: aynı gün / aynı hafta için ikinci kez bildirim üretmez.
- Kriz alarmı: TCMB USD/TRY bir günde %3'ten fazla yükseldiyse (Ana sayfadaki kriz uyarısıyla aynı kural).
- Günlük özet: her portföyün bugünkü değişimi (eklenen para hariç), bekleyen öneri ve emirler.
- Haftalık e-posta: pazartesi; son 7 günün özeti, kullanıcının e-postasına. Varsayılan kapalı (kullanıcı açar).
Tercihler ve sessiz saatler app.bildirim.olustur.kullaniciya'da uygulanır.
"""
import asyncio
from datetime import date, datetime, time, timedelta

from sqlalchemy import text

from app.bildirim.olustur import ayarlar, kullaniciya, tl
from app.emir.hesap import ISTANBUL
from app.makro.depo import seri_degerleri

KRIZ_ESIGI = 0.03
AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


def _yuzde(x: float) -> str:
    return f"{'+' if x >= 0 else '−'}%{abs(x) * 100:.1f}".replace('.', ',')


def _gun_basi(g: date) -> datetime:
    return datetime.combine(g, time(0), ISTANBUL)


async def _kullanicilar(db) -> list:
    """Silinmemiş en az bir portföyü olan kullanıcılar."""
    return (await db.execute(text(
        'SELECT DISTINCT u.id FROM users u JOIN portfolios p ON p.user_id = u.id WHERE p.deleted_at IS NULL'))).scalars().all()


async def kriz(db, bugun: date) -> int:
    usd = await seri_degerleri(db, 'usdtry_tcmb', bugun)
    if len(usd) < 2:
        return 0
    artis = usd[-1][1] / usd[-2][1] - 1
    if artis <= KRIZ_ESIGI:
        return 0
    kriz_gunu = usd[-1][0].astimezone(ISTANBUL).date()
    n = 0
    for u in await _kullanicilar(db):
        var = await db.scalar(text("SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = :u AND kind = 'crisis' "
                                   'AND created_at >= :z)'), {'u': u, 'z': _gun_basi(kriz_gunu)})
        if var:
            continue
        if await kullaniciya(db, u, 'crisis', 'Kriz uyarısı: dolar sert yükseldi',
                             f'USD/TRY son günde {_yuzde(artis)} yükseldi ({usd[-1][1]:.2f} ₺). '
                             'Portföyündeki döviz ve hisse paylarına göz at.'.replace('.', ',', 1), '/piyasa'):
            n += 1
    return n


async def _degisim(db, pid, gun_once: date | None, gun: date) -> tuple[float, float, float] | None:
    """(bugünkü değer, değişim TL, değişim oranı) — eklenen para hariç; iki anlık yoksa None."""
    r = (await db.execute(text(
        'SELECT day, value_try FROM portfolio_snapshots WHERE portfolio_id = :p AND day <= :g ORDER BY day DESC LIMIT 2'),
        {'p': pid, 'g': gun})).all()
    if len(r) < 2 or (gun_once and r[1][0] > gun_once):
        return None
    (g1, v1), (g0, v0) = r[0], r[1]
    akis = float(await db.scalar(text(
        "SELECT coalesce(sum(amount), 0) FROM cash_movements WHERE portfolio_id = :p AND kind <> 'initial' "
        "AND (created_at AT TIME ZONE 'Europe/Istanbul')::date > :a AND (created_at AT TIME ZONE 'Europe/Istanbul')::date <= :b"),
        {'p': pid, 'a': g0, 'b': g1}))
    fark = float(v1) - akis - float(v0)
    return float(v1), fark, fark / float(v0) if float(v0) > 0 else 0.0


async def gunluk_ozet(db, bugun: date) -> int:
    son = await db.scalar(text('SELECT max(day) FROM portfolio_snapshots'))
    if son is None:
        return 0
    baslik = f'Günün özeti · {son.day} {AYLAR[son.month - 1]}'          # aynı kapanış günü için tek özet
    n = 0
    for u in await _kullanicilar(db):
        var = await db.scalar(text("SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = :u AND kind = 'daily_summary' "
                                   'AND title = :t)'), {'u': u, 't': baslik})
        if var:
            continue
        satirlar = []
        for pid, ad in (await db.execute(text('SELECT id, name FROM portfolios WHERE user_id = :u AND deleted_at IS NULL '
                                              'ORDER BY created_at'), {'u': u})).all():
            d = await _degisim(db, pid, None, son)
            if d:
                satirlar.append(f'{ad}: {_yuzde(d[2])} ({"+" if d[1] >= 0 else "−"}{tl(abs(d[1]))}) · {tl(d[0])}')
        if not satirlar:
            continue
        bekleyen_oneri = await db.scalar(text(
            "SELECT count(*) FROM recommendations r JOIN portfolios p ON p.id = r.portfolio_id WHERE p.user_id = :u "
            "AND r.status = 'pending' AND NOT r.is_stale"), {'u': u})
        bekleyen_emir = await db.scalar(text(
            "SELECT count(*) FROM orders o JOIN portfolios p ON p.id = o.portfolio_id WHERE p.user_id = :u "
            "AND o.status = 'pending'"), {'u': u})
        ek = []
        if bekleyen_oneri:
            ek.append(f'{bekleyen_oneri} öneri kararını bekliyor')
        if bekleyen_emir:
            ek.append(f'{bekleyen_emir} emir yarın kapanışta')
        metin = '\n'.join(satirlar) + (('\n' + ' · '.join(ek) + '.') if ek else '')
        if await kullaniciya(db, u, 'daily_summary', baslik, metin, '/ai' if bekleyen_oneri else '/portfoy'):
            n += 1
    return n


async def haftalik_eposta(db, bugun: date, gonder=None) -> dict:
    """Pazartesi: son 7 günün özeti e-postayla. Yalnız tercihi açık olanlara (varsayılan kapalı)."""
    from app.core.bildirim import eposta_gonder
    from app.core.guvenlik import coz
    gonder = gonder or eposta_gonder
    sayac = {'gonderilen': 0, 'hata': 0}
    if bugun.weekday() != 0:
        return sayac
    son = await db.scalar(text('SELECT max(day) FROM portfolio_snapshots'))
    hafta_basi = bugun - timedelta(days=7)
    for u in await _kullanicilar(db):
        if not (await ayarlar(db, u)).get('weekly_email'):
            continue
        var = await db.scalar(text("SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = :u AND kind = 'weekly_email' "
                                   "AND created_at >= now() - interval '6 days')"), {'u': u})   # haftada bir
        if var:
            continue
        ad, eposta = (await db.execute(text('SELECT full_name, email_enc FROM users WHERE id = :u'), {'u': u})).one()
        satirlar = []
        for pid, pad in (await db.execute(text('SELECT id, name FROM portfolios WHERE user_id = :u AND deleted_at IS NULL '
                                               'ORDER BY created_at'), {'u': u})).all():
            r = (await db.execute(text(
                'SELECT day, value_try FROM portfolio_snapshots WHERE portfolio_id = :p AND day >= :a ORDER BY day'),
                {'p': pid, 'a': hafta_basi})).all()
            if len(r) < 2:
                continue
            akis = float(await db.scalar(text(
                "SELECT coalesce(sum(amount), 0) FROM cash_movements WHERE portfolio_id = :p AND kind <> 'initial' "
                "AND (created_at AT TIME ZONE 'Europe/Istanbul')::date > :a"), {'p': pid, 'a': r[0][0]}))
            fark = float(r[-1][1]) - akis - float(r[0][1])
            islem = await db.scalar(text('SELECT count(*) FROM rebalances WHERE portfolio_id = :p AND executed_on >= :a'),
                                    {'p': pid, 'a': hafta_basi})
            satirlar.append(f'• {pad}: {tl(r[-1][1])} · bu hafta {_yuzde(fark / float(r[0][1]) if float(r[0][1]) else 0)} '
                            f'({"+" if fark >= 0 else "−"}{tl(abs(fark))}) · {islem} işlem')
        if not satirlar:
            continue
        metin = (f'Merhaba {ad.split()[0] if ad else ""},\n\nPortföylerinin son 7 günü ({son:%d.%m.%Y} kapanışına göre):\n\n'
                 + '\n'.join(satirlar)
                 + '\n\nAyrıntılar için PortföyAI uygulamasını aç. Bu e-postayı Bildirimler > Haftalık e-posta ayarından kapatabilirsin.'
                 '\n\nSanal paradır; yatırım tavsiyesi değildir.')
        if gonder(coz(eposta), 'PortföyAI · Haftalık özetin', metin):
            await kullaniciya(db, u, 'weekly_email', 'Haftalık özetin e-postana gönderildi', satirlar[0].lstrip('• '), '/portfoy')
            sayac['gonderilen'] += 1
        else:
            sayac['hata'] += 1
    return sayac


async def hepsi(db, bugun: date | None = None) -> dict:
    bugun = bugun or datetime.now(ISTANBUL).date()
    s = {'kriz': await kriz(db, bugun), 'gunluk': await gunluk_ozet(db, bugun)}
    s['haftalik'] = await haftalik_eposta(db, bugun)
    await db.commit()
    return s


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await hepsi(db)
    finally:
        await motor.dispose()
    print(f"Zamanlı bildirimler · kriz: {s['kriz']} · günlük özet: {s['gunluk']} · "
          f"haftalık e-posta: {s['haftalik']['gonderilen']} (hata {s['haftalik']['hata']})", flush=True)


if __name__ == '__main__':
    asyncio.run(_ana())
