"""Markowitz maks-Sharpe ağırlıkları — notebooks/07_bolme.ipynb ile aynı yöntem.

Son 252 işlem günü günlük getiri · en az %80'i dolu varlıklar · Ledoit-Wolf büzülmüş kovaryans ·
SLSQP, her varlık 0–%39,9, toplam 1 · 3'ten az varlık → 1/N · sonra %40 sınırı (su doldurma).
Amaç: μ/σ (yıllık; risksiz getiri çıkarılmaz — İP3 raporundaki not).

Girdi doğrulama (İP7, sürpriz girdi): sıfır/negatif/sonsuz fiyat yok sayılır; tek günde |getiri| > %50 veri hatası
sayılıp boş bırakılır; hiç oynamayan (sabit fiyatlı) varlık optimizasyona alınmaz; optimizasyon yakınsamazsa ya da
sonuç sayı değilse eşit ağırlığa düşülür ve bu `yontem` alanında söylenir.
"""
import numpy as np
import pandas as pd

PENCERE = 252
UST = 0.40
UC_GETIRI = 0.50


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


def getiriler(px: pd.DataFrame) -> pd.DataFrame:
    """Temizlenmiş son 252 günlük getiri: geçersiz fiyat ve uç sıçrama boş; yeterli geçmişi ve oynaklığı olanlar."""
    px = px.astype(float).where(lambda x: np.isfinite(x) & (x > 0))
    g = px.pct_change(fill_method=None).iloc[-PENCERE:]
    g = g.where(g.abs() <= UC_GETIRI)
    g = g.loc[:, g.notna().sum() >= int(PENCERE * 0.8)].fillna(0)
    return g.loc[:, g.std() > 1e-12]


def maks_sharpe_ayrinti(px: pd.DataFrame, risk_katsayisi: float | None = None) -> dict:
    """Ağırlıklar + açıklama için yıllık beklenen getiri, oynaklık, risk katkısı ve korelasyon."""
    from scipy.optimize import minimize
    from sklearn.covariance import LedoitWolf

    g = getiriler(px)
    n = g.shape[1]
    if n < 3:
        gecerli = [c for c in px.columns if px[c].astype(float).gt(0).any()]
        w = pd.Series(1 / max(len(gecerli), 1), index=gecerli)
        return dict(w=pd.Series(sinirla(w.values), index=w.index), yontem='esit_az_varlik', g=g, mu=None, S=None)
    S = LedoitWolf().fit(g.values).covariance_ * 252
    mu = g.mean().values * 252
    yontem = 'optimizasyon'
    sinirlar = [(0, 0.399)] * n
    toplam_bir = [{'type': 'eq', 'fun': lambda w: w.sum() - 1}]
    try:
        res = minimize(lambda w: -(w @ mu) / np.sqrt(w @ S @ w), np.full(n, 1 / n), method='SLSQP',
                       bounds=sinirlar, constraints=toplam_bir)
        w = np.clip(res.x, 0, None)
        if not res.success or not np.isfinite(w).all() or w.sum() <= 0:
            raise ValueError(res.message)
    except Exception:                                       # noqa: BLE001 — yakınsamadı: güvenli seçenek
        w, yontem = np.full(n, 1 / n), 'esit_yakinsamadi'
    if risk_katsayisi is not None:
        dusuk_risk = minimize(lambda x: x @ S @ x, np.full(n, 1 / n), jac=lambda x: 2 * S @ x,
                               method='SLSQP', bounds=sinirlar, constraints=toplam_bir,
                               options={'ftol': 1e-12})
        if dusuk_risk.success and np.isfinite(dusuk_risk.x).all():
            pay = risk_katsayisi / (1 + risk_katsayisi)
            w = (1 - pay) * w + pay * dusuk_risk.x
        else:
            yontem = 'risk_yakinsamadi'
    w = pd.Series(sinirla(w / w.sum()), index=g.columns)
    return dict(w=w, yontem=yontem, g=g, mu=pd.Series(mu, index=g.columns), S=pd.DataFrame(S, index=g.columns, columns=g.columns))


def maks_sharpe(px: pd.DataFrame) -> pd.Series:
    """px: satır = gün (eskiden yeniye, son satır = karar günü), sütun = evrendeki varlıklar, değer = TL kapanış."""
    return maks_sharpe_ayrinti(px)['w']


def aciklama_verisi(a: dict, sembol: dict) -> dict:
    """Öneri ekranı için (FR-043, FR-057): seçilen her varlığın beklenen getirisi, oynaklığı, riske katkısı;
    seçilenler arasındaki en güçlü 3 ve en zayıf 3 korelasyon; portföyün beklenen getiri/oynaklığı."""
    w = a['w'][a['w'] > 1e-6]
    if a['S'] is None or w.empty:
        return dict(yontem=a['yontem'])
    S, mu = a['S'].loc[w.index, w.index], a['mu'][w.index]
    sw = S.values @ w.values
    var = float(w.values @ sw)
    katki = w.values * sw / var if var > 0 else np.zeros(len(w))
    sig = np.sqrt(np.diag(S.values))
    varliklar = [dict(varlik=sembol[i], agirlik=round(float(w[i]), 4), getiri=round(float(mu[i]), 4),
                      oynaklik=round(float(s), 4), risk_katkisi=round(float(k), 4))
                 for i, s, k in zip(w.index, sig, katki)]
    C = a['g'][w.index].corr()
    ciftler = sorted(((sembol[x], sembol[y], float(C.loc[x, y])) for i, x in enumerate(w.index) for y in w.index[i + 1:]),
                     key=lambda t: t[2])
    secim = ciftler[-3:][::-1] + [c for c in ciftler[:3] if c not in ciftler[-3:]]
    return dict(yontem=a['yontem'], varliklar=sorted(varliklar, key=lambda v: -v['agirlik']),
                korelasyon=[dict(a=x, b=y, r=round(r, 3)) for x, y, r in secim],
                portfoy=dict(getiri=round(float(w.values @ mu.values), 4), oynaklik=round(float(np.sqrt(var)), 4)))
