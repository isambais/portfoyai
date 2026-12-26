"""Aylık raporlar ve dışa aktarma (UC-18 · FR-051, FR-052).

Raporlar her istekte kayıtlardan hesaplanır (gunluk_degerler): yeni bir işlem ya da para ekleme hemen yansır.
- getiri: ayın zaman ağırlıklı getirisi; eklenen para getiri sayılmaz (performans ekranıyla aynı yöntem)
- degisim_tl: piyasadan gelen değişim = ay sonu değer − ay başı değer − ay içinde eklenen para
- BIST 100 ve enflasyon aynı günler arasında; TÜFE o gün bilinen değerdir (NFR-027)
- en iyi / en kötü: ay içinde portföyde bulunan varlıkların o ayki fiyat değişimi
"""
import csv
import io
import uuid
from bisect import bisect_right
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.veritabani import oturum_al
from app.makro.depo import bilinen, tufe_degerleri
from app.modeller import Kullanici
from app.portfoy.deger import gunluk_degerler

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['rapor'])
ISTANBUL = ZoneInfo('Europe/Istanbul')


class OneCikan(BaseModel):
    varlik: str
    ad: str
    getiri: float          # 0.078 = %7,8


class AylikRapor(BaseModel):
    ay: str                # '2026-12'
    bas: date              # karşılaştırmanın başladığı gün (önceki ayın son iş günü ya da kuruluş günü)
    bit: date              # ayın son iş günü (ay sürüyorsa son fiyat günü)
    suruyor: bool          # bu ay henüz bitmedi
    getiri: float | None   # None: ay içinde tek gün var, getiri hesaplanamaz
    degisim_tl: float
    eklenen_tl: float
    bas_deger: float
    son_deger: float
    xu100_getiri: float | None
    enflasyon_getiri: float | None
    uygulanan: int
    duzenlenen: int
    reddedilen: int
    kendi_islem: int       # öneriden bağımsız al/sat
    en_iyi: OneCikan | None
    en_kotu: OneCikan | None


def _son_bilinen(seri: list[tuple[date, float]], gun: date) -> float | None:
    """gun ya da öncesindeki son kapanış."""
    i = bisect_right(seri, (gun, float('inf'))) - 1
    return seri[i][1] if i >= 0 else None


def _oran(a: float | None, b: float | None) -> float | None:
    return round(b / a - 1, 6) if a and b else None


@router.get('/raporlar', response_model=list[AylikRapor], summary='Aylık raporlar, yeniden eskiye (FR-052)')
async def raporlar(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    seri = await gunluk_degerler(db, p)
    if not seri:
        return []
    gunler = [x['gun'] for x in seri]

    # Ay → o ayın günlerinin sırası
    aylar: dict[str, list[int]] = {}
    for i, g in enumerate(gunler):
        aylar.setdefault(g.strftime('%Y-%m'), []).append(i)

    # BIST 100 ve ay içinde tutulan varlıkların kapanışları (tek sorguda)
    semboller = sorted({s for x in seri for s, w in x['agirlik'].items() if s != 'NAKIT' and w > 0} | {'XU100'})
    fiyat: dict[str, list[tuple[date, float]]] = {}
    adlar: dict[str, str] = {}
    for sembol, ad, gun, kapanis in (await db.execute(text(
            'SELECT a.symbol, a.name, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id '
            'WHERE a.symbol = ANY(:s) AND p.is_current AND p.trade_date BETWEEN :b AND :e ORDER BY p.trade_date'),
            {'s': semboller, 'b': date(gunler[0].year - 1, 1, 1), 'e': gunler[-1]})).all():
        fiyat.setdefault(sembol, []).append((gun, float(kapanis)))
        adlar[sembol] = ad
    tufe = bilinen(await tufe_degerleri(db, gunler[-1]), gunler)

    # AI kararları (öneri gününün ayına göre) ve kendi al/sat işlemleri
    karar: dict[tuple[str, str], int] = {(a, d): int(n) for a, d, n in (await db.execute(text(
        "SELECT to_char(rec_date, 'YYYY-MM'), status, count(*) FROM recommendations "
        "WHERE portfolio_id = :p AND status IN ('applied', 'edited', 'rejected') GROUP BY 1, 2"), {'p': p.id})).all()}
    manuel = dict((await db.execute(text(
        "SELECT to_char(executed_on, 'YYYY-MM'), count(*) FROM rebalances WHERE portfolio_id = :p AND kind = 'manual' "
        'GROUP BY 1'), {'p': p.id})).all())

    bugun_ay = datetime.now(ISTANBUL).strftime('%Y-%m')
    sonuc = []
    for ay, idx in aylar.items():
        ilk, son = idx[0], idx[-1]
        b = ilk - 1 if ilk > 0 else ilk            # önceki ayın son günü; ilk ay ise kuruluş günü
        endeks, eklenen = 1.0, 0.0
        for j in range(b + 1, son + 1):
            v0 = float(seri[j - 1]['deger'])
            akis = float(seri[j]['akis'])
            eklenen += akis
            if v0 > 0:
                endeks *= (float(seri[j]['deger']) - akis) / v0
        bas_deger, son_deger = float(seri[b]['deger']), float(seri[son]['deger'])

        # Ay içinde portföyde bulunan varlıkların fiyat değişimi
        tutulan = {s for j in range(b, son + 1) for s, w in seri[j]['agirlik'].items() if s != 'NAKIT' and w > 0}
        degisim = []
        for s in tutulan:
            r = _oran(_son_bilinen(fiyat.get(s, []), gunler[b]), _son_bilinen(fiyat.get(s, []), gunler[son]))
            if r is not None:
                degisim.append(OneCikan(varlik=s, ad=adlar.get(s, s), getiri=r))
        degisim.sort(key=lambda o: o.getiri)

        xu = fiyat.get('XU100', [])
        sonuc.append(AylikRapor(
            ay=ay, bas=gunler[b], bit=gunler[son], suruyor=ay == bugun_ay,
            getiri=round(endeks - 1, 6) if son > b else None,
            degisim_tl=round(son_deger - bas_deger - eklenen, 2), eklenen_tl=round(eklenen, 2),
            bas_deger=bas_deger, son_deger=son_deger,
            xu100_getiri=_oran(_son_bilinen(xu, gunler[b]), _son_bilinen(xu, gunler[son])) if son > b else None,
            enflasyon_getiri=_oran(tufe[b], tufe[son]) if son > b else None,
            uygulanan=karar.get((ay, 'applied'), 0), duzenlenen=karar.get((ay, 'edited'), 0),
            reddedilen=karar.get((ay, 'rejected'), 0), kendi_islem=int(manuel.get(ay, 0)),
            en_iyi=degisim[-1] if degisim else None,
            en_kotu=degisim[0] if len(degisim) > 1 else None))
    return list(reversed(sonuc))


class Dosya(BaseModel):
    ad: str
    icerik: str
    satir: int


def _sayi(v, basamak: int = 2) -> str:
    """Türkçe Excel'in okuduğu biçim: ondalık virgül, binlik ayırıcı yok."""
    return f'{float(v):.{basamak}f}'.replace('.', ',')


@router.get('/disa-aktar/islemler', response_model=Dosya, summary='İşlem geçmişi CSV (FR-051)')
async def islemler_csv(portfoy_id: uuid.UUID, donem: Literal['bu_ay', 'son_3_ay', 'tumu'] = 'tumu',
                       k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    bugun = datetime.now(ISTANBUL).date()
    if donem == 'bu_ay':
        bas = bugun.replace(day=1)
    elif donem == 'son_3_ay':
        y, a = bugun.year, bugun.month - 2
        if a < 1:
            y, a = y - 1, a + 12
        bas = date(y, a, 1)
    else:
        bas = date.min

    islemler = (await db.execute(text(
        'SELECT r.executed_on, r.kind, a.symbol, a.name, t.side, t.quantity, t.price_try, t.commission_try, '
        't.slippage_try, t.tax_try FROM trades t JOIN rebalances r ON r.id = t.rebalance_id '
        'JOIN assets a ON a.id = t.asset_id WHERE r.portfolio_id = :p AND r.executed_on >= :b '
        'ORDER BY r.executed_on DESC, a.symbol'), {'p': p.id, 'b': bas})).all()
    para = (await db.execute(text(
        'SELECT created_at, kind, amount FROM cash_movements WHERE portfolio_id = :p ORDER BY created_at DESC'),
        {'p': p.id})).all()

    kaynak = {'applied': 'AI önerisi', 'edited': 'Düzenlenen öneri', 'manual': 'Kendi işlemin'}
    para_tur = {'initial': 'Başlangıç parası', 'topup': 'Para ekleme', 'auto_topup': 'Otomatik para ekleme'}
    satirlar = []
    for g, tur, sembol, ad, yon, miktar, fiyat_, kom, kay, ver in islemler:
        tutar = miktar * fiyat_
        satirlar.append((g, [g.strftime('%d.%m.%Y'), kaynak.get(tur, tur), sembol, ad, 'Alış' if yon == 'buy' else 'Satış',
                             _sayi(miktar, 6), _sayi(fiyat_, 4), _sayi(tutar), _sayi(kom), _sayi(kay), _sayi(ver)]))
    for zaman, tur, tutar in para:
        g = zaman.astimezone(ISTANBUL).date()
        if g >= bas:
            satirlar.append((g, [g.strftime('%d.%m.%Y'), para_tur.get(tur, tur), '', 'Sanal para', 'Giriş',
                                 '', '', _sayi(tutar), '0,00', '0,00', '0,00']))
    satirlar.sort(key=lambda s: s[0], reverse=True)

    out = io.StringIO()
    w = csv.writer(out, delimiter=';', lineterminator='\r\n')
    w.writerow(['Tarih', 'Tür', 'Varlık', 'Ad', 'Yön', 'Miktar', 'Fiyat (TL)', 'Tutar (TL)', 'Komisyon (TL)',
                'Kayma (TL)', 'Vergi (TL)'])
    for _, s in satirlar:
        w.writerow(s)
    ek = {'bu_ay': bugun.strftime('%Y-%m'), 'son_3_ay': 'son-3-ay', 'tumu': 'tumu'}[donem]
    # Başta BOM: Excel dosyayı UTF-8 olarak açsın (Türkçe harfler bozulmasın)
    return Dosya(ad=f'portfoyai-islemler-{ek}.csv', icerik='\ufeff' + out.getvalue(), satir=len(satirlar))
