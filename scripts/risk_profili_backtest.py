"""Günlük risk profilli modeli mühürlü test verisine dokunmadan karşılaştırır."""
import argparse
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'backend'), str(ROOT)]

from app.oneri.markowitz import maks_sharpe_ayrinti
from app.oneri.risk import KATSAYI
from src.backtest.motor import backtest, endeks, esit_agirlik, evren, metrikler, yukle


# Profil dağılımı gösterimi için varlık sınıfları (hisse dışındakiler)
SINIF = {'GC=F': 'Altın', 'SI=F': 'Altın', 'USDTRY=X': 'Döviz', 'EURTRY=X': 'Döviz'}   # geri kalan → Diğer


def sinif(sembol: str) -> str:
    return 'Hisse' if sembol.endswith('.IS') else SINIF.get(sembol, 'Diğer')


def hesapla(dagilim: list | None = None) -> pd.DataFrame:
    """dagilim listesi verilirse her profilin dönem boyunca ortalama sınıf payları (profil, sinif, pay) eklenir."""
    dogrulama = yukle('dogrulama')
    egitim_fiyatlari = pd.read_parquet(ROOT / 'data/splits/egitim/prices_try.parquet')
    fiyatlar = pd.concat([egitim_fiyatlari.tail(400), dogrulama['prices_try']]).sort_index()
    secilebilir = evren(dogrulama)

    def markowitz(katsayi, kayit=None):
        def agirliklar(gun, maske, _):
            pencere = fiyatlar.loc[gun - pd.Timedelta(days=400):gun, maske[maske].index].ffill()
            w = maks_sharpe_ayrinti(pencere, katsayi)['w']
            if kayit is not None:
                kayit.append(w.groupby(sinif).sum())
            return w
        return agirliklar

    seriler = {
        'XU100 al-tut': endeks(dogrulama),
        '1/N aylık': backtest(dogrulama, secilebilir, esit_agirlik),
        'Maks-Sharpe aylık': backtest(dogrulama, secilebilir, markowitz(None)),
        # Kullanıcıya gösterilen basit karşılaştırmalar: elde tutup beklemek ve mevduat (TCMB fonlama faizi)
        'Dolar al-tut': endeks(dogrulama, 'USDTRY=X'),
        'Altın al-tut': endeks(dogrulama, 'GC=F'),
        'Mevduat': pd.DataFrame({'deger': (1 + (dogrulama['makro_gunluk']['fonlama'] / 100 / 252).fillna(0)).cumprod(),
                                 'devir': 0.0}),
    }
    for profil, katsayi in KATSAYI.items():
        kayit = [] if dagilim is not None else None
        seriler[f'Günlük {profil}'] = backtest(dogrulama, secilebilir, markowitz(katsayi, kayit), siklik='D')
        if kayit:
            ort = pd.concat(kayit, axis=1).fillna(0).mean(axis=1)
            dagilim += [(profil, s, round(float(ort.get(s, 0)), 4)) for s in ('Hisse', 'Döviz', 'Altın', 'Diğer')]
    tablo = pd.concat([metrikler(seri, dogrulama, ad) for ad, seri in seriler.items()])
    return tablo.rename_axis('baz').reset_index()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cikti', type=Path)
    parser.add_argument('--dagilim', type=Path, help='profillerin ortalama varlık sınıfı payları (CSV)')
    secenek = parser.parse_args()
    dagilim = [] if secenek.dagilim else None
    tablo = hesapla(dagilim)
    if secenek.cikti:
        tablo.to_csv(secenek.cikti, index=False, float_format='%.6f')
    if secenek.dagilim:
        pd.DataFrame(dagilim, columns=['profil', 'sinif', 'pay']).to_csv(secenek.dagilim, index=False)
    print(tablo[tablo['baz'].eq('USD')].to_string(index=False, float_format=lambda x: f'{x:.4f}'))


if __name__ == '__main__':
    main()
