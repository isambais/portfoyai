"""Portföy ortamı: backtest motoruyla aynı kurallar (t+1 kapanış, maliyet, %40 sınır, işlem bandı)."""
import numpy as np
import gymnasium as gym
from gymnasium import spaces
from backtest.motor import KOMISYON, KAYMA, sinirla


class PortfoyOrtami(gym.Env):
    def __init__(self, d, E, X, pencere=None, maliyet=True, sicaklik=5.0, bant=0.0):        # ★
        self.P = d['prices_try'][E.columns].to_numpy()
        self.T = d['tradable_mask'][E.columns].fillna(False).to_numpy()
        self.M = E.to_numpy()
        self.X = X.astype(np.float32)
        self.n, k = len(E.columns), X.shape[2]
        self.c = (KOMISYON + KAYMA) if maliyet else 0.0
        self.pencere, self.sicaklik, self.bant = pencere, sicaklik, bant                    # ★
        self.observation_space = spaces.Box(-10, 10, shape=(self.n * (k + 2),), dtype=np.float32)
        self.action_space = spaces.Box(-1, 1, shape=(self.n,), dtype=np.float32)

    def _gozlem(self):
        V = self.nakit + self.H.sum()
        w = self.H / V
        o = np.concatenate([self.X[self.i], self.M[self.i][:, None], w[:, None]], axis=1)
        return np.nan_to_num(o.ravel().astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)   # İP9: eksik öznitelik → 0

    def agirlik(self, a):
        m = self.M[self.i]
        if not m.any():
            return None                                    # evren boş → işlem yok
        # İP9: bozuk eylem → nötr; eylem uzayı [-1, 1] dışına taşan değer kırpılır (aşırı değer softmax'ı tek varlığa yığıp
        # %40 sınırını delmesin). Eğitilmiş ajanların eylemleri zaten bu aralıkta: sonuçları değişmez.
        a = np.clip(np.nan_to_num(np.asarray(a, dtype=float), nan=0.0, posinf=0.0, neginf=0.0), -1.0, 1.0)
        z = np.where(m, a * self.sicaklik, -np.inf)
        w = np.exp(z - z.max())
        return sinirla(w / w.sum())

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        son = len(self.P) - 1
        if self.pencere:
            self.bas = int(self.np_random.integers(0, son - self.pencere))
            self.bit = self.bas + self.pencere
        else:
            self.bas, self.bit = 0, son
        self.i, self.H, self.nakit = self.bas, np.zeros(self.n), 1.0
        return self._gozlem(), {}

    def step(self, a):
        w = self.agirlik(a)                                 # karar: bugün (t) 18:30
        V0 = self.nakit + self.H.sum()
        self.i += 1
        i = self.i
        with np.errstate(divide='ignore', invalid='ignore'):
            oran = np.where((self.P[i - 1] > 0) & (self.P[i] > 0), self.P[i] / self.P[i - 1], 1.0)
        self.H = self.H * np.nan_to_num(oran, nan=1.0)
        V = self.nakit + self.H.sum()
        devir = 0.0
        if w is not None and np.abs(w - self.H / V).sum() >= self.bant:   # ★ bant dışındaysa işlem
            yeni = np.where(self.T[i], w * V, self.H)
            islem = np.abs(yeni - self.H).sum()
            self.H = yeni * (V - self.c * islem) / yeni.sum()
            self.nakit, devir = 0.0, islem / V
        V1 = self.nakit + self.H.sum()
        odul = float(np.log(V1 / V0))                       # günlük log getiri (maliyet dahil)
        return self._gozlem(), odul, self.i >= self.bit, False, {'deger': V1, 'devir': devir}
