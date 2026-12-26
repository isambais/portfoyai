"""Sanal kartlar · Cüzdan → Kartlarım (v1.4, v1.5 · FR-031'in uzantısı).

Kart gerçek bir banka kartı DEĞİLDİR: kullanıcı sanal parasını "cepler"e ayırır (ör. Harçlık, Birikim) ve
bir kartla yüklediği para o kartın toplamında görünür. Kart numarası istenmez ve saklanmaz; son 4 hane
uygulamanın ürettiği rastgele bir sayıdır, ödeme yapılamaz. Yükleme /para-ekle ile aynı kurallara uyar
(tek seferde en fazla 1.000.000 TL); kart kullanıma kapalıysa ya da aylık limit aşılıyorsa reddedilir.
"""
import secrets
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import EN_FAZLA_EKLEME, PortfoyDetayi, _detay, _sahip_olunan
from app.core.veritabani import oturum_al
from app.modeller import Kullanici, NakitHareketi, Portfoy, SanalKart

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}/kartlar', tags=['kart'])
EN_FAZLA_KART = 5
ISTANBUL = ZoneInfo('Europe/Istanbul')
Renk = Literal['black', 'gray', 'rose', 'almond', 'teal', 'indigo', 'green', 'orange', 'pink', 'sky', 'slate']
Tasarim = Literal['klasik', 'cizgili', 'dalga', 'minimal', 'sanal']
Ag = Literal['visa', 'mastercard', 'troy']             # kart tipi (yalnız görünüm, v1.6)


class KartIstegi(BaseModel):
    ad: str = Field(min_length=1, max_length=24, examples=['Harçlık'])
    renk: Renk = 'black'
    tasarim: Tasarim = 'klasik'
    ag: Ag = 'troy'


class KartDegisikligi(BaseModel):
    ad: str | None = Field(default=None, min_length=1, max_length=24)
    renk: Renk | None = None
    tasarim: Tasarim | None = None
    ag: Ag | None = None
    aktif: bool | None = None
    aylik_limit: Decimal | None = Field(default=None, gt=0, le=EN_FAZLA_EKLEME)
    limiti_kaldir: bool = False          # aylık limiti sil (sınırsız yap)


class YuklemeIstegi(BaseModel):
    tutar: Decimal = Field(gt=0, le=EN_FAZLA_EKLEME, examples=[2000])


class Kart(BaseModel):
    id: uuid.UUID
    ad: str
    renk: str
    tasarim: str
    ag: str
    son4: str
    olusturma: datetime
    aktif: bool
    aylik_limit: Decimal | None
    yuklenen: Decimal          # bu kartla yüklenen toplam
    yukleme_sayisi: int
    bu_ay_yuklenen: Decimal    # bu ay bu kartla yüklenen (limit için)


class KartHareketi(BaseModel):
    tutar: Decimal
    zaman: datetime


class KartDetayi(Kart):
    hareketler: list[KartHareketi]


def _ay_basi() -> datetime:
    return datetime.now(ISTANBUL).replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def _sanal(db: AsyncSession, portfoy_id: uuid.UUID, k: Kullanici) -> Portfoy:
    p = await _sahip_olunan(db, portfoy_id, k)
    if p.kind != 'virtual':
        raise HTTPException(422, 'Kartlar yalnız sanal portföyde kullanılabilir')
    return p


async def _kart(db: AsyncSession, p: Portfoy, kart_id: uuid.UUID) -> SanalKart:
    kart = await db.get(SanalKart, kart_id)
    if not kart or kart.portfolio_id != p.id:
        raise HTTPException(404, 'Kart bulunamadı')
    return kart


async def _liste(db: AsyncSession, p: Portfoy, kart_id: uuid.UUID | None = None) -> list[Kart]:
    bu_ay = func.coalesce(func.sum(NakitHareketi.amount).filter(NakitHareketi.created_at >= _ay_basi()), 0)
    toplam = (select(NakitHareketi.card_id, func.coalesce(func.sum(NakitHareketi.amount), 0).label('t'),
                     func.count().label('n'), bu_ay.label('a'))
              .where(NakitHareketi.portfolio_id == p.id).group_by(NakitHareketi.card_id).subquery())
    q = (select(SanalKart, toplam.c.t, toplam.c.n, toplam.c.a).outerjoin(toplam, toplam.c.card_id == SanalKart.id)
         .where(SanalKart.portfolio_id == p.id).order_by(SanalKart.created_at))
    if kart_id:
        q = q.where(SanalKart.id == kart_id)
    return [Kart(id=c.id, ad=c.name, renk=c.color, tasarim=c.design, ag=c.network, son4=c.last4, olusturma=c.created_at,
                 aktif=c.is_active, aylik_limit=c.monthly_limit, yuklenen=t or Decimal('0'), yukleme_sayisi=n or 0,
                 bu_ay_yuklenen=a or Decimal('0')) for c, t, n, a in (await db.execute(q)).all()]


@router.get('', response_model=list[Kart], summary='Sanal kartlarım')
async def listele(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _liste(db, await _sanal(db, portfoy_id, k))


@router.get('/{kart_id}', response_model=KartDetayi, summary='Kart detayı ve bu kartla yapılan yüklemeler')
async def detay(portfoy_id: uuid.UUID, kart_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    await _kart(db, p, kart_id)
    hareketler = await db.scalars(select(NakitHareketi).where(NakitHareketi.card_id == kart_id)
                                  .order_by(NakitHareketi.created_at.desc()).limit(50))
    return KartDetayi(**(await _liste(db, p, kart_id))[0].model_dump(),
                      hareketler=[KartHareketi(tutar=h.amount, zaman=h.created_at) for h in hareketler])


@router.post('', response_model=list[Kart], status_code=status.HTTP_201_CREATED, summary='Sanal kart oluştur')
async def olustur(portfoy_id: uuid.UUID, istek: KartIstegi, k: Kullanici = Depends(aktif_kullanici),
                  db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    mevcut = list(await db.scalars(select(SanalKart.last4).where(SanalKart.portfolio_id == p.id)))
    if len(mevcut) >= EN_FAZLA_KART:
        raise HTTPException(422, f'En fazla {EN_FAZLA_KART} kart oluşturabilirsin')
    son4 = f'{secrets.randbelow(10000):04d}'
    while son4 in mevcut:                       # aynı portföyde iki kart aynı 4 haneyi almasın
        son4 = f'{secrets.randbelow(10000):04d}'
    db.add(SanalKart(portfolio_id=p.id, name=istek.ad.strip(), color=istek.renk, design=istek.tasarim,
                     network=istek.ag, last4=son4))
    await db.commit()
    return await _liste(db, p)


@router.patch('/{kart_id}', response_model=list[Kart], summary='Kartın adı, görünümü, kullanım durumu, limiti')
async def degistir(portfoy_id: uuid.UUID, kart_id: uuid.UUID, istek: KartDegisikligi,
                   k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    kart = await _kart(db, p, kart_id)
    if istek.ad is not None:
        kart.name = istek.ad.strip()
    if istek.renk is not None:
        kart.color = istek.renk
    if istek.tasarim is not None:
        kart.design = istek.tasarim
    if istek.ag is not None:
        kart.network = istek.ag
    if istek.aktif is not None:
        kart.is_active = istek.aktif
    if istek.limiti_kaldir:
        kart.monthly_limit = None
    elif istek.aylik_limit is not None:
        kart.monthly_limit = istek.aylik_limit
    await db.commit()
    return await _liste(db, p)


@router.delete('/{kart_id}', response_model=list[Kart], summary='Kartı iptal et (yüklenen para bakiyede kalır)')
async def sil(portfoy_id: uuid.UUID, kart_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
              db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    await db.delete(await _kart(db, p, kart_id))     # hareketlerin card_id'si NULL olur (ON DELETE SET NULL)
    await db.commit()
    return await _liste(db, p)


@router.post('/{kart_id}/yukle', response_model=PortfoyDetayi, summary='Kartla sanal para yükle')
async def yukle(portfoy_id: uuid.UUID, kart_id: uuid.UUID, istek: YuklemeIstegi,
                k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    kart = await _kart(db, p, kart_id)
    if not kart.is_active:
        raise HTTPException(422, 'Bu kart kullanıma kapalı. Önce kart ayarlarından aç.')
    if kart.monthly_limit is not None:
        bu_ay = await db.scalar(select(func.coalesce(func.sum(NakitHareketi.amount), 0))
                                .where(NakitHareketi.card_id == kart.id, NakitHareketi.created_at >= _ay_basi()))
        kalan = kart.monthly_limit - Decimal(bu_ay)
        if istek.tutar > kalan:
            raise HTTPException(422, f'Bu kartın aylık limiti aşılıyor. Bu ay en fazla {max(kalan, 0):.2f} TL '
                                     'daha yükleyebilirsin.')
    p.cash += istek.tutar
    db.add(NakitHareketi(portfolio_id=p.id, kind='topup', amount=istek.tutar, card_id=kart.id))
    await db.commit()
    return await _detay(db, p)
