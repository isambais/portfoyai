"""Uygulama ayarları: değerler ortam değişkenlerinden ya da backend/.env dosyasından okunur.

Gizli bilgiler (veritabanı şifresi, JWT anahtarı) koda yazılmaz (NFR-016).
"""
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Ayarlar(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_file_encoding='utf-8', extra='ignore')

    uygulama_adi: str = 'PortföyAI API'
    surum: str = '0.1.0'
    ortam: str = 'gelistirme'          # gelistirme | test | canli


@lru_cache
def ayarlar() -> Ayarlar:
    """Ayarlar bir kez okunur, sonra hep aynı nesne döner."""
    return Ayarlar()
