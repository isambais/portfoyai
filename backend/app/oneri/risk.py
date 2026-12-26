"""Risk profili puanları ve öneri katsayıları (FR-015–018)."""
from typing import Literal

Profil = Literal['temkinli', 'dengeli', 'cesur']
# Riskten kaçınma katsayısı λ: ağırlık = (1 − p)·maks-Sharpe + p·en-düşük-risk, p = λ / (1 + λ).
# v2 (Ara 2026): 8 / 4 / 1,5 → 12 / 2 / 0,3. Eski değerlerle profiller doğrulama döneminde neredeyse aynı
# sonucu veriyordu (reel yıllık %18 / %19 / %22). Yenileriyle %17 / %21 / %25 ve oynaklık belirgin biçimde artıyor
# (scripts/risk_profili_backtest.py → config/risk_profili_dogrulama.csv). En büyük düşüş üçünde de ~%34 (reel):
# 2021–22'deki TL değer kaybından mevduat dahil hiçbir varlık kaçamadı.
KATSAYI: dict[Profil, float] = {'temkinli': 12, 'dengeli': 2, 'cesur': 0.3}


def profil_sec(puan: int) -> Profil:
    if puan <= 9:
        return 'temkinli'
    if puan <= 14:
        return 'dengeli'
    return 'cesur'
