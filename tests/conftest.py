"""Ortak ayarlar: proje kökü, src yolu ve veri yoksa testleri atlama."""
import sys
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))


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