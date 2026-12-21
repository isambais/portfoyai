"""Emir hesapları: maliyet, kullanılabilir bakiye ve fiyat sorguları.

Maliyet backtest motoruyla aynıdır (NFR-029): işlem tutarının %0,2'si komisyon + %0,05'i kayma = %0,25.
Vergi (stopaj, BSMV) henüz hesaplanmıyor: tax_try = 0 (FR-084 sonraki iş).
"""
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modeller import Emir, Pozisyon

KOMISYON = Decimal('0.002')
KAYMA = Decimal('0.0005')
ORAN = KOMISYON + KAYMA
EN_AZ_TUTAR = Decimal('10')               # alış emri en az 10 TL
ISTANBUL = ZoneInfo('Europe/Istanbul')
KURUS, BIRIM = Decimal('0.01'), Decimal('0.000001')


def bugun() -> date:
    """Emrin verildiği gün İstanbul saatine göredir (FR-035: ertesi işlem günü)."""
    return datetime.now(ISTANBUL).date()


def _kurus(x: Decimal) -> Decimal:
    return x.quantize(KURUS, rounding=ROUND_HALF_UP)


@dataclass
class Sonuc:
    miktar: Decimal
    fiyat: Decimal
    brut: Decimal          # miktar × fiyat, kuruşa yuvarlı
    komisyon: Decimal
    kayma: Decimal
    nakit_degisimi: Decimal  # alışta negatif (harcanan), satışta pozitif (gelen)

    @property
    def maliyet(self) -> Decimal:
        return self.komisyon + self.kayma


def alis(tutar: Decimal, fiyat: Decimal) -> Sonuc:
    """tutar TL'yi (maliyet dahil) aşmayan en büyük miktar (6 ondalık)."""
    pay = tutar - Decimal('0.02')                      # yuvarlamalar tutarı aşmasın
    miktar = (pay / (fiyat * (1 + ORAN))).quantize(BIRIM, rounding=ROUND_DOWN)
    brut = _kurus(miktar * fiyat)
    kom, kay = _kurus(brut * KOMISYON), _kurus(brut * KAYMA)
    return Sonuc(miktar, fiyat, brut, kom, kay, -(brut + kom + kay))


def satis(miktar: Decimal, fiyat: Decimal) -> Sonuc:
    brut = _kurus(miktar * fiyat)
    kom, kay = _kurus(brut * KOMISYON), _kurus(brut * KAYMA)
    return Sonuc(miktar, fiyat, brut, kom, kay, brut - kom - kay)


async def son_fiyatlar(db: AsyncSession, varliklar: list[int], gun: date | None = None) -> dict[int, tuple]:
    """Her varlığın (gün dahil) son kayıtlı fiyatı: {asset_id: (gün, close_try, quality)}."""
    if not varliklar:
        return {}
    rows = await db.execute(text(
        'SELECT DISTINCT ON (asset_id) asset_id, trade_date, close_try, quality FROM prices_daily '
        'WHERE is_current AND asset_id = ANY(:ids) AND (CAST(:gun AS date) IS NULL OR trade_date <= :gun) '
        'ORDER BY asset_id, trade_date DESC'), {'ids': varliklar, 'gun': gun})
    return {r.asset_id: (r.trade_date, Decimal(r.close_try), r.quality) for r in rows}


async def gerceklesme_gunu(db: AsyncSession, asset_id: int, emir_gunu: date) -> tuple[date, Decimal] | None:
    """Emir gününden SONRAKİ ilk gerçek fiyatlı (quality = 'ok') gün ve o günün kapanışı (FR-035)."""
    r = (await db.execute(text(
        "SELECT trade_date, close_try FROM prices_daily WHERE is_current AND quality = 'ok' "
        'AND asset_id = :a AND trade_date > :g ORDER BY trade_date LIMIT 1'), {'a': asset_id, 'g': emir_gunu})).first()
    return (r.trade_date, Decimal(r.close_try)) if r else None


async def kullanilabilir(db: AsyncSession, portfoy_id, nakit: Decimal) -> tuple[Decimal, dict[int, Decimal]]:
    """Bekleyen emirler düşülmüş nakit ve varlık başına satılabilir miktar."""
    ayrilan = await db.scalar(select(func.coalesce(func.sum(Emir.amount_try), 0)).where(
        Emir.portfolio_id == portfoy_id, Emir.status == 'pending', Emir.side == 'buy'))
    eldeki = {p.asset_id: p.quantity for p in await db.scalars(select(Pozisyon).where(Pozisyon.portfolio_id == portfoy_id))}
    bekleyen = await db.execute(select(Emir.asset_id, func.sum(Emir.quantity)).where(
        Emir.portfolio_id == portfoy_id, Emir.status == 'pending', Emir.side == 'sell').group_by(Emir.asset_id))
    for aid, q in bekleyen:
        eldeki[aid] = eldeki.get(aid, Decimal('0')) - q
    return nakit - Decimal(ayrilan), eldeki
