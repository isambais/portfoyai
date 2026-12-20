"""PortföyAI API — uygulamanın başladığı yer.

Çalıştırma (backend/ klasöründe):  uvicorn app.main:app --reload
Swagger:                           http://localhost:8000/docs
"""
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api import bildirimler, emirler, kimlik, oneriler, performans, piyasa, portfoyler, saglik, sistem, varliklar
from app.core.ayarlar import ayarlar
from app.core.kayit import ISTEK_KIMLIGI, kur
from app.core.veritabani import motor

log = logging.getLogger('api')


@asynccontextmanager
async def yasam_dongusu(app: FastAPI):
    yield                                  # uygulama burada çalışır
    await motor.dispose()                  # kapanırken bağlantı havuzunu temizle


def uygulama_olustur() -> FastAPI:
    a = ayarlar()
    app = FastAPI(
        title=a.uygulama_adi,
        version=a.surum,
        description='Türkiye piyasaları için pekiştirmeli öğrenme tabanlı portföy önerileri. '
                    'Gerçek para kullanılmaz; yatırım tavsiyesi değildir.',
        lifespan=yasam_dongusu,
    )
    kur('api', dosya=a.ortam != 'test')

    @app.middleware('http')
    async def istek_kaydi(istek: Request, sonraki):
        """NFR-007: her istek tek satır (kimlik, yol, durum, süre); beklenmeyen hata yığınıyla loglanır, 500 döner."""
        kimlik = istek.headers.get('x-request-id', '')[:64] or uuid.uuid4().hex[:16]
        ISTEK_KIMLIGI.set(kimlik)
        t0 = time.perf_counter()
        try:
            yanit = await sonraki(istek)
        except Exception:
            log.exception('beklenmeyen hata', extra=dict(yontem=istek.method, yol=istek.url.path, durum=500))
            yanit = JSONResponse({'detail': 'Sunucuda bir sorun oluştu', 'istek': kimlik}, status_code=500)
        sure = round((time.perf_counter() - t0) * 1000, 1)
        if istek.url.path != '/health':
            log.info('istek', extra=dict(yontem=istek.method, yol=istek.url.path, durum=yanit.status_code, sure_ms=sure))
        yanit.headers['X-Request-ID'] = kimlik
        return yanit

    app.include_router(saglik.router)
    app.include_router(kimlik.router)
    app.include_router(varliklar.router)
    app.include_router(portfoyler.router)
    app.include_router(emirler.router)
    app.include_router(performans.router)
    app.include_router(oneriler.router)
    app.include_router(bildirimler.router)
    app.include_router(piyasa.router)
    app.include_router(sistem.router)
    return app


app = uygulama_olustur()
