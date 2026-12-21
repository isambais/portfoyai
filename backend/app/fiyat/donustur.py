"""Veri hattı kurallarının (notebooks/02_temizleme) canlı güncelleme için modül hâli.

Saf pandas: ağ ve veritabanı kullanmaz, bu yüzden doğrudan test edilir.

Girdi ("ham"): uzun tablo — date, ticker (Yahoo kodu), adj_close, close, volume, asset_type
Kurallar (defter 02 ile aynı):
  1. BIST takvimi = oy çokluğu (satırı olan hisselerin ≥ %50'sinde işlem var) ∪ XU100 günleri − iptal günleri
  2. Hisse satırı ancak takvimdeyse ve hacmi > 0 ise gerçek fiyattır
  3. Hisse dışı: hacim 0 ve değişim 0 → fiyat kopyası, atılır
  4. Yurt dışı varlık: d günü kapanışı d+1'de bilinir → +1 gün kaydır, takvime ileri doldur (18:30 kuralı)
  5. USD varlık × USD/TRY; altın ve gümüş ons → gram
  6. Hisse limit testi: iki gerçek fiyat arasındaki log hareket, aradaki gün sayısı × log(1,26)'yı aşamaz
"""
import numpy as np
import pandas as pd

ONS_GRAM = 31.1035
UST, ALT = np.log(1.26), np.log(0.74)          # günlük limit %20 + kademe payı
BIST_IPTAL = pd.DatetimeIndex(['2023-02-08'])  # deprem sonrası bütün işlemler iptal (Borsa İstanbul)
ESIK = {'crypto': .50, 'fx': .25, 'gold': .25, 'silver': .25, 'commodity': .25, 'index': .15}
KUR = 'USDTRY=X'


def bist_mi(ticker: str) -> bool:
    return ticker.endswith('.IS')


def takvim(ham: pd.DataFrame) -> pd.DatetimeIndex:
    """Kural 1: BIST işlem takvimi."""
    hisse = ham[ham.asset_type == 'stock']
    n_satir = hisse.groupby('date').ticker.nunique()
    n_islem = hisse[hisse.volume > 0].groupby('date').ticker.nunique()
    pay = (n_islem / n_satir).reindex(n_satir.index).fillna(0)
    oy = pd.DatetimeIndex(pay[pay >= 0.5].index)
    xu = pd.DatetimeIndex(ham.loc[ham.ticker == 'XU100.IS', 'date'].unique())
    return oy.union(xu).difference(BIST_IPTAL).sort_values()


def genis(ham: pd.DataFrame, cal: pd.DatetimeIndex) -> pd.DataFrame:
    """Kurallar 2–4: satır = BIST günü, sütun = varlık, değer = orijinal para biriminde düzeltilmiş kapanış.

    BIST varlıklarında gerçek fiyat olmayan gün NaN kalır; yurt dışı varlıklar ileri doldurulur
    (veri hattındaki gibi: o gün bilinen son değer, işlem yapılabilir sayılır).
    """
    h = ham.sort_values(['ticker', 'date'])
    bist = h[h.ticker.map(bist_mi)]
    bist = bist[bist.date.isin(cal) & ((bist.asset_type != 'stock') | (bist.volume > 0))]
    yab = h[~h.ticker.map(bist_mi)]
    degisim = yab.groupby('ticker').adj_close.pct_change()
    yab = yab[~((yab.volume == 0) & (degisim == 0))]

    pb = bist.pivot(index='date', columns='ticker', values='adj_close').reindex(cal)
    py = yab.pivot(index='date', columns='ticker', values='adj_close')
    py.index = py.index + pd.Timedelta(days=1)
    py = py.reindex(py.index.union(cal)).ffill().reindex(cal)
    return pd.concat([pb, py], axis=1)


def zincirle(yeni: pd.DataFrame, eski: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series, pd.Series]:
    """Yeni çekimi veritabanındaki seriye bağlar.

    Yahoo, her temettü ve bölünmede düzeltilmiş geçmişi yeniden ölçekler. Bu yüzden yeni çekim, eski kayıtla
    sabit bir oranda farklıdır. Her varlık için iki serinin de değeri olan SON ortak günde oran = eski / yeni
    hesaplanır ve yeni seri bu oranla çarpılır: o günden sonraki getiriler korunur, seviye eski kayda bağlanır.

    Döner: zincirlenmiş tablo, varlık başına çarpan, örtüşen günlerdeki en büyük göreli fark (bilgi amaçlı).
    """
    ortak = yeni.index.intersection(eski.index)
    carpan = pd.Series(1.0, index=yeni.columns)
    fark = {}
    for t in yeni.columns:
        if t not in eski.columns:
            continue
        iki = yeni.loc[ortak, t].notna() & eski.loc[ortak, t].notna()
        if not iki.any():
            continue
        gun = iki[iki].index.max()
        carpan[t] = eski.at[gun, t] / yeni.at[gun, t]
        z = yeni.loc[ortak, t][iki] * carpan[t]
        fark[t] = float((z / eski.loc[ortak, t][iki] - 1).abs().max())
    return yeni.mul(carpan, axis=1), carpan, pd.Series(fark, dtype=float)


def limit_ihlalleri(deger: pd.DataFrame, gercek: pd.DataFrame, hisseler: list[str]) -> pd.DataFrame:
    """Kural 6: aradaki işlem günü sayısına göre imkânsız hareketler (yalnız hisseler).

    deger: zincirlenmiş seviye, gercek: o gün gerçek fiyat var mı. Döner: date, ticker, gun, logr.
    """
    poz = pd.Series(np.arange(len(deger.index)), index=deger.index)
    satirlar = []
    for t in hisseler:
        if t not in deger.columns:
            continue
        s = deger[t][gercek[t]].dropna()
        if len(s) < 2:
            continue
        gun = poz[s.index].diff()
        logr = np.log(s).diff()
        asan = (logr > gun * UST) | (logr < gun * ALT)
        for d in s.index[asan.to_numpy()]:
            satirlar.append(dict(date=d, ticker=t, gun=int(gun[d]), logr=float(logr[d])))
    return pd.DataFrame(satirlar, columns=['date', 'ticker', 'gun', 'logr'])


def sicrama_isaretleri(deger: pd.DataFrame, turler: dict[str, str]) -> pd.DataFrame:
    """Hisse dışı varlıklarda türe göre eşiği aşan günlük değişim: silinmez, yalnız işaretlenir."""
    satirlar = []
    for t, tur in turler.items():
        if tur == 'stock' or t not in deger.columns or tur not in ESIK:
            continue
        r = deger[t].pct_change(fill_method=None)
        for d in r.index[(r.abs() > ESIK[tur]).to_numpy()]:
            satirlar.append(dict(date=d, ticker=t, degisim=float(r[d]), esik=ESIK[tur]))
    return pd.DataFrame(satirlar, columns=['date', 'ticker', 'degisim', 'esik'])


def try_cevir(deger: pd.DataFrame, usd: list[str]) -> pd.DataFrame:
    """Kural 5: TL karşılığı. USD varlık × o satırdaki USD/TRY; altın ve gümüş ons → gram."""
    t = deger.copy()
    usd = [c for c in usd if c in t.columns]
    t[usd] = deger[usd].mul(deger[KUR], axis=0)
    gram = [c for c in ('GC=F', 'SI=F') if c in t.columns]
    t[gram] = t[gram] / ONS_GRAM
    return t


def orijinale_cevir(try_px: pd.DataFrame, usd: list[str]) -> pd.DataFrame:
    """try_cevir'in tersi: TL fiyattan orijinal para birimine (geçmiş yüklemede prices_daily.close için)."""
    o = try_px.copy()
    usd = [c for c in usd if c in o.columns]
    o[usd] = try_px[usd].div(try_px[KUR], axis=0)
    gram = [c for c in ('GC=F', 'SI=F') if c in o.columns]
    o[gram] = o[gram] * ONS_GRAM
    return o
