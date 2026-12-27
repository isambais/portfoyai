"""Geliştirme aracı: yerel veritabanındaki hesapları listeler (hangi e-posta/telefonla kayıtlı olduğunu unutursan).

Çalıştırma (backend/ klasöründe):  python -m app.kullanicilar
Yalnız kendi bilgisayarındaki geliştirme veritabanı içindir; telefon maskeli gösterilir.
"""
import asyncio

from sqlalchemy import select

from app.core.guvenlik import coz, simdi, telefon_maskele
from app.modeller import Kullanici


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            ks = list(await db.scalars(select(Kullanici).order_by(Kullanici.created_at)))
    finally:
        await motor.dispose()
    if not ks:
        print('Kayıtlı hesap yok.')
    for k in ks:
        kilit = ' · KİLİTLİ' if k.locked_until and k.locked_until > simdi() else ''
        durum = {'active': 'aktif', 'pending': 'e-posta doğrulanmamış'}.get(k.status, k.status)
        print(f'{k.full_name:<24} {coz(k.email_enc):<32} {telefon_maskele(coz(k.phone_enc)):<18} {durum}{kilit}')


if __name__ == '__main__':
    asyncio.run(_ana())
