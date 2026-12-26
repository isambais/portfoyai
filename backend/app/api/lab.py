"""Simülatör · Ajan laboratuvarı (UC-32 · FR-081 – FR-083): yapay zekâ modelini nasıl seçtik?

Sayılar defterlerin kaydettiği GERÇEK deney sonuçlarından gelir (yeniden eğitim yok):
  config/test_metrikler.csv      test dönemi 2023–2025 (tek okuma, defter 15), RL modelleri 5 seed
  config/tkan_metrikler.csv      eğitim 2011–2020 / doğrulama 2021–2022 — Transformer-KAN ajanları + PPO MLP (defter 14)
  config/ppo_basit_metrikler.csv eğitim / doğrulama — ön eğitimsiz PPO (defter 09)
  config/baseline_metrikler.csv  eğitim / doğrulama — 1/N, XU100, Markowitz (defter 07)
  config/ablation_*              masraf bandı, ön eğitim testi, ezber kontrolü (defter 16)
  config/test_ozet.json          önceden kayıtlı yayın şartları (Hedef 1 ve 2)
"En kötü aylar" uygulamadaki modelin canlı ONNX sürümüyle, veritabanındaki gerçek fiyatlarla yeniden hesaplanır.
"""
import csv
import json
from pathlib import Path

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from scipy import stats
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/simulasyon/lab', tags=['simülatör'])
KLASOR = Path(__file__).resolve().parents[3] / 'config'
UYGULAMADAKI = 'T2 SAC-TKAN'

# defterdeki ad → (kod, görünen ad, açıklama, tür, yöntem, karar katmanı, ön eğitim)
MODELLER = {
    'T2 SAC-TKAN': ('sac_kan_ssl', 'Uygulamadaki model', 'Doğrulamada en iyi çıkan, uygulamada kullanılan model', 'model', 'sac', 'kan', True),
    'T1 PPO-TKAN': ('ppo_kan_ssl', 'A yöntemiyle öğrenmiş', 'Aynı yapı, başka bir öğrenme yöntemi', 'model', 'ppo', 'kan', True),
    'T3 TD3-TKAN': ('td3_kan_ssl', 'C yöntemiyle öğrenmiş', 'Aynı yapı, üçüncü bir öğrenme yöntemi', 'model', 'td3', 'kan', True),
    'PPO MLP + SSL': ('ppo_mlp_ssl', 'Basit karar katmanı', 'Kararını açıklayamayan basit katman', 'model', 'ppo', 'mlp', True),
    'PPO basit (SSL yok)': ('ppo_mlp_nossl', 'Ön eğitimsiz', 'Fiyat geçmişini önceden öğrenme adımı yok', 'model', 'ppo', 'mlp', False),
    '1/N': ('esit', 'Eşit böl', 'Karşılaştırma: parayı eşit böler', 'karsilastirma', None, None, None),
    'Markowitz maks-Sharpe': ('klasik', 'Klasik yöntem', 'Karşılaştırma: riske göre en iyi dağılım formülü', 'karsilastirma', None, None, None),
    'Markowitz min-varyans': ('en_az_risk', 'En az risk', 'Karşılaştırma: oynaklığı en aza indiren formül', 'karsilastirma', None, None, None),
    'XU100 al-tut': ('borsa', 'Sadece borsa', "Karşılaştırma: hepsi BIST 100'de", 'karsilastirma', None, None, None),
}
ESANLAM = {'PPO MLP (referans)': 'PPO MLP + SSL', 'PPO basit': 'PPO basit (SSL yok)'}
DONEMLER = {'test': ('Test', '2023–2025', 'Model bu yılları hiç görmedi'),
            'dogrulama': ('Doğrulama', '2021–2022', 'Model bu yıllara bakılarak seçildi'),
            'egitim': ('Eğitim', '2011–2020', 'Model bu yıllarla öğrendi')}
PARALAR = ('USD', 'reel_TL', 'nominal_TL')
OLCULER = {'getiri': 'yillik_getiri', 'sharpe': 'sharpe', 'sortino': 'sortino', 'dusus': 'max_dusus', 'devir': 'devir_yillik'}


class Istatistik(BaseModel):
    ort: float
    sd: float
    seedler: list[float]


class Deney(BaseModel):
    kod: str
    ad: str
    aciklama: str
    tur: str
    yontem: str | None
    katman: str | None
    on_egitim: bool | None
    uygulamada: bool
    olcu: dict[str, Istatistik]
    p: float | None                  # uygulamadaki modelle riske göre kazanç farkı şans mı? (Welch t)


class Ezber(BaseModel):
    kod: str
    ad: str
    egitim: float
    dogrulama: float
    test: float


class Bant(BaseModel):
    kod: str
    ad: str
    deney: str
    sharpe: float
    sd: float
    devir: float


class OnEgitim(BaseModel):
    ad: str
    sharpe: float
    sd: float


class Sart(BaseModel):
    ad: str
    deger: str
    sinir: str
    gecti: bool


class Kapi(BaseModel):
    gecti: bool
    sartlar: list[Sart]


class Lab(BaseModel):
    donem: str
    donem_ad: str
    aralik: str
    not_: str
    para: str
    deneyler: list[Deney]
    ezber: list[Ezber]
    bant: list[Bant]
    on_egitim: list[OnEgitim]
    kapi: Kapi | None


def _oku(ad: str) -> list[dict]:
    with (KLASOR / ad).open(encoding='utf-8') as f:
        return list(csv.DictReader(f))


def _satirlar(donem: str) -> list[dict]:
    if donem == 'test':
        return _oku('test_metrikler.csv')
    v = [r for d in ('tkan_metrikler.csv', 'ppo_basit_metrikler.csv', 'baseline_metrikler.csv') for r in _oku(d) if r.get('bolum') == donem]
    return v


def _p(a: list[float], b: list[float]) -> float | None:
    if len(a) < 2 or len(b) < 2:
        return None
    if np.std(a) == 0 and np.std(b) == 0:
        return None
    return round(float(stats.ttest_ind(a, b, equal_var=False).pvalue), 4)


@router.get('', response_model=Lab, summary='Gerçek deney sonuçları: modeller, karşılaştırmalar, ezber kontrolü, yayın şartları')
async def lab(donem: str = Query('test', pattern='^(test|dogrulama|egitim)$'), para: str = Query('USD', pattern='^(USD|reel_TL|nominal_TL)$'),
              k: Kullanici = Depends(aktif_kullanici)):
    try:
        satir = _satirlar(donem)
        ozet = json.loads((KLASOR / 'ablation_ozet.json').read_text(encoding='utf-8'))
        test = json.loads((KLASOR / 'test_ozet.json').read_text(encoding='utf-8'))
        bant_satir = _oku('ablation_metrikler.csv')
    except FileNotFoundError as e:
        raise HTTPException(409, 'Deney sonuçları bulunamadı.') from e

    grup: dict[str, list[dict]] = {}
    for r in satir:
        ad = ESANLAM.get(r['model'], r['model'])
        if ad in MODELLER and r['baz'] == para:
            grup.setdefault(ad, []).append(r)
    deger = {ad: {o: [float(r[c]) * (100 if o in ('getiri', 'dusus') else 1) for r in rs] for o, c in OLCULER.items()} for ad, rs in grup.items()}
    uyg = deger.get(UYGULAMADAKI, {}).get('sharpe', [])
    deneyler = []
    for ad, (kod, gor, acik, tur, yon, kat, ssl) in MODELLER.items():
        if ad not in deger:
            continue
        d = deger[ad]
        deneyler.append(Deney(kod=kod, ad=gor, aciklama=acik, tur=tur, yontem=yon, katman=kat, on_egitim=ssl, uygulamada=ad == UYGULAMADAKI,
                              olcu={o: Istatistik(ort=round(float(np.mean(v)), 3), sd=round(float(np.std(v, ddof=1)) if len(v) > 1 else 0.0, 3),
                                                  seedler=[round(x, 3) for x in v]) for o, v in d.items()},
                              p=None if ad == UYGULAMADAKI or tur != 'model' else _p(uyg, d['sharpe'])))

    ezber = [Ezber(kod=MODELLER[ad][0], ad=MODELLER[ad][1], egitim=round(v['eğitim'], 3), dogrulama=round(v['doğrulama'], 3), test=round(v['test'], 3))
             for ad, v in ozet.get('asiri_uyum', {}).items() if ad in MODELLER]
    bant = [Bant(kod=MODELLER[r['ajan']][0], ad=MODELLER[r['ajan']][1], deney=r['deney'], sharpe=round(float(r['sharpe']), 3),
                 sd=round(float(r['sharpe_std']), 3), devir=round(float(r['devir']), 1)) for r in bant_satir if r['ajan'] in MODELLER]
    SSL_AD = {'tam gözlem': 'Normal', 'SSL = 0': 'Ön eğitim bilgisi silinince', 'SSL karıştırılmış': 'Ön eğitim bilgisi karıştırılınca',
              'yalnız SSL (4 öznitelik = 0)': 'Yalnız ön eğitim bilgisiyle'}
    on_egitim = [OnEgitim(ad=SSL_AD.get(a, a), sharpe=round(v[0], 3), sd=round(v[1], 3)) for a, v in ozet.get('ssl_ablation', {}).items()]

    kapi = None
    h1, h2 = test.get('hedef1'), test.get('hedef2')
    if h1 and h2:
        sinir = 0.75 * abs(h1['max_dusus_xu100']) * 100
        kapi = Kapi(gecti=bool(h1['gecti'] and h2['gecti']), sartlar=[
            Sart(ad='Riske göre kazanç eşit bölmeden iyi', deger=f"{h1['sharpe']:.2f}".replace('.', ','),
                 sinir=f"{h1['sharpe_1n']:.2f} üstü".replace('.', ','), gecti=bool(h1['kosul_sharpe'])),
            Sart(ad='En kötü düşüş borsanınkinden en az %25 az', deger=f"%{abs(h1['max_dusus']) * 100:.1f}".replace('.', ','),
                 sinir=f"%{sinir:.1f} altı".replace('.', ','), gecti=bool(h1['kosul_dusus'])),
            Sart(ad='Ön eğitimsiz modelden en az %15 iyi ve şans değil', deger=f"%{h2['iyilesme'] * 100:.0f} iyi · p={h2['p']:.2f}".replace('.', ','),
                 sinir='%15 ve p<0,05', gecti=bool(h2['gecti'])),
        ])
    ad, aralik, not_ = DONEMLER[donem]
    return Lab(donem=donem, donem_ad=ad, aralik=aralik, not_=not_, para=para, deneyler=deneyler, ezber=ezber, bant=bant,
               on_egitim=on_egitim, kapi=kapi)


class KotuAy(BaseModel):
    ay: str                       # 'YYYY-MM'
    getiri: float                 # uygulamadaki modelin o ayki getirisi %
    borsa: float | None
    esit: float | None
    dagilim: dict[str, float]     # o ayın başındaki karar: grup → pay %


class KotuAylar(BaseModel):
    aylar: list[KotuAy]
    varlik_sayisi: int
    baslangic: str
    bitis: str


@router.get('/kotu-aylar', response_model=KotuAylar, summary='Uygulamadaki modelin test döneminde en kötü 5 ayı (gerçek fiyatlarla, canlı model)')
async def kotu_aylar(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    from app.api import simulasyon as sim
    evren = await sim._ikiz_evreni(db)
    tanidik = {s for s in sim._tkan_sembolleri() if s}
    from sqlalchemy import text
    fiyatli = set((await db.execute(text(
        "SELECT DISTINCT a.symbol FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND p.trade_date BETWEEN '2022-12-20' AND '2023-01-10'"))).scalars())
    secim = sorted(x for x in evren if x in tanidik and x in fiyatli)
    if len(secim) < 3:
        raise HTTPException(409, 'Modelin tanıdığı varlıkların fiyatı yok.')
    istek = sim.GecmisIstek(varliklar=secim, baslangic=2023, bitis=2026, masraf=True, tutar=10_000)
    await sim.gecmis_calistir(istek, k, db)          # 409'ları olduğu gibi iletir
    ay = sim._ONBELLEK.get(('gecmis_ayrinti', tuple(sorted(secim)), 2023, 2026, True, 10_000.0))
    if not ay or 'ai' not in ay['seriler']:
        raise HTTPException(409, 'Model bu dönem için çalıştırılamadı.')
    aylik = {kod: s.groupby(s.index.to_period('M')).last() for kod, s in ay['seriler'].items()}
    getiri = {kod: (v / v.shift(1) - 1) * 100 for kod, v in aylik.items()}
    # ilk ay: başlangıç değerine göre
    for kod, s in ay['seriler'].items():
        getiri[kod].iloc[0] = (aylik[kod].iloc[0] / s.iloc[0] - 1) * 100
    karar = {d.to_period('M'): w for d, w in ay['kararlar']}
    en_kotu = getiri['ai'].sort_values().head(5)
    aylar = []
    for p, g in en_kotu.items():
        w = karar.get(p)
        dag: dict[str, float] = {}
        if w is not None:
            for x, v in w.items():
                gr = evren[x].grup if x in evren else 'Diğer'
                dag[gr] = round(dag.get(gr, 0) + float(v) * 100, 1)
        aylar.append(KotuAy(ay=str(p), getiri=round(float(g), 2),
                            borsa=round(float(getiri['xu100'][p]), 2) if 'xu100' in getiri and p in getiri['xu100'] else None,
                            esit=round(float(getiri['esit'][p]), 2) if 'esit' in getiri and p in getiri['esit'] else None,
                            dagilim=dict(sorted(dag.items(), key=lambda x: -x[1]))))
    s = ay['seriler']['ai']
    return KotuAylar(aylar=aylar, varlik_sayisi=len(secim), baslangic=str(s.index[0].date()), bitis=str(s.index[-1].date()))
