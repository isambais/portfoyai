"""Günlük portföy değeri ve performans (FR-040, FR-042, FR-043, FR-045) — gerçek PostgreSQL ile."""
from decimal import Decimal

import pytest

from app.emir import hesap
from conftest import sorgu
from test_emir import BUGUN, G1, G2, G3, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401

pytestmark = pytest.mark.db


def piyasa():
    """XU100 ve altın: bugün, G1, G2, G3 (altın G2'de %10 yükselir)."""
    for g, xu, au in [(BUGUN, 10000, 4000), (G1, 10100, 4000), (G2, 10200, 4400), (G3, 10000, 4400)]:
        fiyat('XU100', g, xu)
        fiyat('XAU_G', g, au)


def test_para_eklemek_getiri_sayilmaz(istemci, ali, portfoy):
    piyasa()
    emir(istemci, ali, portfoy, varlik='XAU_G', yon='al', tutar=50000)
    gerceklestir()                                                    # G1 kapanışı, 4.000
    istemci.post(f'{PF}/{portfoy}/para-ekle', headers=ali, json={'tutar': 10000})
    sorgu(f"UPDATE cash_movements SET created_at = '{G3} 12:00+03' WHERE kind = 'topup'")   # G3'te eklenmiş say

    r = istemci.get(f'{PF}/{portfoy}/performans?donem=tumu', headers=ali)
    assert r.status_code == 200, r.text
    p = r.json()
    assert p['gun_sayisi'] == 4 and p['portfoy'][0] == 100 and p['xu100'][0] == 100
    assert p['xu100'][2] == pytest.approx(102)                        # FR-042: aynı başlangıç (100)

    alis = hesap.alis(Decimal('50000'), Decimal('4000'))
    nakit = 100000 + float(alis.nakit_degisimi)
    v0, v2 = 100000, nakit + float(alis.miktar) * 4400
    assert p['getiri'] == pytest.approx(v2 / v0 - 1, abs=1e-5)       # G3'teki 10.000 TL getiriye katılmadı
    assert p['son_deger'] == pytest.approx(v2 + 10000, abs=0.01)
    assert p['yatirilan'] == 110000
    assert p['kazanc'] == pytest.approx(v2 + 10000 - 110000, abs=0.01)
    assert p['en_buyuk_dusus'] == pytest.approx((nakit + float(alis.miktar) * 4000) / v0 - 1, abs=1e-5)  # maliyet
    assert p['oynaklik'] is None and p['riskteki_deger_95'] is None  # 20 günden az veri
    assert p['yogunlasma']['en_buyuk_varlik'] == 'XAU_G' and p['yogunlasma']['uyari']           # FR-045: > %40
    assert sorgu('SELECT count(*) FROM portfolio_snapshots') == 4


def test_islem_yoksa_duz_cizgi(istemci, ali, portfoy):
    piyasa()
    p = istemci.get(f'{PF}/{portfoy}/performans', headers=ali).json()
    assert p['portfoy'] == [100, 100, 100, 100] and p['getiri'] == 0
    assert p['yogunlasma']['uyari'] is False and p['en_buyuk_dusus'] == 0


def test_baskasinin_performansi_403(istemci, ali, portfoy):
    from test_portfoy import giris_basligi
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(f'{PF}/{portfoy}/performans', headers=ayse).status_code == 403
