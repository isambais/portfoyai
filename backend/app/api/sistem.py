"""Sistem ve veri durumu, canlı model izleme (İP8 · UC-36 · FR-091, FR-092, FR-104 · NFR-004, NFR-007).

Mobilde "Veriler nereden geliyor?" ekranı ve AI sekmesindeki canlı performans kartı buradan beslenir.
"""
import json
from collections import deque
from datetime import datetime, timedelta, timezone

import numpy as np
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.kayit import LOG_KLASORU
from app.core.veritabani import oturum_al
from app.izleme.model import DOSYA as IZLEME_DOSYASI
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/sistem', tags=['sistem'])


def _son_satirlar(yol, n: int) -> list[dict]:
    if not yol.exists():
        return []
    with yol.open(encoding='utf-8') as f:
        son = deque(f, maxlen=n)
    out = []
    for s in son:
        try:
            out.append(json.loads(s))
        except json.JSONDecodeError:
            pass
    return out


def api_ozeti(saat: int = 24) -> dict:
    """logs/api.jsonl'dan son 24 saat: istek sayısı, 5xx oranı, süre p50/p95 (NFR-002, NFR-007)."""
    esik = datetime.now(timezone.utc) - timedelta(hours=saat)
    s = [x for x in _son_satirlar(LOG_KLASORU / 'api.jsonl', 50_000)
         if x.get('mesaj') == 'istek' and datetime.fromisoformat(x['zaman']) >= esik]
    if not s:
        return dict(istek=0, hata_orani=None, p50_ms=None, p95_ms=None)
    sure = np.array([x.get('sure_ms', 0) for x in s])
    return dict(istek=len(s), hata_orani=round(sum(x.get('durum', 0) >= 500 for x in s) / len(s), 4),
                p50_ms=round(float(np.percentile(sure, 50)), 1), p95_ms=round(float(np.percentile(sure, 95)), 1))


@router.get('/durum', summary='Veri kaynakları, zamanlayıcı, API ve model sürümü (UC-36)')
async def durum(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    son_gun = await db.scalar(text("SELECT max(trade_date) FROM prices_daily WHERE is_current AND quality = 'ok'"))
    toplam = await db.scalar(text('SELECT count(*) FROM assets WHERE tradable'))
    gelen = await db.scalar(text(
        "SELECT count(DISTINCT p.asset_id) FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE a.tradable AND p.is_current AND p.quality = 'ok' AND p.trade_date = :g"), {'g': son_gun}) if son_gun else 0
    cekim = {r.source: r for r in (await db.execute(text(
        'SELECT DISTINCT ON (source) source, finished_at, status, rows_loaded FROM fetch_runs '
        'WHERE finished_at IS NOT NULL ORDER BY source, finished_at DESC'))).all()}
    makro_son = await db.scalar(text('SELECT max(released_at) FROM macro_values'))

    def kaynak(ad, kaynak_ad, r, tamlik=None, not_=None):
        return dict(ad=ad, kaynak=kaynak_ad, guncelleme=r.finished_at if r else None,
                    durum=(r.status if r else 'yok'), tamlik=tamlik, not_=not_)

    kaynaklar = [
        kaynak('Fiyatlar', 'Yahoo Finance (yfinance)', cekim.get('yfinance'),
               round(100 * gelen / toplam, 1) if toplam else None,
               f'Son işlem günü {son_gun:%d.%m.%Y}' if son_gun else None),
        kaynak('Makro veriler', 'TCMB EVDS · TÜİK', cekim.get('evds'), None,
               f'Son açıklanan veri {makro_son:%d.%m.%Y}' if makro_son else None),
        dict(ad='Haberler', kaynak='—', guncelleme=None, durum='ertelendi', tamlik=None,
             not_='Haber modülü ek deneye çekildi; öneriler fiyat ve makro veriyle üretiliyor'),
    ]
    zs = _son_satirlar(LOG_KLASORU / 'zamanlayici.jsonl', 30)
    zamanlayici = dict(son=zs[-1] if zs else None,
                       son_7_basarili=sum(x.get('sonuc') == 'basarili' for x in zs[-7:]), son_7=len(zs[-7:]))
    m = (await db.execute(text("SELECT semver, trained_at, data_until, config FROM model_versions WHERE status = 'live' "
                               'ORDER BY trained_at DESC LIMIT 1'))).first()
    from app.api.oneriler import MODEL_AD
    kod = (m.config or {}).get('kod') if m else None
    model = dict(surum=m.semver, ad=MODEL_AD.get(kod, (m.config or {}).get('ad')), egitim=m.trained_at, veri_sonu=m.data_until) if m else None
    return dict(kaynaklar=kaynaklar, zamanlayici=zamanlayici, api=api_ozeti(), model=model)


@router.get('/model-izleme', summary='Canlı model performansı: 2026 başından bugüne, örneklem dışı (İP8)')
async def model_izleme(k: Kullanici = Depends(aktif_kullanici)):
    if not IZLEME_DOSYASI.exists():
        return dict(durum='hesaplanmadi', aciklama='Günlük zincir ilk kez çalışınca hesaplanır.')
    return json.loads(IZLEME_DOSYASI.read_text(encoding='utf-8'))
