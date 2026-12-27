"""Fiyat yükleme ve günlük güncelleme — gerçek PostgreSQL ile, ağ yerine sahte Yahoo verisi."""
import asyncio
from datetime import date

import numpy as np
import pandas as pd
import pytest

from app.fiyat import gecmis_yukle, guncelle
from app.fiyat.donustur import ONS_GRAM
from conftest import _baglan, sorgu
from app.core.ayarlar import ayarlar

pytestmark = pytest.mark.db
KODLAR = ['AKBNK.IS', 'THYAO.IS', 'XU100.IS', 'USDTRY=X', 'GC=F']


@pytest.fixture
def bos_fiyat(db_var):
    sorgu('TRUNCATE prices_daily, data_quality_issues, fetch_runs RESTART IDENTITY CASCADE')


def calistir(f, *a, **k):
    async def _():
        b = await _baglan(ayarlar().postgres_db)
        try:
            return await f(b, *a, **k)
        finally:
            await b.close()
    return asyncio.run(_())


def gecmis():
    """2025-12-22 … 2025-12-31 arası temiz TL fiyatlar (veri hattı çıktısı biçiminde)."""
    idx = pd.bdate_range('2025-12-22', '2025-12-31')
    try_px = pd.DataFrame({'AKBNK.IS': 60 * 1.01 ** np.arange(8), 'THYAO.IS': 300.0, 'XU100.IS': 11000.0,
                           'USDTRY=X': 42.0, 'GC=F': 4000.0}, index=idx)
    mask = try_px.notna()
    mask.loc[idx[3], 'THYAO.IS'] = False            # o gün işlem görmedi → 'filled'
    return try_px, mask


def sahte_yahoo(ham):
    def indir(kodlar, bas, bit):
        return ham[(ham.date >= pd.Timestamp(bas)) & (ham.date < pd.Timestamp(bit))]
    return indir


def yahoo_ham(olcek=1.0, sicrama_gunu=None):
    """Yahoo'nun döndüreceği uzun tablo: geçmiş günler (olcek ile yeniden ölçeklenmiş) + 2026'nın ilk günleri."""
    g = pd.bdate_range('2025-12-22', '2026-01-09').difference(pd.DatetimeIndex(['2026-01-01']))
    n = len(g)
    seviye = {'AKBNK.IS': 60 * 1.01 ** np.arange(n) * olcek, 'THYAO.IS': np.full(n, 300.0),
              'XU100.IS': np.full(n, 11000.0), 'USDTRY=X': np.full(n, 42.0), 'GC=F': np.full(n, 4000 * ONS_GRAM / 42)}
    if sicrama_gunu is not None:
        seviye['THYAO.IS'] = seviye['THYAO.IS'].copy()
        seviye['THYAO.IS'][g.get_loc(pd.Timestamp(sicrama_gunu)):] *= 1.6
    satir = []
    for t, p in seviye.items():
        for d, x in zip(g, p):
            satir.append(dict(date=d, ticker=t, adj_close=x, close=x, volume=0.0 if t == 'USDTRY=X' else 1e6))
    return pd.DataFrame(satir)


def test_gecmis_yukleme_ve_tekrar(bos_fiyat):
    try_px, mask = gecmis()
    n = calistir(gecmis_yukle.yukle, try_px, mask)
    assert n == 8 * 5
    assert calistir(gecmis_yukle.yukle, try_px, mask) == 0              # tekrar: hiçbir şey eklenmez
    assert sorgu("SELECT count(*) FROM prices_daily WHERE quality = 'filled'") == 1
    ons = sorgu("SELECT p.close FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                "WHERE a.symbol = 'XAU_G' AND trade_date = '2025-12-31'")
    assert float(ons) == pytest.approx(4000 * ONS_GRAM / 42, rel=1e-6)   # gram TL → ons USD
    assert sorgu("SELECT count(*) FROM fetch_runs WHERE status = 'ok'") == 2


def test_guncelleme_yeni_gunleri_zincirleyerek_ekler(bos_fiyat, tmp_path):
    calistir(gecmis_yukle.yukle, *gecmis())
    # Yahoo geçmişi 0,95 ile yeniden ölçeklemiş (ör. temettü): seviye kayda bağlanmalı
    s = calistir(guncelle.guncelle, indir=sahte_yahoo(yahoo_ham(olcek=0.95)), bugun=date(2026, 1, 9),
                 ham_kok=tmp_path, bekle_sn=0)
    assert s['yeni_gun'] == 6                                              # 2, 5, 6, 7, 8, 9 Ocak
    assert s['durum'] == 'partial' and set(KODLAR).isdisjoint(s['eksik'])   # sahte Yahoo yalnız 5 varlık verir
    assert sorgu('SELECT max(trade_date) FROM prices_daily')  == date(2026, 1, 9)
    son_kayit = 60 * 1.01 ** 7
    ilk_yeni = sorgu("SELECT p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                     "WHERE a.symbol = 'AKBNK' AND trade_date = '2026-01-02'")
    assert float(ilk_yeni) == pytest.approx(son_kayit * 1.01, rel=1e-6)   # +%1, eski seviyeden devam
    altin = sorgu("SELECT p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                  "WHERE a.symbol = 'XAU_G' AND trade_date = '2026-01-05'")
    assert float(altin) == pytest.approx(4000, rel=1e-6)                   # ons USD × kur ÷ 31,1035
    assert list((tmp_path).glob('*/manifest.json'))                        # ham çekim + SHA-256 kaydı
    assert calistir(guncelle.guncelle, indir=sahte_yahoo(yahoo_ham(olcek=0.95)), bugun=date(2026, 1, 9),
                    ham_kok=tmp_path, bekle_sn=0)['eklenen'] == 0           # tekrar güvenli


def test_imkansiz_sicrama_suspect_olur(bos_fiyat, tmp_path):
    calistir(gecmis_yukle.yukle, *gecmis())
    calistir(guncelle.guncelle, indir=sahte_yahoo(yahoo_ham(sicrama_gunu='2026-01-06')), bugun=date(2026, 1, 9),
             ham_kok=tmp_path, bekle_sn=0)
    q = sorgu("SELECT p.quality FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
              "WHERE a.symbol = 'THYAO' AND trade_date = '2026-01-06'")
    assert q == 'suspect'
    assert sorgu("SELECT count(*) FROM data_quality_issues WHERE detail->>'tur' = 'limit_asimi'") == 1


def test_yahoo_hatasi_uc_denemeden_sonra_failed(bos_fiyat, tmp_path):
    calistir(gecmis_yukle.yukle, *gecmis())
    sayac = []

    def bozuk(*a):
        sayac.append(1)
        raise ConnectionError('ağ yok')
    s = calistir(guncelle.guncelle, indir=bozuk, bugun=date(2026, 1, 9), ham_kok=tmp_path, bekle_sn=0)
    assert s['durum'] == 'failed' and len(sayac) == 3
    assert sorgu("SELECT attempt FROM fetch_runs WHERE status = 'failed'") == 3


def test_gelmeyen_varlik_ileri_kopyalanmaz_sonra_tamamlanir(bos_fiyat, tmp_path):
    """Yahoo istek sınırı: AKBNK bir çalıştırmada gelmez → yeni gün yazılmaz; sonraki çalıştırmada tamamlanır."""
    calistir(gecmis_yukle.yukle, *gecmis())
    ham = yahoo_ham()
    s1 = calistir(guncelle.guncelle, indir=sahte_yahoo(ham[ham.ticker != 'AKBNK.IS']), bugun=date(2026, 1, 9),
                  ham_kok=tmp_path, bekle_sn=0)
    assert 'AKBNK.IS' in s1['eksik']
    akbnk_2026 = "SELECT count(*) FROM prices_daily p JOIN assets a ON a.id = p.asset_id " \
                 "WHERE a.symbol = 'AKBNK' AND trade_date > '2025-12-31'"
    assert sorgu(akbnk_2026) == 0                                          # 2025 fiyatı 2026'ya kopyalanmadı
    s2 = calistir(guncelle.guncelle, indir=sahte_yahoo(ham), bugun=date(2026, 1, 9), ham_kok=tmp_path, bekle_sn=0)
    assert 'AKBNK.IS' not in s2['eksik']
    assert sorgu(akbnk_2026) == 6
    assert sorgu(akbnk_2026 + " AND p.quality = 'ok'") == 6


def test_dolu_yer_tutucu_gercek_fiyatla_degisir(bos_fiyat, tmp_path):
    """Kayıtta 'filled' olan gün, gerçek fiyatı gelince güncellenir; gerçek fiyatlı gün asla değişmez."""
    try_px, mask = gecmis()
    calistir(gecmis_yukle.yukle, try_px, mask)                              # THYAO 2025-12-25: filled
    ham = yahoo_ham()
    ham.loc[(ham.ticker == 'THYAO.IS') & (ham.date == '2025-12-25'), ['adj_close', 'close']] = 303.0
    ham.loc[(ham.ticker == 'AKBNK.IS') & (ham.date == '2025-12-24'), ['adj_close', 'close']] = 1.0  # yanlış veri
    calistir(guncelle.guncelle, indir=sahte_yahoo(ham), bugun=date(2026, 1, 9), ham_kok=tmp_path, bekle_sn=0)
    q, f = asyncio.run(_satir('THYAO', '2025-12-25'))
    assert q == 'ok' and f == pytest.approx(303.0)
    q, f = asyncio.run(_satir('AKBNK', '2025-12-24'))
    assert q == 'ok' and f == pytest.approx(60 * 1.01 ** 2, rel=1e-6)     # gerçek kayıt korunur


async def _satir(sembol, gun):
    b = await _baglan(ayarlar().postgres_db)
    try:
        r = await b.fetchrow('SELECT p.quality, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id '
                             'WHERE a.symbol = $1 AND trade_date = $2', sembol, date.fromisoformat(gun))
        return r['quality'], float(r['close_try'])
    finally:
        await b.close()
