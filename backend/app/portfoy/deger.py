"""Portföyün günlük değeri ve performansı (FR-040, FR-042, FR-043, FR-045 · portfolio_snapshots).

Günlük değer, kayıtlardan YENİDEN OYNATILARak hesaplanır (holdings yalnız bugünü bilir):
  nakit hareketleri (cash_movements) + gerçekleşen al/satlar (rebalances + trades), gün gün,
  her BIST günü kapanışında: değer = nakit + Σ miktar × o günün (ya da son bilinen) kapanış fiyatı.

Performans: para eklemek getiri değildir. Bu yüzden ZAMAN AĞIRLIKLI getiri kullanılır:
  r_t = (V_t − F_t) / V_{t−1} − 1      F_t: o gün eklenen para
  endeks_t = 100 × Π (1 + r_t)          XU100 de aynı ilk günde 100'den başlar (FR-042)
Örnek: 100.000 TL, ertesi gün 101.000 TL olur ve o gün 10.000 TL eklenir → V = 111.000;
  r = (111.000 − 10.000) / 100.000 − 1 = %1 (eklenen para getiri sayılmaz).
"""
from collections import defaultdict
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

import numpy as np
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.emir.hesap import ISTANBUL
from app.modeller import Islem, NakitHareketi, Portfoy, Uygulama, Varlik

KURUS = Decimal('0.01')
EN_AZ_GUN = 20          # oynaklık ve riskteki değer için en az bu kadar günlük getiri
TEK_VARLIK, TEK_SEKTOR = 0.40, 0.50   # FR-045


def _gun(t: datetime) -> date:
    return t.astimezone(ISTANBUL).date()


async def _bist_gunleri(db: AsyncSession, bas: date) -> list[date]:
    rows = await db.execute(text(
        "SELECT p.trade_date FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE a.symbol = 'XU100' AND p.is_current AND p.trade_date >= :b ORDER BY 1"), {'b': bas})
    return [r[0] for r in rows]


async def _fiyat_serisi(db: AsyncSession, varliklar: list[int], bas: date) -> dict[int, list[tuple[date, Decimal]]]:
    """Her varlık için (gün, close_try) sıralı listesi; başlangıçtan önceki son değer de dahil (ileri doldurma tohumu)."""
    if not varliklar:
        return {}
    rows = await db.execute(text(
        'SELECT asset_id, trade_date, close_try FROM prices_daily WHERE is_current AND asset_id = ANY(:ids) '
        'AND trade_date >= (SELECT coalesce(max(trade_date), :b) FROM prices_daily '
        '                   WHERE is_current AND asset_id = ANY(:ids) AND trade_date <= :b) '
        'ORDER BY asset_id, trade_date'), {'ids': varliklar, 'b': bas})
    seri = defaultdict(list)
    for a, d, c in rows:
        seri[a].append((d, Decimal(c)))
    return seri


async def gunluk_degerler(db: AsyncSession, p: Portfoy) -> list[dict]:
    """Portföyün kuruluşundan son fiyat gününe kadar her BIST günü: değer, nakit, o gün eklenen para, ağırlıklar."""
    nakit_h = list(await db.scalars(select(NakitHareketi).where(NakitHareketi.portfolio_id == p.id)))
    islem = (await db.execute(select(Islem, Uygulama.executed_on).join(Uygulama, Uygulama.id == Islem.rebalance_id)
                              .where(Uygulama.portfolio_id == p.id))).all()
    semboller = dict((await db.execute(select(Varlik.id, Varlik.symbol))).all())

    bas = _gun(p.created_at)
    gunler = await _bist_gunleri(db, bas)
    varliklar = sorted({i.asset_id for i, _ in islem})
    fiyat = await _fiyat_serisi(db, varliklar, bas)

    # Olaylar gün gün: (gün → nakit değişimi, eklenen para, miktar değişimleri)
    nakit_d, akis_d, miktar_d = defaultdict(Decimal), defaultdict(Decimal), defaultdict(lambda: defaultdict(Decimal))
    for h in nakit_h:
        g = _gun(h.created_at)
        nakit_d[g] += h.amount
        if h.kind != 'initial':
            akis_d[g] += h.amount              # başlangıç sermayesi ilk günün değeridir, akış değil
    # v1.16: hediye — gönderende miktar düşer, alıcıda artar; ikisinde de değer akışı (kazanç değil)
    hediye = (await db.execute(text(
        'SELECT created_at, asset_id, quantity, price_try, from_portfolio_id = :p AS giden FROM gifts '
        'WHERE from_portfolio_id = :p OR to_portfolio_id = :p'), {'p': p.id})).all()
    for zaman, a, q, f, giden in hediye:
        g = _gun(zaman)
        miktar_d[g][a] += -q if giden else q
        akis_d[g] += -(q * f) if giden else q * f
    ek_varlik = {a for _, a, _, _, _ in hediye}
    # v1.15: nakde eklenen temettüler nakit artırır ama eklenen para (akış) sayılmaz → getiridir
    for paid_at, tutar in (await db.execute(text(
            'SELECT paid_at, amount_try FROM dividend_payments WHERE portfolio_id = :p'), {'p': p.id})).all():
        nakit_d[_gun(paid_at)] += tutar
    for i, g in islem:
        brut = (i.quantity * i.price_try).quantize(KURUS, rounding=ROUND_HALF_UP)
        ucret = i.commission_try + i.slippage_try + i.tax_try
        if i.side == 'buy':
            nakit_d[g] -= brut + ucret
            miktar_d[g][i.asset_id] += i.quantity
        else:
            nakit_d[g] += brut - ucret
            miktar_d[g][i.asset_id] -= i.quantity

    for a in sorted(ek_varlik - set(varliklar)):          # yalnız hediyeyle gelen varlıkların fiyatı da gerekir
        varliklar.append(a)
        fiyat.update(await _fiyat_serisi(db, [a], bas))
    olay_gunleri = sorted(set(nakit_d) | set(miktar_d))
    nakit, miktar, sonuc = Decimal('0'), defaultdict(Decimal), []
    imlec = {a: 0 for a in varliklar}
    son_fiyat: dict[int, Decimal] = {}
    oi = 0
    for d in gunler:
        while oi < len(olay_gunleri) and olay_gunleri[oi] <= d:   # hafta sonu/tatil olayları sonraki iş gününe
            g = olay_gunleri[oi]
            nakit += nakit_d.get(g, Decimal('0'))
            for a, q in miktar_d.get(g, {}).items():
                miktar[a] += q
            oi += 1
        for a in varliklar:                                      # o güne kadar bilinen son fiyat
            s = fiyat.get(a, [])
            while imlec[a] < len(s) and s[imlec[a]][0] <= d:
                son_fiyat[a] = s[imlec[a]][1]
                imlec[a] += 1
        deger_v = {a: miktar[a] * son_fiyat[a] for a in varliklar if miktar[a] > 0 and a in son_fiyat}
        toplam = nakit + sum(deger_v.values(), Decimal('0'))
        akis = sum((akis_d[g] for g in olay_gunleri if g <= d and g > (sonuc[-1]['gun'] if sonuc else date.min)),
                   Decimal('0'))
        w = {semboller[a]: round(float(v / toplam), 6) for a, v in deger_v.items()} if toplam > 0 else {}
        w['NAKIT'] = round(float(nakit / toplam), 6) if toplam > 0 else 1.0
        sonuc.append(dict(gun=d, deger=toplam.quantize(KURUS), nakit=nakit.quantize(KURUS), akis=akis, agirlik=w))
    return sonuc


async def anlik_yaz(db: AsyncSession, p: Portfoy) -> list[dict]:
    """Günlük değerleri hesaplar ve portfolio_snapshots'a yazar (her seferinde baştan; tekrar güvenli)."""
    seri = await gunluk_degerler(db, p)
    import json
    await db.execute(text('DELETE FROM portfolio_snapshots WHERE portfolio_id = :p AND day > :son'),
                     {'p': p.id, 'son': seri[-1]['gun'] if seri else date.min})
    for x in seri:
        await db.execute(text(
            'INSERT INTO portfolio_snapshots (portfolio_id, day, value_try, cash_try, weights) '
            'VALUES (:p, :d, :v, :c, CAST(:w AS jsonb)) ON CONFLICT (portfolio_id, day) DO UPDATE SET '
            'value_try = EXCLUDED.value_try, cash_try = EXCLUDED.cash_try, weights = EXCLUDED.weights'),
            {'p': p.id, 'd': x['gun'], 'v': x['deger'], 'c': x['nakit'], 'w': json.dumps(x['agirlik'])})
    return seri


def performans(seri: list[dict], xu100: dict[date, float], tufe: list[float | None] | None = None,
               fonlama: list[float | None] | None = None) -> dict:
    """Zaman ağırlıklı getiri endeksi, XU100 ve enflasyon endeksleri, risk ölçüleri.

    tufe, fonlama: her gün 18:30'da bilinen değer (seri ile aynı sırada). Fonlama, Sharpe/Sortino'da günlük
    risksiz getiri olarak kullanılır: rf = fonlama / 100 / 252 (veri hattı ve backtest motoruyla aynı).
    Sortino'nun paydası yalnız negatif günlerin standart sapmasıdır (proje tanımı).
    """
    bos = dict(gunler=[], portfoy=[], xu100=[], enflasyon=[], getiri=None, xu100_getiri=None, enflasyon_getiri=None,
               reel_getiri=None, oynaklik=None, en_buyuk_dusus=None, riskteki_deger_95=None, sharpe=None,
               sortino=None, gun_sayisi=0)
    if not seri:
        return bos
    endeks, r = [100.0], []
    for once, simdi in zip(seri, seri[1:]):
        v0 = float(once['deger'])
        rt = (float(simdi['deger']) - float(simdi['akis'])) / v0 - 1 if v0 > 0 else 0.0
        r.append(rt)
        endeks.append(endeks[-1] * (1 + rt))
    gunler = [x['gun'] for x in seri]
    x0 = next((xu100[g] for g in gunler if g in xu100), None)
    xu = [round(xu100[g] / x0 * 100, 4) if x0 and g in xu100 else None for g in gunler]
    e = np.array(endeks)
    mdd = float((e / np.maximum.accumulate(e) - 1).min())
    yeterli = len(r) >= EN_AZ_GUN
    son_deger = float(seri[-1]['deger'])
    getiri = endeks[-1] / 100 - 1

    # Enflasyon çizgisi (FR-042) ve reel getiri (FR-041): o gün bilinen TÜFE, ilk günde 100
    t0 = next((t for t in (tufe or []) if t), None)
    enf = [round(t / t0 * 100, 4) if t0 and t else None for t in (tufe or [None] * len(gunler))]
    enf_getiri = enf[-1] / 100 - 1 if enf and enf[-1] else None
    reel = (1 + getiri) / (1 + enf_getiri) - 1 if enf_getiri is not None else None

    # Sharpe / Sortino (FR-043): fazla getiri = r − rf; yıllıklandırma √252
    sharpe = sortino = None
    if yeterli and fonlama and all(f is not None for f in fonlama[1:]):
        fazla = np.array(r) - np.array(fonlama[1:], dtype=float) / 100 / 252
        sd = np.std(r, ddof=1)
        neg = np.array([x for x in r if x < 0])
        sharpe = round(float(fazla.mean() / sd * np.sqrt(252)), 4) if sd > 0 else None
        sortino = round(float(fazla.mean() / np.std(neg, ddof=1) * np.sqrt(252)), 4) if len(neg) > 1 else None
    return dict(
        gunler=gunler, portfoy=[round(v, 4) for v in endeks], xu100=xu, enflasyon=enf,
        getiri=round(getiri, 6), xu100_getiri=round(xu[-1] / 100 - 1, 6) if xu[-1] else None,
        enflasyon_getiri=round(enf_getiri, 6) if enf_getiri is not None else None,
        reel_getiri=round(reel, 6) if reel is not None else None, sharpe=sharpe, sortino=sortino,
        oynaklik=round(float(np.std(r, ddof=1) * np.sqrt(252)), 6) if yeterli else None,
        en_buyuk_dusus=round(mdd, 6),
        riskteki_deger_95=round(float(-np.percentile(r, 5) * son_deger), 2) if yeterli else None,
        gun_sayisi=len(seri),
    )


def yogunlasma(agirlik: dict[str, float], sektor: dict[str, str | None]) -> dict:
    """FR-045: tek varlık %40'ı ya da tek sektör %50'yi aşıyor mu? (nakit sayılmaz)"""
    varlik = {k: v for k, v in agirlik.items() if k != 'NAKIT'}
    en_buyuk = max(varlik.items(), key=lambda x: x[1]) if varlik else (None, 0.0)
    sek = defaultdict(float)
    for k, v in varlik.items():
        if sektor.get(k):
            sek[sektor[k]] += v
    en_sektor = max(sek.items(), key=lambda x: x[1]) if sek else (None, 0.0)
    return dict(en_buyuk_varlik=en_buyuk[0], en_buyuk_pay=round(en_buyuk[1], 4),
                en_buyuk_sektor=en_sektor[0], sektor_payi=round(en_sektor[1], 4),
                uyari=en_buyuk[1] > TEK_VARLIK or en_sektor[1] > TEK_SEKTOR)
