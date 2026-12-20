"""Canlı model izleme (İP8): 2026-01-01'den bugüne, hiçbir modelin görmediği veriyle günlük güncellenen karşılaştırma.

Test dönemi (2023–2025) bir kez harcandı; 2026 verisi tamamen yeni bir örneklem dışı dönemdir. Burada uygulamadaki model
(Markowitz maks-Sharpe) ile 1/N ve XU100 al-tut, aynı kurallarla (ayın ilk işlem günü karar, ertesi gün kapanışında işlem,
%0,25 maliyet, tek varlık ≤ %40) karşılaştırılır. Evren: işlem gören bütün varlıklar (BIST 30 üyelik geçmişi canlıda yok).
Sonuç data/canli_izleme.json'a yazılır; API (/api/v1/sistem/model-izleme) bu dosyayı okur.

Çalıştırma (backend/):  python -m app.izleme.model    (günlük zincirde kendiliğinden)
"""
import asyncio
import json
from datetime import date

import numpy as np
import pandas as pd
from sqlalchemy import text

from app.emir.hesap import KAYMA, KOMISYON
from app.fiyat.depo import PROJE
from app.makro.depo import seri_degerleri
from app.oneri.markowitz import maks_sharpe

BASLANGIC = date(2026, 1, 1)
DOSYA = PROJE / 'data' / 'canli_izleme.json'
C = float(KOMISYON + KAYMA)


async def fiyatlar(db) -> tuple[pd.DataFrame, pd.Series]:
    rows = (await db.execute(text(
        "SELECT a.symbol, p.trade_date, p.close_try, a.tradable FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND p.trade_date >= :b"), {'b': date(BASLANGIC.year - 2, 1, 1)})).all()
    df = pd.DataFrame(rows, columns=['s', 'g', 'p', 'islem'])
    df['p'] = df.p.astype(float)
    px = df.pivot(index='g', columns='s', values='p').sort_index()
    px.index = pd.to_datetime(px.index)
    gun = px.index[px['XU100'].notna()] if 'XU100' in px else px.index      # BIST takvimi
    px = px.loc[gun].ffill()
    islem = sorted(df.loc[df.islem, 's'].unique())
    return px, pd.Series(islem)


def backtest(px: pd.DataFrame, hedef_fn, gunler: pd.Index) -> pd.Series:
    """motor.py ile aynı mantık: karar t (ayın ilk günü), işlem t+1 kapanış; bant yok; maliyet c × işlem tutarı."""
    P = px.loc[gunler].to_numpy()
    H, nakit, bekleyen, deger = np.zeros(P.shape[1]), 1.0, None, []
    aylar = pd.Series(gunler, index=gunler).groupby(gunler.to_period('M')).first()
    karar = set(aylar)
    for i, t in enumerate(gunler):
        if i > 0:
            oran = np.where((P[i - 1] > 0) & (P[i] > 0), P[i] / P[i - 1], 1.0)
            H = H * np.nan_to_num(oran, nan=1.0)
        V = nakit + H.sum()
        if bekleyen is not None:
            yeni = bekleyen * V
            islem = np.abs(yeni - H).sum()
            H, nakit = yeni * (V - C * islem) / max(yeni.sum(), 1e-12), 0.0
            bekleyen = None
        if t in karar:
            bekleyen = hedef_fn(t)
        deger.append(nakit + H.sum())
    return pd.Series(deger, index=gunler)


def metrik(s: pd.Series, usd: pd.Series | None) -> dict:
    out = {}
    for baz, seri in {'TL': s, 'USD': s / usd if usd is not None else None}.items():
        if seri is None:
            continue
        g = seri.pct_change().dropna()
        out[baz] = dict(getiri=float(seri.iloc[-1] / seri.iloc[0] - 1),
                        sharpe=float(g.mean() / g.std() * np.sqrt(252)) if len(g) > 20 and g.std() > 0 else None,
                        max_dusus=float((seri / seri.cummax() - 1).min()))
    return out


async def hesapla(db) -> dict:
    px, islem = await fiyatlar(db)
    varlik = [s for s in islem if s in px.columns]
    gunler = px.index[px.index >= pd.Timestamp(BASLANGIC)]
    if len(gunler) < 2:
        return dict(durum='veri_yok')
    uygun = lambda t: [s for s in varlik if pd.notna(px.at[t, s])]

    def ms(t):
        sec = uygun(t)
        w = maks_sharpe(px.loc[:t, sec]).reindex(px.columns, fill_value=0.0).to_numpy()
        return w / max(w.sum(), 1e-12) if w.sum() > 0 else np.zeros(px.shape[1])

    def esit(t):
        sec = uygun(t)
        return pd.Series(1 / len(sec), index=sec).reindex(px.columns, fill_value=0.0).to_numpy()

    seriler = {'Markowitz maks-Sharpe (uygulamadaki model)': backtest(px, ms, gunler),
               '1/N (eşit ağırlık)': backtest(px, esit, gunler)}
    if 'XU100' in px:
        x = px.loc[gunler, 'XU100']
        seriler['XU100 al-tut'] = x / x.iloc[0]
    usd_ham = await seri_degerleri(db, 'usdtry_tcmb', gunler[-1].date())
    usd = None
    if usd_ham:
        u = pd.Series({pd.Timestamp(r.date()): v for r, v in usd_ham}).sort_index()
        usd = u.reindex(gunler, method='ffill')
    return dict(durum='ok', baslangic=str(gunler[0].date()), son_gun=str(gunler[-1].date()), gun=len(gunler), varlik_sayisi=len(varlik),
                aciklama='2026-01-01 sonrası: modelin hiç görmediği veri. Aylık yeniden dengeleme, %0,25 maliyet.',
                modeller={ad: dict(metrik(s, usd), seri=[round(float(v), 5) for v in (s / s.iloc[0]).to_numpy()])
                          for ad, s in seriler.items()},
                gunler=[str(g.date()) for g in gunler])


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            s = await hesapla(db)
    finally:
        await motor.dispose()
    DOSYA.parent.mkdir(parents=True, exist_ok=True)
    DOSYA.write_text(json.dumps(s, ensure_ascii=False), encoding='utf-8')
    if s['durum'] != 'ok':
        print('Canlı izleme · veri yok')
        return
    satir = ' · '.join(f"{ad.split(' (')[0]}: TL %{100 * m['TL']['getiri']:+.1f}"
                       + (f", USD Sharpe {m['USD']['sharpe']:.2f}" if m.get('USD', {}).get('sharpe') is not None else '')
                       for ad, m in s['modeller'].items())
    print(f"Canlı izleme ({s['baslangic']} → {s['son_gun']}, {s['gun']} gün) · {satir}")


if __name__ == '__main__':
    asyncio.run(_ana())
