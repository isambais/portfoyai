"""Fiyat dönüşüm kuralları — veritabanı ve ağ gerektirmez (sahte veriyle)."""
import numpy as np
import pandas as pd
import pytest

from app.fiyat.donustur import (ONS_GRAM, genis, limit_ihlalleri, orijinale_cevir, takvim, try_cevir,
                                zincirle)
from app.fiyat.guncelle import yeni_gunler

HARITA = pd.DataFrame(dict(asset_id=[1, 2, 3, 4, 5], tur=['stock', 'stock', 'index', 'fx', 'gold'],
                           para=['TRY', 'TRY', 'TRY', 'TRY', 'USD']),
                      index=['AKBNK.IS', 'THYAO.IS', 'XU100.IS', 'USDTRY=X', 'GC=F'])


def ham_uret(gunler, fiyat=None, hacim=None, yabanci_gunler=None):
    """Her varlık için uzun tablo. fiyat: {ticker: dizi}; varsayılan sabit artış."""
    satir = []
    for t in HARITA.index:
        g = yabanci_gunler if (yabanci_gunler is not None and not t.endswith('.IS')) else gunler
        p = fiyat.get(t) if fiyat and t in fiyat else 100 * 1.001 ** np.arange(len(g))
        v = hacim.get(t) if hacim and t in hacim else np.full(len(g), 1000.0)
        for d, x, h in zip(g, p, v):
            satir.append(dict(date=d, ticker=t, adj_close=float(x), close=float(x), volume=float(h),
                              asset_type=HARITA.at[t, 'tur']))
    return pd.DataFrame(satir)


def test_takvim_oy_coklugu_ve_iptal():
    g = pd.bdate_range('2023-02-06', '2023-02-10')
    ham = ham_uret(g, hacim={'AKBNK.IS': [1, 1, 0, 1, 1], 'THYAO.IS': [1, 1, 0, 1, 1]})
    ham = ham[~((ham.ticker == 'XU100.IS') & (ham.date == '2023-02-08'))]
    cal = takvim(ham)
    assert pd.Timestamp('2023-02-08') not in cal          # hisselerin hiçbirinde işlem yok + iptal günü
    assert len(cal) == 4


def test_tatil_sahte_satiri_takvime_girmez():
    g = pd.bdate_range('2025-01-01', '2025-01-03')       # 1 Ocak tatil: Yahoo satır ekler ama hacim 0
    ham = ham_uret(g, hacim={'AKBNK.IS': [0, 1, 1], 'THYAO.IS': [0, 1, 1]})
    ham = ham[~((ham.ticker == 'XU100.IS') & (ham.date == '2025-01-01'))]
    assert list(takvim(ham)) == list(pd.to_datetime(['2025-01-02', '2025-01-03']))


def test_yabanci_varlik_bir_gun_kaydirilir():
    g = pd.bdate_range('2025-03-03', '2025-03-07')
    ham = ham_uret(g, fiyat={'GC=F': [10, 11, 12, 13, 14]})
    w = genis(ham, takvim(ham))
    assert w.at[pd.Timestamp('2025-03-04'), 'GC=F'] == 10   # pazartesi kapanışı salı 18:30'da bilinir
    assert w.at[pd.Timestamp('2025-03-03'), 'GC=F'] != w.at[pd.Timestamp('2025-03-03'), 'GC=F']  # NaN


def test_hacimsiz_hisse_gunu_gercek_fiyat_degildir():
    g = pd.bdate_range('2025-03-03', '2025-03-07')
    ham = ham_uret(g, hacim={'AKBNK.IS': [1, 1, 0, 1, 1]})
    w = genis(ham, takvim(ham))
    assert np.isnan(w.at[pd.Timestamp('2025-03-05'), 'AKBNK.IS'])


def test_try_ve_geri_donusum():
    w = pd.DataFrame({'USDTRY=X': [40.0], 'GC=F': [3110.35]})
    t = try_cevir(w, ['GC=F'])
    assert t.at[0, 'GC=F'] == pytest.approx(3110.35 * 40 / ONS_GRAM)   # 4.000 TL/gram
    assert orijinale_cevir(t, ['GC=F']).at[0, 'GC=F'] == pytest.approx(3110.35)


def test_zincirleme_temettu_olceklemesini_duzeltir():
    idx = pd.bdate_range('2025-01-01', periods=4)
    eski = pd.DataFrame({'AKBNK.IS': [100.0, 102.0, np.nan, np.nan]}, index=idx)
    yeni = pd.DataFrame({'AKBNK.IS': [90.0, 91.8, 93.6, 95.4]}, index=idx)   # Yahoo geçmişi 0,9 ile ölçeklemiş
    z, carpan, fark = zincirle(yeni, eski)
    assert carpan['AKBNK.IS'] == pytest.approx(102 / 91.8)
    assert z.iloc[2, 0] == pytest.approx(102 * 93.6 / 91.8)                # getiri korunur, seviye bağlanır
    assert fark['AKBNK.IS'] < 1e-9


def test_limit_ihlali_gun_sayisina_gore():
    idx = pd.bdate_range('2025-01-01', periods=4)
    d = pd.DataFrame({'X.IS': [100.0, np.nan, 150.0, 300.0]}, index=idx)
    g = d.notna()
    ihlal = limit_ihlalleri(d, g, ['X.IS'])
    assert list(ihlal.date) == [idx[3]]          # 2 günde +%50 mümkün (1,26² = 1,59), 1 günde ×2 değil


def test_yeni_gunler_uctan_uca():
    gunler = pd.bdate_range('2025-12-22', '2026-01-09')
    son = pd.Timestamp('2025-12-31')
    fiyat = {t: 100 * 1.01 ** np.arange(len(gunler)) for t in HARITA.index}
    fiyat['THYAO.IS'] = fiyat['THYAO.IS'].copy()
    fiyat['THYAO.IS'][gunler.get_loc(pd.Timestamp('2026-01-07'))] *= 1.6    # imkânsız sıçrama
    ham = ham_uret(gunler, fiyat=fiyat)
    # Kayıtlı geçmiş: aynı seri ama Yahoo yeniden ölçeklemeden önceki seviye (×2)
    cal = takvim(ham)
    w = genis(ham, cal)
    eski = (w.loc[:son] * 2)
    eski_gercek = eski.notna()
    s = yeni_gunler(ham, HARITA, eski, eski_gercek, son)

    akbnk = {d: (c, q) for a, d, c, ct, q in s['satirlar'] if a == 1}
    ilk_yeni = pd.Timestamp('2026-01-01').date()       # sahte veride 1 Ocak da işlem günü
    assert akbnk[ilk_yeni][0] == pytest.approx(eski.at[son, 'AKBNK.IS'] * 1.01)   # zincir: +%1, seviye ×2
    thy = {d: q for a, d, c, ct, q in s['satirlar'] if a == 2}
    assert thy[pd.Timestamp('2026-01-07').date()] == 'suspect'
    assert any(det['tur'] == 'limit_asimi' for a, d, r, det in s['sorunlar'])
    assert all(d > son.date() for a, d, *_ in s['satirlar'])                   # yalnız yeni günler
    altin = [ct for a, d, c, ct, q in s['satirlar'] if a == 5]
    usd = [ct for a, d, c, ct, q in s['satirlar'] if a == 4]
    assert altin[0] > 0 and usd[0] > 0
