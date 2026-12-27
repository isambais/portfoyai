"""Yapay zekâ uç durum testleri (İP9 · NFR-039): ortam ve politika bozuk ya da uç girdide güvenli kalmalı.

Kural: hiçbir durumda NaN değer, negatif varlık, %40'ı aşan ağırlık (en az 3 varlıklı evrende) ya da çökme olmamalı.
Gerçek veri gerekmez (sentetik); CI'da çalışır.
"""
import numpy as np
import pandas as pd
import pytest

pytest.importorskip('gymnasium')
from rl.ortam import PortfoyOrtami  # noqa: E402

N, K, T = 5, 4, 30


def veri(uye=None, fiyat=None):
    gun = pd.bdate_range('2024-01-01', periods=T)
    kol = [f'V{i}' for i in range(N)]
    rng = np.random.default_rng(0)
    p = pd.DataFrame(100 * np.exp(np.cumsum(rng.normal(0, 0.01, (T, N)), axis=0)), index=gun, columns=kol) if fiyat is None else fiyat
    E = pd.DataFrame(True if uye is None else uye, index=gun, columns=kol)
    d = {'prices_try': p, 'tradable_mask': pd.DataFrame(True, index=gun, columns=kol)}
    return d, E, rng.normal(0, 1, (T, N, K)).astype(np.float32)


def kos(env, eylem):
    obs, _ = env.reset()
    degerler, bitti = [], False
    while not bitti:
        obs, odul, bitti, _, info = env.step(eylem(obs))
        assert np.isfinite(obs).all() and np.isfinite(odul) and info['deger'] > 0
        assert (env.H >= -1e-12).all()
        degerler.append(info['deger'])
    return np.array(degerler)


@pytest.mark.parametrize('ad, eylem', [
    ('NaN eylem', lambda o: np.full(N, np.nan)),
    ('sonsuz eylem', lambda o: np.array([np.inf, -np.inf, 0, 1, -1])),
    ('çok büyük eylem', lambda o: np.full(N, 1e6) * np.arange(N)),
    ('rastgele', lambda o: np.random.default_rng(1).normal(0, 1, N)),
])
def test_bozuk_eylem_guvenli(ad, eylem):
    d, E, X = veri()
    env = PortfoyOrtami(d, E, X, sicaklik=1.0, bant=0.0)
    kos(env, eylem)
    env.reset()
    w = env.agirlik(eylem(None))
    assert np.isfinite(w).all() and w.max() <= 0.40 + 1e-9 and w.sum() == pytest.approx(1, abs=1e-6)


def test_nan_oznitelik_gozlemi_bozmaz():
    d, E, X = veri()
    X[5:10] = np.nan
    X[12] = np.inf
    env = PortfoyOrtami(d, E, X, sicaklik=1.0)
    kos(env, lambda o: o.reshape(N, K + 2)[:, 0])             # gözleme bakan "politika"


def test_bos_evren_gunu_islem_yok():
    uye = np.ones((T, N), dtype=bool)
    uye[10:15] = False                                         # 5 gün hiçbir varlık evrende değil
    d, E, X = veri(uye=uye)
    env = PortfoyOrtami(d, E, X, sicaklik=1.0)
    env.reset()
    for _ in range(10):
        env.step(np.zeros(N))
    H = env.H.copy()
    _, _, _, _, info = env.step(np.ones(N))                   # i=10: evren boş → karar yok
    assert info['devir'] == 0.0
    assert env.agirlik(np.ones(N)) is None


def test_eksik_ve_sifir_fiyat():
    d, E, X = veri()
    p = d['prices_try'].copy()
    p.iloc[8, 0] = np.nan                                      # boşluk
    p.iloc[9, 1] = 0.0                                         # sıfır fiyat
    d['prices_try'] = p
    v = kos(PortfoyOrtami(d, E, X, sicaklik=1.0), lambda o: np.zeros(N))
    assert np.isfinite(v).all()


def test_evren_disi_varliga_agirlik_verilmez():
    uye = np.ones((T, N), dtype=bool)
    uye[:, :2] = False
    d, E, X = veri(uye=uye)
    env = PortfoyOrtami(d, E, X, sicaklik=1.0)
    env.reset()
    w = env.agirlik(np.array([100.0, 100.0, 0, 0, 0]))       # politika evren dışına "bağırsa" bile
    assert w[:2].sum() == 0 and w.sum() == pytest.approx(1)
