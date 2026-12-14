"""B5: SSL embedding'ini PPO gözlemine çevirmek.

128 boyutlu embedding × 66 varlık PPO için fazla büyük → PCA ile varlık başına k bileşen.
PCA, ölçekleme ve kırpma YALNIZ eğitim döneminden öğrenilir (sızıntı yok).
"""
import numpy as np
import pandas as pd


def pca_ogren(Z: np.ndarray, k: int) -> dict:
    """Z (N × d) eğitim embedding'leri → ortalama, ilk k yön ve bileşenlerin std'si."""
    mu = Z.mean(axis=0)
    _, s, Vt = np.linalg.svd(Z - mu, full_matrices=False)
    V = Vt[:k]
    P = (Z - mu) @ V.T
    return {'mu': mu, 'V': V, 'sd': P.std(axis=0) + 1e-12,
            'aciklanan': float((s[:k] ** 2).sum() / (s ** 2).sum())}


def pca_uygula(Z: np.ndarray, pca: dict, kirp: float = 5.0) -> np.ndarray:
    """Z → (N × k) z-skor bileşenler, ±kirp'te kırpılmış (4 öznitelikle aynı ölçek)."""
    return np.clip((Z - pca['mu']) @ pca['V'].T / pca['sd'], -kirp, kirp).astype(np.float32)


def yerlestir(P: np.ndarray, meta: pd.DataFrame, gunler: pd.Index, varliklar) -> np.ndarray:
    """Pencere başına bileşenleri (gün × varlık × k) dizisine koyar. Penceresi olmayan hücre 0."""
    S = np.zeros((len(gunler), len(varliklar), P.shape[1]), dtype=np.float32)
    r = gunler.get_indexer(meta['bitis'])
    c = pd.Index(varliklar).get_indexer(meta['varlik'])
    secim = (r >= 0) & (c >= 0)
    S[r[secim], c[secim]] = P[secim]
    return S


def gecerli_maske(meta: pd.DataFrame, gunler: pd.Index, varliklar) -> np.ndarray:
    """(gün × varlık) bool: o gün o varlık için 60 günlük pencere (yani embedding) var mı."""
    return yerlestir(np.ones((len(meta), 1), dtype=np.float32), meta, gunler, varliklar)[..., 0] > 0


def puruzluluk(A: np.ndarray, gecerli: np.ndarray) -> pd.DataFrame:
    """Her öznitelik için günden güne ne kadar oynadığı.

    puruz = ortalama |x_t − x_(t−1)| / std(x)   (≈0: yavaş değişir · ≈1,13: her gün bağımsız gürültü)
    oto1  = x_t ile x_(t−1) korelasyonu         (≈1: kalıcı · ≈0: gürültü)
    Yalnız iki gün de geçerli olan hücreler sayılır.
    """
    g = gecerli[1:] & gecerli[:-1]
    satir = []
    for j in range(A.shape[2]):
        x = A[..., j]
        satir.append({'puruz': np.abs(x[1:] - x[:-1])[g].mean() / x[gecerli].std(),
                      'oto1': np.corrcoef(x[1:][g], x[:-1][g])[0, 1]})
    return pd.DataFrame(satir)


def yumusat(S: np.ndarray, gecerli: np.ndarray, L: int = 5) -> np.ndarray:
    """Nedensel (yalnız geçmiş) L günlük ortalama: t günü = t−L+1 … t'deki geçerli değerlerin ortalaması.

    Gelecek hiç kullanılmaz; geçersiz hücreler 0 kalır.
    """
    W = gecerli[..., None].astype(np.float64)
    cs = np.concatenate([np.zeros_like(W[:1] * S[:1]), np.cumsum(S * W, axis=0)])
    cw = np.concatenate([np.zeros_like(W[:1]), np.cumsum(W, axis=0)])
    t = np.arange(len(S))
    lo = np.maximum(t + 1 - L, 0)
    pay, payda = cs[t + 1] - cs[lo], cw[t + 1] - cw[lo]
    Y = np.where(payda > 0, pay / np.maximum(payda, 1), 0.0) * W
    return Y.astype(np.float32)
