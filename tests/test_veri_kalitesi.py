"""Veri kalitesi testleri: temiz veride imkânsız değer kalmamalı (NFR-025, NFR-026)."""
import numpy as np
import pandas as pd

GUNLUK = ['prices_try', 'tradable_mask', 'bist30_secilebilir', 'bist30_guven_gunluk', 'makro_gunluk']


def test_gunluk_tablolar_ayni_takvimde(clean):
    idx = [pd.read_parquet(clean / f'{ad}.parquet').index for ad in GUNLUK]
    for ad, i in zip(GUNLUK, idx):
        assert i.equals(idx[0]), f'{ad}: takvim farklı'


def test_fiyatlar_pozitif(clean):
    px = pd.read_parquet(clean / 'prices_try.parquet')
    assert (px.stack() > 0).all()


def test_hisse_hareketleri_gun_sayisina_gore_mumkun(clean):
    """İki temiz satır arası hareket ≤ gün sayısı × günlük %26 (limit %20 + kademe payı)."""
    c = pd.read_parquet(clean / 'prices_clean.parquet')
    takvim = pd.to_datetime(pd.read_csv(clean / 'bist_takvimi.csv')['date'])
    pos = pd.Series(range(len(takvim)), index=takvim)

    s = c[(c['asset_type'] == 'stock') & ~c['ticker'].str.startswith('XU')].sort_values(['ticker', 'date'])
    gun = s['date'].map(pos).groupby(s['ticker']).diff()
    logr = np.log(s['adj_close']).groupby(s['ticker']).diff()

    asiyor = (logr > gun * np.log(1.26)) | (logr < gun * np.log(0.74))
    assert not asiyor.any(), s.loc[asiyor, ['date', 'ticker']].to_string()


def test_sermaye_duzeltmeleri_uygulanmis(clean):
    """Düzeltilen her olay gününde getiri tam 0 olmalı."""
    d = pd.read_csv(clean / 'duzeltmeler.csv', parse_dates=['sicrama'])
    c = pd.read_parquet(clean / 'prices_clean.parquet')
    for _, e in d.iterrows():
        x = c[c['ticker'] == e['ticker']].set_index('date')['adj_close'].sort_index()
        i = x.index.get_loc(e['sicrama'])
        assert abs(x.iloc[i] / x.iloc[i - 1] - 1) < 1e-9, f"{e['ticker']} {e['sicrama'].date()}"