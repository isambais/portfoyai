"""Otomatik para ekleme (FR-032)."""
import asyncio
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.ayarlar import ayarlar
from app.portfoy.otomatik import odeme_gunleri, sonraki_odeme, uygula
from conftest import sorgu
from test_emir import PF, ali, istemci, portfoy  # noqa: F401


def test_odeme_gunleri():
    assert odeme_gunleri(date(2026, 12, 19), 25, date(2027, 2, 28)) == [date(2026, 12, 25), date(2027, 1, 25), date(2027, 2, 25)]
    assert odeme_gunleri(date(2026, 12, 19), 5, date(2027, 2, 4)) == [date(2027, 1, 5)]    # bu ayın 5'i geçti
    assert odeme_gunleri(date(2026, 12, 5), 5, date(2026, 12, 31)) == []                   # kurulduğu gün ödeme yok
    assert sonraki_odeme(date(2026, 12, 19), 1, date(2026, 12, 19)) == date(2027, 1, 1)
    assert sonraki_odeme(date(2026, 11, 1), 1, date(2026, 12, 1)) == date(2027, 1, 1)     # bugünkü ödeme yapılmış sayılır


def uygula_gun(gun):
    async def _():
        motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(motor, expire_on_commit=False)() as db:
                return await uygula(db, gun)
        finally:
            await motor.dispose()
    return asyncio.run(_())


@pytest.mark.db
def test_plan_kur_uygula_tekrar_ve_durdur(istemci, ali, portfoy):
    r = istemci.put(f'{PF}/{portfoy}/otomatik-para', headers=ali, json={'tutar': 2000, 'gun': 1})
    assert r.status_code == 200, r.text
    plan = r.json()['otomatik_para']
    assert plan['gun'] == 1 and Decimal(plan['tutar']) == 2000
    assert istemci.put(f'{PF}/{portfoy}/otomatik-para', headers=ali, json={'tutar': 2000, 'gun': 31}).status_code == 422

    sorgu("UPDATE portfolios SET auto_topup_since = '2026-10-15'")     # plan Ekim ortasında kurulmuş say
    assert uygula_gun(date(2026, 12, 19)) == 2                         # 1 Kasım + 1 Aralık
    assert uygula_gun(date(2026, 12, 19)) == 0                         # tekrar: aynı ay iki kez eklenmez
    assert float(istemci.get(f'{PF}/{portfoy}', headers=ali).json()['nakit']) == 104000
    hareket = istemci.get(f'{PF}/{portfoy}/nakit-hareketleri', headers=ali).json()
    oto = [h for h in hareket if h['tur'] == 'otomatik_ekleme']
    assert [h['zaman'][:10] for h in oto] == ['2026-12-01', '2026-11-01']   # ödeme günlerinin tarihiyle

    r = istemci.delete(f'{PF}/{portfoy}/otomatik-para', headers=ali)
    assert r.status_code == 200 and r.json()['otomatik_para'] is None
    assert uygula_gun(date(2027, 3, 1)) == 0                           # durdurulan plan ekleme yapmaz
