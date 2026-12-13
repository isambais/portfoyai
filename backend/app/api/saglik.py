"""Sağlık kontrolü: Docker, CI ve bulut sunucusu 'servis ayakta mı?' sorusunu buradan sorar."""
from datetime import datetime, timezone
from fastapi import APIRouter
from pydantic import BaseModel

from app.core.ayarlar import ayarlar

router = APIRouter(tags=['sağlık'])


class SaglikYaniti(BaseModel):
    durum: str
    surum: str
    ortam: str
    zaman_utc: datetime


@router.get('/health', response_model=SaglikYaniti, summary='Servis ayakta mı?')
def saglik() -> SaglikYaniti:
    a = ayarlar()
    return SaglikYaniti(durum='ayakta', surum=a.surum, ortam=a.ortam,
                        zaman_utc=datetime.now(timezone.utc))
