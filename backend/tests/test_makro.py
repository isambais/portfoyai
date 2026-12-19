"""Makro veri: yükleme, EVDS güncellemesi, "o gün ne biliniyordu?" kuralı ve Sharpe/Sortino."""
import asyncio
import json
from datetime import date, datetime, timedelta

import numpy as np
import pandas as pd
import pytest

from app.core.ayarlar import ayarlar
from app.makro import depo, gecmis_yukle, guncelle
from app.portfoy.deger import performans
from conftest import _baglan, sorgu


def calistir(f, *a, **k):
    async def _():
        b = await _baglan(ayarlar().postgres_db)
        try:
            return await f(b, *a, **k)
        finally:
            await b.close()
    return asyncio.run(_())


def uzun_ornek():
    rows = []
    for ay, deger in [('2025-10-01', 3453.09), ('2025-11-01', 3482.96)]:
        g = pd.Timestamp(ay)
        rows.append(dict(seri='tufe', gozlem=g, deger=deger, available_at=depo.SERILER['tufe'][3](g)))
    for gun, deger in [('2025-12-01', 39.5), ('2025-12-02', 39.0)]:
        g = pd.Timestamp(gun)
        rows.append(dict(seri='fonlama', gozlem=g, deger=deger, available_at=depo.SERILER['fonlama'][3](g)))
    return pd.DataFrame(rows)


@pytest.fixture
def bos_makro(db_var):
    sorgu('TRUNCATE macro_values, macro_series, data_quality_issues, fetch_runs RESTART IDENTITY CASCADE')


@pytest.mark.db
def test_yukleme_tekrar_ve_yayin_tarihi(bos_makro):
    assert calistir(gecmis_yukle.yukle, uzun_ornek()) == 4
    assert calistir(gecmis_yukle.yukle, uzun_ornek()) == 0
    # Kasım TÜFE'si 5 Aralık'ta kullanılabilir: 4 Aralık'ta hâlâ Ekim değeri (NFR-027)
    rows = asyncio.run(_tufe())
    gunler = [date(2025, 12, 4), date(2025, 12, 5)]
    assert depo.bilinen(rows, gunler) == [3453.09, 3482.96]


async def _tufe():
    b = await _baglan(ayarlar().postgres_db)
    try:
        r = await b.fetch("SELECT v.released_at, v.value FROM macro_values v JOIN macro_series s ON s.id = v.series_id "
                          "WHERE s.code = 'TP.FG.J0' ORDER BY 1")
        return [(x['released_at'], float(x['value'])) for x in r]
    finally:
        await b.close()


def evds_yaniti(kod, satirlar):
    return json.dumps({'items': [{'Tarih': t, kod.replace('.', '_'): v} for t, v in satirlar]}).encode()


@pytest.mark.db
def test_evds_guncelleme_ve_sinir(bos_makro, tmp_path):
    calistir(gecmis_yukle.yukle, uzun_ornek())

    def sahte(kod, bas, bit):
        if kod == 'TP.FG.J0':
            return evds_yaniti(kod, [('2025-11', '3482.96'), ('2025-12', '3513.87')] if bit.year == 2025 else [('2026-1', '3600.1')])
        if kod == 'TP.APIFON4':
            return evds_yaniti(kod, [('02-12-2025', '39'), ('03-12-2025', None), ('04-12-2025', '38.5')] if bit.year == 2025 else [])
        return evds_yaniti(kod, [])
    s = calistir(guncelle.guncelle, indir=sahte, bugun=date(2026, 2, 10), ham_kok=tmp_path)
    assert s['durum'] == 'ok' and s['eklenen'] == 3                  # 2025-12 ve 2026-01 TÜFE + 4 Aralık fonlama
    assert list(tmp_path.glob('*/manifest.json'))

    def sinirda(kod, bas, bit):
        return evds_yaniti(kod, [(f'{(date(2025, 1, 1) + timedelta(days=i)):%d-%m-%Y}', '1') for i in range(1000)])
    s = calistir(guncelle.guncelle, indir=sinirda, bugun=date(2026, 2, 10), ham_kok=tmp_path)
    assert s['durum'] == 'failed' and 'sınır' in s['hata']           # 1000 satır: veri kesilmiş olabilir


def test_sharpe_sortino_ve_enflasyon():
    rng = np.random.default_rng(0)
    r = rng.normal(0.001, 0.01, 30)
    deger = 100000 * np.cumprod(np.r_[1, 1 + r])
    gunler = [date(2026, 1, 1) + timedelta(days=i) for i in range(31)]
    seri = [dict(gun=g, deger=v, akis=0, agirlik={}) for g, v in zip(gunler, deger)]
    tufe = [3000.0] * 15 + [3060.0] * 16                             # ay ortasında %2 enflasyon
    fon = [36.0] * 31
    p = performans(seri, {}, tufe, fon)
    fazla = r - 0.36 / 252
    assert p['sharpe'] == pytest.approx(fazla.mean() / r.std(ddof=1) * np.sqrt(252), abs=1e-3)
    assert p['sortino'] == pytest.approx(fazla.mean() / r[r < 0].std(ddof=1) * np.sqrt(252), abs=1e-3)
    assert p['enflasyon'][0] == 100 and p['enflasyon'][-1] == pytest.approx(102)
    assert p['reel_getiri'] == pytest.approx((1 + p['getiri']) / 1.02 - 1, abs=1e-6)
    kisa = performans(seri[:10], {}, tufe[:10], fon[:10])
    assert kisa['sharpe'] is None and kisa['oynaklik'] is None        # 20 günden az


def test_tufe_zincirleme_aylik_degisimi_korur():
    r = lambda g: datetime(g.year, g.month, 5, tzinfo=depo.ISTANBUL)
    eski = [(date(2025, 12, 1), r(date(2026, 1, 1)), 3513.87), (date(2026, 1, 1), r(date(2026, 2, 1)), 3684.0)]
    yeni = [(date(2026, 1, 1), r(date(2026, 2, 1)), 104.84), (date(2026, 2, 1), r(date(2026, 3, 1)), 107.94),
            (date(2026, 3, 1), r(date(2026, 4, 1)), 110.03)]
    z = depo.zincirle_tufe(eski, yeni)
    degerler = [v for _, v in z]
    assert degerler[:2] == [3513.87, 3684.0]                         # eski seri aynen
    assert degerler[2] / degerler[1] == pytest.approx(107.94 / 104.84)   # Şubat: TÜİK'in aylık değişimi
    assert degerler[3] / degerler[2] == pytest.approx(110.03 / 107.94)
    assert [v for _, v in depo.zincirle_tufe(eski, [])] == [3513.87, 3684.0]   # yeni seri yoksa yalnız eski
