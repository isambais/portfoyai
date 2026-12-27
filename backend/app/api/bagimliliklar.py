"""Ortak bağımlılıklar: 'Bu isteği kim yapıyor?' (NFR-012)."""
import uuid

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.guvenlik import erisim_token_coz
from app.core.veritabani import oturum_al
from app.modeller import Kullanici

_bearer = HTTPBearer(auto_error=False, description='Giriş sonrası alınan erişim token\'ı')


def _yetkisiz(mesaj: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, mesaj, headers={'WWW-Authenticate': 'Bearer'})


async def aktif_kullanici(kimlik: HTTPAuthorizationCredentials | None = Depends(_bearer),
                          db: AsyncSession = Depends(oturum_al)) -> Kullanici:
    if kimlik is None:
        raise _yetkisiz('Giriş yapmanız gerekiyor')
    try:
        veri = erisim_token_coz(kimlik.credentials)
    except jwt.ExpiredSignatureError:
        raise _yetkisiz('Oturum süresi doldu, tekrar giriş yapın') from None          # FR-010
    except jwt.InvalidTokenError:
        raise _yetkisiz('Geçersiz token') from None
    k = await db.get(Kullanici, uuid.UUID(veri['sub']))
    if k is None or k.status != 'active':
        raise _yetkisiz('Hesap bulunamadı')
    return k


def mevcut_oturum(kimlik: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> uuid.UUID | None:
    """İsteği yapan cihazın oturumu (erişim token'ındaki sid); eski token'larda yoktur."""
    if kimlik is None:
        return None
    try:
        sid = erisim_token_coz(kimlik.credentials).get('sid')
        return uuid.UUID(sid) if sid else None
    except (jwt.InvalidTokenError, ValueError):
        return None
