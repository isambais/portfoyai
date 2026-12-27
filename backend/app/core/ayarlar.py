"""Uygulama ayarları: değerler ortam değişkenlerinden ya da .env dosyalarından okunur.

Gizli bilgiler (veritabanı şifresi, anahtarlar) koda yazılmaz (NFR-016).
Okuma sırası: proje kökündeki .env (docker compose ile ortak), sonra backend/.env (varsa üstüne yazar).
"""
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote, urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).resolve().parents[2]          # .../portfoyai/backend


class Ayarlar(BaseSettings):
    model_config = SettingsConfigDict(env_file=(BACKEND.parent / '.env', BACKEND / '.env'),
                                      env_file_encoding='utf-8', extra='ignore')

    uygulama_adi: str = 'PortföyAI API'
    surum: str = '0.4.0'
    ortam: str = 'gelistirme'          # gelistirme | test | canli

    # PostgreSQL (docker-compose.yml ile aynı değişken adları)
    postgres_user: str = 'portfoyai'
    postgres_password: str = ''
    postgres_db: str = 'portfoyai'
    postgres_host: str = 'localhost'
    postgres_port: int = 5432
    # Bulut veritabanı (Neon vb.) şifreli bağlantı ister: POSTGRES_SSL=true. Yerel Docker'da kapalı.
    postgres_ssl: bool = False
    # Bulutta tek satır bağlantı adresi (DATABASE_URL=postgresql://kullanici:sifre@sunucu/veritabani?sslmode=require).
    # Verilirse yukarıdaki POSTGRES_* değerleri buradan doldurulur; yerelde boş kalır.
    database_url: str = ''

    # Anahtarlar: her biri base64 kodlu 32 bayt. Üretmek için:
    #   python -c "import secrets,base64;print(base64.b64encode(secrets.token_bytes(32)).decode())"
    veri_anahtari: str = ''            # AES-256-GCM: e-posta ve telefon şifreleme (NFR-017)
    hmac_anahtari: str = ''            # HMAC-SHA256: e-posta/telefon arama özeti, kod özeti
    jwt_anahtari: str = ''             # JWT imzası (HS256)

    smtp_host: str = ''
    smtp_port: int = 587
    smtp_from: str = ''
    smtp_user: str = ''
    smtp_password: str = ''
    smtp_implicit_tls: bool = False
    twilio_account_sid: str = ''
    twilio_api_key_sid: str = ''
    twilio_api_key_secret: str = ''
    twilio_messaging_service_sid: str = ''
    oneri_bildirim_esigi: float = Field(default=0.10, ge=0.0, le=2.0)

    # NFR-013: dakikada istek sınırı (IP başına); 0 = kapalı. Testlerde kapalı, yük testinde bilerek kapatılabilir.
    istek_siniri: int = 100
    kimlik_siniri: int = 10

    @model_validator(mode='after')
    def _adresten_doldur(self):
        adres = self.database_url.strip().strip('"').strip("'").strip()
        if '=' in adres.split('://', 1)[0]:            # yanlışlıkla "NEON_DATABASE_URL=postgresql://..." yapıştırıldıysa
            adres = adres.split('=', 1)[1].strip().strip('"').strip("'")
        if adres.count('://') > 1:                       # adres iki kez/iç içe yapıştırıldıysa son tam adresi al
            adres = adres[adres.rindex('postgres'):] if 'postgres' in adres else adres
        if adres.startswith('postgres://'):
            adres = 'postgresql://' + adres[len('postgres://'):]
        if adres:
            u = urlsplit(adres)
            self.postgres_user = unquote(u.username or self.postgres_user)
            self.postgres_password = unquote(u.password or '')
            self.postgres_host = u.hostname or self.postgres_host
            # Neon'un havuzlu adresi (…-pooler.…) asyncpg'nin hazır sorgularıyla sorun çıkarır: doğrudan adrese çevir
            if self.postgres_host.endswith('.neon.tech'):
                self.postgres_host = self.postgres_host.replace('-pooler.', '.', 1)
            self.postgres_port = u.port or 5432
            self.postgres_db = u.path.lstrip('/') or self.postgres_db
            if 'sslmode=require' in (u.query or '') or 'sslmode=verify' in (u.query or ''):
                self.postgres_ssl = True
        return self

    @property
    def baglanti_ek(self) -> dict:
        """asyncpg'ye giden ek bağlantı ayarları: bulutta SSL ve uyanma payı (Neon boştayken uyur, ilk bağlantı ~1-2 sn)."""
        return {'ssl': 'require', 'timeout': 10} if self.postgres_ssl else {'timeout': 3}

    @property
    def veritabani_url(self) -> str:
        return (f'postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}'
                f'@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}')


@lru_cache
def ayarlar() -> Ayarlar:
    """Ayarlar bir kez okunur, sonra hep aynı nesne döner."""
    return Ayarlar()
