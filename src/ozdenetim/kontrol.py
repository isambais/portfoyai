"""Temsil kontrolü (B4): kodlayıcının ürettiği embedding işe yarıyor mu?

- etkin_rank      : embedding boyutları gerçekten kullanılıyor mu (çökme var mı)?
- gelecek_oynaklik: probe hedefi — sonraki 20 günün gerçekleşen oynaklığı
- ridge_r2        : doğrusal probe; eğitimde fit, doğrulamada R²

Yalnız numpy: sklearn'e bağımlı değil, CI'da da test edilir.
"""
import numpy as np
import pandas as pd


def etkin_rank(Z: np.ndarray) -> float:
    """Tekil değerlerin entropisinden 'kaç boyut gerçekten dolu' (Roy & Vetterli, 2007).
    Hepsi eşitse = boyut sayısı; tek boyuta çökmüşse ≈ 1."""
    s = np.linalg.svd(Z - Z.mean(axis=0), compute_uv=False)
    p = s / s.sum()
    p = p[p > 0]
    return float(np.exp(-(p * np.log(p)).sum()))


def gelecek_oynaklik(lr: pd.DataFrame, ufuk: int = 20) -> pd.DataFrame:
    """t günündeki değer = t+1 … t+ufuk günlerinin getiri std'si. Son 'ufuk' gün NaN."""
    return lr.rolling(ufuk).std().shift(-ufuk)


def ridge_r2(X_eg: np.ndarray, y_eg: np.ndarray, X_dg: np.ndarray, y_dg: np.ndarray, alfa: float = 1.0) -> float:
    """Standartlaştırma ve katsayılar YALNIZ eğitimden; R² doğrulamada ölçülür."""
    mu, sd = X_eg.mean(axis=0), X_eg.std(axis=0) + 1e-12
    A, B = (X_eg - mu) / sd, (X_dg - mu) / sd
    y_ort = y_eg.mean()
    w = np.linalg.solve(A.T @ A + alfa * np.eye(A.shape[1]), A.T @ (y_eg - y_ort))
    tahmin = B @ w + y_ort
    return float(1 - ((y_dg - tahmin) ** 2).sum() / ((y_dg - y_dg.mean()) ** 2).sum())


def tabla_sec(tablo: pd.DataFrame, meta: pd.DataFrame) -> np.ndarray:
    """(gün × varlık) tablodan her pencerenin (bitiş günü, varlık) hücresini seçer."""
    r = tablo.index.get_indexer(meta['bitis'])
    c = tablo.columns.get_indexer(meta['varlik'])
    return tablo.to_numpy()[r, c]
