"""Canlıda TLS üzerinden e-posta, geliştirme ve testte yerel doğrulama kodu."""
import logging
import smtplib
import ssl
from collections import deque
from email.message import EmailMessage

from app.core.ayarlar import Ayarlar, ayarlar

GIDEN: deque = deque(maxlen=200)       # yalnız geliştirme/test
log = logging.getLogger(__name__)


class KodGonderilemedi(Exception):
    pass


def _eposta(ayar: Ayarlar, alici: str, kod: str) -> None:
    if not (ayar.smtp_host and ayar.smtp_from) or bool(ayar.smtp_user) != bool(ayar.smtp_password):
        raise KodGonderilemedi('SMTP ayarları eksik')
    mesaj = EmailMessage()
    mesaj['From'] = ayar.smtp_from
    mesaj['To'] = alici
    mesaj['Subject'] = 'PortföyAI doğrulama kodu'
    mesaj.set_content(f'PortföyAI doğrulama kodunuz: {kod}\n\nKod 5 dakika geçerlidir.')
    tls = ssl.create_default_context()
    if ayar.smtp_implicit_tls:
        baglanti = smtplib.SMTP_SSL(ayar.smtp_host, ayar.smtp_port, timeout=5, context=tls)
    else:
        baglanti = smtplib.SMTP(ayar.smtp_host, ayar.smtp_port, timeout=5)
    with baglanti as smtp:
        if not ayar.smtp_implicit_tls:
            smtp.starttls(context=tls)
        if ayar.smtp_user:
            smtp.login(ayar.smtp_user, ayar.smtp_password)
        smtp.send_message(mesaj)


def kod_gonder(kanal: str, alici: str, kod: str, amac: str) -> None:
    ayar = ayarlar()
    if ayar.ortam == 'canli':
        if kanal != 'email':
            raise KodGonderilemedi('SMS sağlayıcısı yapılandırılmamış')
        try:
            _eposta(ayar, alici, kod)
        except (OSError, smtplib.SMTPException, ValueError) as exc:
            log.warning('Doğrulama e-postası gönderilemedi (%s)', type(exc).__name__)
            raise KodGonderilemedi('E-posta gönderilemedi') from None
        return
    GIDEN.append(dict(kanal=kanal, alici=alici, kod=kod, amac=amac))
    print(f'[{kanal} → {alici}] {amac} kodu: {kod}', flush=True)
