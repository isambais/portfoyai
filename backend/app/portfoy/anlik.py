"""Bütün sanal portföylerin günlük değerlerini portfolio_snapshots'a yazar.

Çalıştırma (backend/ klasöründe):  python -m app.portfoy.anlik
Fiyat güncellemesi ve emir gerçekleştirme bittikten sonra kendiliğinden çalışır. Tekrar çalıştırmak güvenlidir.
"""
import asyncio

from sqlalchemy import select

from app.modeller import Portfoy
from app.portfoy.deger import anlik_yaz


async def hepsini_yaz(db) -> int:
    portfoyler = list(await db.scalars(select(Portfoy).where(Portfoy.deleted_at.is_(None), Portfoy.kind == 'virtual')))
    for p in portfoyler:
        await anlik_yaz(db, p)
    await db.commit()
    return len(portfoyler)


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            n = await hepsini_yaz(db)
    finally:
        await motor.dispose()
    print(f'Günlük portföy değerleri yazıldı · {n} portföy')


if __name__ == '__main__':
    asyncio.run(_ana())
