"""Model önerisi: göster, onayla, reddet; portföyün izlediği model (UC-20 – UC-23 · FR-028, FR-033 – FR-036,
FR-053 – FR-057, FR-130 · NFR-032).

Öneri kendiliğinden uygulanmaz (FR-034): kullanıcı onaylarsa ertesi işlem günü kapanışında gerçekleşir (FR-035).
"""
import uuid
from datetime import date, datetime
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
HAZIR = {'maks_sharpe': True, 'sac_tkan': False}       # SAC-TKAN canlı çıkarımı ikinci aşamada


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


class RetIstegi(BaseModel):
    neden: Literal['risky', 'cost', 'disagree', 'other']
    not_: str | None = Field(None, alias='not', max_length=140)


class ModelIstegi(BaseModel):
    model: Literal['maks_sharpe', 'sac_tkan']


def _model_bilgisi(kod: str) -> ModelBilgisi:
    semver, durum, ad, _, olcu = modeller.MODELLER[kod]
    not_ = olcu.get('durum') if durum == 'live' else 'Deneysel: doğrulamada klasik modelleri geçemedi (NFR-032).'
    return ModelBilgisi(kod=kod, ad=ad, yayinda=durum == 'live', hazir=HAZIR[kod],
                        dogrulama_usd_sharpe=olcu.get('dogrulama_usd_sharpe'), not_=not_)


async def _oneri(db, rid) -> Oneri:
    r = (await db.execute(text(
        'SELECT r.id, r.rec_date, r.status, r.explanation, r.expected_cost_try, r.decided_at, m.config->>\'kod\' AS kod, '
        "r.agent_contrib->'aciklama' AS ayrinti, r.agent_contrib->'varsayilan_profil' AS varsayilan_profil, "
        "r.agent_contrib->'kucuk_degisiklik' AS kucuk_degisiklik, "
        "m.config->>'ad' AS model_adi, m.metrics->>'dogrulama_usd_sharpe' AS model_sharpe, "
        '(SELECT executed_on FROM rebalances b WHERE b.recommendation_id = r.id LIMIT 1) AS gun '
        'FROM recommendations r JOIN model_versions m ON m.id = r.model_version_id WHERE r.id = :r'), {'r': rid})).first()
    w = (await db.execute(text(
        'SELECT a.symbol, a.name, w.prev_weight, w.weight FROM recommendation_weights w JOIN assets a ON a.id = w.asset_id '
        'WHERE w.recommendation_id = :r ORDER BY w.weight DESC, a.symbol'), {'r': rid})).all()
    ag = [OneriAgirligi(varlik=s, ad=n, onceki=float(p), oneri=float(x)) for s, n, p, x in w]
    model = _model_bilgisi(r.kod or 'maks_sharpe')
    if r.model_adi:
        model.ad = r.model_adi
        model.dogrulama_usd_sharpe = float(r.model_sharpe) if r.model_sharpe is not None else None
    return Oneri(id=r.id, tarih=r.rec_date, durum=DURUM[r.status], model=model,
                 aciklama=r.explanation, tahmini_maliyet=r.expected_cost_try, agirliklar=ag,
                 nakit_onceki=round(max(0.0, 100 - sum(x.onceki for x in ag)), 2),
                 nakit_oneri=round(max(0.0, 100 - sum(x.oneri for x in ag)), 2), karar=r.decided_at, gerceklesme_gunu=r.gun,
                 ayrinti=r.ayrinti, varsayilan_profil=r.varsayilan_profil is True,
                 kucuk_degisiklik=r.kucuk_degisiklik is True)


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
    return await _oneri(db, rid) if rid else None


@router.get('/oneriler', response_model=list[Oneri], summary='Öneri geçmişi, yeniden eskiye')
async def gecmis(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    ids = (await db.execute(text('SELECT id FROM recommendations WHERE portfolio_id = :p ORDER BY rec_date DESC, '
                                 'created_at DESC LIMIT 60'), {'p': p.id})).scalars().all()
    return [await _oneri(db, i) for i in ids]


@router.post('/oneri/{oneri_id}/uygula', response_model=Oneri, summary='Öneriyi onayla (FR-034) — t+1 kapanışta')
async def uygula(portfoy_id: uuid.UUID, oneri_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                 db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    await _kendi_onerisi(db, p, oneri_id)
    n = (await db.execute(text("UPDATE recommendations SET status = 'applied', decided_at = :t "
                               "WHERE id = :r AND status = 'pending'"), {'r': oneri_id, 't': simdi()})).rowcount
    if not n:
        raise HTTPException(409, 'Bu öneri artık onaylanamaz (bekleyen değil)')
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
