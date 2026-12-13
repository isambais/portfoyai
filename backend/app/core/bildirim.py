"""Doğrulama kodu gönderimi.

E-posta/SMS sağlayıcısı henüz seçilmedi (teknoloji yığını: açık karar). O zamana kadar
geliştirme ve test ortamında kod sunucu konsoluna yazılır; testler GIDEN listesinden okur.
Canlı ortamda sağlayıcı bağlanmadan kod gönderilmez.
"""
from collections import deque

from app.core.ayarlar import ayarlar

GIDEN: deque = deque(maxlen=200)       # yalnız geliştirme/test


def kod_gonder(kanal: str, alici: str, kod: str, amac: str) -> None:
    if ayarlar().ortam == 'canli':
        raise NotImplementedError('Canlı ortamda e-posta/SMS sağlayıcısı bağlanmalı')
    GIDEN.append(dict(kanal=kanal, alici=alici, kod=kod, amac=amac))
    print(f'[{kanal} → {alici}] {amac} kodu: {kod}', flush=True)
