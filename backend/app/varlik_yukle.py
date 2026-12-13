"""Varlık evrenini (config/varliklar.csv, 68 varlık) assets tablosuna yükler.

Çalıştırma (backend/ klasöründe):  python -m app.varlik_yukle
Tekrar çalıştırmak güvenlidir: var olan sembol güncellenir, yenisi eklenir (upsert).
"""
import asyncio
import csv
from pathlib import Path

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.veritabani import Oturum, motor
from app.modeller import Varlik

CSV = Path(__file__).resolve().parents[2] / 'config' / 'varliklar.csv'


def satirlar() -> list[dict]:
    with CSV.open(encoding='utf-8') as f:
        return [dict(symbol=r['sembol'], name=r['ad'], asset_type=r['tur'], sector=r['sektor'] or None,
                     quote_currency=r['para_birimi'], tradable=r['islem_gorur'] == 'true')
                for r in csv.DictReader(f)]


async def yukle(db: AsyncSession) -> int:
    veri = satirlar()
    ifade = pg_insert(Varlik).values(veri)
    ifade = ifade.on_conflict_do_update(index_elements=['symbol'], set_={
        k: getattr(ifade.excluded, k) for k in ('name', 'asset_type', 'sector', 'quote_currency', 'tradable')})
    await db.execute(ifade)
    await db.commit()
    return len(veri)


async def _ana():
    async with Oturum() as db:
        n = await yukle(db)
    await motor.dispose()
    print(f'{n} varlık yüklendi ({CSV.name})')


if __name__ == '__main__':
    asyncio.run(_ana())
