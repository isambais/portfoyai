"""İP5 politika ağı: şekil, varlık sırasına eşdeğişkenlik, evren maskesi, KAN gradyanı, SB3 entegrasyonu."""
import numpy as np
import pytest

torch = pytest.importorskip('torch')
pytest.importorskip('stable_baselines3')
import gymnasium as gym
from gymnasium import spaces

from rl.politika import KANKatmani, VarlikTransformerKAN

N, K, M = 6, 14, 8


def model():
    torch.manual_seed(0)
    return VarlikTransformerKAN(spaces.Box(-10, 10, (N * K,)), n=N).eval()


def gozlem(b=3, uye=None):
    torch.manual_seed(1)
    g = torch.randn(b, N, K)
    g[..., K - 2] = 1.0 if uye is None else torch.tensor(uye, dtype=torch.float32)
    g[..., K - 1] = torch.rand(b, N)
    return g


def test_sekil():
    assert model()(gozlem().flatten(1)).shape == (3, N * M)


def test_varlik_sirasina_esdegisken():
    m, g, p = model(), gozlem(), torch.randperm(N)
    a = m(g.flatten(1)).view(3, N, M)
    b = m(g[:, p].flatten(1)).view(3, N, M)
    assert torch.allclose(a[:, p], b, atol=1e-5)


def test_evren_disi_varlik_uyeleri_etkilemez():
    uye = [1, 1, 1, 0, 0, 1]
    m, g = model(), gozlem(uye=uye)
    g2 = g.clone()
    g2[:, 3:5, :K - 2] += 5.0                                    # evren dışı varlıkların özniteliklerini boz
    sec = torch.tensor(uye, dtype=torch.bool)
    a, b = m(g.flatten(1)).view(3, N, M), m(g2.flatten(1)).view(3, N, M)
    assert torch.allclose(a[:, sec], b[:, sec], atol=1e-5)


def test_bos_evren_nan_vermez():
    assert torch.isfinite(model()(gozlem(uye=[0] * N).flatten(1))).all()


def test_kan_gradyan_akar():
    kat = KANKatmani(4, 3)
    x = torch.randn(5, 4, requires_grad=True)
    kat(x).sum().backward()
    assert x.grad is not None and kat.spline.weight.grad.abs().sum() > 0


class _Oyuncak(gym.Env):
    observation_space = spaces.Box(-10, 10, (N * K,), dtype=np.float32)
    action_space = spaces.Box(-1, 1, (N,), dtype=np.float32)

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        return self.observation_space.sample(), {}

    def step(self, a):
        return self.observation_space.sample(), float(-np.square(a).sum()), False, False, {}


@pytest.mark.parametrize('algo', ['PPO', 'SAC', 'TD3'])
def test_sb3_ile_calisir(algo):
    import stable_baselines3 as sb3
    pk = dict(features_extractor_class=VarlikTransformerKAN, features_extractor_kwargs=dict(n=N),
              net_arch=dict(pi=[], vf=[32]) if algo == 'PPO' else dict(pi=[], qf=[32]))
    ek = dict(n_steps=64, batch_size=32) if algo == 'PPO' else dict(learning_starts=16, batch_size=16)
    m = getattr(sb3, algo)('MlpPolicy', _Oyuncak(), policy_kwargs=pk, seed=0, device='cpu', **ek)
    m.learn(64)
    a, _ = m.predict(_Oyuncak().observation_space.sample(), deterministic=True)
    assert a.shape == (N,)
