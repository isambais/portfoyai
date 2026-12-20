"""Bildirim merkezi ve tercihler (UC-37 · FR-096, FR-097, FR-101, FR-113)."""
import uuid
from datetime import datetime, time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.guvenlik import simdi
from app.core.veritabani import oturum_al
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/bildirimler', tags=['bildirim'])
TUR = {'rec_change': 'öneri', 'system': 'işlem', 'crisis': 'kriz', 'alarm': 'alarm', 'daily_summary': 'özet',
       'weekly_email': 'özet', 'backtest_done': 'işlem'}


class Bildirim(BaseModel):
    id: uuid.UUID
    tur: str
    baslik: str
    metin: str
    link: str | None
    zaman: datetime
    okundu: bool


class Liste(BaseModel):
    okunmamis: int
    bildirimler: list[Bildirim]


class Ayarlar(BaseModel):
    oneri: bool = True
    sessiz_bas: time = time(22, 0)
    sessiz_bit: time = time(8, 0)


class Cihaz(BaseModel):
    expo_token: str = Field(pattern=r'^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,100}\]$')
    platform: Literal['android', 'ios']


@router.get('', response_model=Liste, summary='Son 50 bildirim ve okunmamış sayısı (FR-101)')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    rows = (await db.execute(text(
        'SELECT id, kind, title, body, deep_link, created_at, read_at FROM notifications WHERE user_id = :u '
        'ORDER BY created_at DESC LIMIT 50'), {'u': k.id})).all()
    okunmamis = await db.scalar(text('SELECT count(*) FROM notifications WHERE user_id = :u AND read_at IS NULL'), {'u': k.id})
    return Liste(okunmamis=okunmamis, bildirimler=[
        Bildirim(id=r.id, tur=TUR.get(r.kind, r.kind), baslik=r.title, metin=r.body, link=r.deep_link, zaman=r.created_at,
                 okundu=r.read_at is not None) for r in rows])


@router.post('/okundu', status_code=204, summary='Hepsini okundu işaretle')
async def hepsi_okundu(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text('UPDATE notifications SET read_at = :t WHERE user_id = :u AND read_at IS NULL'), {'t': simdi(), 'u': k.id})
    await db.commit()
    return Response(status_code=204)


@router.post('/{bildirim_id}/okundu', status_code=204, summary='Okundu işaretle')
async def okundu(bildirim_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    n = (await db.execute(text('UPDATE notifications SET read_at = coalesce(read_at, :t) WHERE id = :i AND user_id = :u'),
                          {'t': simdi(), 'i': bildirim_id, 'u': k.id})).rowcount
    if not n:
        raise HTTPException(404, 'Bildirim bulunamadı')
    await db.commit()
    return Response(status_code=204)


@router.get('/ayarlar', response_model=Ayarlar, summary='Bildirim tercihleri (FR-097, FR-113)')
async def ayar_al(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    r = (await db.execute(text('SELECT rec_change, quiet_start, quiet_end FROM notification_settings WHERE user_id = :u'),
                          {'u': k.id})).first()
    return Ayarlar(oneri=r.rec_change, sessiz_bas=r.quiet_start, sessiz_bit=r.quiet_end) if r else Ayarlar()


@router.put('/ayarlar', response_model=Ayarlar, summary='Tercihleri kaydet')
async def ayar_kaydet(a: Ayarlar, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text(
        'INSERT INTO notification_settings (user_id, rec_change, quiet_start, quiet_end) VALUES (:u, :o, :b, :s) '
        'ON CONFLICT (user_id) DO UPDATE SET rec_change = EXCLUDED.rec_change, quiet_start = EXCLUDED.quiet_start, '
        'quiet_end = EXCLUDED.quiet_end'), dict(u=k.id, o=a.oneri, b=a.sessiz_bas, s=a.sessiz_bit))
    await db.commit()
    return a


@router.post('/cihaz', status_code=204, summary='Expo push token kaydet (FR-096)')
async def cihaz(c: Cihaz, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text('INSERT INTO push_devices (user_id, expo_token, platform) VALUES (:u, :t, :p) '
                          'ON CONFLICT (expo_token) DO UPDATE SET user_id = EXCLUDED.user_id'),
                     dict(u=k.id, t=c.expo_token, p=c.platform))
    await db.commit()
    return Response(status_code=204)
