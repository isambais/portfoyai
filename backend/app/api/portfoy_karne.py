"""Portföy karnesi: aylık getiri takvimi, ödenen masraflar, en iyi / en kötü günler, "kime göre iyiyim?", risk katkısı.

Hepsi portföyün gerçek günlük değerlerinden (app.portfoy.deger.gunluk_degerler), gerçek işlemlerden (trades) ve
gerçek fiyat / TÜFE / fonlama verisinden hesaplanır. Getiriler zaman ağırlıklıdır: eklenen para kazanç sayılmaz.
"""
import bisect
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.veritabani import oturum_al
from app.emir.hesap import ISTANBUL
from app.makro.depo import seri_degerleri, tufe_degerleri
from app.modeller import Kullanici
from app.portfoy.deger import gunluk_degerler

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['performans'])
STOPAJ = 0.15


def _gunluk_getiri(seri: list[dict]) -> list[tuple[date, float, float]]:
    """(gün, getiri, TL değişim): eklenen para çıkarılarak."""
    out = []
    for once, simdi in zip(seri, seri[1:]):
        v0 = float(once['deger'])
        if v0 <= 0:
            continue
        tl = float(simdi['deger']) - float(simdi['akis']) - v0
        out.append((simdi['gun'], tl / v0, tl))
    return out


# ── A) Aylık getiri takvimi ──
class Ay(BaseModel):
    ay: str                      # '2026-11'
    getiri: float
    eksik: bool                  # ay tam değil (portföy ay ortasında açıldı ya da ay sürüyor)


class YilOzeti(BaseModel):
    yil: int
    getiri: float


class Takvim(BaseModel):
    aylar: list[Ay]
    yillar: list[YilOzeti]
    en_iyi: Ay | None
    en_kotu: Ay | None
    artida_ay: int


@router.get('/aylik-getiri', response_model=Takvim, summary='Aylık getiri takvimi (zaman ağırlıklı)')
async def aylik_getiri(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    seri = await gunluk_degerler(db, p)
    carpim: dict[str, float] = defaultdict(lambda: 1.0)
    for g, r, _ in _gunluk_getiri(seri):
        carpim[g.strftime('%Y-%m')] *= 1 + r
    if not seri:
        return Takvim(aylar=[], yillar=[], en_iyi=None, en_kotu=None, artida_ay=0)
    ilk, son = seri[0]['gun'], seri[-1]['gun']
    aylar = [Ay(ay=a, getiri=round(c - 1, 4), eksik=a == ilk.strftime('%Y-%m') and ilk.day > 3
                or a == son.strftime('%Y-%m') and son.day < 25) for a, c in sorted(carpim.items())]
    yil: dict[int, float] = defaultdict(lambda: 1.0)
    for a in aylar:
        yil[int(a.ay[:4])] *= 1 + a.getiri
    tam = [a for a in aylar if not a.eksik] or aylar
    return Takvim(aylar=aylar, yillar=[YilOzeti(yil=y, getiri=round(c - 1, 4)) for y, c in sorted(yil.items())],
                  en_iyi=max(tam, key=lambda a: a.getiri) if tam else None,
                  en_kotu=min(tam, key=lambda a: a.getiri) if tam else None,
                  artida_ay=sum(a.getiri > 0 for a in aylar))


# ── B) Ödediğim masraflar ──
class MasrafAyi(BaseModel):
    ay: str
    masraf: Decimal
    islem: int


class MasrafIslemi(BaseModel):
    gun: date
    varlik: str
    yon: str                     # 'al' | 'sat'
    tutar: Decimal               # brüt
    masraf: Decimal
    kaynak: str                  # 'kendi' | 'öneri'


class Masraflar(BaseModel):
    toplam: Decimal
    komisyon: Decimal
    kayma: Decimal
    vergi: Decimal
    islem_sayisi: int
    kendi: Decimal               # kendi al-satlarının masrafı
    oneri: Decimal               # AI önerisi uygulamalarının masrafı
    hacim: Decimal               # toplam al-sat tutarı
    kazanc: Decimal | None       # şimdiki değer − yatırılan
    aylar: list[MasrafAyi]
    son_islemler: list[MasrafIslemi]


@router.get('/masraflar', response_model=Masraflar, summary='Şimdiye kadar ödenen komisyon, kayma ve vergi')
async def masraflar(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    rows = (await db.execute(text(
        'SELECT b.executed_on, b.kind, a.symbol, t.side, t.quantity * t.price_try AS brut, t.commission_try, '
        't.slippage_try, t.tax_try FROM trades t JOIN rebalances b ON b.id = t.rebalance_id '
        'JOIN assets a ON a.id = t.asset_id WHERE b.portfolio_id = :p ORDER BY b.executed_on DESC, t.id'),
        {'p': p.id})).all()
    kom = sum((r.commission_try for r in rows), Decimal(0))
    kay = sum((r.slippage_try for r in rows), Decimal(0))
    ver = sum((r.tax_try for r in rows), Decimal(0))
    ay: dict[str, list] = defaultdict(lambda: [Decimal(0), 0])
    kendi = oneri = hacim = Decimal(0)
    for r in rows:
        m = r.commission_try + r.slippage_try + r.tax_try
        ay[r.executed_on.strftime('%Y-%m')][0] += m
        ay[r.executed_on.strftime('%Y-%m')][1] += 1
        if r.kind == 'manual':
            kendi += m
        else:
            oneri += m
        hacim += r.brut
    seri = await gunluk_degerler(db, p)
    yatirilan = await db.scalar(text('SELECT coalesce(sum(amount), 0) FROM cash_movements WHERE portfolio_id = :p'), {'p': p.id})
    kazanc = (seri[-1]['deger'] - yatirilan) if seri else None
    return Masraflar(
        toplam=kom + kay + ver, komisyon=kom, kayma=kay, vergi=ver, islem_sayisi=len(rows), kendi=kendi, oneri=oneri,
        hacim=hacim.quantize(Decimal('0.01')), kazanc=kazanc,
        aylar=[MasrafAyi(ay=a, masraf=v[0], islem=v[1]) for a, v in sorted(ay.items())],
        son_islemler=[MasrafIslemi(gun=r.executed_on, varlik=r.symbol, yon='al' if r.side == 'buy' else 'sat',
                                   tutar=Decimal(r.brut).quantize(Decimal('0.01')),
                                   masraf=r.commission_try + r.slippage_try + r.tax_try,
                                   kaynak='kendi' if r.kind == 'manual' else 'öneri') for r in rows[:10]])


# ── C) En iyi / en kötü günlerim ──
class Gun(BaseModel):
    gun: date
    getiri: float
    tl: float
    etkileyen: str | None        # o gün en çok etkileyen varlık
    etkileyen_getiri: float | None


class Gunler(BaseModel):
    en_iyi: list[Gun]
    en_kotu: list[Gun]
    gun_sayisi: int


async def _fiyatlar(db, semboller: list[str], bas: date) -> dict[str, tuple[list[date], list[float]]]:
    rows = (await db.execute(text(
        'SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id '
        "WHERE a.symbol = ANY(:s) AND p.is_current AND p.quality <> 'suspect' AND p.trade_date >= :b "
        'ORDER BY a.symbol, p.trade_date'), {'s': semboller, 'b': bas})).all()
    out: dict[str, tuple[list[date], list[float]]] = {}
    for s, g, f in rows:
        out.setdefault(s, ([], []))
        out[s][0].append(g)
        out[s][1].append(float(f))
    return out


def _fiyat(f: dict, s: str, g: date) -> float | None:
    """g gününde ya da öncesindeki son fiyat."""
    if s not in f:
        return None
    i = bisect.bisect_right(f[s][0], g) - 1
    return f[s][1][i] if i >= 0 else None


@router.get('/en-iyi-gunler', response_model=Gunler, summary='En çok kazandığın ve kaybettiğin 5 gün')
async def en_iyi_gunler(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    seri = await gunluk_degerler(db, p)
    gg = [x for x in _gunluk_getiri(seri) if abs(x[1]) > 1e-9]
    onceki = {simdi['gun']: once for once, simdi in zip(seri, seri[1:])}
    semboller = sorted({s for x in seri for s in x['agirlik'] if s != 'NAKIT'})
    f = await _fiyatlar(db, semboller, seri[0]['gun'] - timedelta(days=10)) if seri and semboller else {}

    def gun(g: date, r: float, tl: float) -> Gun:
        o = onceki[g]
        katki = []
        for s, w in o['agirlik'].items():
            a, b = _fiyat(f, s, o['gun']), _fiyat(f, s, g)
            if s != 'NAKIT' and a and b:
                katki.append((w * (b / a - 1), s, b / a - 1))
        en = max(katki, key=lambda x: abs(x[0])) if katki else None
        return Gun(gun=g, getiri=round(r, 5), tl=round(tl, 2), etkileyen=en[1] if en else None,
                   etkileyen_getiri=round(en[2], 5) if en else None)
    iyi = sorted([x for x in gg if x[1] > 0], key=lambda x: -x[1])[:5]
    kotu = sorted([x for x in gg if x[1] < 0], key=lambda x: x[1])[:5]
    return Gunler(en_iyi=[gun(*x) for x in iyi], en_kotu=[gun(*x) for x in kotu], gun_sayisi=len(gg))


# ── D) Kime göre iyiyim? Aynı tarihlerde aynı paralarla dolar / altın / BIST 100 / mevduat / enflasyon ──
class Kiyas(BaseModel):
    kod: str                     # 'SEN', 'USDTRY', 'XAU_G', 'XU100', 'MEVDUAT', 'TUFE'
    ad: str
    deger: float | None
    fark: float | None           # senin değerin − bu (+ ise öndesin)


class KiyasYaniti(BaseModel):
    yatirilan: float
    sen: float
    kiyaslar: list[Kiyas]        # büyükten küçüğe, SEN dahil
    sira: int                    # kaçıncısın (1 = en iyi)
    baslangic: date | None


KIYAS = [('USDTRY', 'Dolar'), ('XAU_G', 'Gram altın'), ('XU100', 'BIST 100')]


@router.get('/kiyas', response_model=KiyasYaniti, summary='Paranı dolara, altına, BIST 100\'e ya da mevduata koysaydın')
async def kiyas(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    seri = await gunluk_degerler(db, p)
    hareket = [(h[0].astimezone(ISTANBUL).date(), float(h[1])) for h in (await db.execute(text(
        'SELECT created_at, amount FROM cash_movements WHERE portfolio_id = :p ORDER BY created_at'), {'p': p.id})).all()]
    yatirilan = sum(t for _, t in hareket)
    sen = float(seri[-1]['deger']) if seri else yatirilan
    son = seri[-1]['gun'] if seri else date.today()
    sonuc = [Kiyas(kod='SEN', ad='Senin portföyün', deger=round(sen, 2), fark=0.0)]
    if hareket:
        f = await _fiyatlar(db, [c for c, _ in KIYAS], hareket[0][0] - timedelta(days=10))
        for kod, ad in KIYAS:
            adet, tamam = 0.0, True
            for g, t in hareket:
                fy = _fiyat(f, kod, g) or (f[kod][1][0] if kod in f and f[kod][1] else None)   # açılış öncesi: ilk fiyat
                if not fy:
                    tamam = False
                    break
                adet += t / fy
            sonf = _fiyat(f, kod, son)
            d = round(adet * sonf, 2) if tamam and sonf else None
            sonuc.append(Kiyas(kod=kod, ad=ad, deger=d, fark=round(sen - d, 2) if d is not None else None))
        # Mevduat: TCMB fonlama faizi, %15 stopaj düşülmüş, günlük işler
        faiz = [(t.astimezone(ISTANBUL).date() if isinstance(t, datetime) else t, v)
                for t, v in await seri_degerleri(db, 'fonlama', son)]
        if faiz:
            gunler_f = [g for g, _ in faiz]
            toplam = 0.0
            for g, t in hareket:
                v, d = t, g
                while d < son:
                    i = bisect.bisect_right(gunler_f, d) - 1
                    oran = faiz[max(i, 0)][1]
                    v *= 1 + oran / 100 * (1 - STOPAJ) / 365
                    d += timedelta(days=1)
                toplam += v
            sonuc.append(Kiyas(kod='MEVDUAT', ad='Mevduat', deger=round(toplam, 2), fark=round(sen - toplam, 2)))
        # Enflasyon: paran sadece fiyatlar kadar artsaydı (alım gücünü korumak için gereken)
        tufe = [(t.astimezone(ISTANBUL).date() if isinstance(t, datetime) else t, v) for t, v in await tufe_degerleri(db, son)]
        if tufe:
            gt = [g for g, _ in tufe]

            def endeks(g):
                i = bisect.bisect_right(gt, g) - 1
                return tufe[max(i, 0)][1]
            e = round(sum(t * endeks(son) / endeks(g) for g, t in hareket), 2)
            sonuc.append(Kiyas(kod='TUFE', ad='Enflasyon kadar', deger=e, fark=round(sen - e, 2)))
    sirali = sorted(sonuc, key=lambda x: -(x.deger if x.deger is not None else -1e18))
    return KiyasYaniti(yatirilan=round(yatirilan, 2), sen=round(sen, 2), kiyaslar=sirali,
                       sira=[x.kod for x in sirali].index('SEN') + 1, baslangic=hareket[0][0] if hareket else None)


# ── E) Riskini ne artırıyor? (varlık başına risk katkısı + riski dağıtabilecek varlıklar) ──
class RiskPayi(BaseModel):
    varlik: str
    ad: str
    agirlik: float               # portföy değerindeki payı (0–1)
    risk_payi: float             # toplam dalgalanmadaki payı (0–1; toplamı 1)
    oynaklik: float              # varlığın kendi yıllık dalgalanması


class Dagitici(BaseModel):
    varlik: str
    ad: str
    tur: str
    korelasyon: float            # portföyünle birlikte hareket (−1…1; düşük = riski dağıtır)
    oynaklik: float


class RiskKatkisi(BaseModel):
    gun_sayisi: int              # hesapta kullanılan ortak işlem günü
    oynaklik: float | None       # portföyün yıllık dalgalanması (nakit dahil)
    varliklar: list[RiskPayi]    # risk payına göre büyükten küçüğe
    dagiticilar: list[Dagitici]  # portföyünle en az birlikte hareket eden 3 varlık


@router.get('/risk-katki', response_model=RiskKatkisi, summary='Riskini ne artırıyor? Varlık başına risk katkısı')
async def risk_katki(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    """Son 1 yılın günlük getirilerinden kovaryans matrisi Σ kurulur. Portföy varyansı wᵀΣw;
    varlık i'nin risk payı = wᵢ·(Σw)ᵢ / wᵀΣw (toplamı 1). Nakit dalgalanmaz, ağırlıkta yer alır ama riske katkısı 0.
    Riski dağıtabilecekler: portföyde olmayan, yeterli fiyat geçmişi olan varlıklardan portföy getirisiyle
    korelasyonu en düşük 3 tanesi (endeks ve mevduat hariç).
    """
    import numpy as np

    p = await _sahip_olunan(db, portfoy_id, k)
    rows = (await db.execute(text(
        'SELECT h.asset_id, h.quantity, a.symbol, a.name FROM holdings h JOIN assets a ON a.id = h.asset_id '
        'WHERE h.portfolio_id = :p AND h.quantity > 0'), {'p': p.id})).all()
    if not rows:
        return RiskKatkisi(gun_sayisi=0, oynaklik=None, varliklar=[], dagiticilar=[])

    async def seri(ids: list[int]) -> dict[int, dict[date, float]]:
        out: dict[int, dict[date, float]] = defaultdict(dict)
        for a, g, c in (await db.execute(text(
                'SELECT asset_id, trade_date, close_try FROM prices_daily WHERE asset_id = ANY(:i) AND is_current '
                "AND quality <> 'suspect' AND trade_date >= (SELECT max(trade_date) FROM prices_daily) - 370 ORDER BY trade_date"),
                {'i': ids})).all():
            out[a][g] = float(c)
        return out

    ids = [r.asset_id for r in rows]
    f = await seri(ids)
    gunler = sorted(set.intersection(*[set(f[a]) for a in ids])) if all(f[a] for a in ids) else []
    son_f = {a: (f[a][max(f[a])] if f[a] else None) for a in ids}
    deger = {r.asset_id: float(r.quantity) * (son_f[r.asset_id] or 0) for r in rows}
    nakit = float(await db.scalar(text('SELECT cash FROM portfolios WHERE id = :p'), {'p': p.id}) or 0)
    toplam = sum(deger.values()) + max(0.0, nakit)
    if len(gunler) < 21 or toplam <= 0:
        return RiskKatkisi(gun_sayisi=max(0, len(gunler) - 1), oynaklik=None, varliklar=[], dagiticilar=[])

    fiyat = np.array([[f[a][g] for g in gunler] for a in ids])         # varlık × gün
    getiri = fiyat[:, 1:] / fiyat[:, :-1] - 1                           # günlük getiri
    w = np.array([deger[a] / toplam for a in ids])
    cov = np.cov(getiri) if len(ids) > 1 else np.array([[np.var(getiri[0], ddof=1)]])
    pv = float(w @ cov @ w)
    oyn = np.sqrt(np.diag(cov) * 252)
    pay = (w * (cov @ w)) / pv if pv > 0 else np.zeros(len(ids))
    bilgi = {r.asset_id: r for r in rows}
    varliklar = sorted([RiskPayi(varlik=bilgi[a].symbol, ad=bilgi[a].name, agirlik=round(float(w[i]), 4),
                                 risk_payi=round(float(pay[i]), 4), oynaklik=round(float(oyn[i]), 4))
                        for i, a in enumerate(ids)], key=lambda x: -x.risk_payi)

    # Riski dağıtabilecekler: portföy getiri serisiyle korelasyon
    port = w @ getiri                                                   # nakit sıfır getirili
    gidx = {g: i for i, g in enumerate(gunler[1:])}
    adaylar = (await db.execute(text(
        "SELECT id, symbol, name, asset_type FROM assets WHERE tradable AND delisted_on IS NULL "
        "AND asset_type NOT IN ('index','deposit') AND id <> ALL(:i)"), {'i': ids})).all()
    fa = await seri([x.id for x in adaylar]) if adaylar else {}
    dag = []
    for x in adaylar:
        s = fa.get(x.id) or {}
        ortak = [g for g in gunler if g in s]
        if len(ortak) < max(21, int(len(gunler) * 0.6)):
            continue
        ra, rp = [], []
        for g0, g1 in zip(ortak, ortak[1:]):
            if g1 in gidx and s[g0] > 0:
                ra.append(s[g1] / s[g0] - 1)
                rp.append(port[gidx[g1]])
        if len(ra) < 20 or np.std(ra) == 0 or np.std(rp) == 0:
            continue
        kor = float(np.corrcoef(ra, rp)[0, 1])
        dag.append(Dagitici(varlik=x.symbol, ad=x.name, tur=x.asset_type, korelasyon=round(kor, 3),
                            oynaklik=round(float(np.std(ra, ddof=1) * np.sqrt(252)), 4)))
    dag.sort(key=lambda d: d.korelasyon)
    return RiskKatkisi(gun_sayisi=len(gunler) - 1, oynaklik=round(float(np.sqrt(pv * 252)), 4), varliklar=varliklar,
                       dagiticilar=dag[:3])
