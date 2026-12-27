"""Canlıda TLS üzerinden e-posta/SMS, geliştirme ve testte yerel doğrulama kodu."""
import logging
import re
import smtplib
import ssl
from collections import deque
from email.message import EmailMessage

import httpx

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


def _eposta_metin(ayar: Ayarlar, alici: str, konu: str, metin: str) -> None:
    if not (ayar.smtp_host and ayar.smtp_from) or bool(ayar.smtp_user) != bool(ayar.smtp_password):
        raise KodGonderilemedi('SMTP ayarları eksik')
    mesaj = EmailMessage()
    mesaj['From'] = ayar.smtp_from
    mesaj['To'] = alici
    mesaj['Subject'] = konu
    mesaj.set_content(metin)
    tls = ssl.create_default_context()
    if ayar.smtp_implicit_tls:
        baglanti = smtplib.SMTP_SSL(ayar.smtp_host, ayar.smtp_port, timeout=10, context=tls)
    else:
        baglanti = smtplib.SMTP(ayar.smtp_host, ayar.smtp_port, timeout=10)
    with baglanti as smtp:
        if not ayar.smtp_implicit_tls:
            smtp.starttls(context=tls)
        if ayar.smtp_user:
            smtp.login(ayar.smtp_user, ayar.smtp_password)
        smtp.send_message(mesaj)


def eposta_gonder(alici: str, konu: str, metin: str) -> bool:
    """Bilgi e-postası (haftalık özet). Canlıda SMTP ile; geliştirme/testte GIDEN'e yazılır.
    SMTP yoksa ya da hata olursa False döner (çağıran bunu 'gönderilmedi' sayar)."""
    ayar = ayarlar()
    if ayar.ortam != 'canli':
        GIDEN.append(dict(kanal='email', alici=alici, konu=konu, metin=metin, amac='haftalik'))
        print(f'[email → {alici}] {konu}', flush=True)
        return True
    try:
        _eposta_metin(ayar, alici, konu, metin)
        return True
    except (OSError, smtplib.SMTPException, ValueError, KodGonderilemedi) as exc:
        log.warning('E-posta gönderilemedi (%s)', type(exc).__name__)
        return False


def _sms(ayar: Ayarlar, alici: str, kod: str) -> None:
    if (not re.fullmatch(r'AC[a-fA-F0-9]{32}', ayar.twilio_account_sid)
            or not re.fullmatch(r'SK[a-fA-F0-9]{32}', ayar.twilio_api_key_sid)
            or not re.fullmatch(r'MG[a-fA-F0-9]{32}', ayar.twilio_messaging_service_sid)
            or not ayar.twilio_api_key_secret):
        raise KodGonderilemedi('SMS sağlayıcısı yapılandırılmamış')
    url = f'https://api.twilio.com/2010-04-01/Accounts/{ayar.twilio_account_sid}/Messages.json'
    cevap = httpx.post(url, data={'To': alici, 'MessagingServiceSid': ayar.twilio_messaging_service_sid,
                                'Body': f'PortföyAI doğrulama kodunuz: {kod}. Kod 5 dakika geçerlidir.'},
                      auth=(ayar.twilio_api_key_sid, ayar.twilio_api_key_secret), timeout=5)
    cevap.raise_for_status()


def kod_gonder(kanal: str, alici: str, kod: str, amac: str) -> None:
    ayar = ayarlar()
    if ayar.ortam == 'canli':
        try:
            if kanal == 'email':
                _eposta(ayar, alici, kod)
            elif kanal == 'sms':
                _sms(ayar, alici, kod)
            else:
                raise KodGonderilemedi('Geçersiz doğrulama kanalı')
        except (OSError, smtplib.SMTPException, ValueError, httpx.HTTPError) as exc:
            log.warning('Doğrulama kodu gönderilemedi (%s)', type(exc).__name__)
            raise KodGonderilemedi('Doğrulama kodu gönderilemedi') from None
        return
    GIDEN.append(dict(kanal=kanal, alici=alici, kod=kod, amac=amac))
    print(f'[{kanal} → {alici}] {amac} kodu: {kod}', flush=True)
