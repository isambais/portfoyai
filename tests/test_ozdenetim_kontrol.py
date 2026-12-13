"""Temsil kontrolü yardımcıları (numpy) — CI'da da çalışır."""
import numpy as np
import pandas as pd

from ozdenetim.kontrol import etkin_rank, gelecek_oynaklik, ridge_r2, tabla_sec


def test_etkin_rank_coker_ve_dolu():
    rng = np.random.default_rng(0)
    assert etkin_rank(rng.normal(size=(2000, 10))) > 9            # 10 boyut da dolu
    tek = rng.normal(size=(2000, 1)) @ rng.normal(size=(1, 10))   # her şey tek yönde
    assert etkin_rank(tek) < 1.5


def test_gelecek_oynaklik_yalniz_gelecek():
    lr = pd.DataFrame({'A': np.arange(30, dtype=float) ** 1.5})
    fv = gelecek_oynaklik(lr, ufuk=5)
    assert np.isclose(fv.loc[3, 'A'], lr.loc[4:8, 'A'].std())      # t=3 → 4..8
    assert fv['A'].iloc[-5:].isna().all()


def test_ridge_r2_ilgili_ve_ilgisiz():
    rng = np.random.default_rng(1)
    X = rng.normal(size=(4000, 3))
    y = 2 * X[:, 0] + 0.1 * rng.normal(size=4000)
    assert ridge_r2(X[:3000], y[:3000], X[3000:], y[3000:]) > 0.95
    y_ilgisiz = rng.normal(size=4000)
    assert ridge_r2(X[:3000], y_ilgisiz[:3000], X[3000:], y_ilgisiz[3000:]) < 0.01


def test_tabla_sec():
    t = pd.DataFrame([[1, 2], [3, 4]], index=pd.to_datetime(['2020-01-01', '2020-01-02']), columns=['A', 'B'])
    meta = pd.DataFrame({'bitis': pd.to_datetime(['2020-01-02', '2020-01-01']), 'varlik': ['A', 'B']})
    assert tabla_sec(t, meta).tolist() == [3, 2]
