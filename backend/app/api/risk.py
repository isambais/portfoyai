"""Risk profilleri: açıklama, katsayı ve doğrulama dönemindeki gerçek sonuçlar (UC-07 · FR-015–018, FR-135).

Sayılar config/risk_profili_dogrulama.csv'den gelir (scripts/risk_profili_backtest.py üretir): her profilin
risk katsayısıyla çalışan günlük modelin, mühürlü teste dokunmadan doğrulama dönemindeki sonucu.
Kullanıcıya enflasyondan arındırılmış (reel TL) sonuçlar gösterilir: nominal %77 yanıltıcı derecede büyük görünür.
Geçmiş sonuçlar geleceği garanti etmez.
"""
import csv
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.modeller import Kullanici
from app.oneri.risk import KATSAYI, Profil
from app.oneri.risk_sorulari import Soru, uret

router = APIRouter(prefix='/api/v1/risk', tags=['risk'])
DOSYA = Path(__file__).resolve().parents[3] / 'config' / 'risk_profili_dogrulama.csv'
DAGILIM = DOSYA.with_name('risk_profili_dagilim.csv')   # profillerin ortalama varlık sınıfı payları

BILGI: dict[Profil, tuple[str, str, str]] = {
    'temkinli': ('Temkinli', '6–9 puan', 'Paranı korursun. Kazanç az, düşüş de az.'),
    'dengeli': ('Dengeli', '10–14 puan', 'Biraz risk, biraz güvenlik. Kazanç da düşüş de orta.'),
    'cesur': ('Cesur', '15–18 puan', 'Daha çok kazanç için büyük düşüşleri göze alırsın.'),
}


class Sonuc(BaseModel):
    yillik_getiri: float      # 0.18 = %18, enflasyon çıkarılmış (reel TL)
    oynaklik: float           # yıllık volatilite
    en_buyuk_dusus: float     # −0.34 = en tepeden en dibe %34 düşüş (reel TL)


class ProfilBilgisi(BaseModel):
    kod: Profil
    ad: str
    puan_araligi: str
    aciklama: str
    katsayi: float            # riskten kaçınma (λ): büyüdükçe dağılım temkinlileşir
    dogrulama: Sonuc | None   # dosya yoksa None
    dagilim: dict[str, float] = {}   # AI'ın bu profilde parayı ortalama nasıl böldüğü: {'Hisse': 0.53, ...}


class Kiyas(BaseModel):
    ad: str                   # kullanıcıya görünen ad: "Borsa (BIST 100)", "Gram altın", "Dolar", "Mevduat"
    sonuc: Sonuc


class Profiller(BaseModel):
    profiller: list[ProfilBilgisi]
    kiyas: Sonuc | None       # BIST 100 al-tut, aynı dönem (eski istemciler için)
    kiyaslar: list[Kiyas]     # aynı dönemde elde tutup beklemek / mevduat
    donem: str
    not_: str


# Aynı dönemde "hiç uğraşmadan" yapılabilecekler (dosyadaki model adı → görünen ad)
KIYASLAR = {'XU100 al-tut': 'Borsa (BIST 100)', 'Altın al-tut': 'Gram altın', 'Dolar al-tut': 'Dolar', 'Mevduat': 'Mevduat'}
DONEM = 'Ocak 2021 – Aralık 2022'   # doğrulama bölümü (data/splits/dogrulama)


@lru_cache(maxsize=1)
def _dogrulama() -> dict[str, Sonuc]:
    if not DOSYA.exists():
        return {}
    with DOSYA.open(encoding='utf-8') as f:
        return {r['model']: Sonuc(yillik_getiri=float(r['yillik_getiri']), oynaklik=float(r['volatilite']),
                                  en_buyuk_dusus=float(r['max_dusus']))
                for r in csv.DictReader(f) if r['baz'] == 'reel_TL'}


@lru_cache(maxsize=1)
def _dagilim() -> dict[str, dict[str, float]]:
    if not DAGILIM.exists():
        return {}
    sonuc: dict[str, dict[str, float]] = {}
    with DAGILIM.open(encoding='utf-8') as f:
        for r in csv.DictReader(f):
            sonuc.setdefault(r['profil'], {})[r['sinif']] = float(r['pay'])
    return sonuc


@router.get('/profiller', response_model=Profiller, summary='Risk profilleri ve doğrulama dönemindeki sonuçları')
async def profiller():
    d = _dogrulama()
    return Profiller(
        profiller=[ProfilBilgisi(kod=p, ad=ad, puan_araligi=aralik, aciklama=aciklama, katsayi=KATSAYI[p],
                                 dogrulama=d.get(f'Günlük {p}'), dagilim=_dagilim().get(p, {}))
                   for p, (ad, aralik, aciklama) in BILGI.items()],
        kiyas=d.get('XU100 al-tut'),
        kiyaslar=[Kiyas(ad=ad, sonuc=d[m]) for m, ad in KIYASLAR.items() if m in d],
        donem=DONEM,
        not_='Enflasyon çıkarılmış geçmiş sonuçtur, geleceği garanti etmez.')


class SoruYaniti(BaseModel):
    kaynak: str               # 'ai' (kişiye göre üretildi) | 'sabit' (yedek sorular)
    kisisel: bool             # kullanıcının davranışına göre mi soruldu (ilk test değil)
    sorular: list[Soru]


async def _baglam(db: AsyncSession, k: Kullanici) -> dict:
    """Yapay zekâya gidecek davranış özeti: yalnız sayılar (ad, e-posta, tutar yok)."""
    testler = (await db.execute(text('SELECT score FROM risk_assessments WHERE user_id = :u ORDER BY created_at DESC'),
                                {'u': k.id})).scalars().all()
    if not testler:
        return {'ilk_test': True}
    kararlar = dict((await db.execute(text(
        "SELECT r.status, count(*) FROM recommendations r JOIN portfolios p ON p.id = r.portfolio_id "
        "WHERE p.user_id = :u AND r.rec_date >= current_date - 90 GROUP BY 1"), {'u': k.id})).all())
    kendi = await db.scalar(text(
        "SELECT count(*) FROM rebalances b JOIN portfolios p ON p.id = b.portfolio_id "
        "WHERE p.user_id = :u AND b.kind = 'manual' AND b.executed_on >= current_date - 90"), {'u': k.id})
    return {'ilk_test': False, 'profil': k.risk_profile, 'son_puan': testler[0], 'test_sayisi': len(testler),
            'uygulanan': kararlar.get('applied', 0), 'duzenlenen': kararlar.get('edited', 0),
            'reddedilen': kararlar.get('rejected', 0), 'kendi_islem': kendi or 0}


@router.get('/sorular', response_model=SoruYaniti, summary='Risk testi soruları (yapay zekâ ile kişiye göre; yedek: sabit)')
async def sorular(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    baglam = await _baglam(db, k)
    liste, kaynak = await uret(str(k.id), baglam)
    return SoruYaniti(kaynak=kaynak, kisisel=not baglam.get('ilk_test'), sorular=liste)
