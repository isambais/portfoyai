"""Zamanlayıcı (İP8): koşu saati, kaçırılan koşu, log maskeleme, istek kimliği."""
from datetime import datetime

from app.core.kayit import maskele
from app.emir.hesap import ISTANBUL
from app.zamanlayici import kacirildi_mi, sonraki_an

T = lambda h, m=0, g=20: datetime(2026, 12, g, h, m, tzinfo=ISTANBUL)


def test_sonraki_an():
    assert sonraki_an(T(10)) == T(19, 15)
    assert sonraki_an(T(19, 15)) == T(19, 15, 21)          # tam saatinde: ertesi gün
    assert sonraki_an(T(23)) == T(19, 15, 21)


def test_kacirilan_kosu():
    assert kacirildi_mi(T(21), None)                       # hiç koşu yok, saat geçti
    assert kacirildi_mi(T(21), T(19, 15, 19))              # son başarılı dün
    assert not kacirildi_mi(T(21), T(19, 20))              # bugün saatinden sonra koştu
    assert not kacirildi_mi(T(10), T(19, 15, 19))          # bugünün saati daha gelmedi


def test_log_maskeleme():                                   # NFR-018
    m = maskele('kayıt: isambais23@gmail.com, tel 0532 123 45 67')
    assert 'isambais23' not in m and 'is***@gmail.com' in m
    assert '123 45' not in m and '532 *** ** 67' in m



def test_son_basarili_log_satirlarini_atlar(tmp_path, monkeypatch):
    """Logger aynı dosyaya 'sonuc' alanlı ama 'baslangic'sız satır yazar; zamanlayıcı çökmemeli."""
    import json

    from app import zamanlayici as z
    dosya = tmp_path / 'zamanlayici.jsonl'
    dosya.write_text('\n'.join([
        json.dumps({'baslangic': '2026-12-20T19:15:00+03:00', 'sonuc': 'basarili', 'sure_sn': 80}),
        json.dumps({'zaman': '2026-12-20T16:16:23+00:00', 'mesaj': 'günlük zincir bitti: basarili', 'sonuc': 'basarili'}),
        'bozuk satır',
        json.dumps({'baslangic': 'tarih-değil', 'sonuc': 'basarili'}),
    ]), encoding='utf-8')
    monkeypatch.setattr(z, 'KAYIT', dosya)
    assert z.son_basarili().isoformat() == '2026-12-20T19:15:00+03:00'
