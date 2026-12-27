"""Canlı doğrulama iletileri ağ bağlantısı açmadan sınanır."""
import smtplib
from unittest.mock import patch

import pytest

from app.core import bildirim
from app.core.ayarlar import Ayarlar


def test_canli_eposta_tls_ile_gider(monkeypatch):
    ayar = Ayarlar(ortam='canli', smtp_host='smtp.example.com', smtp_from='auth@example.com',
                   smtp_user='user', smtp_password='password')
    monkeypatch.setattr(bildirim, 'ayarlar', lambda: ayar)
    once = list(bildirim.GIDEN)
    with patch('app.core.bildirim.smtplib.SMTP') as baglan:
        smtp = baglan.return_value.__enter__.return_value
        bildirim.kod_gonder('email', 'a@example.com', '123456', 'login')
        assert [c[0] for c in smtp.method_calls] == ['starttls', 'login', 'send_message']
        assert smtp.send_message.call_args.args[0]['To'] == 'a@example.com'
        assert '123456' in smtp.send_message.call_args.args[0].get_content()
    assert list(bildirim.GIDEN) == once


def test_smtp_hatasi_guvenli_gonderim_hatasina_donusur(monkeypatch):
    ayar = Ayarlar(ortam='canli', smtp_host='smtp.example.com', smtp_from='auth@example.com')
    monkeypatch.setattr(bildirim, 'ayarlar', lambda: ayar)
    with patch('app.core.bildirim.smtplib.SMTP', side_effect=smtplib.SMTPException):
        with pytest.raises(bildirim.KodGonderilemedi, match='Doğrulama kodu gönderilemedi'):
            bildirim.kod_gonder('email', 'a@example.com', '123456', 'login')


def test_canli_sms_saglayiciya_gider(monkeypatch):
    hesap, anahtar, servis = 'AC' + 32 * 'a', 'SK' + 32 * 'b', 'MG' + 32 * 'c'
    ayar = Ayarlar(ortam='canli', twilio_account_sid=hesap, twilio_api_key_sid=anahtar,
                   twilio_api_key_secret='test-secret', twilio_messaging_service_sid=servis)
    monkeypatch.setattr(bildirim, 'ayarlar', lambda: ayar)
    once = list(bildirim.GIDEN)
    with patch('app.core.bildirim.httpx.post') as post:
        bildirim.kod_gonder('sms', '+905321234567', '123456', 'contact_change')
        assert post.call_args.args == (f'https://api.twilio.com/2010-04-01/Accounts/{hesap}/Messages.json',)
        assert post.call_args.kwargs['auth'] == (anahtar, 'test-secret')
        assert post.call_args.kwargs['data']['To'] == '+905321234567'
        assert post.call_args.kwargs['data']['MessagingServiceSid'] == servis
        assert '123456' in post.call_args.kwargs['data']['Body']
        post.return_value.raise_for_status.assert_called_once()
    assert list(bildirim.GIDEN) == once
