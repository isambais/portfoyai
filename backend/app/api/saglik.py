"""Sağlık kontrolü: Docker, CI ve bulut sunucusu 'servis ayakta mı?' sorusunu buradan sorar.

Sunucu çalışıyor ama veritabanına ulaşamıyorsa 'ayakta' demek yanıltıcı olur:
bu durumda 503 (Service Unavailable) dönülür.
"""
from datetime import datetime, timezone
from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from app.core import veritabani
from app.core.ayarlar import ayarlar

router = APIRouter(tags=['sağlık'])


class SaglikYaniti(BaseModel):
    durum: str                 # ayakta | veritabani_yok
    veritabani: str            # bağlı | bağlantı yok
    surum: str
    ortam: str
    zaman_utc: datetime


@router.get('/health', response_model=SaglikYaniti, summary='Servis ve veritabanı ayakta mı?',
            responses={503: {'model': SaglikYaniti, 'description': 'Veritabanına ulaşılamıyor'}})
async def saglik(response: Response) -> SaglikYaniti:
    a = ayarlar()
    db = await veritabani.veritabani_kontrol()
    if not db:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return SaglikYaniti(durum='ayakta' if db else 'veritabani_yok',
                        veritabani='bağlı' if db else 'bağlantı yok',
                        surum=a.surum, ortam=a.ortam, zaman_utc=datetime.now(timezone.utc))
