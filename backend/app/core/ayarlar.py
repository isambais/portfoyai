"""Uygulama ayarları: değerler ortam değişkenlerinden ya da .env dosyalarından okunur.

Gizli bilgiler (veritabanı şifresi, anahtarlar) koda yazılmaz (NFR-016).
Okuma sırası: proje kökündeki .env (docker compose ile ortak), sonra backend/.env (varsa üstüne yazar).
"""
from functools import lru_cache
from pathlib import Path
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

    # NFR-013: dakikada istek sınırı (IP başına); 0 = kapalı. Testlerde kapalı, yük testinde bilerek kapatılabilir.
    istek_siniri: int = 100
    kimlik_siniri: int = 10

    @property
    def veritabani_url(self) -> str:
        return (f'postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}'
                f'@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}')


@lru_cache
def ayarlar() -> Ayarlar:
    """Ayarlar bir kez okunur, sonra hep aynı nesne döner."""
    return Ayarlar()
