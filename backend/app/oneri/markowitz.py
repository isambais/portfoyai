"""Markowitz maks-Sharpe ağırlıkları — notebooks/07_bolme.ipynb ile aynı yöntem.

Son 252 işlem günü günlük getiri · en az %80'i dolu varlıklar · Ledoit-Wolf büzülmüş kovaryans ·
SLSQP, her varlık 0–%39,9, toplam 1 · 3'ten az varlık → 1/N · sonra %40 sınırı (su doldurma).
Amaç: μ/σ (yıllık; risksiz getiri çıkarılmaz — İP3 raporundaki not).
"""
import numpy as np
import pandas as pd

PENCERE = 252
UST = 0.40


def sinirla(w, ust: float = UST) -> np.ndarray:
    """Tek varlık en fazla `ust` (backtest motoruyla aynı su doldurma). Toplam 1'in altında kalabilir → nakit."""
    w = np.asarray(w, dtype=float).copy()
    toplam = w.sum()
    sabit = np.zeros(len(w), dtype=bool)
    for _ in range(len(w)):
        serbest = ~sabit & (w > 0)
        if not serbest.any():
            break
        w[serbest] = w[serbest] / w[serbest].sum() * (toplam - ust * sabit.sum())
        asan = serbest & (w > ust)
        if not asan.any():
            break
        sabit |= asan
        w[sabit] = ust
    return w


def maks_sharpe(px: pd.DataFrame) -> pd.Series:
    """px: satır = gün (eskiden yeniye, son satır = karar günü), sütun = evrendeki varlıklar, değer = TL kapanış."""
    from scipy.optimize import minimize
    from sklearn.covariance import LedoitWolf

    g = px.pct_change(fill_method=None).iloc[-PENCERE:]
    g = g.loc[:, g.notna().sum() >= int(PENCERE * 0.8)].fillna(0)
    n = g.shape[1]
    if n < 3:
        w = pd.Series(1 / len(px.columns), index=px.columns)
    else:
        S = LedoitWolf().fit(g.values).covariance_ * 252
        mu = g.mean().values * 252
        res = minimize(lambda w: -(w @ mu) / np.sqrt(w @ S @ w), np.full(n, 1 / n), method='SLSQP',
                       bounds=[(0, 0.399)] * n, constraints=[{'type': 'eq', 'fun': lambda w: w.sum() - 1}])
        w = np.clip(res.x, 0, None)
        w = pd.Series(w / w.sum(), index=g.columns)
    return pd.Series(sinirla(w.values), index=w.index)
