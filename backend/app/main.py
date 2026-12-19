"""PortföyAI API — uygulamanın başladığı yer.

Çalıştırma (backend/ klasöründe):  uvicorn app.main:app --reload
Swagger:                           http://localhost:8000/docs
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI

from app.api import emirler, kimlik, oneriler, performans, portfoyler, saglik, varliklar
from app.core.ayarlar import ayarlar
from app.core.veritabani import motor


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
    app.include_router(saglik.router)
    app.include_router(kimlik.router)
    app.include_router(varliklar.router)
    app.include_router(portfoyler.router)
    app.include_router(emirler.router)
    app.include_router(performans.router)
    app.include_router(oneriler.router)
    return app


app = uygulama_olustur()
