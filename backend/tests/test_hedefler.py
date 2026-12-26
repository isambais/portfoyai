"""Hedeflerim (FR-019 – 021) — gerçek PostgreSQL ile."""
from datetime import date

import pytest

from test_portfoy import ali, ayse, istemci  # noqa: F401  (fixture'lar)

pytestmark = pytest.mark.db
H = '/api/v1/hedefler'


def _ay(k: int) -> str:
    b = date.today()
    t = b.year * 12 + b.month - 1 + k
    return f'{t // 12}-{t % 12 + 1:02d}'


def test_hedef_ekle_duzenle_biriktir_sil(istemci, ali):  # noqa: F811
    assert istemci.get(H, headers=ali).json() == []
    r = istemci.post(H, json={'ad': ' Ev peşinatı ', 'kategori': 'ev', 'hedef_tutar': 500000, 'biriken': 20000,
                              'hedef_tarih': _ay(30)}, headers=ali)
    assert r.status_code == 201
    h = r.json()[0]
    assert h['ad'] == 'Ev peşinatı' and h['kategori'] == 'ev' and float(h['biriken']) == 20000
    assert h['hedef_tarih'] == _ay(30) and h['olusturma'] == _ay(0)

    istemci.post(H, json={'ad': 'Tatil', 'kategori': 'tatil', 'hedef_tutar': 60000, 'hedef_tarih': _ay(6)}, headers=ali)
    assert [x['ad'] for x in istemci.get(H, headers=ali).json()] == ['Tatil', 'Ev peşinatı']   # tarihe göre sıralı

    d = istemci.patch(f"{H}/{h['id']}", json={'hedef_tutar': 600000, 'ad': 'Ev'}, headers=ali).json()
    ev = next(x for x in d if x['id'] == h['id'])
    assert float(ev['hedef_tutar']) == 600000 and ev['ad'] == 'Ev' and ev['kategori'] == 'ev'

    d = istemci.post(f"{H}/{h['id']}/biriktir", json={'tutar': 5000}, headers=ali).json()
    assert float(next(x for x in d if x['id'] == h['id'])['biriken']) == 25000
    d = istemci.post(f"{H}/{h['id']}/biriktir", json={'tutar': -25000}, headers=ali).json()
    assert float(next(x for x in d if x['id'] == h['id'])['biriken']) == 0
    assert istemci.post(f"{H}/{h['id']}/biriktir", json={'tutar': -1}, headers=ali).status_code == 422

    assert len(istemci.delete(f"{H}/{h['id']}", headers=ali).json()) == 1
    assert istemci.delete(f"{H}/{h['id']}", headers=ali).status_code == 404


def test_hedef_kurallari(istemci, ali, ayse):  # noqa: F811
    temel = {'ad': 'Araba', 'hedef_tutar': 400000, 'hedef_tarih': _ay(12)}
    assert istemci.post(H, json={**temel, 'hedef_tarih': _ay(0)}, headers=ali).status_code == 422   # bu ay olmaz
    assert istemci.post(H, json={**temel, 'hedef_tarih': '2029/06'}, headers=ali).status_code == 422
    assert istemci.post(H, json={**temel, 'ad': '   '}, headers=ali).status_code == 422
    assert istemci.post(H, json={**temel, 'hedef_tutar': 0}, headers=ali).status_code == 422
    hid = istemci.post(H, json=temel, headers=ali).json()[0]['id']
    assert istemci.get(H, headers=ayse).json() == []                                          # başkası göremez
    assert istemci.patch(f'{H}/{hid}', json={'ad': 'X'}, headers=ayse).status_code == 404
    assert istemci.delete(f'{H}/{hid}', headers=ayse).status_code == 404
    for i in range(19):
        istemci.post(H, json={**temel, 'ad': f'H{i}'}, headers=ali)
    assert istemci.post(H, json=temel, headers=ali).status_code == 409                       # en fazla 20
    assert istemci.get(H).status_code == 401


def test_hareket_gecmisi_ve_otomatik_birikim(istemci, ali):  # noqa: F811
    from conftest import sorgu
    hid = istemci.post(H, json={'ad': 'Tatil', 'kategori': 'tatil', 'hedef_tutar': 10000, 'biriken': 1000,
                                'hedef_tarih': _ay(12)}, headers=ali).json()[0]['id']
    istemci.post(f'{H}/{hid}/biriktir', json={'tutar': 500}, headers=ali)
    istemci.post(f'{H}/{hid}/biriktir', json={'tutar': -200}, headers=ali)
    istemci.patch(f'{H}/{hid}', json={'biriken': 2000}, headers=ali)                # 1300 → 2000: düzeltme +700
    d = istemci.get(f'{H}/{hid}', headers=ali).json()
    assert [(h['tur'], float(h['tutar'])) for h in d['hareketler']] == [
        ('duzeltme', 700), ('cekme', -200), ('ekleme', 500), ('baslangic', 1000)]
    assert d['hedef']['otomatik'] is None and float(d['hedef']['biriken']) == 2000

    d = istemci.put(f'{H}/{hid}/otomatik', json={'tutar': 3000, 'gun': 5}, headers=ali).json()
    oto = d['hedef']['otomatik']
    assert float(oto['tutar']) == 3000 and oto['gun'] == 5 and oto['sonraki'] > date.today().isoformat()
    # Üç ay boyunca uygulama açılmadı: sıradaki gün 3 ay öncesine çekilir → açılışta kaçırılanlar eklenir
    sorgu(f"UPDATE goals SET auto_next = (auto_next - interval '3 months')::date WHERE id = '{hid}' RETURNING 1")
    h = next(x for x in istemci.get(H, headers=ali).json() if x['id'] == hid)
    assert float(h['biriken']) == 11000                    # 2000 + 3×3000 = 11000 ≥ 10000 → hedef doldu, 4. ay eklenmez
    d = istemci.get(f'{H}/{hid}', headers=ali).json()
    otomatik = [x for x in d['hareketler'] if x['tur'] == 'otomatik']
    assert len(otomatik) == 3 and all(x['tarih'] < d['hareketler'][0]['tarih'] for x in otomatik)   # kendi tarihleriyle
    d = istemci.delete(f'{H}/{hid}/otomatik', headers=ali).json()
    assert d['hedef']['otomatik'] is None
    assert istemci.put(f'{H}/{hid}/otomatik', json={'tutar': 100, 'gun': 31}, headers=ali).status_code == 422


def test_portfoye_bagli_hedef_ve_tamamlanma(istemci, ali):  # noqa: F811
    from test_portfoy import ORNEK, PF
    pid = istemci.post(PF, json=ORNEK, headers=ali).json()['id']
    deger = float(istemci.get(f'{PF}/{pid}/pozisyonlar', headers=ali).json()['toplam_deger'])
    h = istemci.post(H, json={'ad': 'Ev', 'kategori': 'ev', 'hedef_tutar': deger * 2, 'biriken': 999,
                              'hedef_tarih': _ay(24), 'portfoy_id': pid}, headers=ali).json()[0]
    assert h['portfoy']['id'] == pid and float(h['biriken']) == deger and h['tamamlanma'] is None   # elle birikim yok sayılır
    assert istemci.post(f"{H}/{h['id']}/biriktir", json={'tutar': 100}, headers=ali).status_code == 409
    assert istemci.put(f"{H}/{h['id']}/otomatik", json={'tutar': 100}, headers=ali).status_code == 409
    istemci.post(f'{PF}/{pid}/para-ekle', json={'tutar': deger}, headers=ali)          # portföy değeri hedefe ulaştı
    h = istemci.get(H, headers=ali).json()[0]
    assert float(h['biriken']) == deger * 2 and h['tamamlanma'] is not None
    h = istemci.patch(f"{H}/{h['id']}", json={'portfoyu_kaldir': True}, headers=ali).json()[0]
    assert h['portfoy'] is None and float(h['biriken']) == 0 and h['tamamlanma'] is None   # bağ kalkınca kendi birikimi (0)
    h = istemci.patch(f"{H}/{h['id']}", json={'biriken': deger * 2}, headers=ali).json()[0]
    assert h['tamamlanma'] is not None
    yabanci = '00000000-0000-0000-0000-000000000000'
    assert istemci.patch(f"{H}/{h['id']}", json={'portfoy_id': yabanci}, headers=ali).status_code == 404


def test_hedef_hatirlatmalari(istemci, ali):  # noqa: F811
    from conftest import sorgu
    B = '/api/v1/bildirimler'
    hid = istemci.post(H, json={'ad': 'Araba', 'kategori': 'araba', 'hedef_tutar': 120000, 'hedef_tarih': _ay(12)},
                       headers=ali).json()[0]['id']
    hedef_bildirimleri = lambda: [b for b in istemci.get(B, headers=ali).json()['bildirimler'] if b['tur'] == 'hedef']  # noqa: E731
    assert not any('geride' in b['baslik'] for b in hedef_bildirimleri())           # yeni hedef: plan daha başlamadı
    sorgu(f"UPDATE goals SET created_at = now() - interval '12 months' WHERE id = '{hid}' RETURNING 1")  # süre yarıda
    b = [x for x in hedef_bildirimleri() if 'geride' in x['baslik']]
    assert len(b) == 1 and b[0]['link'] == f'/hedef/{hid}' and 'Araba' in b[0]['baslik']
    assert len([x for x in hedef_bildirimleri() if 'geride' in x['baslik']]) == 1  # ayda bir kez
    a = istemci.get(f'{B}/ayarlar', headers=ali).json()
    assert a['hedef'] is True
    assert istemci.put(f'{B}/ayarlar', json={**a, 'hedef': False}, headers=ali).json()['hedef'] is False
    sorgu("DELETE FROM notifications WHERE kind = 'goal' RETURNING 1")
    assert hedef_bildirimleri() == []                                              # kapalıyken üretilmez
    a = istemci.put(f'{B}/ayarlar', json={'oneri': True}, headers=ali).json()
    assert a['hedef'] is False                                                     # alan gönderilmezse korunur


def test_aylik_birikim_ozeti(istemci, ali):  # noqa: F811
    hid = istemci.post(H, json={'ad': 'Tatil', 'hedef_tutar': 10000, 'biriken': 500, 'hedef_tarih': _ay(6)},
                       headers=ali).json()[0]['id']
    istemci.post(f'{H}/{hid}/biriktir', json={'tutar': 300}, headers=ali)
    istemci.post(f'{H}/{hid}/biriktir', json={'tutar': -100}, headers=ali)
    d = istemci.get(f'{H}/aylik', headers=ali).json()
    assert len(d) == 8 and d[-1]['ay'] == _ay(0) and float(d[-1]['tutar']) == 300   # açılış ve çekme sayılmaz
    assert all(float(x['tutar']) == 0 for x in d[:-1])
