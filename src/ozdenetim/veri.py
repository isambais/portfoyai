"""SSL için pencere üretici: her varlık, her gün → son 60 günlük log getiri.

Kanal bağımsız (PatchTST): her varlığın penceresi ayrı bir örnektir; model hangi varlık
olduğunu bilmez, yalnız fiyat hareketinin ŞEKLİNİ öğrenir.

Sızıntı kuralı: t gününde biten pencere yalnız t ve öncesindeki fiyatları kullanır.
"""
import numpy as np
import pandas as pd
from numpy.lib.stride_tricks import sliding_window_view

PENCERE = 60          # gün
PARCA = 5             # gün → 60 / 5 = 12 parça


def log_getiri(px: pd.DataFrame) -> pd.DataFrame:
    """Günlük log getiri. İlk gün ve varlığın henüz olmadığı günler NaN."""
    return np.log(px).diff()


def pencereler(px: pd.DataFrame, uzunluk: int = PENCERE,
               bas: str | None = None, bit: str | None = None) -> tuple[np.ndarray, pd.DataFrame]:
    """Bütün varlıklar için kayan pencereler.

    px      : (gün × varlık) fiyat tablosu. bas'tan ÖNCEKİ geçmiş de verilmeli
              (ör. doğrulamanın ilk günü 2020'nin son 60 gününe bakar).
    bas/bit : yalnız bu aralıkta BİTEN pencereler döner.

    Dönen: X (N × uzunluk, float32) ve meta (N satır: varlık, bitiş tarihi).
    Eksik değer içeren pencere (varlık henüz borsada yok) atılır.
    """
    lr = log_getiri(px)
    gun = lr.index
    X_parca, meta_parca = [], []
    for varlik in lr.columns:
        v = lr[varlik].to_numpy(dtype=np.float64)
        if len(v) < uzunluk:
            continue
        W = sliding_window_view(v, uzunluk)              # W[i] = v[i : i+uzunluk], biter: gun[i+uzunluk-1]
        bitis = gun[uzunluk - 1:]
        secim = ~np.isnan(W).any(axis=1)
        if bas is not None:
            secim &= bitis >= pd.Timestamp(bas)
        if bit is not None:
            secim &= bitis <= pd.Timestamp(bit)
        X_parca.append(W[secim].astype(np.float32))
        meta_parca.append(pd.DataFrame({'varlik': varlik, 'bitis': bitis[secim]}))
    X = np.concatenate(X_parca) if X_parca else np.empty((0, uzunluk), np.float32)
    meta = pd.concat(meta_parca, ignore_index=True) if meta_parca else pd.DataFrame(columns=['varlik', 'bitis'])
    return X, meta
