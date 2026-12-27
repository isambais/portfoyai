"""Model önerisi: göster, onayla, reddet; portföyün izlediği model (UC-20 – UC-23 · FR-028, FR-033 – FR-036,
FR-053 – FR-057, FR-130 · NFR-032).

Öneri kendiliğinden uygulanmaz (FR-034): kullanıcı onaylarsa ertesi işlem günü kapanışında gerçekleşir (FR-035).
"""
import json
import re
import uuid
from datetime import date, datetime
from types import SimpleNamespace
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.guvenlik import simdi
from app.core.veritabani import oturum_al
from app.modeller import Kullanici
from app.oneri import modeller

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['öneri'])
DURUM = {'pending': 'bekliyor', 'applied': 'onaylandı', 'edited': 'düzenlendi', 'rejected': 'reddedildi',
         'expired': 'süresi doldu'}
HAZIR = {'maks_sharpe': True, 'sac_tkan': True}        # SAC-TKAN: ONNX ile canlı çıkarım (app/oneri/tkan.py)


class ModelBilgisi(BaseModel):
    kod: str
    ad: str
    yayinda: bool              # Serviste etkin sürüm. Deney sonuçları ayrıca verilir.
    hazir: bool                # uygulamada öneri üretebiliyor mu
    dogrulama_usd_sharpe: float | None
    not_: str | None = Field(None, alias='not')

    model_config = {'populate_by_name': True}


class OneriAgirligi(BaseModel):
    varlik: str
    ad: str
    onceki: float              # yüzde
    oneri: float               # yüzde


class OneriDegisimi(BaseModel):
    varlik: str
    onceki: float
    guncel: float


class Karisim(BaseModel):
    profil: Literal['temkinli', 'dengeli', 'cesur']
    agirliklar: dict[str, float]       # {sembol: yüzde}
    getiri: float | None               # geçmiş 1 yıla göre yıllık beklenen getiri (oran)
    oynaklik: float | None


class Oneri(BaseModel):
    id: uuid.UUID
    tarih: date                # hangi günün verisiyle
    durum: str
    model: ModelBilgisi
    aciklama: str
    tahmini_maliyet: Decimal
    agirliklar: list[OneriAgirligi]
    nakit_onceki: float
    nakit_oneri: float
    karar: datetime | None
    gerceklesme_gunu: date | None
    ayrinti: dict | None = None    # açıklama verisi: varlık getiri/oynaklık/risk katkısı, korelasyonlar (FR-043, FR-057)
    varsayilan_profil: bool = False
    kucuk_degisiklik: bool = False
    guncel_degil: bool = False
    onceki_oneri_tarihi: date | None = None
    degisimler: list[OneriDegisimi] = Field(default_factory=list)
    profil: str | None = None                                   # önerinin hazırlandığı risk profili
    karisimlar: list[Karisim] = Field(default_factory=list)     # FR-135: temkinli / dengeli / cesur halleri
    duzenlenen: dict[str, float] | None = None                  # düzenleyerek uyguladıysa paylar {sembol: yüzde}
    portfoy_degeri: Decimal | None = None                       # "Uygularsan" listesinin TL karşılığı için
    geri_alinabilir: bool = False                               # karar verildi ama işlem henüz yapılmadı → geri alınıp düzeltilebilir
    aciklama_kaynak: Literal['ai', 'sablon'] = 'sablon'         # açıklamayı dil modeli mi yazdı
    ozet: str | None = None                                     # dil modelinin tek cümlelik özeti


class DuzenleIstegi(BaseModel):
    agirliklar: dict[str, float] = Field(min_length=1)          # {sembol: yüzde}; tek yatırım en fazla %40


class RetIstegi(BaseModel):
    neden: Literal['risky', 'cost', 'disagree', 'other']
    not_: str | None = Field(None, alias='not', max_length=140)


class ModelIstegi(BaseModel):
    model: Literal['maks_sharpe', 'sac_tkan']


# Kullanıcıya görünen adlar ve tek cümlelik açıklamalar (teknik adlar yalnız kodda)
MODEL_AD = {'maks_sharpe': 'Klasik model', 'sac_tkan': 'Yapay zekâ modeli'}
MODEL_NOT = {'maks_sharpe': 'Son 1 yılın fiyatlarına bakıp riskini dengeleyerek dağıtır.',
             'sac_tkan': 'Piyasayı izleyerek kendi kendine öğrenir. Deneme aşamasında; testte klasik modeli henüz geçemedi.'}


def sade_aciklama(metin: str) -> str:
    """Eski önerilerde saklanan teknik açıklamayı sade cümleye çevirir."""
    metin = re.sub(r'^Markowitz: son 1 yılın günlük verileriyle hesaplanan maks-Sharpe ve düşük oynaklık dağılımları, '
                   r'(\w+) risk profiline göre birleştirildi\.',
                   lambda m: f'Son 1 yılın fiyatlarına bakarak {m.group(1)} profiline uygun, riski dengeli bir dağılım hazırlandı.', metin)
    return metin.replace('(tek varlık sınırı %40)', '(bir yatırıma en fazla %40)')


def _model_bilgisi(kod: str) -> ModelBilgisi:
    semver, durum, _, _, olcu = modeller.MODELLER[kod]
    ad, not_ = MODEL_AD[kod], MODEL_NOT[kod]
    return ModelBilgisi(kod=kod, ad=ad, yayinda=durum == 'live', hazir=HAZIR[kod],
                        dogrulama_usd_sharpe=olcu.get('dogrulama_usd_sharpe'), not_=not_)


async def _oneri(db, rid) -> Oneri:
    r = (await db.execute(text(
        'SELECT r.id, r.rec_date, r.status, r.explanation, r.expected_cost_try, r.decided_at, m.config->>\'kod\' AS kod, '
        "r.agent_contrib->'aciklama' AS ayrinti, r.agent_contrib->'varsayilan_profil' AS varsayilan_profil, "
        "r.agent_contrib->'kucuk_degisiklik' AS kucuk_degisiklik, r.agent_contrib->:aik AS ai_metin, "
        "m.config->>'ad' AS model_adi, m.metrics->>'dogrulama_usd_sharpe' AS model_sharpe, r.is_stale, "
        'r.risk_profile, r.edited_weights, r.portfolio_id, '
        '(SELECT executed_on FROM rebalances b WHERE b.recommendation_id = r.id LIMIT 1) AS gun, '
        'EXISTS (SELECT 1 FROM recommendations n WHERE n.portfolio_id = r.portfolio_id AND n.rec_date > r.rec_date) AS yenisi_var '
        'FROM recommendations r JOIN model_versions m ON m.id = r.model_version_id WHERE r.id = :r'), {'r': rid, 'aik': _ai_anahtar()})).first()
    w = (await db.execute(text(
        'SELECT a.symbol, a.name, w.prev_weight, w.weight FROM recommendation_weights w JOIN assets a ON a.id = w.asset_id '
        'WHERE w.recommendation_id = :r ORDER BY w.weight DESC, a.symbol'), {'r': rid})).all()
    onceki = (await db.execute(text(
        'SELECT p.id, p.rec_date FROM recommendations r JOIN recommendations p ON p.portfolio_id = r.portfolio_id '
        'AND p.rec_date < r.rec_date WHERE r.id = :r ORDER BY p.rec_date DESC LIMIT 1'), {'r': rid})).first()
    degisimler = []
    if onceki:
        onceki_agirliklar = dict((await db.execute(text(
            'SELECT a.symbol, w.weight FROM recommendation_weights w JOIN assets a ON a.id = w.asset_id '
            'WHERE w.recommendation_id = :r'), {'r': onceki.id})).all())
        yeni_agirliklar = {s: x for s, _, _, x in w}
        for sembol in sorted(onceki_agirliklar.keys() | yeni_agirliklar.keys()):
            eski = onceki_agirliklar.get(sembol, Decimal(0))
            yeni = yeni_agirliklar.get(sembol, Decimal(0))
            if eski != yeni:
                degisimler.append(OneriDegisimi(varlik=sembol, onceki=eski, guncel=yeni))
    ag = [OneriAgirligi(varlik=s, ad=n, onceki=float(p), oneri=float(x)) for s, n, p, x in w]
    karisimlar = [Karisim(profil=v.risk_profile, agirliklar=v.weights, getiri=float(v.expected_return) if v.expected_return is not None else None,
                          oynaklik=float(v.volatility) if v.volatility is not None else None)
                  for v in (await db.execute(text(
                      "SELECT risk_profile, weights, volatility, expected_return FROM recommendation_variants WHERE recommendation_id = :r "
                      "ORDER BY array_position(ARRAY['temkinli','dengeli','cesur'], risk_profile)"), {'r': rid})).all()]
    duzenlenen = None
    if r.edited_weights:
        adlar = dict((await db.execute(text('SELECT id, symbol FROM assets WHERE id = ANY(:i)'),
                                       {'i': [int(a) for a in r.edited_weights]})).all())
        duzenlenen = {adlar[int(a)]: float(v) for a, v in r.edited_weights.items() if int(a) in adlar}
    from app.api.hedefler import _portfoy_degeri
    deger = await _portfoy_degeri(db, r.portfolio_id)
    model = _model_bilgisi(r.kod or 'maks_sharpe')
    if r.model_adi:
        model.dogrulama_usd_sharpe = float(r.model_sharpe) if r.model_sharpe is not None else None
    return Oneri(id=r.id, tarih=r.rec_date, durum=DURUM[r.status], model=model,
                 aciklama=(r.ai_metin or {}).get('aciklama') or sade_aciklama(r.explanation),
                 aciklama_kaynak='ai' if (r.ai_metin or {}).get('aciklama') else 'sablon',
                 ozet=(r.ai_metin or {}).get('ozet'), tahmini_maliyet=r.expected_cost_try, agirliklar=ag,
                 nakit_onceki=round(max(0.0, 100 - sum(x.onceki for x in ag)), 2),
                 nakit_oneri=round(max(0.0, 100 - sum(x.oneri for x in ag)), 2), karar=r.decided_at, gerceklesme_gunu=r.gun,
                 ayrinti=r.ayrinti, varsayilan_profil=r.varsayilan_profil is True,
                 kucuk_degisiklik=r.kucuk_degisiklik is True, guncel_degil=r.is_stale,
                 onceki_oneri_tarihi=onceki.rec_date if onceki else None, degisimler=degisimler,
                 profil=r.risk_profile, karisimlar=karisimlar, duzenlenen=duzenlenen, portfoy_degeri=round(deger, 2),
                 geri_alinabilir=r.status in ('applied', 'edited', 'rejected') and r.gun is None and not r.is_stale and not r.yenisi_var)


def _ai_anahtar(ad: str = 'ai_metin') -> str:
    """Dil modelinin açıklaması her dil için ayrı saklanır: ai_metin (tr), ai_metin_en, ai_metin_ar."""
    from app.core.dil import DIL
    return ad if DIL.get() == 'tr' else f'{ad}_{DIL.get()}'


async def _ai_aciklama(db, rid, kullanici) -> None:
    """Bekleyen öneriye dil modeliyle açıklama yazar (bir kez; başarısızsa 6 saat sonra yeniden dener).
    Dağılım değişmez, yalnız açıklama metni. Anahtar yoksa hiçbir şey yapmaz."""
    from app.oneri import ai_aciklama, risk_sorulari
    r = (await db.execute(text(
        "SELECT status, is_stale, agent_contrib ? :aik AS var, "
        "coalesce((agent_contrib->>:aid)::timestamptz < now() - interval '6 hours', true) AS denenebilir "
        'FROM recommendations WHERE id = :r'), {'r': rid, 'aik': _ai_anahtar(), 'aid': _ai_anahtar('ai_denendi')})).first()
    if not r or r.status != 'pending' or r.is_stale or r.var or not r.denenebilir or not risk_sorulari._saglayici():
        return
    if risk_sorulari._sinir_asildi(f'aciklama:{kullanici}'):
        return
    o = await _oneri(db, rid)
    m = await ai_aciklama.yaz(o.model_dump(mode='json'))
    ek = {_ai_anahtar('ai_denendi'): simdi().isoformat()}
    if m:
        ek[_ai_anahtar()] = m.model_dump()
    await db.execute(text('UPDATE recommendations SET agent_contrib = coalesce(agent_contrib, \'{}\'::jsonb) || CAST(:e AS jsonb) '
                          'WHERE id = :r'), {'r': rid, 'e': json.dumps(ek, ensure_ascii=False)})
    await db.commit()


async def _kendi_onerisi(db, p, rid):
    sahip = await db.scalar(text('SELECT portfolio_id FROM recommendations WHERE id = :r FOR UPDATE'), {'r': rid})
    if sahip != p.id:
        raise HTTPException(404, 'Öneri bulunamadı')


@router.get('/oneri', response_model=Oneri | None, summary='Güncel öneri (bekleyen ya da en son)')
async def guncel(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    rid = await db.scalar(text(
        "SELECT id FROM recommendations WHERE portfolio_id = :p ORDER BY (status = 'pending') DESC, rec_date DESC, "
        'created_at DESC LIMIT 1'), {'p': p.id})
    if rid:
        await _ai_aciklama(db, rid, str(k.id))
    return await _oneri(db, rid) if rid else None


@router.get('/oneriler', response_model=list[Oneri], summary='Öneri geçmişi, yeniden eskiye')
async def gecmis(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    ids = (await db.execute(text('SELECT id FROM recommendations WHERE portfolio_id = :p ORDER BY rec_date DESC, '
                                 'created_at DESC LIMIT 60'), {'p': p.id})).scalars().all()
    return [await _oneri(db, i) for i in ids]


YENILE_HATA = {
    'bugun_var': 'Bugünün önerisine karar verdin. Yenisi bir sonraki iş günü gelir.',
    'model_hazir_degil': 'Seçtiğin model henüz öneri üretmiyor. Klasik modele geçebilirsin.',
    'fiyat_yok': 'Fiyatlar henüz güncellenmedi. Biraz sonra tekrar dene.',
    'yetersiz_evren': 'Öneri için portföyünde en az 3 yatırım olmalı.',
}


@router.post('/oneri/yenile', response_model=Oneri, summary='Şimdi öneri iste: bekleyen varsa onu, yoksa bugünkünü üretir')
async def yenile(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    from app.oneri import uret
    p = await _sahip_olunan(db, portfoy_id, k)
    bekleyen = await db.scalar(text("SELECT id FROM recommendations WHERE portfolio_id = :p AND status = 'pending' "
                                    'AND NOT is_stale ORDER BY rec_date DESC LIMIT 1'), {'p': p.id})
    if bekleyen:
        await _ai_aciklama(db, bekleyen, str(k.id))
        return await _oneri(db, bekleyen)
    gun = await uret.son_bist_gunu(db)
    if gun is None:
        raise HTTPException(409, YENILE_HATA['fiyat_yok'])
    ids = await modeller.kaydet(db)
    sonuc = await uret.portfoy_icin(db, p, gun, ids)
    if sonuc != 'uretildi':
        await db.rollback()
        raise HTTPException(409, YENILE_HATA.get(sonuc, 'Şu an öneri hazırlanamadı. Biraz sonra tekrar dene.'))
    await db.commit()
    rid = await db.scalar(text('SELECT id FROM recommendations WHERE portfolio_id = :p AND rec_date = :g'),
                          {'p': p.id, 'g': gun})
    await _ai_aciklama(db, rid, str(k.id))
    return await _oneri(db, rid)


@router.post('/oneri/{oneri_id}/uygula', response_model=Oneri, summary='Öneriyi onayla (FR-034) — t+1 kapanışta')
async def uygula(portfoy_id: uuid.UUID, oneri_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                 db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    await _kendi_onerisi(db, p, oneri_id)
    n = (await db.execute(text("UPDATE recommendations SET status = 'applied', decided_at = :t "
                               "WHERE id = :r AND status = 'pending' AND NOT is_stale"),
                          {'r': oneri_id, 't': simdi()})).rowcount
    if not n:
        raise HTTPException(409, 'Yalnızca bekleyen ve güncel öneriler onaylanabilir')
    await db.commit()
    return await _oneri(db, oneri_id)


@router.post('/oneri/{oneri_id}/duzenle', response_model=Oneri, summary='Payları değiştirerek onayla (FR-033) — t+1 kapanışta')
async def duzenle(portfoy_id: uuid.UUID, oneri_id: uuid.UUID, istek: DuzenleIstegi, k: Kullanici = Depends(aktif_kullanici),
                  db: AsyncSession = Depends(oturum_al)):
    """Kullanıcı önerinin paylarını (ya da başka bir karışımı) seçip onaylar. Yalnız önerideki yatırımlar kullanılabilir;
    tek yatırım en fazla %40, toplam en fazla %100 (kalan nakit kalır)."""
    p = await _sahip_olunan(db, portfoy_id, k)
    await _kendi_onerisi(db, p, oneri_id)
    izinli = dict((await db.execute(text(
        'SELECT a.symbol, a.id FROM recommendation_weights w JOIN assets a ON a.id = w.asset_id WHERE w.recommendation_id = :r'),
        {'r': oneri_id})).all())
    yabanci = sorted(set(istek.agirliklar) - set(izinli))
    if yabanci:
        raise HTTPException(422, f'Bu öneride olmayan yatırım: {", ".join(yabanci)}')
    if any(v < 0 or v > 40 for v in istek.agirliklar.values()):
        raise HTTPException(422, 'Bir yatırıma en fazla %40 ayrılabilir.')
    if sum(istek.agirliklar.values()) > 100.01:
        raise HTTPException(422, 'Paylar toplamı %100\'ü geçemez.')
    agirlik = {str(izinli[s]): round(v, 2) for s, v in istek.agirliklar.items() if v > 0}
    n = (await db.execute(text("UPDATE recommendations SET status = 'edited', decided_at = :t, edited_weights = CAST(:w AS jsonb) "
                               "WHERE id = :r AND status = 'pending' AND NOT is_stale"),
                          {'r': oneri_id, 't': simdi(), 'w': json.dumps(agirlik)})).rowcount
    if not n:
        raise HTTPException(409, 'Yalnızca bekleyen ve güncel öneriler onaylanabilir')
    await db.commit()
    return await _oneri(db, oneri_id)


@router.post('/oneri/{oneri_id}/reddet', response_model=Oneri, summary='Öneriyi reddet ve nedenini bildir (FR-130)')
async def reddet(portfoy_id: uuid.UUID, oneri_id: uuid.UUID, istek: RetIstegi, k: Kullanici = Depends(aktif_kullanici),
                 db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    await _kendi_onerisi(db, p, oneri_id)
    n = (await db.execute(text(
        "UPDATE recommendations SET status = 'rejected', decided_at = :t, reject_reason = :n, reject_note = :x "
        "WHERE id = :r AND status = 'pending'"), {'r': oneri_id, 't': simdi(), 'n': istek.neden, 'x': istek.not_})).rowcount
    if not n:
        raise HTTPException(409, 'Bu öneri artık reddedilemez (bekleyen değil)')
    await db.commit()
    return await _oneri(db, oneri_id)


@router.post('/oneri/{oneri_id}/geri-al', response_model=Oneri, summary='Kararı geri al: işlem yapılmadıysa öneri yeniden beklemeye döner')
async def geri_al(portfoy_id: uuid.UUID, oneri_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    """Onay, düzenleyerek onay ya da ret; ertesi iş günü kapanışında işlem yapılmadan önce geri alınabilir.
    Daha yeni bir öneri geldiyse ya da öneri güncelliğini yitirdiyse geri alınamaz."""
    p = await _sahip_olunan(db, portfoy_id, k)
    await _kendi_onerisi(db, p, oneri_id)                          # satırı kilitler: zamanlayıcıyla yarışmasın
    n = (await db.execute(text(
        "UPDATE recommendations r SET status = 'pending', decided_at = NULL, reject_reason = NULL, reject_note = NULL, "
        "edited_weights = NULL WHERE r.id = :r AND r.status IN ('applied', 'edited', 'rejected') AND NOT r.is_stale "
        'AND NOT EXISTS (SELECT 1 FROM rebalances b WHERE b.recommendation_id = r.id) '
        'AND NOT EXISTS (SELECT 1 FROM recommendations n WHERE n.portfolio_id = r.portfolio_id AND n.rec_date > r.rec_date)'),
        {'r': oneri_id})).rowcount
    if not n:
        raise HTTPException(409, 'Bu karar artık geri alınamaz: işlem yapıldı ya da yeni öneri geldi.')
    await db.commit()
    return await _oneri(db, oneri_id)


class KarneSatiri(BaseModel):
    adet: int
    ortalama_getiri: float | None      # bu kararlardaki önerilerin, öneri gününden bugüne ortalama getirisi (oran)


class Karne(BaseModel):
    ay: str                            # '2026-12'
    uygulanan: KarneSatiri             # onayladıkların
    duzenlenen: KarneSatiri
    reddedilen: KarneSatiri            # getiri: uygulasaydın ne olurdu
    dinleyince_tl: Decimal | None      # uyguladığın/düzenlediğin önerilerin, önceki dağılımına göre TL farkı
    reddedince_tl: Decimal | None      # reddettiklerini uygulasaydın TL farkı (+ ise kaçırdığın kazanç)


@router.get('/karne', response_model=Karne, summary='Karar karnesi: bu ay öneriyi dinleyince ne oldu (FR-137)')
async def karne(portfoy_id: uuid.UUID, ay: str | None = None, k: Kullanici = Depends(aktif_kullanici),
                db: AsyncSession = Depends(oturum_al)):
    """Ay içinde karar verilen her öneri için: önerilen ve önceki dağılımın, öneri gününden son fiyata getirisi.
    Fark × o günkü portföy değeri = TL etkisi. Nakit payı getirisiz sayılır. Geçmiş sonuçtur, garanti değildir."""
    from app.emir import hesap
    p = await _sahip_olunan(db, portfoy_id, k)
    bugun = simdi().date()
    try:
        bas = date.fromisoformat(f'{ay}-01') if ay else bugun.replace(day=1)
    except ValueError:
        raise HTTPException(422, 'Ay YYYY-AA biçiminde olmalı.') from None
    bit = date(bas.year + bas.month // 12, bas.month % 12 + 1, 1)
    oneriler = (await db.execute(text(
        "SELECT id, rec_date, status, edited_weights FROM recommendations WHERE portfolio_id = :p "
        "AND status IN ('applied','edited','rejected') "
        "AND (decided_at AT TIME ZONE 'Europe/Istanbul')::date >= :b AND (decided_at AT TIME ZONE 'Europe/Istanbul')::date < :e"),
        {'p': p.id, 'b': bas, 'e': bit})).all()
    toplam = {'applied': [], 'edited': [], 'rejected': []}
    tl = {'applied': Decimal(0), 'edited': Decimal(0), 'rejected': Decimal(0)}
    for o in oneriler:
        ag = (await db.execute(text('SELECT asset_id, prev_weight, weight FROM recommendation_weights WHERE recommendation_id = :r'),
                               {'r': o.id})).all()
        if o.status == 'edited' and o.edited_weights:          # düzenlediysen kendi payların
            ew = {int(a): v for a, v in o.edited_weights.items()}
            ag = [SimpleNamespace(asset_id=a.asset_id, prev_weight=a.prev_weight, weight=ew.get(a.asset_id, 0)) for a in ag]
        ids = [a.asset_id for a in ag]
        once, son = await hesap.son_fiyatlar(db, ids, o.rec_date), await hesap.son_fiyatlar(db, ids)
        g_oneri = g_onceki = Decimal(0)
        for a in ag:
            if a.asset_id not in once or a.asset_id not in son:
                continue
            r = son[a.asset_id][1] / once[a.asset_id][1] - 1
            g_oneri += Decimal(a.weight) / 100 * r
            g_onceki += Decimal(a.prev_weight) / 100 * r
        deger = await db.scalar(text('SELECT value_try FROM portfolio_snapshots WHERE portfolio_id = :p AND day <= :g '
                                     'ORDER BY day DESC LIMIT 1'), {'p': p.id, 'g': o.rec_date})
        toplam[o.status].append(float(g_oneri))
        if deger:
            tl[o.status] += (g_oneri - g_onceki) * Decimal(deger)

    def satir(st):
        x = toplam[st]
        return KarneSatiri(adet=len(x), ortalama_getiri=round(sum(x) / len(x), 4) if x else None)

    dinle = (tl['applied'] + tl['edited']) if (toplam['applied'] or toplam['edited']) else None
    return Karne(ay=f'{bas:%Y-%m}', uygulanan=satir('applied'), duzenlenen=satir('edited'), reddedilen=satir('rejected'),
                 dinleyince_tl=round(dinle, 2) if dinle is not None else None,
                 reddedince_tl=round(tl['rejected'], 2) if toplam['rejected'] else None)


@router.get('/model', response_model=ModelBilgisi, summary='Portföyün izlediği model (FR-028)')
async def model_al(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    return _model_bilgisi(modeller.portfoy_modeli(p.model_config))


@router.put('/model', response_model=ModelBilgisi, summary='Modeli değiştir: maks_sharpe (yayında) | sac_tkan (deneysel)')
async def model_sec(portfoy_id: uuid.UUID, istek: ModelIstegi, k: Kullanici = Depends(aktif_kullanici),
                    db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    p.model_config = {**(p.model_config or {}), 'model': istek.model}
    await db.execute(text("UPDATE recommendations SET status = 'expired' WHERE portfolio_id = :p AND status = 'pending'"),
                     {'p': p.id})                         # eski modelin bekleyen önerisi geçersiz
    await db.commit()
    return _model_bilgisi(istek.model)


@router.get('/modeller', response_model=list[ModelBilgisi], summary='Seçilebilecek modeller')
async def model_listesi(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _sahip_olunan(db, portfoy_id, k)
    return [_model_bilgisi(kod) for kod in modeller.MODELLER]
