"""Ortak ayarlar: proje kökü, src yolu, sentetik piyasa ve 'veri' işareti."""
import sys
from pathlib import Path
import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))


def pytest_collection_modifyitems(config, items):
    """Gerçek veri klasörü isteyen her teste otomatik 'veri' işareti koy."""
    for item in items:
        if {'clean', 'splits'} & set(item.fixturenames):
            item.add_marker(pytest.mark.veri)


@pytest.fixture(scope='session')
def clean():
    yol = ROOT / 'data' / 'clean'
    if not (yol / 'prices_try.parquet').exists():
        pytest.skip('data/ yok (repoya girmez) — önce defterleri 01 → 07 çalıştır')
    return yol


@pytest.fixture(scope='session')
def splits(clean):
    return ROOT / 'data' / 'splits'


@pytest.fixture(scope='session')
def config():
    return ROOT / 'config'


@pytest.fixture(scope='session')
def sentetik():
    """Küçük, rastgele ama TEKRARLANABİLİR piyasa: 600 iş günü, 6 varlık.

    Gerçek verinin zor durumlarını da içerir: sonradan borsaya giren hisse, işlem görmeyen gün.
    """
    rng = np.random.default_rng(42)
    gun = pd.bdate_range('2019-01-01', periods=600)
    adlar = ['AAA.IS', 'BBB.IS', 'CCC.IS', 'DDD.IS', 'USDTRY=X', 'GC=F']
    lr = rng.normal(0.0005, 0.02, size=(len(gun), len(adlar)))
    px = pd.DataFrame(100 * np.exp(lr.cumsum(axis=0)), index=gun, columns=adlar)
    px.iloc[:100, 3] = np.nan            # DDD 100. günde borsaya giriyor
    trd = px.notna()
    trd.iloc[200, 0] = False             # AAA bir gün işlem görmüyor
    d = dict(prices_try=px, tradable_mask=trd)
    E = trd.copy()                       # evren: o gün fiyatı olan her varlık
    return d, E
