"""Simülatör · "Paramı nerede tutsam?" (UC-28 · FR-069 – FR-071): aynı para 7 farklı yerde tutulsaydı bugün ne olurdu.

Gerçek veriyle, aylık adımlarla hesaplanır (her ay önce o ayın getirisi eklenir, sonra aylık ekleme yatırılır):
  PortföyAI  : klasik modelin (maks-Sharpe, dengeli profil) her ay sonu yeniden dağıttığı sepet; komisyon + kayma düşülür
  Gram altın : ay sonu fiyatları; alış ve satışta %0,5 fark düşülür
  BIST 100   : endeksin ay sonu değeri
  Mevduat    : TCMB ağırlıklı ortalama fonlama faizi, %15 stopaj düşülmüş (mevduat faizine yakın bir ölçü)
  Dolar      : dolar/TL kuru
  Euro       : euro/TL kuru
  Yastık altı: getiri yok
"Alım gücüyle" değerler TÜFE'ye bölünür (başlangıç ayı fiyatlarıyla). Yalnız o gün bilinen veriler kullanılır.
"""
import json
import time
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.emir.hesap import ORAN
from app.makro.depo import seri_degerleri, tufe_degerleri
from app.modeller import Kullanici
from app.oneri import markowitz
from app.oneri.risk import KATSAYI

router = APIRouter(prefix='/api/v1/simulasyon', tags=['simülatör'])

AI_EVREN = ['XU100', 'XU030', 'XAU_G', 'XAG_G', 'USDTRY', 'EURTRY', 'BRENT', 'SPX', 'BTC', 'ETH']
ALTIN_FARK = 0.005          # alışta ve satışta
STOPAJ = 0.15
EN_COK_YIL = 10
SECENEKLER = [              # kod, ad, not
    ('portfoyai', 'PortföyAI', 'Klasik model her ay yeniden dağıtır, masraflar düşülmüş'),
    ('altin', 'Gram altın', 'Alış-satış farkı düşülmüş'),
    ('xu100', 'BIST 100', 'Borsa endeksi'),
    ('mevduat', 'Mevduat', 'Stopaj düşülmüş net faiz'),
    ('usd', 'Dolar', 'Kur farkı'),
    ('eur', 'Euro', 'Kur farkı'),
    ('yastik', 'Yastık altı', 'Hiç getirisi yok'),
]


class Secenek(BaseModel):
    key: str
    name: str
    note: str
    nominal: list[float]
    real: list[float]


class Sonuc(BaseModel):
    results: list[Secenek]
    invested: float
    investedReal: float          # noqa: N815  (mobil arayüzle aynı ad)
    cpi: list[float]
    months: int
    baslangic: date
    bitis: date
    yillik_enflasyon: float | None   # dönemin yıllık ortalama enflasyonu (%)


_ONBELLEK: dict = {}


async def _gunluk(db, son: date) -> pd.DataFrame:
    rows = (await db.execute(text(
        "SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND a.symbol = ANY(:s) AND p.trade_date BETWEEN :b AND :g"),
        {'s': AI_EVREN, 'b': son - timedelta(days=366 * (EN_COK_YIL + 1) + 60), 'g': son})).all()
    df = pd.DataFrame(rows, columns=['s', 'd', 'p'])
    if df.empty:
        return pd.DataFrame()
    df['p'] = df.p.astype(float)
    df['d'] = pd.to_datetime(df.d)
    px = df.pivot(index='d', columns='s', values='p').sort_index()
    takvim = px.index[px['XU100'].notna()] if 'XU100' in px else px.index
    return px.ffill().reindex(takvim)


def _ai_getirileri(px: pd.DataFrame, aylar: pd.DatetimeIndex) -> pd.Series:
    """Her ay sonu son 1 yılın fiyatlarıyla dağıt, ertesi ay sonuna kadar tut; devir kadar masraf düş."""
    aylik = px.loc[aylar]
    r = pd.Series(np.nan, index=aylar)
    onceki: pd.Series | None = None
    for i in range(len(aylar) - 1):
        pencere = px.loc[:aylar[i]].dropna(axis=1, how='all')
        if len(pencere) < markowitz.PENCERE + 5:
            continue
        w = markowitz.maks_sharpe_ayrinti(pencere.iloc[-(markowitz.PENCERE + 5):], KATSAYI['dengeli'])['w']
        w = w[w > 1e-6]
        g = (aylik.iloc[i + 1][w.index] / aylik.iloc[i][w.index] - 1).fillna(0)
        if onceki is None:
            devir = float(w.sum())
        else:
            hepsi = w.index.union(onceki.index)
            devir = float((w.reindex(hepsi).fillna(0) - onceki.reindex(hepsi).fillna(0)).abs().sum())
        r.iloc[i + 1] = float((w * g).sum()) - float(ORAN) * devir
        kayan = w * (1 + g)                                  # ay sonunda paylar fiyatla kayar
        onceki = kayan / max(float(kayan.sum()) + (1 - float(w.sum())), 1e-9)
    return r


async def _veri(db) -> dict | None:
    son = await db.scalar(text("SELECT max(p.trade_date) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                               "WHERE a.symbol = 'XU100' AND p.is_current"))
    if son is None:
        return None
    if _ONBELLEK.get('son') == son and _ONBELLEK.get('t', 0) > time.monotonic() - 3600:
        return _ONBELLEK['v']
    px = await _gunluk(db, son)
    if px.empty:
        return None
    aylar = pd.DatetimeIndex(px.groupby(px.index.to_period('M')).tail(1).index)   # her ayın son işlem günü (+ bugün)
    aylik = px.loc[aylar]
    g = pd.DataFrame({
        'altin': aylik.get('XAU_G', pd.Series(np.nan, index=aylar)).pct_change(fill_method=None),
        'xu100': aylik.get('XU100', pd.Series(np.nan, index=aylar)).pct_change(fill_method=None),
        'usd': aylik.get('USDTRY', pd.Series(np.nan, index=aylar)).pct_change(fill_method=None),
        'eur': aylik.get('EURTRY', pd.Series(np.nan, index=aylar)).pct_change(fill_method=None),
        'yastik': 0.0,
    }, index=aylar)
    g['portfoyai'] = _ai_getirileri(px, aylar)

    faiz = pd.Series({pd.Timestamp(t).tz_localize(None): v for t, v in await seri_degerleri(db, 'fonlama', son)}, dtype=float)
    faiz_ay = faiz.groupby(faiz.index.to_period('M')).mean() if len(faiz) else pd.Series(dtype=float)
    yillik = faiz_ay.reindex(aylar.to_period('M')).ffill().fillna(0).to_numpy()
    g['mevduat'] = yillik / 100 * (1 - STOPAJ) / 12

    tufe = pd.Series({(pd.Timestamp(t).tz_localize(None) - pd.Timedelta(days=10)).to_period('M'): v
                      for t, v in await tufe_degerleri(db, son)}, dtype=float)
    tufe = tufe[~tufe.index.duplicated(keep='last')].sort_index()
    endeks = tufe.reindex(aylar.to_period('M'))
    if len(tufe) >= 2:                                   # henüz açıklanmamış son aylar: son aylık artışla uzatılır
        artis = float(tufe.iloc[-1] / tufe.iloc[-2])
        for i in range(len(endeks)):
            if np.isnan(endeks.iloc[i]) and i > 0 and not np.isnan(endeks.iloc[i - 1]):
                endeks.iloc[i] = endeks.iloc[i - 1] * artis
    v = dict(aylar=aylar, getiri=g, tufe=endeks.to_numpy(dtype=float), son=son)
    _ONBELLEK.update(son=son, t=time.monotonic(), v=v)
    return v


@router.get('/nerede', response_model=Sonuc, summary='Aynı para 7 farklı yerde tutulsaydı (gerçek aylık veriyle)')
async def nerede(baslangic: float = Query(10_000, ge=0, le=10_000_000), aylik: float = Query(1_000, ge=0, le=1_000_000),
                 yil: int = Query(3, ge=1, le=EN_COK_YIL),
                 k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    if baslangic + aylik <= 0:
        raise HTTPException(422, 'Bir tutar gir.')
    v = await _veri(db)
    M = yil * 12
    if v is None or len(v['aylar']) < M + 1:
        raise HTTPException(409, 'Bu süre için yeterli fiyat geçmişi yok.')
    aylar = v['aylar'][-(M + 1):]
    g = v['getiri'].iloc[-(M + 1):]
    if g[['portfoyai', 'altin', 'xu100', 'usd', 'eur']].iloc[1:].isna().any().any():
        raise HTTPException(409, 'Bu süre için yeterli fiyat geçmişi yok.')
    t = v['tufe'][-(M + 1):]
    cpi = (t / t[0]) if np.isfinite(t).all() and t[0] > 0 else np.ones(M + 1)

    sonuc = []
    for kod, ad, not_ in SECENEKLER:
        r = g[kod].to_numpy(dtype=float)
        giris = (1 - ALTIN_FARK) if kod == 'altin' else 1.0
        n = [baslangic * giris]
        for m in range(1, M + 1):
            n.append(n[-1] * (1 + r[m]) + aylik * giris)
        if kod == 'altin':
            n = [x * (1 - ALTIN_FARK) for x in n]          # bugün satılsa eline geçen
        sonuc.append(Secenek(key=kod, name=ad, note=not_, nominal=[round(x, 2) for x in n],
                             real=[round(x / c, 2) for x, c in zip(n, cpi)]))
    yatirilan_reel = baslangic + sum(aylik / c for c in cpi[1:])
    yillik_enf = round((float(cpi[-1]) ** (12 / M) - 1) * 100, 1) if cpi[-1] != 1 else None
    return Sonuc(results=sonuc, invested=round(baslangic + aylik * M, 2), investedReal=round(yatirilan_reel, 2),
                 cpi=[round(float(c), 6) for c in cpi], months=M, baslangic=aylar[0].date(), bitis=aylar[-1].date(),
                 yillik_enflasyon=yillik_enf)


# ── Masraf hesapla (UC-33 · FR-084 / FR-085) ──
# Oranlar config/masraf_oranlari.json'da; örnek yıllık getiriler gerçek veriden (son 3 yıl ya da güncel faiz).
ORAN_DOSYASI = Path(__file__).resolve().parents[3] / 'config' / 'masraf_oranlari.json'
KAYNAK_ADI = {'XU100': 'BIST 100', 'XAU_G': 'gram altın', 'USDTRY': 'dolar', 'EURTRY': 'euro'}
GETIRI_KOLONU = {'XU100': 'xu100', 'XAU_G': 'altin', 'USDTRY': 'usd', 'EURTRY': 'eur'}


def _oran_dosyasi() -> dict:
    return json.loads(ORAN_DOSYASI.read_text(encoding='utf-8'))


class TurOrani(BaseModel):
    kod: str
    ad: str
    komisyon: float
    fark: float
    ucret: float
    stopaj: float
    al_sat: bool
    ornek_getiri: float          # yıllık %, masraflardan önce
    getiri_kaynagi: str          # örnek getirinin nereden geldiği


class Oranlar(BaseModel):
    gecerlilik: str
    turler: list[TurOrani]


async def _oranlar(db) -> Oranlar:
    o = _oran_dosyasi()
    v = await _veri(db)
    son = await db.scalar(text("SELECT max(trade_date) FROM prices_daily WHERE is_current"))
    faiz = await seri_degerleri(db, 'fonlama', son) if son else []
    turler = []
    for kod, x in o['turler'].items():
        getiri, kaynak = float(x['ornek_getiri']), 'Örnek değer'
        k = x.get('kaynak')
        if k in GETIRI_KOLONU and v is not None:
            r = v['getiri'][GETIRI_KOLONU[k]].iloc[-36:].dropna()
            if len(r) >= 30:
                getiri = round((float(np.prod(1 + r.to_numpy())) ** (12 / len(r)) - 1) * 100)
                kaynak = f'Son 3 yılda {KAYNAK_ADI[k]} yılda ortalama'
        elif k == 'fonlama' and faiz:
            getiri, kaynak = round(faiz[-1][1]), 'Güncel TCMB faizi'
        turler.append(TurOrani(kod=kod, ad=x['ad'], komisyon=x['komisyon'], fark=x['fark'], ucret=x['ucret'],
                               stopaj=x['stopaj'], al_sat=x['al_sat'], ornek_getiri=max(0.0, getiri), getiri_kaynagi=kaynak))
    return Oranlar(gecerlilik=o['gecerlilik'], turler=turler)


class Kalem(BaseModel):
    kod: str            # commission | spread | fundFee | stopaj
    ad: str
    neden: str
    tl: float


class MasrafSonucu(BaseModel):
    tur: str
    brut: float
    net: float
    toplam_masraf: float
    kalemler: list[Kalem]
    tur_sayisi: float
    net_yillik: float
    masraf_payi: float


class Masraf(BaseModel):
    para: str                         # tutarların para birimi: TRY | USD | EUR
    kur: float                        # 1 birim = kaç TL (bugünkü kur; TRY'de 1)
    sonuc: MasrafSonucu
    sakin: MasrafSonucu | None        # yılda 1 kez al-sat yapsaydı
    digerleri: list[MasrafSonucu]     # aynı tutar ve süre, her tür kendi örnek getirisiyle; nete göre sıralı


def _yuzde(v: float) -> str:
    return f'{v * 100:.2f}'.rstrip('0').rstrip('.').replace('.', ',')


def masraf_hesapla(r: TurOrani, tutar: float, ay: int, brut_yillik: float, islem: int) -> MasrafSonucu:
    """brüt = tutar × ((1 + yıllık)^(ay/12) − 1); tur = al-sat × ay/12 (en az 1); komisyon her turda alış + satış;
    alış-satış farkı her turda; yönetim ücreti yıllık; stopaj masraflardan sonra kalan kazançtan."""
    yil = ay / 12
    brut = tutar * ((1 + brut_yillik / 100) ** yil - 1)
    tur = max(1.0, islem * yil) if r.al_sat else 1.0
    kom, fark, ucret = tutar * r.komisyon * 2 * tur, tutar * r.fark * tur, tutar * r.ucret * yil
    stopaj = max(0.0, brut - kom - fark - ucret) * r.stopaj
    kalemler = [k for k in [
        Kalem(kod='commission', ad='Komisyon', neden=f'Aracı kurumun her alım ve satımda aldığı ücret (%{_yuzde(r.komisyon)})', tl=kom),
        Kalem(kod='spread', ad='Alış-satış farkı', neden=f'Alırken pahalı, satarken ucuz fiyat (%{_yuzde(r.fark)} her turda)', tl=fark),
        Kalem(kod='fundFee', ad='Yönetim ücreti', neden=f'Fonu yöneten şirketin yıllık ücreti (%{_yuzde(r.ucret)})', tl=ucret),
        Kalem(kod='stopaj', ad='Stopaj (vergi)', neden=f'Kazançtan devletin kestiği vergi (%{_yuzde(r.stopaj)})', tl=stopaj),
    ] if k.tl > 0.005]
    toplam = sum(k.tl for k in kalemler)
    net = brut - toplam
    net_yillik = (max(0.0001, (tutar + net) / tutar) ** (1 / yil) - 1) * 100
    return MasrafSonucu(tur=r.kod, brut=round(brut, 2), net=round(net, 2), toplam_masraf=round(toplam, 2),
                        kalemler=[Kalem(**{**k.model_dump(), 'tl': round(k.tl, 2)}) for k in kalemler], tur_sayisi=tur,
                        net_yillik=round(net_yillik, 2), masraf_payi=round(toplam / brut * 100, 1) if brut > 0 else 0.0)


@router.get('/masraf/oranlar', response_model=Oranlar, summary='Masraf ve vergi oranları + gerçek veriden örnek getiriler')
async def masraf_oranlari(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _oranlar(db)


@router.get('/masraf', response_model=Masraf, summary='Kazancın ne kadarı masrafa ve vergiye gider')
async def masraf(tur: str = 'hisse', tutar: float = Query(10_000, gt=0, le=1_000_000_000), ay: int = Query(12, ge=1, le=120),
                 brut: float = Query(35, ge=0, le=100), islem: int = Query(2, ge=1, le=24),
                 para: str = Query('TRY', pattern='^(TRY|USD|EUR)$'),
                 k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    # Tutar dolar ya da euro girilebilir. Masraflar tutarla doğru orantılı olduğundan sonuçlar aynı para biriminde döner;
    # kur yalnız TL karşılığını göstermek için (bugünkü kapanış).
    kur = 1.0
    if para != 'TRY':
        kur = await db.scalar(text(
            "SELECT p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id WHERE a.symbol = :s AND p.is_current "
            "AND p.quality <> 'suspect' ORDER BY p.trade_date DESC LIMIT 1"), {'s': 'USDTRY' if para == 'USD' else 'EURTRY'})
        if not kur:
            raise HTTPException(409, 'Kur bilgisi henüz yok. TL ile dene.')
        kur = float(kur)
    o = await _oranlar(db)
    turler = {t.kod: t for t in o.turler}
    if tur not in turler:
        raise HTTPException(422, 'Bilinmeyen yatırım türü.')
    r = turler[tur]
    sonuc = masraf_hesapla(r, tutar, ay, brut, islem)
    sakin = masraf_hesapla(r, tutar, ay, brut, 1) if r.al_sat and islem > 1 else None
    digerleri = sorted((masraf_hesapla(t, tutar, ay, t.ornek_getiri, 2) for t in o.turler), key=lambda x: -x.net)
    return Masraf(para=para, kur=round(kur, 4), sonuc=sonuc, sakin=sakin, digerleri=digerleri)


# ── Ya şöyle yapsaydım? (UC-30 · FR-077 / FR-078) ──
# Portföyün KOPYASI üzerinde deneme: başlangıç dağılımı gerçek pozisyonlardan, geçmiş gerçek ay sonu fiyatlarla
# (her ay dağılım korunur = aylık dengeleme). Kaydedilen denemeler whatif_trials tablosunda.
EN_FAZLA_PAY = 40
GRUP = {'stock': 'Hisse senetleri', 'gold': 'Altın ve gümüş', 'silver': 'Altın ve gümüş', 'fx': 'Döviz',
        'commodity': 'Diğer', 'crypto': 'Diğer', 'index': 'Diğer'}
SENTETIK = {'MEVDUAT': ('Mevduat', 'Faiz ve fon'), 'NAKIT': ('Nakit', 'Faiz ve fon')}


class IkizVarlik(BaseModel):
    kod: str
    ad: str
    grup: str


class IkizPortfoy(BaseModel):
    portfoy_id: uuid.UUID | None
    ad: str | None
    deger: float                     # portföyün bugünkü değeri (TL); boşsa 10.000 ile denenir
    agirliklar: dict[str, int]       # {kod: yüzde}, toplam 100


class IkizIstek(BaseModel):
    agirliklar: dict[str, int]
    karsilastir: dict[str, int] | None = None
    yil: int = Field(3, ge=1, le=EN_COK_YIL)
    baslangic: float = Field(10_000, gt=0, le=1_000_000_000)


class IkizOlcu(BaseModel):
    toplam: float          # %
    yillik: float          # %
    en_kotu: float         # en derin düşüş %
    riske_gore: float      # yıllık ortalama fazla getiri ÷ oynaklık (risksiz: mevduat)


class IkizSeri(BaseModel):
    degerler: list[float]
    olcu: IkizOlcu


class IkizSonuc(BaseModel):
    aylar: list[date]
    deneme: IkizSeri
    karsilastirma: IkizSeri | None


class Deneme(BaseModel):
    id: uuid.UUID
    ad: str
    agirliklar: dict[str, int]
    tarih: datetime


class DenemeIstek(BaseModel):
    ad: str = Field(min_length=1, max_length=40)
    agirliklar: dict[str, int]


async def _ikiz_evreni(db) -> dict[str, IkizVarlik]:
    rows = (await db.execute(text("SELECT symbol, name, asset_type FROM assets WHERE tradable AND asset_type <> 'index' "
                                  'ORDER BY asset_type, symbol'))).all()
    v = {s: IkizVarlik(kod=s, ad=ad, grup=GRUP.get(t, 'Diğer')) for s, ad, t in rows}
    v.update({k: IkizVarlik(kod=k, ad=a, grup=g) for k, (a, g) in SENTETIK.items()})
    return v


def _dogrula(w: dict[str, int], evren: dict[str, IkizVarlik]) -> None:
    w = {k: v for k, v in w.items() if v}
    if any(k not in evren for k in w):
        raise HTTPException(422, 'Bilinmeyen varlık.')
    if any(v < 0 or v > EN_FAZLA_PAY for v in w.values()):
        raise HTTPException(422, f'Tek varlık en fazla %{EN_FAZLA_PAY} olabilir.')
    if sum(w.values()) != 100:
        raise HTTPException(422, 'Toplam %100 olmalı.')
    if len(w) < 2:
        raise HTTPException(422, 'En az 2 varlık olmalı.')


def _yuzdele(pay: dict[str, float]) -> dict[str, int]:
    """Oranları toplamı tam 100 olan tam sayılara çevirir (en büyük kalan yöntemi)."""
    ham = {k: v * 100 for k, v in pay.items() if v > 0.004}
    tam = {k: int(v) for k, v in ham.items()}
    for k in sorted(ham, key=lambda x: -(ham[x] - tam[x]))[:max(0, 100 - sum(tam.values()))]:
        tam[k] += 1
    return {k: v for k, v in tam.items() if v > 0}


@router.get('/ikiz/varliklar', response_model=list[IkizVarlik], summary='Denemeye eklenebilecek varlıklar')
async def ikiz_varliklar(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return list((await _ikiz_evreni(db)).values())


@router.get('/ikiz/portfoy', response_model=IkizPortfoy, summary='Portföyün bugünkü dağılımı (denemenin başlangıcı)')
async def ikiz_portfoy(portfoy_id: uuid.UUID | None = None, k: Kullanici = Depends(aktif_kullanici),
                       db: AsyncSession = Depends(oturum_al)):
    from app.api.portfoyler import _sahip_olunan
    from app.emir.hesap import bugun
    from app.modeller import Portfoy
    from app.oneri.uret import mevcut_agirlik
    if portfoy_id is None:
        portfoy_id = await db.scalar(text('SELECT id FROM portfolios WHERE user_id = :u AND deleted_at IS NULL '
                                          'ORDER BY created_at LIMIT 1'), {'u': k.id})
    if portfoy_id is None:
        return IkizPortfoy(portfoy_id=None, ad=None, deger=10_000, agirliklar={'XAU_G': 40, 'USDTRY': 30, 'MEVDUAT': 30})
    p: Portfoy = await _sahip_olunan(db, portfoy_id, k)
    w0, deger = await mevcut_agirlik(db, p, bugun())
    sembol = dict((await db.execute(text('SELECT id, symbol FROM assets WHERE id = ANY(:i)'), {'i': list(w0)})).all())
    pay = {sembol[a]: v for a, v in w0.items() if a in sembol}
    pay['NAKIT'] = max(0.0, 1 - sum(pay.values()))
    return IkizPortfoy(portfoy_id=p.id, ad=p.name, deger=round(deger, 2) if deger > 0 else 10_000, agirliklar=_yuzdele(pay))


async def _aylik_getiriler(db, kodlar: list[str], yil: int) -> tuple[list[date], pd.DataFrame]:
    son = await db.scalar(text("SELECT max(p.trade_date) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                               "WHERE a.symbol = 'XU100' AND p.is_current"))
    if son is None:
        raise HTTPException(409, 'Fiyat geçmişi henüz yok.')
    gercek = [x for x in kodlar if x not in SENTETIK]
    rows = (await db.execute(text(
        "SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND a.symbol = ANY(:s) AND p.trade_date BETWEEN :b AND :g"),
        {'s': gercek + ['XU100'], 'b': son - timedelta(days=366 * yil + 45), 'g': son})).all()
    df = pd.DataFrame(rows, columns=['s', 'd', 'p'])
    df['p'] = df.p.astype(float)
    df['d'] = pd.to_datetime(df.d)
    px = df.pivot(index='d', columns='s', values='p').sort_index()
    px = px.ffill().reindex(px.index[px['XU100'].notna()])
    aylar = pd.DatetimeIndex(px.groupby(px.index.to_period('M')).tail(1).index)[-(yil * 12 + 1):]
    if len(aylar) < yil * 12 + 1:
        raise HTTPException(409, f'Son {yil} yıl için yeterli fiyat geçmişi yok.')
    aylik = px.reindex(columns=gercek).loc[aylar]
    eksik = [x for x in gercek if aylik[x].iloc[0] != aylik[x].iloc[0] or aylik[x].isna().any()]
    if eksik:
        adlar = dict((await db.execute(text('SELECT symbol, name FROM assets WHERE symbol = ANY(:s)'), {'s': eksik})).all())
        raise HTTPException(409, f'{", ".join(adlar.get(x, x) for x in eksik)} için son {yil} yılın fiyatı yok. Daha kısa süre seç.')
    g = aylik.pct_change(fill_method=None)
    faiz = pd.Series({pd.Timestamp(t).tz_localize(None): v for t, v in await seri_degerleri(db, 'fonlama', son)}, dtype=float)
    faiz_ay = faiz.groupby(faiz.index.to_period('M')).mean() if len(faiz) else pd.Series(dtype=float)
    yillik = faiz_ay.reindex(aylar.to_period('M')).ffill().fillna(0).to_numpy()
    g['MEVDUAT'] = yillik / 100 * (1 - STOPAJ) / 12
    g['NAKIT'] = 0.0
    g['_rf'] = yillik / 100 / 12
    return [a.date() for a in aylar], g


def _seri(w: dict[str, int], g: pd.DataFrame, baslangic: float) -> IkizSeri:
    v = [baslangic]
    for m in range(1, len(g)):
        v.append(v[-1] * (1 + sum(p / 100 * float(g[k].iloc[m]) for k, p in w.items() if p)))
    s = np.array(v)
    r = s[1:] / s[:-1] - 1
    rf = g['_rf'].to_numpy()[1:]
    tepe = np.maximum.accumulate(s)
    sd = float(r.std())
    return IkizSeri(degerler=[round(x, 2) for x in v], olcu=IkizOlcu(
        toplam=round((s[-1] / s[0] - 1) * 100, 1), yillik=round(((s[-1] / s[0]) ** (12 / len(r)) - 1) * 100, 1),
        en_kotu=round(float((s / tepe - 1).min()) * 100, 1),
        riske_gore=round(float((r - rf).mean()) / sd * np.sqrt(12), 2) if sd > 0 else 0.0))


@router.post('/ikiz/hesapla', response_model=IkizSonuc, summary='Deneme dağılımı geçmişte nasıl giderdi (gerçek aylık fiyatlarla)')
async def ikiz_hesapla(istek: IkizIstek, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    evren = await _ikiz_evreni(db)
    _dogrula(istek.agirliklar, evren)
    if istek.karsilastir:
        _dogrula(istek.karsilastir, evren)
    kodlar = sorted({x for x, p in {**istek.agirliklar, **(istek.karsilastir or {})}.items() if p})
    aylar, g = await _aylik_getiriler(db, kodlar, istek.yil)
    return IkizSonuc(aylar=aylar, deneme=_seri(istek.agirliklar, g, istek.baslangic),
                     karsilastirma=_seri(istek.karsilastir, g, istek.baslangic) if istek.karsilastir else None)


@router.get('/ikiz/denemeler', response_model=list[Deneme], summary='Kaydedilen denemeler')
async def denemeler(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    rows = (await db.execute(text('SELECT id, name, weights, created_at FROM whatif_trials WHERE user_id = :u '
                                  'ORDER BY created_at DESC LIMIT 50'), {'u': k.id})).all()
    return [Deneme(id=i, ad=a, agirliklar=w, tarih=t) for i, a, w, t in rows]


@router.post('/ikiz/denemeler', response_model=Deneme, status_code=201, summary='Denemeyi kaydet (FR-078)')
async def deneme_kaydet(istek: DenemeIstek, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    _dogrula(istek.agirliklar, await _ikiz_evreni(db))
    say = await db.scalar(text('SELECT count(*) FROM whatif_trials WHERE user_id = :u'), {'u': k.id})
    if say >= 50:
        raise HTTPException(409, 'En fazla 50 deneme kaydedebilirsin. Eskilerden birini sil.')
    w = {x: p for x, p in istek.agirliklar.items() if p}
    i, t = (await db.execute(text('INSERT INTO whatif_trials (user_id, name, weights) VALUES (:u, :a, CAST(:w AS jsonb)) '
                                  'RETURNING id, created_at'), {'u': k.id, 'a': istek.ad.strip(), 'w': json.dumps(w)})).one()
    await db.commit()
    return Deneme(id=i, ad=istek.ad.strip(), agirliklar=w, tarih=t)


@router.delete('/ikiz/denemeler/{deneme_id}', status_code=204, summary='Denemeyi sil')
async def deneme_sil(deneme_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    n = (await db.execute(text('DELETE FROM whatif_trials WHERE id = :i AND user_id = :u'), {'i': deneme_id, 'u': k.id})).rowcount
    if not n:
        raise HTTPException(404, 'Deneme bulunamadı.')
    await db.commit()


# ── Stres testi (UC-31 · FR-079 / FR-080) ─────────────────────────────────────
# "Piyasada sert bir şey olursa portföyüm ne olur?"
# Her varlığın 4 şoka DUYARLILIĞI son 3 yılın aylık getirilerinden çok değişkenli regresyonla bulunur:
#   varlık getirisi ≈ a + b_usd·dolar + b_gold·ons altın($) + b_bist·BIST 100 + b_rate·faiz değişimi (puan)
# Gram altın = ons × dolar olduğundan onun, doların ve BIST 100'ün duyarlılığı tanım gereği bellidir.
# Geçmiş krizler: o dönemin gerçek fiyat hareketleri hem şok olarak hem de "gerçekte ne olurdu" diye uygulanır.
FAKTORLER = ('usd', 'gold', 'bist', 'rate')
YAPISAL = {'USDTRY': {'usd': 1.0}, 'XAU_G': {'usd': 1.0, 'gold': 1.0}, 'XU100': {'bist': 1.0}, 'MEVDUAT': {}, 'NAKIT': {}}
STRES_AY = 36
STRES_EN_AZ_AY = 18
HAZIR_SENARYOLAR = [
    ('usd', 'Dolar %20 artarsa', 'Kur bir anda sıçrarsa', 'cash-outline', {'usd': 20}),
    ('gold', 'Altın %15 düşerse', 'Altın sert değer kaybederse', 'diamond-outline', {'gold': -15}),
    ('bist', 'Borsa %25 düşerse', 'Hisseler toptan çökerse', 'trending-down-outline', {'bist': -25}),
    ('rate', 'Faiz 5 puan artarsa', 'Merkez Bankası sıkılaştırırsa', 'stats-chart-outline', {'rate': 5}),
]
GECMIS_DONEMLER = [          # id, başlık, tarih yazısı, başlangıç, bitiş (değerler veriden okunur)
    ('2018', '2018 kur krizi', 'Ağustos 2018', date(2018, 7, 31), date(2018, 8, 31)),
    ('2020', 'Pandemi şoku', 'Mart 2020', date(2020, 2, 28), date(2020, 3, 31)),
    ('2021', '2021 kur krizi', 'Kasım 2021', date(2021, 10, 29), date(2021, 11, 30)),
    ('2023', 'Seçim sonrası kur', 'Haziran 2023', date(2023, 5, 31), date(2023, 6, 30)),
]
FAKTOR_AD = {'usd': 'Dolar', 'gold': 'Altın', 'bist': 'Borsa', 'rate': 'Faiz'}


class Sok(BaseModel):
    usd: float = Field(0, ge=-90, le=300)
    gold: float = Field(0, ge=-90, le=300)
    bist: float = Field(0, ge=-90, le=300)
    rate: float = Field(0, ge=-50, le=50)


class Senaryo(BaseModel):
    id: str
    baslik: str
    aciklama: str
    ikon: str
    sok: Sok
    gecmis: bool                 # gerçekten yaşanmış dönem mi
    baslangic: date | None = None
    bitis: date | None = None


class StresIstek(BaseModel):
    agirliklar: dict[str, int]
    deger: float = Field(10_000, gt=0, le=1_000_000_000)
    sok: Sok
    donem: str | None = None     # geçmiş senaryo id'si: varsa o dönemin gerçek fiyatlarıyla da hesaplanır


class StresVarlik(BaseModel):
    kod: str
    ad: str
    deger: float                 # TL
    yuzde: float                 # şok sonrası tahmini değişim %
    tl: float
    parcalar: dict[str, float]   # her şokun katkısı (%)
    duyarlilik: dict[str, float]
    kaynak: str                  # 'tanim' (kesin), 'gecmis' (regresyon), 'varsayim' (yeterli geçmiş yok)
    gercek: float | None = None  # seçilen geçmiş dönemde gerçekte ne kadar değişti (%)


class StresSonuc(BaseModel):
    varliklar: list[StresVarlik]
    toplam_tl: float
    toplam_yuzde: float
    sonra: float
    ay: int                      # duyarlılıkların hesaplandığı ay sayısı
    gercek_tl: float | None = None
    gercek_yuzde: float | None = None
    gercek_eksik: list[str] = []  # o dönemde fiyatı olmayan varlıklar


async def _stres_fiyatlar(db, kodlar: list[str], bas: date) -> tuple[pd.DataFrame, pd.Series, date]:
    son = await db.scalar(text("SELECT max(p.trade_date) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
                               "WHERE a.symbol = 'XU100' AND p.is_current"))
    if son is None:
        raise HTTPException(409, 'Fiyat geçmişi henüz yok.')
    semboller = sorted({*[x for x in kodlar if x not in SENTETIK], 'XU100', 'USDTRY', 'XAU_G'})
    rows = (await db.execute(text(
        "SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND a.symbol = ANY(:s) AND p.trade_date BETWEEN :b AND :g"),
        {'s': semboller, 'b': bas, 'g': son})).all()
    df = pd.DataFrame(rows, columns=['s', 'd', 'p'])
    df['p'] = df.p.astype(float)
    df['d'] = pd.to_datetime(df.d)
    px = df.pivot(index='d', columns='s', values='p').sort_index().reindex(columns=semboller)
    px = px.ffill().reindex(px.index[px['XU100'].notna()])
    faiz = pd.Series({pd.Timestamp(t).tz_localize(None): v for t, v in await seri_degerleri(db, 'fonlama', son)}, dtype=float).sort_index()
    return px, faiz, son


def _faktorler(px: pd.DataFrame, faiz: pd.Series, aylar: pd.DatetimeIndex) -> pd.DataFrame:
    a = px.loc[aylar]
    ons = a['XAU_G'] / a['USDTRY']
    oran = faiz.reindex(faiz.index.union(aylar)).ffill().reindex(aylar) if len(faiz) else pd.Series(0.0, index=aylar)
    return pd.DataFrame({'usd': a['USDTRY'].pct_change(fill_method=None) * 100, 'gold': ons.pct_change(fill_method=None) * 100,
                         'bist': a['XU100'].pct_change(fill_method=None) * 100, 'rate': oran.diff()}, index=aylar)


def _duyarlilik(kod: str, px: pd.DataFrame, f: pd.DataFrame, grup: str) -> tuple[dict[str, float], str]:
    if kod in YAPISAL:
        return {k: YAPISAL[kod].get(k, 0.0) for k in FAKTORLER}, 'tanim'
    if kod in px:
        y = px.loc[f.index, kod].pct_change(fill_method=None) * 100
        d = pd.concat([y.rename('y'), f], axis=1).dropna()
        if len(d) >= STRES_EN_AZ_AY:
            X = np.column_stack([np.ones(len(d)), d[list(FAKTORLER)].to_numpy()])
            b = np.linalg.lstsq(X, d['y'].to_numpy(), rcond=None)[0][1:]
            return {k: round(float(np.clip(v, -3, 3)), 2) for k, v in zip(FAKTORLER, b)}, 'gecmis'
    varsayim = {'Hisse senetleri': {'bist': 1.0}, 'Döviz': {'usd': 1.0}, 'Altın ve gümüş': {'usd': 1.0, 'gold': 1.0}}.get(grup, {})
    return {k: varsayim.get(k, 0.0) for k in FAKTORLER}, 'varsayim'


def _fiyat_tarihte(s: pd.Series, t: date, en_cok_gun: int = 7) -> float | None:
    s = s.loc[:pd.Timestamp(t)].dropna()
    if s.empty or (pd.Timestamp(t) - s.index[-1]).days > en_cok_gun:
        return None
    return float(s.iloc[-1])


def _donem_degisimi(px: pd.DataFrame, faiz: pd.Series, kod: str, b: date, s: date) -> float | None:
    """Bir varlığın o dönemdeki gerçek değişimi (%)."""
    if kod == 'NAKIT':
        return 0.0
    if kod == 'MEVDUAT':
        f = _fiyat_tarihte(faiz, b, 60) if len(faiz) else None
        return None if f is None else f / 100 * (1 - STOPAJ) * (s - b).days / 365 * 100
    if kod not in px:
        return None
    p0, p1 = _fiyat_tarihte(px[kod], b), _fiyat_tarihte(px[kod], s)
    return None if p0 is None or p1 is None else (p1 / p0 - 1) * 100


def _donem_soku(px: pd.DataFrame, faiz: pd.Series, b: date, s: date) -> Sok | None:
    usd, bist = _donem_degisimi(px, faiz, 'USDTRY', b, s), _donem_degisimi(px, faiz, 'XU100', b, s)
    altin = _donem_degisimi(px, faiz, 'XAU_G', b, s)
    if usd is None or bist is None or altin is None:
        return None
    f0, f1 = (_fiyat_tarihte(faiz, b, 60), _fiyat_tarihte(faiz, s, 60)) if len(faiz) else (None, None)
    ons = ((1 + altin / 100) / (1 + usd / 100) - 1) * 100
    return Sok(usd=round(usd), gold=round(ons), bist=round(bist), rate=round(f1 - f0) if f0 is not None and f1 is not None else 0)


def _sok_yazisi(s: Sok) -> str:
    p = [(k, getattr(s, k)) for k in FAKTORLER if round(getattr(s, k))]
    p.sort(key=lambda x: -abs(x[1]) if x[0] != 'rate' else -abs(x[1]) * 3)
    yaz = [f"{FAKTOR_AD[k]} {'+' if v > 0 else '−'}{abs(round(v))} puan" if k == 'rate'
           else f"{FAKTOR_AD[k]} {'+' if v > 0 else '−'}%{abs(round(v))}" for k, v in p[:3]]
    return ', '.join(yaz) or 'Belirgin bir hareket yok'


@router.get('/stres/senaryolar', response_model=list[Senaryo], summary='Hazır senaryolar + veride bulunan gerçek krizler')
async def stres_senaryolar(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    v = [Senaryo(id=i, baslik=b, aciklama=a, ikon=ik, sok=Sok(**s), gecmis=False) for i, b, a, ik, s in HAZIR_SENARYOLAR]
    try:
        px, faiz, _ = await _stres_fiyatlar(db, [], GECMIS_DONEMLER[0][3] - timedelta(days=10))
    except HTTPException:
        return v
    for i, b, yazi, bas, bit in GECMIS_DONEMLER:
        s = _donem_soku(px, faiz, bas, bit)
        if s is not None:
            v.append(Senaryo(id=i, baslik=b, aciklama=f'{yazi}: {_sok_yazisi(s)}', ikon='flash-outline', sok=s, gecmis=True,
                             baslangic=bas, bitis=bit))
    return v


@router.post('/stres/hesapla', response_model=StresSonuc, summary='Senaryonun portföye etkisi (gerçek veriden duyarlılıklarla)')
async def stres_hesapla(istek: StresIstek, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    evren = await _ikiz_evreni(db)
    w = {x: p for x, p in istek.agirliklar.items() if p > 0}
    if not w or any(x not in evren for x in w) or sum(w.values()) != 100:
        raise HTTPException(422, 'Dağılım geçersiz: toplam %100 olmalı.')
    donem = next((d for d in GECMIS_DONEMLER if d[0] == istek.donem), None)
    bugun_ = date.today()
    bas = min(bugun_ - timedelta(days=31 * (STRES_AY + 2)), (donem[3] - timedelta(days=10)) if donem else bugun_)
    px, faiz, _ = await _stres_fiyatlar(db, list(w), bas)
    aylar = pd.DatetimeIndex(px.groupby(px.index.to_period('M')).tail(1).index)[-(STRES_AY + 1):]
    if len(aylar) < STRES_EN_AZ_AY + 1:
        raise HTTPException(409, 'Duyarlılıkları hesaplamak için yeterli fiyat geçmişi yok.')
    f = _faktorler(px, faiz, aylar)
    sok = istek.sok.model_dump()
    sonuc, eksik = [], []
    for kod, pay in sorted(w.items(), key=lambda x: -x[1]):
        b, kaynak = _duyarlilik(kod, px, f, evren[kod].grup)
        parca = {x: round(b[x] * sok[x], 2) for x in FAKTORLER}
        yz = max(-100.0, sum(parca.values()))
        deger = istek.deger * pay / 100
        g = _donem_degisimi(px, faiz, kod, donem[3], donem[4]) if donem else None
        if donem and g is None:
            eksik.append(evren[kod].ad)
        sonuc.append(StresVarlik(kod=kod, ad=evren[kod].ad, deger=round(deger, 2), yuzde=round(yz, 2), tl=round(deger * yz / 100, 2),
                                 parcalar=parca, duyarlilik=b, kaynak=kaynak, gercek=round(g, 2) if g is not None else None))
    toplam = sum(x.tl for x in sonuc)
    gercek = None
    if donem and not eksik:
        gercek = sum(x.deger * x.gercek / 100 for x in sonuc)
    return StresSonuc(varliklar=sonuc, toplam_tl=round(toplam, 2), toplam_yuzde=round(toplam / istek.deger * 100, 2),
                      sonra=round(istek.deger + toplam, 2), ay=len(f.dropna()),
                      gercek_tl=round(gercek, 2) if gercek is not None else None,
                      gercek_yuzde=round(gercek / istek.deger * 100, 2) if gercek is not None else None, gercek_eksik=eksik)


# ── AI geçmişte işe yarar mıydı? (UC-29 · FR-071–076) ─────────────────────────
# Gerçek günlük fiyatlarla, seçilen dönemde her ayın ilk işlem günü dört yöntem paranı yeniden dağıtır:
#   ai      : uygulamadaki yapay zekâ modeli (SAC-TKAN, ONNX) — o güne kadarki fiyatları görür, sonrasını bilmez
#   klasik  : maks-Sharpe (son 1 yılın fiyatlarıyla, dengeli risk)
#   esit    : seçilenlere eşit böl
#   xu100   : hepsini BIST 100'e koy, bekle
# Aralarda paylar fiyatla kayar; her dağıtımda (isteğe bağlı) devir kadar komisyon + kayma düşülür.
GECMIS_EN_COK_YIL = 10
GECMIS_ADLAR = {'ai': 'PortföyAI', 'klasik': 'Klasik yöntem', 'esit': 'Eşit böl', 'xu100': 'Sadece borsa'}


class GecmisIstek(BaseModel):
    varliklar: list[str] = Field(min_length=2, max_length=100)   # laboratuvar modelin tanıdığı bütün varlıklarla çalışır
    baslangic: int = Field(ge=2010, le=2030)
    bitis: int = Field(ge=2010, le=2031)
    masraf: bool = True
    tutar: float = Field(100_000, gt=0, le=1_000_000_000)


class GecmisOlcu(BaseModel):
    toplam: float
    yillik: float
    en_kotu: float
    riske_gore: float
    islem: int


class GecmisStrateji(BaseModel):
    kod: str
    ad: str
    degerler: list[float]
    olcu: GecmisOlcu
    yillar: dict[str, float]          # takvim yılı → getiri %


class GecmisPay(BaseModel):
    kod: str
    ad: str
    ortalama: float                   # dönem boyunca ortalama pay %
    son: float                        # son kararındaki pay %


class GecmisSonuc(BaseModel):
    tarihler: list[date]
    stratejiler: list[GecmisStrateji]
    ai_dagilim: list[GecmisPay]
    ai_disi: list[str]                # modelin tanımadığı, AI'nin kullanmadığı varlıklar
    ai_not: str | None = None
    baslangic: date
    bitis: date


def _tkan_sembolleri() -> list[str | None]:
    from app.fiyat.depo import yahoo_kodlari
    from app.oneri.tkan import yapit
    ys = {v['yahoo']: s for s, v in yahoo_kodlari().items()}
    return [ys.get(c) for c in yapit()['sutunlar']]


def _metrik(v: np.ndarray, rf: np.ndarray, islem: int) -> GecmisOlcu:
    r = v[1:] / v[:-1] - 1
    yil = max(len(r) / 252, 1 / 252)
    sd = float(r.std())
    return GecmisOlcu(toplam=round((v[-1] / v[0] - 1) * 100, 1), yillik=round(((v[-1] / v[0]) ** (1 / yil) - 1) * 100, 1),
                      en_kotu=round(float((v / np.maximum.accumulate(v) - 1).min()) * 100, 1),
                      riske_gore=round(float((r - rf[1:]).mean()) / sd * np.sqrt(252), 2) if sd > 0 else 0.0, islem=islem)


@router.post('/gecmis/calistir', response_model=GecmisSonuc, summary='AI ve 3 yöntem seçilen dönemde gerçek fiyatlarla nasıl giderdi')
async def gecmis_calistir(istek: GecmisIstek, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    evren = await _ikiz_evreni(db)
    secim = list(dict.fromkeys(x for x in istek.varliklar if x != 'NAKIT'))
    if any(x not in evren for x in secim):
        raise HTTPException(422, 'Bilinmeyen varlık.')
    if len(secim) < 2:
        raise HTTPException(422, 'En az 2 yatırım seç.')
    if istek.bitis <= istek.baslangic:
        raise HTTPException(422, 'Bitiş yılı başlangıçtan sonra olmalı.')
    if istek.bitis - istek.baslangic > GECMIS_EN_COK_YIL:
        raise HTTPException(422, f'En fazla {GECMIS_EN_COK_YIL} yıllık dönem seçilebilir.')
    anahtar = ('gecmis', tuple(sorted(secim)), istek.baslangic, istek.bitis, istek.masraf, istek.tutar)
    if anahtar in _ONBELLEK and _ONBELLEK[anahtar][0] > time.monotonic() - 3600:
        return _ONBELLEK[anahtar][1]

    t0 = date(istek.baslangic, 1, 1)
    tk = _tkan_sembolleri()
    gercek = [x for x in secim if x not in SENTETIK]
    px, faiz, son = await _stres_fiyatlar(db, sorted({*gercek, *[s for s in tk if s]}), t0 - timedelta(days=420))
    t1 = min(date(istek.bitis, 1, 1), son)
    gun = px.index[(px.index >= pd.Timestamp(t0)) & (px.index <= pd.Timestamp(t1))]
    if len(gun) < 60:
        raise HTTPException(409, 'Bu dönem için yeterli fiyat yok.')
    if (gun[0].date() - t0).days > 15:
        raise HTTPException(409, f'Fiyatlar {gun[0].year} yılından başlıyor. Başlangıcı {gun[0].year + 1} ya da sonrası seç.')
    eksik = [x for x in gercek if px[x].loc[:gun[0]].dropna().empty or (gun[0] - px[x].loc[:gun[0]].dropna().index[-1]).days > 10]
    if eksik:
        ilk = {x: px[x].dropna().index[0].year if px[x].notna().any() else None for x in eksik}
        yaz = ', '.join(f"{evren[x].ad} ({ilk[x]}'den beri)" if ilk[x] else evren[x].ad for x in eksik)
        raise HTTPException(409, f'{yaz} için {istek.baslangic} başında fiyat yok. Daha geç bir yıl seç ya da çıkar.')

    # mevduat: fonlama faizinden (stopaj düşülmüş) birikimli fiyat; risksiz getiri: brüt faiz
    yil_faiz = faiz.reindex(faiz.index.union(px.index)).ffill().reindex(px.index).fillna(0).to_numpy() if len(faiz) else np.zeros(len(px))
    gunluk_rf = yil_faiz / 100 / 252
    tum = px.copy()
    tum['MEVDUAT'] = np.cumprod(1 + yil_faiz / 100 * (1 - STOPAJ) / 252)
    kolon = gercek + (['MEVDUAT'] if 'MEVDUAT' in secim else [])
    getiri = tum.pct_change(fill_method=None).fillna(0)
    i0, i1 = px.index.get_loc(gun[0]), px.index.get_loc(gun[-1])
    karar = {d for d in pd.DatetimeIndex(gun).to_series().groupby(gun.to_period('M')).head(1)}

    # AI evreni: modelin 66 varlığıyla kesişen seçimler
    tk_uye = np.array([s is not None and s in gercek for s in tk])
    ai_disi = [evren[x].ad for x in secim if x not in tk]
    ai_not = None
    if tk_uye.sum() < 3:
        ai_not = 'PortföyAI en az 3 tanıdığı yatırım ister (hisseler, altın, gümüş, döviz, kripto). Seçimine birkaç tane ekle.'
    if not ai_not:
        from app.oneri.tkan import GEREKEN_GUN, agirlik, oznitelik
        tk_px = pd.DataFrame({j: (px[s] if s in px else np.nan) for j, s in enumerate(tk)}, index=px.index)
        tk_px = tk_px.where(tk_px > 0)

    def hedef(kod: str, d: pd.Timestamp, w0: pd.Series) -> pd.Series:
        if kod == 'esit':
            return pd.Series(1 / len(kolon), index=kolon)
        if kod == 'xu100':
            return pd.Series({'XU100': 1.0})
        if kod == 'klasik':
            pencere = tum.loc[:d, kolon].iloc[-(markowitz.PENCERE + 5):]
            return markowitz.maks_sharpe_ayrinti(pencere, KATSAYI['dengeli'])['w']
        p = tk_px.loc[:d].iloc[-(GEREKEN_GUN + 5):]
        uye = tk_uye & p.iloc[-1].notna().to_numpy()
        if len(p) < GEREKEN_GUN + 1 or uye.sum() < 3:
            return w0
        w = agirlik(oznitelik(p), uye, np.array([float(w0.get(s, 0.0)) if s else 0.0 for s in tk]))
        return pd.Series({s: float(v) for s, v in zip(tk, w) if s and v > 1e-6})

    oran = float(ORAN) if istek.masraf else 0.0
    sonuc, ai_paylar, ai_kararlar, tam = [], [], [], {}
    for kod in (['ai'] if not ai_not else []) + ['klasik', 'esit', 'xu100']:
        v, w, islem = [istek.tutar], pd.Series(dtype=float), 0
        for i in range(i0, i1 + 1):
            d = px.index[i]
            if i > i0:                                           # o günün getirisi, paylar kayar
                g = getiri.iloc[i].reindex(w.index).fillna(0)
                buyume = float((w * (1 + g)).sum()) + (1 - float(w.sum()))
                v.append(v[-1] * buyume)
                w = w * (1 + g) / max(buyume, 1e-12)
            if d in karar and not (kod == 'xu100' and i > i0):
                yeni = hedef(kod, d, w).astype(float)
                yeni = yeni[yeni > 1e-6]
                hepsi = yeni.index.union(w.index)
                fark = (yeni.reindex(hepsi).fillna(0) - w.reindex(hepsi).fillna(0)).abs()
                islem += int((fark > 0.005).sum())
                v[-1] *= 1 - oran * float(fark.sum())
                w = yeni
                if kod == 'ai':
                    ai_paylar.append(w)
                    ai_kararlar.append((d, w))
        s = np.array(v)
        tarih = px.index[i0:i1 + 1]
        seri = pd.Series(s, index=tarih)
        yil_sonu = seri.groupby(tarih.year).last()
        once = pd.concat([pd.Series([s[0]], index=[tarih[0].year - 1]), yil_sonu]).shift(1).dropna()
        yillar = {str(y): round((yil_sonu[y] / once[y] - 1) * 100, 1) for y in yil_sonu.index if y in once}
        sonuc.append((kod, s, _metrik(s, gunluk_rf[i0:i1 + 1], islem), yillar))
        tam[kod] = seri

    adim = max(1, (i1 - i0 + 1) // 260)
    sec = list(range(0, i1 - i0 + 1, adim))
    if sec[-1] != i1 - i0:
        sec.append(i1 - i0)
    dagilim = []
    if ai_paylar:
        tablo = pd.DataFrame(ai_paylar).fillna(0)
        ort = tablo.mean().sort_values(ascending=False)
        dagilim = [GecmisPay(kod=x, ad=evren[x].ad if x in evren else x, ortalama=round(float(p) * 100, 1),
                             son=round(float(tablo[x].iloc[-1]) * 100, 1)) for x, p in ort.items() if p > 0.005]
    cevap = GecmisSonuc(
        tarihler=[px.index[i0 + j].date() for j in sec],
        stratejiler=[GecmisStrateji(kod=kod, ad=GECMIS_ADLAR[kod], degerler=[round(float(s[j]), 2) for j in sec], olcu=o, yillar=y)
                     for kod, s, o, y in sonuc],
        ai_dagilim=dagilim, ai_disi=ai_disi if not ai_not else [], ai_not=ai_not, baslangic=gun[0].date(), bitis=gun[-1].date())
    _ONBELLEK[anahtar] = (time.monotonic(), cevap)
    _ONBELLEK[('gecmis_ayrinti', *anahtar[1:])] = dict(seriler=tam, kararlar=ai_kararlar)   # laboratuvar (en kötü aylar) için
    return cevap


# ── Son denemeler (Simülatör ana sayfası) ──────────────────────────────────────
# Stres testi, geçmişte dene vb. çalıştırmalar simulation_runs'a düşer (aynı araç + başlık → yalnız zaman güncellenir);
# "Ya şöyle yapsaydım?" denemeleri zaten whatif_trials'ta. Liste ikisini birleştirir, en yeniler üstte.
SON_ARACLAR = ('stres', 'backtest', 'ikiz', 'nerede', 'masraf')
SON_EN_COK = 30


class SonDenemeIstek(BaseModel):
    arac: str = Field(pattern='^(stres|backtest|ikiz|nerede|masraf)$')
    baslik: str = Field(min_length=1, max_length=60)
    ayar: dict = Field(default_factory=dict)
    ozet: str | None = Field(None, max_length=80)


class SonDeneme(BaseModel):
    id: uuid.UUID
    arac: str
    baslik: str
    ayar: dict
    ozet: str | None
    tarih: datetime


@router.get('/son-denemeler', response_model=list[SonDeneme], summary='Simülatördeki son denemeler (en yeni üstte)')
async def son_denemeler(limit: int = Query(6, ge=1, le=30), k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    rows = (await db.execute(text(
        "SELECT id, tool, title, params, summary, created_at FROM simulation_runs WHERE user_id = :u "
        "UNION ALL SELECT id, 'ikiz', name, jsonb_build_object('deneme', id::text), NULL, created_at FROM whatif_trials WHERE user_id = :u "
        'ORDER BY created_at DESC LIMIT :n'), {'u': k.id, 'n': limit})).all()
    return [SonDeneme(id=i, arac=t, baslik=b, ayar=p or {}, ozet=o, tarih=d) for i, t, b, p, o, d in rows]


@router.post('/son-denemeler', response_model=SonDeneme, status_code=201, summary='Bir denemeyi son denemelere yaz')
async def son_deneme_yaz(istek: SonDenemeIstek, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    ayar = json.dumps(istek.ayar, ensure_ascii=False)
    if len(ayar) > 4000:
        raise HTTPException(422, 'Ayarlar çok uzun.')
    r = (await db.execute(text(
        'UPDATE simulation_runs SET params = CAST(:p AS jsonb), summary = :o, created_at = now() '
        'WHERE user_id = :u AND tool = :t AND title = :b RETURNING id, tool, title, params, summary, created_at'),
        dict(u=k.id, t=istek.arac, b=istek.baslik, p=ayar, o=istek.ozet))).first()
    if r is None:
        r = (await db.execute(text(
            'INSERT INTO simulation_runs (user_id, tool, title, params, summary) VALUES (:u, :t, :b, CAST(:p AS jsonb), :o) '
            'RETURNING id, tool, title, params, summary, created_at'), dict(u=k.id, t=istek.arac, b=istek.baslik, p=ayar, o=istek.ozet))).first()
        await db.execute(text(
            'DELETE FROM simulation_runs WHERE user_id = :u AND id NOT IN '
            '(SELECT id FROM simulation_runs WHERE user_id = :u ORDER BY created_at DESC LIMIT :n)'), dict(u=k.id, n=SON_EN_COK))
    await db.commit()
    i, t, b, p, o, d = r
    return SonDeneme(id=i, arac=t, baslik=b, ayar=p or {}, ozet=o, tarih=d)


@router.delete('/son-denemeler/{deneme_id}', status_code=204, summary='Son denemelerden sil')
async def son_deneme_sil(deneme_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    n = (await db.execute(text('DELETE FROM simulation_runs WHERE id = :i AND user_id = :u'), {'i': deneme_id, 'u': k.id})).rowcount
    if not n:
        raise HTTPException(404, 'Deneme bulunamadı.')
    await db.commit()
