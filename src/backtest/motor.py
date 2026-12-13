"""Ortak backtest motoru: baseline'lar ve RL ortamı aynı kuralları kullanır.

NFR-027: karar t günü 18:30, işlem t+1 kapanışı · NFR-029: komisyon %0,2 + kayma %0,05
"""
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
SPLITS = ROOT / 'data' / 'splits'
KOMISYON, KAYMA = 0.002, 0.0005
UST_SINIR = 0.40


def yukle(bolum):
    assert bolum in ('egitim', 'dogrulama'), 'Test yalnızca test_oku() ile okunur (NFR-030)'
    return {ad: pd.read_parquet(SPLITS / bolum / f'{ad}.parquet')
            for ad in ['prices_try', 'tradable_mask', 'bist30_secilebilir', 'makro_gunluk']}


def evren(d):
    px, trd, b30 = d['prices_try'], d['tradable_mask'], d['bist30_secilebilir']
    hisse = [c for c in px.columns if c.endswith('.IS') and not c.startswith('XU')]
    diger = [c for c in px.columns if not c.endswith('.IS')]
    e = pd.DataFrame(False, index=px.index, columns=hisse + diger)
    e[hisse] = b30.reindex(columns=hisse, fill_value=False)
    e[diger] = trd[diger]
    return e


def sinirla(w, ust=UST_SINIR):
    """Tek varlık en fazla `ust`. Su doldurma: sınırı aşan KALICI olarak sabitlenir,
    kalan pay yalnız sabitlenmemişlere orantılı dağıtılır. En fazla n turda tam sonuç."""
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


def esit_agirlik(t, evren_t, d):
    secili = evren_t[evren_t].index
    return pd.Series(1 / len(secili), index=secili)


def backtest(d, E, hedef_fn, maliyet=True, baslangic=1_000_000, siklik='M', bant=0.0):
    px = d['prices_try'][E.columns]
    trd = d['tradable_mask'][E.columns].fillna(False).to_numpy()
    P = px.to_numpy()
    gun = px.index
    c = (KOMISYON + KAYMA) if maliyet else 0.0
    if siklik == 'D':
        karar_gunu = set(gun)
    else:
        karar_gunu = set(pd.Series(gun, index=gun).groupby(gun.to_period(siklik)).first())

    H = np.zeros(len(E.columns))
    nakit, bekleyen = baslangic, None
    deger_kayit, devir_kayit = [], []
    for i, t in enumerate(gun):
        if i > 0:
            oran = np.where((P[i - 1] > 0) & (P[i] > 0), P[i] / P[i - 1], 1.0)
            H = H * np.nan_to_num(oran, nan=1.0)
        deger = nakit + H.sum()
        devir = 0.0
        if bekleyen is not None:
            if np.abs(bekleyen - H / deger).sum() >= bant:            # fark bant dışındaysa işlem yap
                yeni = np.where(trd[i], bekleyen * deger, H)
                islem = np.abs(yeni - H).sum()
                yeni = yeni * (deger - c * islem) / yeni.sum()
                H, nakit, devir = yeni, 0.0, islem / deger
            bekleyen = None
        deger = nakit + H.sum()
        if t in karar_gunu:
            w = hedef_fn(t, E.loc[t], d).reindex(E.columns, fill_value=0.0).to_numpy()
            assert abs(w.sum() - 1) < 1e-9 and (w >= -1e-12).all() and (w <= UST_SINIR + 1e-9).all()
            bekleyen = w
        deger_kayit.append(deger)
        devir_kayit.append(devir)
    return pd.DataFrame({'deger': deger_kayit, 'devir': devir_kayit}, index=gun)


def endeks(d, kod='XU100.IS'):
    return pd.DataFrame({'deger': d['prices_try'][kod], 'devir': 0.0})


def metrikler(r, d, ad):
    m = d['makro_gunluk']
    rf = (m['fonlama'] / 100 / 252).fillna(0)
    nakit_tl = (1 + rf).cumprod()
    bazlar = {'nominal_TL': (r['deger'], nakit_tl),
              'reel_TL': (r['deger'] / m['tufe'], nakit_tl / m['tufe']),
              'USD': (r['deger'] / m['usdtry_tcmb'], pd.Series(1.0, index=r.index))}
    sonuc = {}
    for baz, (s, nakit) in bazlar.items():
        g = s.pct_change().dropna()
        fazla = g - nakit.pct_change().reindex(g.index).fillna(0)
        yillar = (len(s) - 1) / 252
        yillik = (s.iloc[-1] / s.iloc[0]) ** (1 / yillar) - 1
        mdd = (s / s.cummax() - 1).min()
        sonuc[baz] = dict(yillik_getiri=yillik, volatilite=g.std() * np.sqrt(252),
                          sharpe=fazla.mean() / g.std() * np.sqrt(252),
                          sortino=fazla.mean() / g[g < 0].std() * np.sqrt(252),
                          max_dusus=mdd, calmar=yillik / abs(mdd),
                          devir_yillik=r['devir'].sum() / yillar)
    return pd.DataFrame(sonuc).T.assign(model=ad)
