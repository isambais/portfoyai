"""Var olan veritabanını yeni şema sürümüne taşır (docs/database/gocler/*.sql).

Çalıştırma (backend/ klasöründe):  python -m app.sema_guncelle
Her göç yalnız bir kez uygulanır: göçün oluşturduğu tablo zaten varsa atlanır. Tekrar çalıştırmak güvenlidir.
Yeni kurulumlarda gerekmez: docker compose ilk açılışta güncel schema.sql'i uygular.
"""
import asyncio
from pathlib import Path

from app.fiyat.depo import baglan

GOCLER = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'gocler'
# göç dosyası → uygulandığını gösteren (tablo, sütun); sütun None ise tablonun varlığına bakılır.
# Değer bir SQL metniyse: o sorgu true dönüyorsa göç uygulanmış sayılır (sütun eklemeyen göçler için).
KONTROL = {'v1.2_orders.sql': ('orders', None), 'v1.3_auto_topup_since.sql': ('portfolios', 'auto_topup_since'),
           'v1.4_virtual_cards.sql': ('cash_movements', 'card_id'),
           'v1.5_card_settings.sql': ('virtual_cards', 'is_active'),
           'v1.6_card_network.sql': ('virtual_cards', 'network'),
           'v1.7_card_design_sanal.sql': "SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = "
                                         "'virtual_cards_design_check' AND pg_get_constraintdef(oid) LIKE '%sanal%')",
           'v1.8_risk_details.sql': ('risk_assessments', 'details'),
           'v1.9_goal_movements.sql': ('goal_movements', None),
           'v1.10_goal_reminders.sql': ('notification_settings', 'goal_reminder'),
           'v1.11_rec_edit.sql': ('recommendations', 'edited_weights'),
           'v1.12_whatif_trials.sql': ('whatif_trials', None),
           'v1.13_simulation_runs.sql': ('simulation_runs', None),
           'v1.14_dividends.sql': ('dividends', None),
           'v1.15_orders_plus.sql': ('portfolios', 'dividend_since'),
           'v1.16_transfers_gifts.sql': ('gifts', None),
           'v1.17_tracked_accounts.sql': ('tracked_accounts', None),
           'v1.18_user_avatars.sql': ('user_avatars', None),
           'v1.19_user_privacy.sql': ('user_privacy', None)}


async def _uygulanmis(b, kontrol) -> bool:
    """Göç daha önce uygulanmış mı? kontrol: SQL metni ya da (tablo, sütun)."""
    if isinstance(kontrol, str):
        return bool(await b.fetchval(kontrol))
    tablo, sutun = kontrol
    if sutun is None:
        return await b.fetchval('SELECT to_regclass($1) IS NOT NULL', f'public.{tablo}')
    return await b.fetchval('SELECT EXISTS (SELECT 1 FROM information_schema.columns '
                            'WHERE table_name = $1 AND column_name = $2)', tablo, sutun)


async def _ana():
    from app.core.ayarlar import ayarlar
    a = ayarlar()
    # Şifre yazılmaz; yalnız nereye bağlanmaya çalıştığımız (bulutta yanlış adresi bulmak için)
    print(f'Veritabanı: {a.postgres_host}:{a.postgres_port}/{a.postgres_db} (ssl={a.postgres_ssl})', flush=True)
    b = await baglan()
    try:
        for dosya, kontrol in KONTROL.items():
            if await _uygulanmis(b, kontrol):
                print(f'✓ {dosya}: zaten uygulanmış')
                continue
            await b.execute((GOCLER / dosya).read_text(encoding='utf-8'))
            print(f'✅ {dosya} uygulandı')
    finally:
        await b.close()


if __name__ == '__main__':
    asyncio.run(_ana())
