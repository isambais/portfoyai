"""Alarmlarım (UC-38 · FR-098 – 100): fiyat alarmları.

Kullanıcı bir varlık seçer, grafikte çizgiyi sürükleyerek bir fiyat belirler. Fiyat şu ankinin üstündeyse
"üstüne çıkarsa", altındaysa "altına inerse" alarmı kurulur (alarms.kind = 'price_level').

Kontrol: günlük zincirde fiyatlar geldikten sonra (app.fiyat.guncelle) ve kullanıcı alarmlarını ya da
bildirimlerini açtığında yapılır. Eşik geçildiyse bildirim merkezine 'alarm' bildirimi yazılır, alarm bir kez
çalar ve kendiliğinden kapanır (yeniden açılabilir). Bildirim ayarlarında kişisel alarmlar kapalıysa bildirim
yazılmaz ama alarm yine kapanır; sessiz saatlerde telefon bildirimi saat bitince gider.
Kullanıcı başına en fazla 10 aktif alarm (veritabanı tetikleyicisi de denetler).
"""
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.bildirim.olustur import sessiz_sonrasi
from app.core.guvenlik import simdi
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/alarmlar', tags=['alarm'])
EN_FAZLA_AKTIF = 10
EN_FAZLA_NOKTA = 120
DONEM = {'1a': 31, '3a': 92, '1y': 366, '5y': 1830, 'tum': None}
TUR_SIRASI = {'gold': 0, 'fx': 1, 'index': 2, 'stock': 3, 'crypto': 4, 'silver': 5, 'commodity': 6, 'fund': 7}
Yon = Literal['ustune', 'altina']


class AlarmVarligi(BaseModel):
    sembol: str
    ad: str
    tur: str
    fiyat: Decimal
    degisim: Decimal | None          # son iki kapanışa göre % değişim


class GrafikNoktasi(BaseModel):
    t: date
    f: Decimal


class Grafik(BaseModel):
    sembol: str
    ad: str
    fiyat: Decimal
    tarih: date
    noktalar: list[GrafikNoktasi]


class Alarm(BaseModel):
    id: uuid.UUID
    sembol: str
    ad: str
    yon: Yon
    esik: Decimal
    fiyat: Decimal | None            # şu anki fiyat
    aktif: bool
    son_calma: datetime | None
    olusturma: datetime


class AlarmIstegi(BaseModel):
    sembol: str = Field(min_length=1, max_length=20)
    esik: Decimal = Field(gt=0, lt=Decimal('1e12'))


class AlarmDegisikligi(BaseModel):
    aktif: bool | None = None
    esik: Decimal | None = Field(default=None, gt=0, lt=Decimal('1e12'))


def _tl(d: Decimal) -> str:
    """Türkçe para yazımı: 3.250,50 (1.000 ve üstünde kuruşsuz)."""
    s = f'{d:,.0f}' if d >= 1000 else f'{d:,.2f}'
    return s.replace(',', '#').replace('.', ',').replace('#', '.')


async def _varlik(db: AsyncSession, sembol: str):
    v = (await db.execute(text('SELECT id, symbol, name FROM assets WHERE symbol = :s'), {'s': sembol})).first()
    if not v:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Varlık bulunamadı.')
    return v


async def _fiyat(db: AsyncSession, asset_id: int) -> Decimal:
    f = (await hesap.son_fiyatlar(db, [asset_id])).get(asset_id)
    if not f:
        raise HTTPException(status.HTTP_409_CONFLICT, 'Bu varlığın fiyatı henüz yok.')
    return f[1]


def _yon(esik: Decimal, fiyat: Decimal) -> str:
    if esik == fiyat:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, 'Şu anki fiyattan farklı bir fiyat seç.')
    return 'above' if esik > fiyat else 'below'


async def _aktif_sayisi(db: AsyncSession, k: Kullanici, haric: uuid.UUID | None = None) -> int:
    return await db.scalar(text('SELECT count(*) FROM alarms WHERE user_id = :u AND is_active AND id <> :h'),
                           {'u': k.id, 'h': haric or uuid.UUID(int=0)})


def _limit(sayi: int) -> None:
    if sayi >= EN_FAZLA_AKTIF:
        raise HTTPException(status.HTTP_409_CONFLICT, f'En fazla {EN_FAZLA_AKTIF} aktif alarm kurabilirsin.')


async def kontrol(db: AsyncSession, kullanici_id: uuid.UUID | None = None) -> int:
    """Eşiği geçen aktif fiyat alarmlarını çaldırır (bildirim yazar, alarmı kapatır). Çalan sayısını döner.
    kullanici_id verilmezse herkesinkini kontrol eder. Çağıran commit eder."""
    rows = (await db.execute(text(
        "SELECT a.id, a.user_id, a.asset_id, a.direction, a.threshold, s.name, s.symbol, "
        "COALESCE(ns.personal_alarm, true) AS bildir, ns.quiet_start, ns.quiet_end FROM alarms a "
        "JOIN assets s ON s.id = a.asset_id "
        "LEFT JOIN notification_settings ns ON ns.user_id = a.user_id "
        "WHERE a.is_active AND a.kind = 'price_level' AND (CAST(:u AS uuid) IS NULL OR a.user_id = :u)"),
        {'u': kullanici_id})).all()
    if not rows:
        return 0
    fiyatlar = await hesap.son_fiyatlar(db, list({r.asset_id for r in rows}))
    calan = 0
    for r in rows:
        f = fiyatlar.get(r.asset_id)
        if not f:
            continue
        fiyat, esik = f[1], Decimal(r.threshold)
        if not ((r.direction == 'above' and fiyat >= esik) or (r.direction == 'below' and fiyat <= esik)):
            continue
        if r.bildir:
            baslik = f"{r.name} {_tl(esik)} TL {'üstüne çıktı' if r.direction == 'above' else 'altına indi'}"
            await db.execute(text(
                "INSERT INTO notifications (user_id, kind, title, body, deep_link, alarm_id, send_after) "
                "VALUES (:u, 'alarm', :t, :b, '/alarmlar', :a, :s)"),
                {'u': r.user_id, 't': baslik, 'b': f'Şu an {_tl(fiyat)} TL.', 'a': r.id,
                 's': sessiz_sonrasi(simdi(), r.quiet_start or time(22, 0), r.quiet_end or time(8, 0))})
        await db.execute(text('UPDATE alarms SET is_active = false, last_triggered_at = now() WHERE id = :a'), {'a': r.id})
        calan += 1
    return calan


async def _liste(db: AsyncSession, k: Kullanici) -> list[Alarm]:
    rows = (await db.execute(text(
        "SELECT a.id, a.asset_id, s.symbol, s.name, a.direction, a.threshold, a.is_active, a.last_triggered_at, a.created_at "
        "FROM alarms a JOIN assets s ON s.id = a.asset_id WHERE a.user_id = :u AND a.kind = 'price_level' "
        'ORDER BY a.is_active DESC, COALESCE(a.last_triggered_at, a.created_at) DESC'), {'u': k.id})).all()
    fiyatlar = await hesap.son_fiyatlar(db, list({r.asset_id for r in rows}))
    return [Alarm(id=r.id, sembol=r.symbol, ad=r.name, yon='ustune' if r.direction == 'above' else 'altina',
                  esik=r.threshold, fiyat=fiyatlar[r.asset_id][1] if r.asset_id in fiyatlar else None,
                  aktif=r.is_active, son_calma=r.last_triggered_at, olusturma=r.created_at) for r in rows]


async def _sahip(db: AsyncSession, k: Kullanici, aid: uuid.UUID):
    r = (await db.execute(text('SELECT id, asset_id, is_active, threshold FROM alarms WHERE id = :a AND user_id = :u'),
                          {'a': aid, 'u': k.id})).first()
    if not r:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Alarm bulunamadı.')
    return r


@router.get('/varliklar', response_model=list[AlarmVarligi], summary='Alarm kurulabilecek varlıklar ve son fiyatları')
async def varliklar(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    rows = (await db.execute(text(
        'SELECT s.symbol, s.name, s.asset_type, p.close_try AS son, '
        '(SELECT close_try FROM prices_daily q WHERE q.asset_id = s.id AND q.is_current AND q.trade_date < p.trade_date '
        ' ORDER BY q.trade_date DESC LIMIT 1) AS once '
        'FROM assets s JOIN LATERAL (SELECT trade_date, close_try FROM prices_daily WHERE asset_id = s.id AND is_current '
        "ORDER BY trade_date DESC LIMIT 1) p ON true WHERE s.asset_type <> 'deposit'"))).all()
    sonuc = [AlarmVarligi(sembol=r.symbol, ad=r.name, tur=r.asset_type, fiyat=r.son,
                          degisim=round((r.son / r.once - 1) * 100, 2) if r.once else None) for r in rows]
    return sorted(sonuc, key=lambda v: (TUR_SIRASI.get(v.tur, 9), v.ad))


@router.get('/grafik/{sembol}', response_model=Grafik, summary='Alarm kurarken gösterilen fiyat grafiği')
async def grafik(sembol: str, donem: Literal['1a', '3a', '1y', '5y', 'tum'] = '3a',
                 k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    v = await _varlik(db, sembol)
    son = await db.scalar(text('SELECT max(trade_date) FROM prices_daily WHERE asset_id = :a AND is_current'), {'a': v.id})
    if not son:
        raise HTTPException(status.HTTP_409_CONFLICT, 'Bu varlığın fiyatı henüz yok.')
    gun = DONEM[donem]
    rows = (await db.execute(text(
        'SELECT trade_date, close_try FROM prices_daily WHERE asset_id = :a AND is_current '
        'AND (CAST(:b AS date) IS NULL OR trade_date >= :b) ORDER BY trade_date'),
        {'a': v.id, 'b': son - timedelta(days=gun) if gun else None})).all()
    adim = max(1, -(-len(rows) // EN_FAZLA_NOKTA))            # yukarı yuvarla
    secilen = rows[::adim]
    if secilen[-1] is not rows[-1]:
        secilen.append(rows[-1])                               # son fiyat hep grafikte
    return Grafik(sembol=v.symbol, ad=v.name, fiyat=rows[-1].close_try, tarih=rows[-1].trade_date,
                  noktalar=[GrafikNoktasi(t=r.trade_date, f=r.close_try) for r in secilen])


@router.get('', response_model=list[Alarm], summary='Alarmlarım (FR-098)')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    if await kontrol(db, k.id):
        await db.commit()
    return await _liste(db, k)


@router.post('', response_model=list[Alarm], status_code=status.HTTP_201_CREATED, summary='Fiyat alarmı kur')
async def olustur(istek: AlarmIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    v = await _varlik(db, istek.sembol)
    yon = _yon(istek.esik, await _fiyat(db, v.id))
    _limit(await _aktif_sayisi(db, k))
    await db.execute(text("INSERT INTO alarms (user_id, kind, asset_id, direction, threshold) "
                          "VALUES (:u, 'price_level', :a, :d, :e)"), {'u': k.id, 'a': v.id, 'd': yon, 'e': istek.esik})
    await db.commit()
    return await _liste(db, k)


@router.patch('/{alarm_id}', response_model=list[Alarm], summary='Alarmı aç/kapat ya da fiyatını değiştir')
async def degistir(alarm_id: uuid.UUID, istek: AlarmDegisikligi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    a = await _sahip(db, k, alarm_id)
    aktif = a.is_active if istek.aktif is None else istek.aktif
    esik = istek.esik or Decimal(a.threshold)
    if aktif and (not a.is_active or istek.esik is not None):
        # Açılırken ya da fiyatı değişirken yön şu anki fiyata göre yeniden belirlenir
        yon = _yon(esik, await _fiyat(db, a.asset_id))
        if not a.is_active:
            _limit(await _aktif_sayisi(db, k, alarm_id))
        await db.execute(text('UPDATE alarms SET direction = :d, threshold = :e, is_active = true WHERE id = :a'),
                         {'d': yon, 'e': esik, 'a': alarm_id})
    else:
        await db.execute(text('UPDATE alarms SET threshold = :e, is_active = :ak WHERE id = :a'),
                         {'e': esik, 'ak': aktif, 'a': alarm_id})
    await db.commit()
    return await _liste(db, k)


@router.delete('/{alarm_id}', response_model=list[Alarm], summary='Alarmı sil')
async def sil(alarm_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _sahip(db, k, alarm_id)
    await db.execute(text('DELETE FROM alarms WHERE id = :a'), {'a': alarm_id})
    await db.commit()
    return await _liste(db, k)


async def _ana():
    """Günlük zincirdeki adım: herkesin alarmlarını yeni fiyatlarla kontrol et."""
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            n = await kontrol(db)
            await db.commit()
    finally:
        await motor.dispose()
    print(f'Fiyat alarmları · çalan: {n}')
