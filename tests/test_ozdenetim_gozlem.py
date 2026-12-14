"""B5 gözlem yardımcıları (numpy) — CI'da da çalışır."""
import numpy as np
import pandas as pd

from ozdenetim.gozlem import pca_ogren, pca_uygula, yerlestir, puruzluluk, yumusat


def test_pca_buyuk_yonleri_bulur_ve_olcekler():
    rng = np.random.default_rng(0)
    Z = rng.normal(size=(3000, 2)) @ np.array([[10, 0, 0, 0], [0, 3, 0, 0]]) + 0.01 * rng.normal(size=(3000, 4))
    pca = pca_ogren(Z, k=2)
    assert pca['aciklanan'] > 0.99
    P = pca_uygula(Z, pca)
    assert P.shape == (3000, 2) and np.allclose(P.std(axis=0), 1, atol=0.05)


def test_pca_yalniz_egitimden():
    """Doğrulama verisi değişse de PCA parametreleri değişmez (yalnız eğitimden öğrenildi)."""
    rng = np.random.default_rng(1)
    Z_eg = rng.normal(size=(500, 6))
    a, b = pca_ogren(Z_eg, 3), pca_ogren(Z_eg.copy(), 3)
    assert np.allclose(a['V'], b['V']) and np.allclose(a['mu'], b['mu'])


def test_yerlestir():
    gunler = pd.to_datetime(['2020-01-01', '2020-01-02', '2020-01-03'])
    meta = pd.DataFrame({'bitis': pd.to_datetime(['2020-01-02', '2020-01-03']), 'varlik': ['B', 'A']})
    P = np.array([[1, 2], [3, 4]], dtype=np.float32)
    S = yerlestir(P, meta, gunler, ['A', 'B'])
    assert S.shape == (3, 2, 2)
    assert S[1, 1].tolist() == [1, 2] and S[2, 0].tolist() == [3, 4] and S[0].sum() == 0


def test_puruzluluk_gurultu_ve_yavas_sinyal():
    rng = np.random.default_rng(2)
    gurultu = rng.normal(size=(2000, 5, 1))
    yavas = np.cumsum(rng.normal(size=(2000, 5, 1)), axis=0) * 0.01 + np.sin(np.arange(2000) / 200)[:, None, None]
    g = np.ones((2000, 5), bool)
    a, b = puruzluluk(gurultu, g).iloc[0], puruzluluk(yavas, g).iloc[0]
    assert 1.0 < a.puruz < 1.25 and abs(a.oto1) < 0.1
    assert b.puruz < 0.1 and b.oto1 > 0.99


def test_yumusat_nedensel_sabit_ve_gecersiz():
    rng = np.random.default_rng(3)
    S = rng.normal(size=(50, 3, 2)).astype(np.float32)
    g = np.ones((50, 3), bool); g[10, 1] = False
    Y = yumusat(S, g, L=5)
    S2 = S.copy(); S2[30:] = 99                               # geleceği boz
    assert np.allclose(yumusat(S2, g, L=5)[:30], Y[:30])      # geçmiş değişmez
    assert np.allclose(Y[20, 0], S[16:21, 0].mean(axis=0), atol=1e-5)
    assert (Y[10, 1] == 0).all()                              # geçersiz hücre 0
    sabit = np.full((20, 2, 1), 3.0, np.float32)
    assert np.allclose(yumusat(sabit, np.ones((20, 2), bool)), 3.0)
