"""Gerçek PostgreSQL ile entegrasyon testleri (docker compose up -d gerekir)."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from conftest import sorgu

pytestmark = pytest.mark.db


def test_health_gercek_veritabani(db_var):
    with TestClient(app) as istemci:
        r = istemci.get('/health')
    assert r.status_code == 200 and r.json()['veritabani'] == 'bağlı'


def test_sema_60_tablo(db_var):
    n = sorgu("SELECT count(*) FROM information_schema.tables "
              "WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
    assert n == 60, (f'{n} tablo var, schema.sql 60 tablo tanımlıyor (v1.2: orders, v1.4: virtual_cards, v1.9: goal_movements, '
                     'v1.12: whatif_trials, v1.13: simulation_runs, v1.14: dividends, v1.15: recurring_orders, conditional_orders, '
                     'dividend_payments, v1.16: gifts, v1.17: tracked_accounts, v1.18: user_avatars, v1.19: user_privacy)')


def test_kural_agirlik_siniri(db_var):
    """FR-053: tek varlık %40'tan fazla olamaz — kural veritabanında da korunuyor mu?"""
    tanim = sorgu("SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                  "WHERE conname = 'recommendation_weights_weight_check'")
    assert tanim and '40' in tanim
