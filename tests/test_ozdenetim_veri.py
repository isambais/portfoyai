"""SSL pencere üretici testleri: şekil, doğruluk ve SIZINTI."""
import numpy as np
import pandas as pd
import pytest

from ozdenetim.veri import PENCERE, log_getiri, pencereler


@pytest.fixture
def px(sentetik):
    d, _ = sentetik
    return d['prices_try']


def test_sekil_ve_eksik_pencere_yok(px):
    X, meta = pencereler(px)
    assert X.shape[1] == PENCERE and len(X) == len(meta)
    assert not np.isnan(X).any()
    # DDD 100. günde başlıyor: ilk penceresi 100 (ilk getiri) + 59 gün sonra biter
    ddd = meta[meta.varlik == 'DDD.IS'].bitis.min()
    assert ddd == px.index[100 + PENCERE]


def test_pencere_dogru_gunleri_icerir(px):
    """meta'daki bitiş günü = pencerenin son elemanı; pencere tam 60 ardışık getiri."""
    X, meta = pencereler(px)
    lr = log_getiri(px)
    for i in [0, 500, len(X) - 1]:
        v, t = meta.loc[i, 'varlik'], meta.loc[i, 'bitis']
        beklenen = lr[v].loc[:t].tail(PENCERE).to_numpy(dtype=np.float32)
        np.testing.assert_allclose(X[i], beklenen, rtol=1e-6)


def test_aralik_secimi_gecmisi_kullanir(px):
    """bas verilince o tarihte biten ilk pencere, bas'tan ÖNCEKİ 59 günü de içerir."""
    bas = px.index[300]
    X, meta = pencereler(px, bas=str(bas.date()))
    assert meta.bitis.min() == bas
    assert len(X) == (meta.bitis >= bas).sum()


def test_pencere_gelecegi_gormez(px):
    """t'den sonrası bozulunca t'de ve öncesinde biten pencereler aynı kalmalı."""
    t = px.index[len(px) // 2]
    bozuk = px.copy()
    gelecek = bozuk.index > t
    bozuk.loc[gelecek] = bozuk.loc[gelecek].to_numpy() * np.random.default_rng(0).uniform(
        0.5, 2.0, size=bozuk.loc[gelecek].shape)
    X1, m1 = pencereler(px, bit=str(t.date()))
    X2, m2 = pencereler(bozuk, bit=str(t.date()))
    pd.testing.assert_frame_equal(m1, m2)
    np.testing.assert_array_equal(X1, X2)
