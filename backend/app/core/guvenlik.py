"""Kimlik güvenliği: şifre özeti, alan şifreleme, arama özeti, doğrulama kodu ve JWT.

| Ne                  | Nasıl                 | İster            |
|---------------------|-----------------------|------------------|
| Şifre               | bcrypt (tek yönlü)    | NFR-009          |
| E-posta, telefon    | AES-256-GCM (çözülür) | NFR-017          |
| Arama / tekillik    | HMAC-SHA256 özeti     | FR-001           |
| Doğrulama kodu      | 6 hane, HMAC özeti    | FR-003, FR-008   |
| Erişim token'ı      | JWT HS256, 15 dk      | FR-010, NFR-011  |
| Yenileme token'ı    | rastgele, 7 gün, özet | NFR-011          |
"""
import base64
import hashlib
import hmac
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.ayarlar import ayarlar

ERISIM_SURESI = timedelta(minutes=15)          # NFR-011
YENILEME_SURESI = timedelta(days=7)            # NFR-011
KOD_SURESI = timedelta(minutes=5)              # FR-008
TEKRAR_BEKLEME = timedelta(seconds=60)         # FR-008
KOD_DENEME_SINIRI = 5
KILIT_ESIGI, KILIT_SURESI = 5, timedelta(minutes=15)   # FR-009


def simdi() -> datetime:
    return datetime.now(timezone.utc)


def _anahtar(ad: str) -> bytes:
    deger = getattr(ayarlar(), ad)
    if not deger:
        raise RuntimeError(f'{ad.upper()} tanımlı değil — .env dosyasına ekleyin (bkz. .env.example)')
    k = base64.b64decode(deger)
    if len(k) != 32:
        raise RuntimeError(f'{ad.upper()} 32 bayt olmalı (base64 kodlu)')
    return k


# ── Şifre (FR-002, NFR-009) ───────────────────────────────────────────────────
def sifre_eksikleri(sifre: str) -> list[str]:
    """FR-002: kurala uymayan her madde ayrı ayrı döner (kullanıcıya gösterilir)."""
    eksik = []
    if len(sifre) < 8:
        eksik.append('en az 8 karakter')
    if not re.search(r'[A-Za-zÇĞİÖŞÜçğıöşü]', sifre):
        eksik.append('en az bir harf')
    if not re.search(r'\d', sifre):
        eksik.append('en az bir rakam')
    if len(sifre.encode()) > 72:
        eksik.append('en fazla 72 bayt (bcrypt sınırı)')
    return eksik


def sifre_hashle(sifre: str) -> str:
    return bcrypt.hashpw(sifre.encode(), bcrypt.gensalt()).decode()


def sifre_dogru(sifre: str, ozet_: str) -> bool:
    return bcrypt.checkpw(sifre.encode(), ozet_.encode())


# Kullanıcı yoksa da bcrypt çalıştırılır: cevap süresinden "bu e-posta kayıtlı mı?" anlaşılmasın
SAHTE_OZET = bcrypt.hashpw(b'kullanici-yok', bcrypt.gensalt()).decode()


# ── Alan şifreleme (NFR-017) ──────────────────────────────────────────────────
def sifrele(metin: str) -> bytes:
    """AES-256-GCM. Her seferinde yeni 12 baytlık nonce: aynı e-posta iki kez farklı şifrelenir."""
    nonce = secrets.token_bytes(12)
    return nonce + AESGCM(_anahtar('veri_anahtari')).encrypt(nonce, metin.encode(), None)


def coz(veri: bytes) -> str:
    return AESGCM(_anahtar('veri_anahtari')).decrypt(veri[:12], veri[12:], None).decode()


# ── Normalizasyon ve arama özeti (FR-001) ─────────────────────────────────────
def eposta_normal(eposta: str) -> str:
    return eposta.strip().lower()


def telefon_normal(telefon: str) -> str:
    """'0532 123 45 67', '+90 532 1234567', '5321234567' → '+905321234567'."""
    rakam = re.sub(r'\D', '', telefon)
    if len(rakam) == 12 and rakam.startswith('90'):
        rakam = rakam[2:]
    elif len(rakam) == 11 and rakam.startswith('0'):
        rakam = rakam[1:]
    if not re.fullmatch(r'5\d{9}', rakam):
        raise ValueError('Geçerli bir cep telefonu numarası girin (5xx xxx xx xx)')
    return '+90' + rakam


def ozet(deger: str) -> bytes:
    """HMAC-SHA256: aynı girdi → aynı özet (arama için), ama anahtar olmadan geri çevrilemez."""
    return hmac.new(_anahtar('hmac_anahtari'), deger.encode(), hashlib.sha256).digest()


def telefon_maskele(telefon: str) -> str:
    return f'{telefon[:4]}** *** ** {telefon[-2:]}'


# ── Doğrulama kodu (FR-003, FR-007, FR-008) ───────────────────────────────────
def kod_uret() -> str:
    return f'{secrets.randbelow(10 ** 6):06d}'


def kod_ozeti(kod: str, kullanici_id: uuid.UUID, amac: str) -> str:
    """Kod açık saklanmaz. Kullanıcı ve amaç da özete girer: başka amaçla üretilen kod işe yaramaz."""
    return hmac.new(_anahtar('hmac_anahtari'), f'{kullanici_id}:{amac}:{kod}'.encode(),
                    hashlib.sha256).hexdigest()


# ── Token'lar (FR-010, NFR-011) ───────────────────────────────────────────────
def erisim_token_uret(kullanici_id: uuid.UUID, rol: str, sure: timedelta = ERISIM_SURESI, oturum: uuid.UUID | None = None) -> str:
    t = simdi()
    veri = {'sub': str(kullanici_id), 'rol': rol, 'tur': 'erisim', 'iat': t, 'exp': t + sure}
    if oturum:
        veri['sid'] = str(oturum)                                 # hangi oturumdan: "Bu cihaz" ayrımı için
    return jwt.encode(veri,
                      _anahtar('jwt_anahtari'), algorithm='HS256')


SIFIRLAMA_SURESI = timedelta(minutes=10)


def _sifre_izi(password_hash: str) -> str:
    """Şifre özetinin kısa izi: şifre değişince eski sıfırlama token'ı kendiliğinden geçersizleşir (tek kullanım)."""
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]


def sifirlama_token_uret(kullanici_id: uuid.UUID, password_hash: str) -> str:
    """FR-011: kod doğrulanınca verilen, yalnız yeni şifre belirlemeye yarayan 10 dk'lık token."""
    t = simdi()
    return jwt.encode({'sub': str(kullanici_id), 'tur': 'sifirlama', 'iz': _sifre_izi(password_hash),
                       'iat': t, 'exp': t + SIFIRLAMA_SURESI}, _anahtar('jwt_anahtari'), algorithm='HS256')


def sifirlama_token_coz(token: str) -> tuple[uuid.UUID, str | None]:
    """(kullanıcı kimliği, şifre izi). Süresi dolmuş ya da bozuksa jwt.InvalidTokenError. İz, çağıran tarafından
    güncel şifre izi ile karşılaştırılır: uyuşmuyorsa token zaten kullanılmıştır."""
    veri = jwt.decode(token, _anahtar('jwt_anahtari'), algorithms=['HS256'], options={'require': ['exp', 'sub']})
    if veri.get('tur') != 'sifirlama':
        raise jwt.InvalidTokenError('sıfırlama token\'ı değil')
    return uuid.UUID(veri['sub']), veri.get('iz')


def sifre_izi(password_hash: str) -> str:
    return _sifre_izi(password_hash)


def erisim_token_coz(token: str) -> dict:
    """Süresi dolmuşsa jwt.ExpiredSignatureError, bozuksa jwt.InvalidTokenError fırlatır."""
    veri = jwt.decode(token, _anahtar('jwt_anahtari'), algorithms=['HS256'],
                      options={'require': ['exp', 'sub']})
    if veri.get('tur') != 'erisim':
        raise jwt.InvalidTokenError('erişim token\'ı değil')
    return veri


def yenileme_token_uret() -> tuple[str, str]:
    """(kullanıcıya verilen token, veritabanına yazılan SHA-256 özeti)."""
    token = secrets.token_urlsafe(32)
    return token, yenileme_ozeti(token)


def yenileme_ozeti(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
