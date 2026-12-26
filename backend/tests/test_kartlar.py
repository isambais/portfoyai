"""Sanal kartlar (v1.4) ve aylık raporlar — gerçek PostgreSQL ile (docker compose up -d gerekir)."""
import pytest

from conftest import sorgu
from test_portfoy import ORNEK, PF, ali, ayse, istemci  # noqa: F401  (fixture'lar)

pytestmark = pytest.mark.db


def _portfoy(c, h):
    return c.post(PF, json=ORNEK, headers=h).json()['id']


def test_kart_olustur_yukle_listele(istemci, ali):  # noqa: F811
    pid = _portfoy(istemci, ali)
    r = istemci.post(f'{PF}/{pid}/kartlar', json={'ad': ' Harçlık ', 'renk': 'green'}, headers=ali)
    assert r.status_code == 201
    k = r.json()[0]
    assert k['ad'] == 'Harçlık' and k['renk'] == 'green' and len(k['son4']) == 4 and k['son4'].isdigit()
    assert k['tasarim'] == 'klasik' and k['ag'] == 'troy' and k['aktif'] is True and k['aylik_limit'] is None
    assert float(k['yuklenen']) == 0 and k['yukleme_sayisi'] == 0

    d = istemci.post(f"{PF}/{pid}/kartlar/{k['id']}/yukle", json={'tutar': 2500}, headers=ali).json()
    assert float(d['nakit']) == 102500                                       # bakiyeye eklendi
    k = istemci.get(f'{PF}/{pid}/kartlar', headers=ali).json()[0]
    assert float(k['yuklenen']) == 2500 and k['yukleme_sayisi'] == 1
    h = istemci.get(f'{PF}/{pid}/nakit-hareketleri', headers=ali).json()
    assert h[0]['kart'] == 'Harçlık' and h[0]['tur'] == 'ekleme' and h[-1]['kart'] is None


def test_kart_degistir_sil_para_kalir(istemci, ali):  # noqa: F811
    pid = _portfoy(istemci, ali)
    kid = istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'Birikim'}, headers=ali).json()[0]['id']
    istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 1000}, headers=ali)
    r = istemci.patch(f'{PF}/{pid}/kartlar/{kid}', json={'ad': 'Tatil', 'renk': 'sky'}, headers=ali).json()[0]
    assert r['ad'] == 'Tatil' and r['renk'] == 'sky'
    assert istemci.delete(f'{PF}/{pid}/kartlar/{kid}', headers=ali).json() == []
    assert sorgu("SELECT count(*) FROM cash_movements WHERE kind = 'topup' AND card_id IS NULL") == 1
    assert float(istemci.get(f'{PF}/{pid}', headers=ali).json()['nakit']) == 101000


def test_kart_kurallari(istemci, ali, ayse):  # noqa: F811
    pid = _portfoy(istemci, ali)
    for i in range(5):
        assert istemci.post(f'{PF}/{pid}/kartlar', json={'ad': f'K{i}'}, headers=ali).status_code == 201
    assert istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'Fazla'}, headers=ali).status_code == 422
    kartlar = istemci.get(f'{PF}/{pid}/kartlar', headers=ali).json()
    assert len({k['son4'] for k in kartlar}) == 5                             # aynı 4 hane yok
    kid = kartlar[0]['id']
    assert istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'X', 'renk': 'mor'}, headers=ali).status_code == 422
    assert istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'X', 'tasarim': 'yok'}, headers=ali).status_code == 422
    assert istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'X', 'ag': 'amex'}, headers=ali).status_code == 422
    r = istemci.patch(f"{PF}/{pid}/kartlar/{kid}", json={'tasarim': 'sanal'}, headers=ali)
    assert r.status_code == 200 and r.json()[0]['tasarim'] == 'sanal'
    assert istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 0}, headers=ali).status_code == 422
    # başkasının portföyü / kartı görünmez
    assert istemci.get(f'{PF}/{pid}/kartlar', headers=ayse).status_code == 403
    assert istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 10}, headers=ayse).status_code == 403


def test_raporlar_ve_csv(istemci, ali):  # noqa: F811
    pid = _portfoy(istemci, ali)
    assert istemci.get(f'{PF}/{pid}/raporlar', headers=ali).status_code == 200
    istemci.post(f'{PF}/{pid}/para-ekle', json={'tutar': 5000}, headers=ali)
    d = istemci.get(f'{PF}/{pid}/disa-aktar/islemler?donem=tumu', headers=ali).json()
    assert d['ad'].endswith('.csv') and d['satir'] == 2 and d['icerik'].startswith('\ufeffTarih;')
    assert 'Para ekleme' in d['icerik'] and 'Başlangıç parası' in d['icerik']


def test_kart_detay_kapali_ve_limit(istemci, ali):  # noqa: F811
    pid = _portfoy(istemci, ali)
    kid = istemci.post(f'{PF}/{pid}/kartlar', json={'ad': 'Tatil', 'renk': 'teal', 'tasarim': 'dalga', 'ag': 'visa'},
                       headers=ali).json()[0]['id']
    istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 300}, headers=ali)
    d = istemci.get(f'{PF}/{pid}/kartlar/{kid}', headers=ali).json()
    assert d['tasarim'] == 'dalga' and d['ag'] == 'visa' and float(d['bu_ay_yuklenen']) == 300 and [float(h['tutar']) for h in d['hareketler']] == [300]
    # kullanıma kapalı → yükleme reddedilir
    istemci.patch(f'{PF}/{pid}/kartlar/{kid}', json={'aktif': False}, headers=ali)
    r = istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 10}, headers=ali)
    assert r.status_code == 422 and 'kapalı' in r.json()['detail']
    # aylık limit: 300 yüklendi, limit 500 → 200 geçer, 1 daha geçmez
    istemci.patch(f'{PF}/{pid}/kartlar/{kid}', json={'aktif': True, 'aylik_limit': 500}, headers=ali)
    assert istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 200}, headers=ali).status_code == 200
    r = istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 1}, headers=ali)
    assert r.status_code == 422 and 'limit' in r.json()['detail']
    k = istemci.patch(f'{PF}/{pid}/kartlar/{kid}', json={'limiti_kaldir': True}, headers=ali).json()[0]
    assert k['aylik_limit'] is None
    assert istemci.post(f'{PF}/{pid}/kartlar/{kid}/yukle', json={'tutar': 1}, headers=ali).status_code == 200


def test_risk_profilleri(istemci):  # noqa: F811
    d = istemci.get('/api/v1/risk/profiller').json()
    assert [p['kod'] for p in d['profiller']] == ['temkinli', 'dengeli', 'cesur']
    t, dn, c = d['profiller']
    assert t['katsayi'] > dn['katsayi'] > c['katsayi']                       # temkinli en çok kaçınır
    assert t['dogrulama']['oynaklik'] < c['dogrulama']['oynaklik']           # gerçek sonuç: temkinli daha sakin
    assert d['kiyas']['yillik_getiri'] > 0 and 'garanti' in d['not_']
    assert [k['ad'] for k in d['kiyaslar']] == ['Borsa (BIST 100)', 'Gram altın', 'Dolar', 'Mevduat']
    assert d['kiyaslar'][3]['sonuc']['yillik_getiri'] < 0                    # mevduat enflasyona yenildi (reel)
    assert t['dogrulama']['yillik_getiri'] < dn['dogrulama']['yillik_getiri'] < c['dogrulama']['yillik_getiri']
    assert sum(t['dagilim'].values()) == pytest.approx(1, abs=0.01)
    assert t['dagilim']['Döviz'] > c['dagilim']['Döviz'] and t['dagilim']['Diğer'] < c['dagilim']['Diğer']


def test_risk_gecmisi_ozet_ve_silme(istemci, ali):  # noqa: F811
    detay = [{'soru': f'Soru {i}?', 'cevap': f'Cevap {i}'} for i in range(6)]
    d = istemci.post('/api/v1/auth/risk-profili', json={'cevaplar': [3] * 6, 'detay': detay, 'kaynak': 'ai'},
                     headers=ali).json()
    assert d['profil'] == 'cesur' and d['gecmis'][0]['detay'][2]['cevap'] == 'Cevap 2' and d['gecmis'][0]['kaynak'] == 'ai'
    d = istemci.post('/api/v1/auth/risk-profili', json={'cevaplar': [1] * 6}, headers=ali).json()   # özetsiz (eski istemci)
    assert d['profil'] == 'temkinli' and d['gecmis'][0]['detay'] is None and len(d['gecmis']) == 2
    d = istemci.delete(f"/api/v1/auth/risk-profili/{d['gecmis'][0]['id']}", headers=ali).json()
    assert d['profil'] == 'cesur' and len(d['gecmis']) == 1                    # son silinince önceki profile döner
    assert istemci.delete(f"/api/v1/auth/risk-profili/{d['gecmis'][0]['id']}", headers=ali).json() == {
        'profil': 'dengeli', 'gecmis': []}
    r = istemci.delete(f"/api/v1/auth/risk-profili/{d['gecmis'][0]['id']}", headers=ali)
    assert r.status_code == 404
