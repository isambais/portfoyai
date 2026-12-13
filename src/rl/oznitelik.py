"""PPO gözlem öznitelikleri — yalnızca GEÇMİŞ fiyatlardan hesaplanır (NFR-027).

Defter 09 ve testler aynı fonksiyonu kullanır: tek doğru kaynak.
"""
import numpy as np
import pandas as pd

EGITIM_SONU = '2020-12-31'


def ham_oznitelikler(px: pd.DataFrame) -> dict:
    """Her varlık için 4 öznitelik: 5, 20, 60 günlük log getiri ve 20 günlük oynaklık."""
    lr = np.log(px).diff()                       # t günü yalnızca t ve t-1 fiyatını kullanır
    return {'ret5':  lr.rolling(5).sum(),
            'ret20': lr.rolling(20).sum(),
            'ret60': lr.rolling(60).sum(),
            'vol20': lr.rolling(20).std()}


def egitim_istatistigi(F: dict, son: str = EGITIM_SONU) -> dict:
    """Ölçekleme için ortalama ve std — SADECE eğitim döneminden."""
    return {k: (v.loc[:son].stack().mean(), v.loc[:son].stack().std()) for k, v in F.items()}


def olcekle(F: dict, istat: dict) -> np.ndarray:
    """(gün, varlık, 4) dizisi: z-skor, ±5'te kırpılmış, boşluklar 0."""
    return np.stack([((F[k] - mu) / sd).clip(-5, 5).fillna(0).to_numpy()
                     for k, (mu, sd) in istat.items()], axis=2)