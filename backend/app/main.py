"""PortföyAI API — uygulamanın başladığı yer.

Çalıştırma (backend/ klasöründe):  uvicorn app.main:app --reload
Swagger:                           http://localhost:8000/docs
"""
from fastapi import FastAPI

from app.api import saglik
from app.core.ayarlar import ayarlar


def uygulama_olustur() -> FastAPI:
    a = ayarlar()
    app = FastAPI(
        title=a.uygulama_adi,
        version=a.surum,
        description='Türkiye piyasaları için pekiştirmeli öğrenme tabanlı portföy önerileri. '
                    'Gerçek para kullanılmaz; yatırım tavsiyesi değildir.',
    )
    app.include_router(saglik.router)
    return app


app = uygulama_olustur()
