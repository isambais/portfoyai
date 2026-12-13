"""Backtest motoru ve RL ortamı testleri — sentetik veriyle, her yerde (CI dahil) çalışır."""
import numpy as np
import pandas as pd
import pytest

from backtest.motor import backtest, esit_agirlik, sinirla, UST_SINIR
from rl.oznitelik import ham_oznitelikler, egitim_istatistigi, olcekle


def test_sinirla_bilinen_ornek():
    assert np.allclose(sinirla([0.7, 0.2, 0.1]), [0.4, 0.4, 0.2])


def test_sinirla_rastgele():
    rng = np.random.default_rng(1)
    for _ in range(200):
        w = rng.dirichlet(np.full(rng.integers(3, 12), 0.3))
        s = sinirla(w)
        assert abs(s.sum() - 1) < 1e-9 and s.max() <= UST_SINIR + 1e-9 and (s >= 0).all()


def test_maliyet_sonucu_dusurur(sentetik):
    """NFR-029: maliyetli sonuç maliyetsizden kesinlikle düşük."""
    d, E = sentetik
    a = backtest(d, E, esit_agirlik, maliyet=True)['deger'].iloc[-1]
    b = backtest(d, E, esit_agirlik, maliyet=False)['deger'].iloc[-1]
    assert a < b


@pytest.mark.parametrize('bant', [0.0, 0.10])
def test_ortam_motorla_ayni(sentetik, bant):
    """Sıfır skor = her gün 1/N. Ortam ve motor aynı kuralları uyguluyorsa değerler birebir aynı."""
    from rl.ortam import PortfoyOrtami
    d, E = sentetik
    F = ham_oznitelikler(d['prices_try'])
    X = olcekle(F, egitim_istatistigi(F))

    env = PortfoyOrtami(d, E, X, bant=bant)
    obs, _ = env.reset()
    degerler, oduller, bitti = [1.0], [], False
    while not bitti:
        obs, odul, bitti, _, info = env.step(np.zeros(env.n))
        degerler.append(info['deger']); oduller.append(odul)
    ortam = pd.Series(degerler, index=E.index)

    motor = backtest(d, E, esit_agirlik, siklik='D', bant=bant)['deger'] / 1_000_000
    assert (ortam - motor).abs().max() < 1e-9
    # ödüllerin toplamı = toplam log getiri
    assert abs(sum(oduller) - np.log(ortam.iloc[-1] / ortam.iloc[0])) < 1e-9
