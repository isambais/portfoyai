"""Yapay zekâ modeli (SAC-TKAN) ile canlı öneri: notebooks/14 ve 18'deki gözlemin birebir aynısı.

Akış (her varlık için, karar günü t):
  fiyat → 4 öznitelik (5/20/60 gün getiri, 20 gün oynaklık; eğitim ortalaması/std'siyle z-skor)
        → son 5 günün 60 günlük getiri pencereleri → PatchTST kodlayıcı (128) → PCA (8) → 5 gün ortalaması
  gözlem = 66 varlık × [4 + 8 + evrende mi + şu anki pay] → politika (ONNX) → eylem
  eylem → yalnız kullanıcının evrenindeki varlıklarda softmax → tek varlık en fazla %40

Yapıtlar app/oneri/tkan/ klasöründedir (scripts ile üretildi; doğrulamada Sharpe 0,593 ≈ defterdeki 0,594).
Torch gerekmez; yalnız onnxruntime.
"""
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from app.oneri.markowitz import sinirla

KLASOR = Path(__file__).resolve().parent / 'tkan'
PENCERE, YUMUSAT, SICAKLIK = 60, 5, 1.0
GEREKEN_GUN = PENCERE + YUMUSAT + 1      # 66 işlem günü fiyat


@lru_cache
def yapit() -> dict:
    import onnxruntime as ort
    z = np.load(KLASOR / 'gozlem.npz')
    secenek = ort.SessionOptions()
    secenek.intra_op_num_threads = 1
    return dict(sutunlar=[str(s) for s in z['sutunlar']], oz_mu=z['oz_mu'], oz_sd=z['oz_sd'],
                pca_mu=z['pca_mu'], pca_V=z['pca_V'], pca_sd=z['pca_sd'], ssl_sd=z['ssl_sd'],
                kodlayici=ort.InferenceSession(str(KLASOR / 'kodlayici.onnx'), secenek),
                politika=ort.InferenceSession(str(KLASOR / 'politika.onnx'), secenek))


def oznitelik(px: pd.DataFrame) -> np.ndarray:
    """px: (gün × 66 varlık, sütunlar yapit sırasıyla) → son gün için (66 × 12) öznitelik."""
    y = yapit()
    lr = np.log(px).diff()
    ham = np.stack([lr.rolling(5).sum().iloc[-1], lr.rolling(20).sum().iloc[-1],
                    lr.rolling(60).sum().iloc[-1], lr.rolling(20).std().iloc[-1]], axis=1)
    X4 = np.nan_to_num(np.clip((ham - y['oz_mu']) / y['oz_sd'], -5, 5), nan=0.0)
    L = lr.to_numpy(dtype=np.float64)
    n = L.shape[1]
    toplam, sayi = np.zeros((n, 8)), np.zeros(n)
    gecerli_bugun = np.zeros(n, dtype=bool)
    for geri in range(YUMUSAT):                          # t-4 … t: o güne kadarki 60 getiri
        bit = len(L) - geri
        W = L[bit - PENCERE:bit].T                       # (66 × 60)
        ok = ~np.isnan(W).any(axis=1)
        if geri == 0:
            gecerli_bugun = ok
        if not ok.any():
            continue
        Z = y['kodlayici'].run(None, {'pencere': W[ok].astype(np.float32)})[0]
        P = np.clip((Z - y['pca_mu']) @ y['pca_V'].T / y['pca_sd'], -5, 5)
        toplam[ok] += P
        sayi[ok] += 1
    S = np.where(sayi[:, None] > 0, toplam / np.maximum(sayi, 1)[:, None], 0.0)
    S = np.clip(S / y['ssl_sd'], -5, 5) * gecerli_bugun[:, None]
    return np.concatenate([X4, S], axis=1).astype(np.float32)


def agirlik(X: np.ndarray, uye: np.ndarray, w0: np.ndarray) -> np.ndarray:
    """(66 × 12) öznitelik + evren maskesi + şu anki paylar → hedef paylar (toplam 1, her biri ≤ %40)."""
    gozlem = np.concatenate([X, uye[:, None].astype(np.float32), w0[:, None].astype(np.float32)], axis=1)
    gozlem = np.nan_to_num(gozlem.ravel()[None].astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    a = np.clip(np.nan_to_num(yapit()['politika'].run(None, {'gozlem': gozlem})[0][0].astype(float)), -1, 1)
    z = np.where(uye, a * SICAKLIK, -np.inf)
    w = np.exp(z - z.max())
    return sinirla(w / w.sum())


async def oner(db, gun, evren: list[int], w0: dict[int, float]) -> pd.Series | str:
    """Kullanıcının evrenindeki varlıklar için {asset_id: pay}. Olmazsa neden kodu döner."""
    from sqlalchemy import text

    from app.fiyat.depo import yahoo_kodlari
    y = yapit()
    yahoo_sembol = {v['yahoo']: s for s, v in yahoo_kodlari().items()}
    id_ = dict((await db.execute(text('SELECT symbol, id FROM assets'))).all())
    sutun_id = [id_.get(yahoo_sembol.get(c)) for c in y['sutunlar']]
    xu = id_.get('XU100')
    ids = [i for i in sutun_id if i is not None] + ([xu] if xu else [])
    rows = (await db.execute(text(
        "SELECT asset_id, trade_date, close_try FROM prices_daily WHERE is_current AND quality <> 'suspect' "
        'AND asset_id = ANY(:i) AND trade_date BETWEEN :b AND :g'),
        {'i': ids, 'b': gun - pd.Timedelta(days=200), 'g': gun})).all()
    df = pd.DataFrame(rows, columns=['a', 'd', 'p'])
    if df.empty:
        return 'fiyat_yok'
    df['p'] = df.p.astype(float)
    tablo = df.pivot(index='d', columns='a', values='p').sort_index()
    takvim = df.loc[df.a == xu, 'd'].sort_values().unique() if xu else tablo.index
    tablo = tablo.ffill().reindex(takvim)
    if len(tablo) < GEREKEN_GUN:
        return 'fiyat_yok'
    px = pd.DataFrame({c: tablo[i] if i in tablo else np.nan for c, i in zip(y['sutunlar'], sutun_id)}, index=tablo.index)
    px = px.where(px > 0)
    uye = np.array([i is not None and i in set(evren) and not np.isnan(px[c].iloc[-1])
                    for c, i in zip(y['sutunlar'], sutun_id)])
    if uye.sum() < 3:
        return 'yetersiz_evren'
    w = agirlik(oznitelik(px), uye, np.array([w0.get(i, 0.0) if i is not None else 0.0 for i in sutun_id]))
    return pd.Series({i: float(v) for i, v in zip(sutun_id, w) if i is not None and v > 1e-6})
