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
        with pytest.raises(bildirim.KodGonderilemedi, match='E-posta gönderilemedi'):
            bildirim.kod_gonder('email', 'a@example.com', '123456', 'login')
