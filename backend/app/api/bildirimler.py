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
       'weekly_email': 'özet', 'backtest_done': 'işlem', 'goal': 'hedef'}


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
    # FR-117: None gelirse kayıtlı değer korunur (bu alanı göndermeyen eski ekranlar onu sıfırlamasın)
    haftalik_eposta: bool | None = None
    # v1.10: hedef hatırlatmaları (None: kayıtlı değer korunur)
    hedef: bool | None = None
    # Kriz alarmı, kişisel (fiyat) alarmlar, günlük özet; None: kayıtlı değer korunur
    kriz: bool | None = None
    kisisel_alarm: bool | None = None
    gunluk_ozet: bool | None = None
    # Sessiz saatler açık mı; kapalıyken başlangıç = bitiş saklanır (aralık yok)
    sessiz: bool | None = None


class Cihaz(BaseModel):
    expo_token: str = Field(pattern=r'^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,100}\]$')
    platform: Literal['android', 'ios']


@router.get('', response_model=Liste, summary='Son 50 bildirim ve okunmamış sayısı (FR-101)')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    from app.api.hedefler import hatirlatmalari_uret      # döngüsel içe aktarmayı önlemek için burada
    from app.api.alarmlar import kontrol as alarm_kontrol
    if await hatirlatmalari_uret(db, k) + await alarm_kontrol(db, k.id):
        await db.commit()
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


SUTUN = dict(oneri='rec_change', haftalik_eposta='weekly_email', hedef='goal_reminder', kriz='crisis',
             kisisel_alarm='personal_alarm', gunluk_ozet='daily_summary')
VARSAYILAN_AYAR = dict(rec_change=True, weekly_email=False, goal_reminder=True, crisis=True, personal_alarm=True,
                       daily_summary=True, quiet_start=time(22, 0), quiet_end=time(8, 0))


def _ayar(r: dict) -> Ayarlar:
    return Ayarlar(sessiz_bas=r['quiet_start'], sessiz_bit=r['quiet_end'], sessiz=r['quiet_start'] != r['quiet_end'],
                   **{alan: r[sutun] for alan, sutun in SUTUN.items()})


async def _oku(db: AsyncSession, k: Kullanici) -> dict:
    r = (await db.execute(text('SELECT rec_change, weekly_email, goal_reminder, crisis, personal_alarm, daily_summary, '
                               'quiet_start, quiet_end FROM notification_settings WHERE user_id = :u'), {'u': k.id})).first()
    return dict(r._mapping) if r else dict(VARSAYILAN_AYAR)


@router.get('/ayarlar', response_model=Ayarlar, summary='Bildirim tercihleri (FR-097, FR-113)')
async def ayar_al(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return _ayar(await _oku(db, k))


@router.put('/ayarlar', response_model=Ayarlar, summary='Tercihleri kaydet')
async def ayar_kaydet(a: Ayarlar, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    """Gönderilmeyen (None) tercihler kayıtlı değerinde kalır; oneri ve saatler her zaman yazılır."""
    r = await _oku(db, k)
    for alan, sutun in SUTUN.items():
        v = getattr(a, alan)
        if v is not None:
            r[sutun] = v
    bas, bit = a.sessiz_bas, a.sessiz_bit
    if a.sessiz is False:
        bit = bas                                           # aralık yok: sessiz saat kapalı
    elif a.sessiz is True and bas == bit:
        bas, bit = time(22, 0), time(8, 0)                  # yeniden açılınca varsayılan aralık
    r.update(quiet_start=bas, quiet_end=bit)
    await db.execute(text(
        'INSERT INTO notification_settings (user_id, rec_change, weekly_email, goal_reminder, crisis, personal_alarm, '
        'daily_summary, quiet_start, quiet_end) VALUES (:u, :rec_change, :weekly_email, :goal_reminder, :crisis, '
        ':personal_alarm, :daily_summary, :quiet_start, :quiet_end) ON CONFLICT (user_id) DO UPDATE SET '
        'rec_change = EXCLUDED.rec_change, weekly_email = EXCLUDED.weekly_email, goal_reminder = EXCLUDED.goal_reminder, '
        'crisis = EXCLUDED.crisis, personal_alarm = EXCLUDED.personal_alarm, daily_summary = EXCLUDED.daily_summary, '
        'quiet_start = EXCLUDED.quiet_start, quiet_end = EXCLUDED.quiet_end'), {'u': k.id, **r})
    await db.commit()
    return _ayar(r)


@router.post('/cihaz', status_code=204, summary='Expo push token kaydet (FR-096)')
async def cihaz(c: Cihaz, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text('INSERT INTO push_devices (user_id, expo_token, platform) VALUES (:u, :t, :p) '
                          'ON CONFLICT (expo_token) DO UPDATE SET user_id = EXCLUDED.user_id'),
                     dict(u=k.id, t=c.expo_token, p=c.platform))
    await db.commit()
    return Response(status_code=204)
