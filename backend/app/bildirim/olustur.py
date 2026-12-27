"""Bildirim oluşturma: tercihleri ve sessiz saatleri uygular (FR-097, FR-113). Çağıran commit eder.

Tür → tercih: 'rec_change' (öneri), 'crisis' (kriz), 'daily_summary' (günlük özet) kapatılabilir;
'system' (emir, otomatik para) her zaman gelir. Kişisel fiyat alarmları app.api.alarmlar'da personal_alarm'a bakar.
Sessiz saatlerdeyse gönderim (push) sessiz saat sonuna ertelenir; bildirim merkezinde hemen görünür.
"""
from datetime import datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import text

from app.core.guvenlik import simdi
from app.emir.hesap import ISTANBUL

VARSAYILAN = dict(rec_change=True, crisis=True, daily_summary=True, weekly_email=False, goal_reminder=True,
                  quiet_start=time(22, 0), quiet_end=time(8, 0))
TERCIH = {'rec_change': 'rec_change', 'crisis': 'crisis', 'daily_summary': 'daily_summary',   # tür → kapatılabilir tercih
          'weekly_email': 'weekly_email', 'goal': 'goal_reminder'}


def sessiz_sonrasi(an: datetime, bas: time, bit: time) -> datetime:
    """`an` sessiz aralıktaysa (gece yarısını aşabilir) aralığın bittiği an, değilse `an`."""
    yerel = an.astimezone(ISTANBUL)
    t = yerel.time()
    sessiz = (bas <= t or t < bit) if bas > bit else (bas <= t < bit)
    if not sessiz or bas == bit:
        return an
    gun = yerel.date() + (timedelta(days=1) if bas > bit and t >= bas else timedelta(0))
    return datetime.combine(gun, bit, ISTANBUL)


async def ayarlar(db, kullanici) -> dict:
    r = (await db.execute(text('SELECT rec_change, crisis, daily_summary, weekly_email, goal_reminder, quiet_start, quiet_end '
                               'FROM notification_settings '
                               'WHERE user_id = :u'),
                          {'u': kullanici})).first()
    return dict(r._mapping) if r else dict(VARSAYILAN)


async def ekle(db, portfoy_id, tur: str, baslik: str, metin: str, link: str | None = None) -> bool:
    """Portföyün sahibine bildirim ekler. Tercih kapalıysa False."""
    kullanici = await db.scalar(text('SELECT user_id FROM portfolios WHERE id = :p'), {'p': portfoy_id})
    if kullanici is None:
        return False
    a = await ayarlar(db, kullanici)
    if not a.get(TERCIH.get(tur, ''), True):
        return False
    await db.execute(text(
        'INSERT INTO notifications (user_id, kind, title, body, deep_link, send_after) VALUES (:u, :k, :t, :b, :l, :s)'),
        dict(u=kullanici, k=tur, t=baslik[:120], b=metin[:500], l=link,
             s=sessiz_sonrasi(simdi(), a['quiet_start'], a['quiet_end'])))
    return True


async def kullaniciya(db, kullanici, tur: str, baslik: str, metin: str, link: str | None = None) -> bool:
    """Portföye bağlı olmayan bildirim (kriz, günlük özet, haftalık e-posta, hedef): tercih ve sessiz saat uygulanır."""
    a = await ayarlar(db, kullanici)
    if not a.get(TERCIH.get(tur, ''), True):
        return False
    await db.execute(text(
        'INSERT INTO notifications (user_id, kind, title, body, deep_link, send_after) VALUES (:u, :k, :t, :b, :l, :s)'),
        dict(u=kullanici, k=tur, t=baslik[:120], b=metin[:500], l=link,
             s=sessiz_sonrasi(simdi(), a['quiet_start'], a['quiet_end'])))
    return True


def tl(x) -> str:
    """Decimal/float → '₺50.000,00'"""
    s = f'{Decimal(x):,.2f}'
    return '₺' + s.replace(',', 'X').replace('.', ',').replace('X', '.')
