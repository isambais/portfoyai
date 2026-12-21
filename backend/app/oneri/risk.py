"""Risk profili puanları ve öneri katsayıları (FR-015–018)."""
from typing import Literal

Profil = Literal['temkinli', 'dengeli', 'cesur']
KATSAYI: dict[Profil, float] = {'temkinli': 8, 'dengeli': 4, 'cesur': 1.5}


def profil_sec(puan: int) -> Profil:
    if puan <= 9:
        return 'temkinli'
    if puan <= 14:
        return 'dengeli'
    return 'cesur'
