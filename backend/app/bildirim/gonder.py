"""Sırası gelen bildirimleri Expo push ile gönderir (FR-096). Kayıtlı cihaz yoksa yalnız uygulama içinde kalır.

Çalıştırma (backend/ klasöründe):  python -m app.bildirim.gonder   (günlük güncellemenin son adımı)
Expo Go (SDK 53+) Android'de uzak push desteklemez; push yalnız geliştirme derlemesinde (dev build) gelir.
"""
import asyncio

import httpx
from sqlalchemy import text

from app.core.guvenlik import simdi

EXPO = 'https://exp.host/--/api/v2/push/send'


async def gonder(db, istemci: httpx.AsyncClient | None = None) -> dict:
    sira = (await db.execute(text(
        'SELECT n.id, n.user_id, n.title, n.body, n.deep_link FROM notifications n '
        'WHERE n.sent_at IS NULL AND n.send_after <= now() ORDER BY n.send_after LIMIT 500'))).all()
    sayac = {'push': 0, 'yalniz_uygulama': 0, 'hata': 0}
    for nid, uid, baslik, metin, link in sira:
        tokenlar = (await db.execute(text('SELECT expo_token FROM push_devices WHERE user_id = :u'), {'u': uid})).scalars().all()
        if tokenlar and istemci is not None:
            try:
                r = await istemci.post(EXPO, json=[dict(to=t, title=baslik, body=metin, data={'link': link}) for t in tokenlar],
                                       timeout=10)
                r.raise_for_status()
                sayac['push'] += 1
            except httpx.HTTPError:
                sayac['hata'] += 1
                continue                                       # sonraki koşuda yeniden denenir
        else:
            sayac['yalniz_uygulama'] += 1
        await db.execute(text('UPDATE notifications SET sent_at = :t WHERE id = :i'), {'t': simdi(), 'i': nid})
    await db.execute(text("DELETE FROM notifications WHERE created_at < now() - interval '90 days'"))   # 90 gün saklama
    await db.commit()
    return sayac


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db, httpx.AsyncClient() as c:
            s = await gonder(db, c)
    finally:
        await motor.dispose()
    print(f"Bildirimler · push: {s['push']} · yalnız uygulama içi: {s['yalniz_uygulama']} · hata: {s['hata']}")


if __name__ == '__main__':
    asyncio.run(_ana())
