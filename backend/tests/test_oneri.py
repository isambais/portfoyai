"""Model önerisi (Maks-Sharpe): üretim, onay, t+1 uygulama, ret, model seçimi (FR-033 – 036, FR-053, FR-130)."""
import asyncio
from decimal import Decimal

import numpy as np
import pandas as pd
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.ayarlar import ayarlar
from app.oneri.markowitz import aciklama_verisi, maks_sharpe, maks_sharpe_ayrinti, sinirla
from app.oneri.uret import hepsini_uret, yuzdeye
from app.oneri.uygula import onaylilari_uygula
from conftest import sorgu
from test_emir import BUGUN, G1, PF, ali, fiyat, istemci  # noqa: F401
from test_portfoy import giris_basligi


def test_maks_sharpe_kurallari():
    rng = np.random.default_rng(1)
    px = pd.DataFrame(100 * np.exp(np.cumsum(rng.normal([0.002, 0.0, -0.001, 0.001], 0.01, (300, 4)), axis=0)),
                      columns=['A', 'B', 'C', 'D'])
    w = maks_sharpe(px)
    assert (w <= 0.40 + 1e-9).all() and (w >= 0).all() and w.sum() <= 1 + 1e-9
    assert w.idxmax() == 'A'                                             # en yüksek getiri/risk
    w2 = maks_sharpe(px[['A', 'B']])                                     # 3'ten az → 1/N, sonra %40 sınırı
    assert list(w2.round(6)) == [0.4, 0.4]
    assert sinirla([0.7, 0.2, 0.1]).max() == pytest.approx(0.4)


def test_temkinli_profil_daha_dusuk_oynaklik():
    rng = np.random.default_rng(17)
    px = pd.DataFrame(100 * np.exp(np.cumsum(
        rng.normal([0.003, 0.0004, 0.0002, 0.0002], [0.045, 0.014, 0.009, 0.006], (300, 4)), axis=0)),
        columns=['A', 'B', 'C', 'D'])
    semboller = dict(zip(px.columns, px.columns))
    from app.oneri.risk import KATSAYI
    cesur, dengeli, temkinli = [maks_sharpe_ayrinti(px, KATSAYI[p]) for p in ('cesur', 'dengeli', 'temkinli')]
    oynaklik = [aciklama_verisi(a, semboller)['portfoy']['oynaklik'] for a in (cesur, dengeli, temkinli)]
    assert oynaklik[0] > oynaklik[1] > oynaklik[2]
    for a in (cesur, dengeli, temkinli):
        assert a['w'].sum() == pytest.approx(1)
        assert a['w'].between(0, 0.4).all()


def calistir(f):
    async def _():
        motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(motor, expire_on_commit=False)() as db:
                return await f(db)
        finally:
            await motor.dispose()
    return asyncio.run(_())


def gecmis_fiyatlar():
    """XU100 ve 3 varlık için 300 iş günü (bugün dahil) fiyat."""
    gunler = pd.bdate_range(end=pd.Timestamp(BUGUN), periods=300)
    rng = np.random.default_rng(7)
    seri = {s: 100 * np.exp(np.cumsum(rng.normal(m, 0.01, 300))) for s, m in
            [('XU100', 0.0005), ('THYAO', 0.002), ('XAU_G', 0.001), ('USDTRY', 0.0008)]}
    satir = []
    for s, v in seri.items():
        for g, x in zip(gunler, v):
            satir.append(f"((SELECT id FROM assets WHERE symbol = '{s}'), '{g.date()}', {x:.6f}, {x:.6f}, 'ok', 1)")
    sorgu('INSERT INTO prices_daily (asset_id, trade_date, close, close_try, quality, fetch_run_id) VALUES '
          + ','.join(satir))
    return {s: v[-1] for s, v in seri.items()}


@pytest.fixture
def portfoy3(istemci, ali):
    r = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000, varliklar=['THYAO', 'XAU_G', 'USDTRY']))
    return r.json()['id']


@pytest.mark.db
def test_uret_onayla_ertesi_gun_uygula(istemci, ali, portfoy3):
    son = gecmis_fiyatlar()
    s = calistir(hepsini_uret)
    assert s.get('uretildi') == 1, s
    assert calistir(hepsini_uret).get('bugun_var') == 1
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert o['durum'] == 'bekliyor' and o['model']['kod'] == 'maks_sharpe' and o['model']['yayinda']
    assert all(w['oneri'] <= 40 for w in o['agirliklar']) and o['nakit_onceki'] == 100
    assert 'yatırım tavsiyesi değildir' in o['aciklama']
    assert o['varsayilan_profil'] is True

    r = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/uygula", headers=ali)
    assert r.status_code == 200 and r.json()['durum'] == 'onaylandı'
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/uygula", headers=ali).status_code == 409
    assert calistir(onaylilari_uygula)['bekliyor'] == 1                  # t+1 fiyatı yok → bekler (FR-035)

    for sem, x in son.items():
        fiyat(sem, G1, round(x * 1.01, 6))
    assert calistir(onaylilari_uygula)['uygulandi'] == 1
    poz = istemci.get(f'{PF}/{portfoy3}/pozisyonlar', headers=ali).json()
    hedef = {w['varlik']: w['oneri'] / 100 for w in o['agirliklar']}
    assert Decimal(poz['nakit']) >= 0
    for x in poz['pozisyonlar']:
        assert x['agirlik'] == pytest.approx(hedef[x['varlik']], abs=0.01)   # hedefe ±1 puan
    g = istemci.get(f'{PF}/{portfoy3}/islemler', headers=ali).json()
    assert g[0]['tur'] == 'öneri' and g[0]['gun'] == str(G1) and len(g[0]['islemler']) >= 1
    assert istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()['gerceklesme_gunu'] == str(G1)


@pytest.mark.db
def test_risk_gecmisi_ve_oneri_profili(istemci, ali, portfoy3):
    yol = '/api/v1/auth/risk-profili'
    assert istemci.get(yol).status_code == 401
    assert istemci.get(yol, headers=ali).json() == {'profil': 'dengeli', 'gecmis': []}
    assert istemci.post(yol, headers=ali, json={'cevaplar': [1] * 5}).status_code == 422
    d = istemci.post(yol, headers=ali, json={'cevaplar': [1] * 6}).json()
    assert d['profil'] == 'temkinli' and d['gecmis'][0]['puan'] == 6
    # Kullanıcı fikstürü önerileri temizler, model kayıtları oturum boyunca kalır.
    sorgu("DELETE FROM model_versions WHERE semver IN ('v1.0', 'v1.1') AND config->>'kod' = 'maks_sharpe'")
    sorgu("""INSERT INTO model_versions (semver, mlflow_run_id, artifact_uri, config, metrics, trained_at, data_until, status)
             VALUES ('v1.0', 'yerel', 'proje:maks_sharpe', '{"kod":"maks_sharpe"}', '{}', now(), CURRENT_DATE, 'live')""")
    gecmis_fiyatlar()
    assert calistir(hepsini_uret).get('uretildi') == 1
    assert sorgu("SELECT status FROM model_versions WHERE semver = 'v1.0'") == 'retired'
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert o['varsayilan_profil'] is False and 'temkinli' in o['aciklama']
    d = istemci.post(yol, headers=ali, json={'cevaplar': [3] * 6}).json()
    assert [g['profil'] for g in d['gecmis']] == ['cesur', 'temkinli']
    assert istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json() == o
    fiyat('XU100', G1, 102)
    assert calistir(hepsini_uret).get('uretildi') == 1
    yeni = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert yeni['id'] != o['id'] and yeni['tarih'] == str(G1) and 'cesur' in yeni['aciklama']
    assert yeni['onceki_oneri_tarihi'] == o['tarih']
    eski_agirliklar = {w['varlik']: w['oneri'] for w in o['agirliklar']}
    yeni_agirliklar = {w['varlik']: w['oneri'] for w in yeni['agirliklar']}
    beklenen = {s: (eski_agirliklar.get(s, 0), yeni_agirliklar.get(s, 0))
                for s in eski_agirliklar.keys() | yeni_agirliklar.keys()
                if eski_agirliklar.get(s, 0) != yeni_agirliklar.get(s, 0)}
    assert beklenen
    assert {w['varlik']: (w['onceki'], w['guncel']) for w in yeni['degisimler']} == beklenen
    onceki = istemci.get(f'{PF}/{portfoy3}/oneriler', headers=ali).json()[1]
    assert onceki['durum'] == 'süresi doldu' and onceki['agirliklar'] == o['agirliklar']


@pytest.mark.db
def test_model_hatasinda_son_oneri_korunur(istemci, ali, portfoy3, monkeypatch, capsys):
    gecmis_fiyatlar()
    assert calistir(hepsini_uret).get('uretildi') == 1
    yol = f'{PF}/{portfoy3}/oneri'
    eski = istemci.get(yol, headers=ali).json()
    fiyat('XU100', G1, 102)

    def eksik_dosya(*args):
        raise FileNotFoundError('model dosyası bulunamadı')

    with monkeypatch.context() as m:
        m.setattr('app.oneri.markowitz.maks_sharpe_ayrinti', eksik_dosya)
        assert calistir(hepsini_uret) == {'hata': 1}
    assert 'FileNotFoundError' in capsys.readouterr().out
    assert istemci.get(yol, headers=ali).json() == {**eski, 'guncel_degil': True}
    assert istemci.post(f"{yol}/{eski['id']}/uygula", headers=ali).status_code == 409
    assert calistir(hepsini_uret) == {'uretildi': 1}
    yeni = istemci.get(yol, headers=ali).json()
    assert yeni['id'] != eski['id'] and yeni['guncel_degil'] is False


@pytest.mark.db
def test_reddet_model_sec_ve_yetki(istemci, ali, portfoy3):
    gecmis_fiyatlar()
    calistir(hepsini_uret)
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    r = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/reddet", headers=ali, json={'neden': 'cost', 'not': 'masraf yüksek'})
    assert r.status_code == 200 and r.json()['durum'] == 'reddedildi'
    assert sorgu("SELECT reject_reason FROM recommendations") == 'cost'

    m = istemci.put(f'{PF}/{portfoy3}/model', headers=ali, json={'model': 'sac_tkan'}).json()
    assert m['kod'] == 'sac_tkan' and m['yayinda'] is False and 'Deneme' in m['not'] and m['ad'] == 'Yapay zekâ modeli'
    assert len(istemci.get(f'{PF}/{portfoy3}/modeller', headers=ali).json()) == 2

    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(f'{PF}/{portfoy3}/oneri', headers=ayse).status_code == 403
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/uygula", headers=ayse).status_code == 403


def test_yuzde_toplami_tam_100():
    import random
    random.seed(3)
    for n in (3, 7, 66):
        w = sinirla([random.random() for _ in range(n)])
        y = yuzdeye(dict(enumerate(w)))
        assert max(y.values()) <= 40
        assert round(sum(y.values()), 2) == 100.0


@pytest.mark.db
def test_iki_varlikla_oneri_yok(istemci, ali):
    pid = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000,
                                                  varliklar=['THYAO', 'XAU_G'])).json()['id']
    gecmis_fiyatlar()
    assert calistir(hepsini_uret) == {'yetersiz_evren': 1}
    assert istemci.get(f'{PF}/{pid}/oneri', headers=ali).json() is None



@pytest.mark.db
def test_varlik_ekle_sonra_oneri(istemci, ali):
    pid = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000,
                                                  varliklar=['THYAO', 'XAU_G'])).json()['id']
    gecmis_fiyatlar()
    assert calistir(hepsini_uret) == {'yetersiz_evren': 1}
    r = istemci.put(f'{PF}/{pid}/varliklar', headers=ali, json={'varliklar': ['THYAO', 'XAU_G', 'USDTRY']})
    assert r.status_code == 200 and r.json()['varliklar'] == ['THYAO', 'USDTRY', 'XAU_G']
    assert calistir(hepsini_uret) == {'uretildi': 1}
    assert istemci.put(f'{PF}/{pid}/varliklar', headers=ali, json={'varliklar': ['THYAO']}).status_code == 422
    assert istemci.put(f'{PF}/{pid}/varliklar', headers=ali, json={'varliklar': ['THYAO', 'YOKBOYLE']}).status_code == 422
    # bekleyen önerisi olan portföyde evren değişince öneri süresi dolar, bu ay yenisi üretilebilir
    istemci.put(f'{PF}/{pid}/varliklar', headers=ali, json={'varliklar': ['THYAO', 'XAU_G', 'USDTRY', 'BIMAS']}).raise_for_status()
    assert sorgu("SELECT count(*) FROM recommendations WHERE status = 'expired'") == 1
    # elde tutulan varlık çıkarılamaz
    sorgu(f"INSERT INTO holdings (portfolio_id, asset_id, quantity) VALUES ('{pid}', "
          "(SELECT id FROM assets WHERE symbol = 'THYAO'), 5)")
    r = istemci.put(f'{PF}/{pid}/varliklar', headers=ali, json={'varliklar': ['XAU_G', 'USDTRY']})
    assert r.status_code == 422 and 'THYAO' in str(r.json())


@pytest.mark.db
def test_karar_karnesi(istemci, ali, portfoy3):  # noqa: F811
    bos = istemci.get(f'{PF}/{portfoy3}/karne', headers=ali).json()
    assert bos['uygulanan']['adet'] == 0 and bos['dinleyince_tl'] is None and bos['reddedince_tl'] is None
    son = gecmis_fiyatlar()
    calistir(hepsini_uret)
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/reddet", headers=ali, json={'neden': 'risky'})
    sorgu(f"INSERT INTO portfolio_snapshots (portfolio_id, day, value_try, cash_try, weights) "
          f"VALUES ('{portfoy3}', '{o['tarih']}', 100000, 100000, '{{}}')")   # öneri günü (hafta sonu BUGUN olmaz)
    for sem, x in son.items():                                    # ertesi gün her şey %10 yükseldi
        fiyat(sem, G1, round(x * 1.10, 6))
    k = istemci.get(f'{PF}/{portfoy3}/karne', headers=ali).json()
    toplam = sum(w['oneri'] for w in o['agirliklar']) / 100      # önceki dağılım %100 nakitti
    assert k['reddedilen']['adet'] == 1 and k['uygulanan']['adet'] == 0
    assert k['reddedilen']['ortalama_getiri'] == pytest.approx(0.10 * toplam, abs=0.002)
    assert float(k['reddedince_tl']) == pytest.approx(100000 * 0.10 * toplam, rel=0.02)
    assert istemci.get(f'{PF}/{portfoy3}/karne?ay=2026-13', headers=ali).status_code == 422


@pytest.mark.db
def test_karisimlar_ve_duzenleyerek_uygula(istemci, ali, portfoy3):  # noqa: F811
    son = gecmis_fiyatlar()
    calistir(hepsini_uret)
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert [k['profil'] for k in o['karisimlar']] == ['temkinli', 'dengeli', 'cesur']
    assert all(max(k['agirliklar'].values()) <= 40 and k['getiri'] is not None for k in o['karisimlar'])
    assert o['profil'] == 'dengeli' and float(o['portfoy_degeri']) == 100000
    dengeli = next(k for k in o['karisimlar'] if k['profil'] == 'dengeli')['agirliklar']
    assert dengeli == {w['varlik']: w['oneri'] for w in o['agirliklar'] if w['oneri'] > 0}

    D = f"{PF}/{portfoy3}/oneri/{o['id']}/duzenle"
    assert istemci.post(D, headers=ali, json={'agirliklar': {'THYAO': 45}}).status_code == 422          # %40 sınırı
    assert istemci.post(D, headers=ali, json={'agirliklar': {'GARAN': 10}}).status_code == 422          # öneride yok
    assert istemci.post(D, headers=ali, json={'agirliklar': {'THYAO': 40, 'XAU_G': 40, 'USDTRY': 30}}).status_code == 422
    r = istemci.post(D, headers=ali, json={'agirliklar': {'THYAO': 20, 'XAU_G': 30, 'USDTRY': 0}})
    assert r.status_code == 200 and r.json()['durum'] == 'düzenlendi' and r.json()['duzenlenen'] == {'THYAO': 20, 'XAU_G': 30}
    assert istemci.post(D, headers=ali, json={'agirliklar': {'THYAO': 10}}).status_code == 409          # bir kez

    for sem, x in son.items():
        fiyat(sem, G1, round(x, 6))
    assert calistir(onaylilari_uygula)['uygulandi'] == 1
    poz = {x['varlik']: x['agirlik'] for x in istemci.get(f'{PF}/{portfoy3}/pozisyonlar', headers=ali).json()['pozisyonlar']}
    assert poz['THYAO'] == pytest.approx(0.20, abs=0.01) and poz['XAU_G'] == pytest.approx(0.30, abs=0.01) and 'USDTRY' not in poz
    assert istemci.get(f'{PF}/{portfoy3}/islemler', headers=ali).json()[0]['tur'] == 'düzenlendi'


@pytest.mark.db
def test_simdi_oneri_iste(istemci, ali, portfoy3):
    gecmis_fiyatlar()
    yol = f'{PF}/{portfoy3}/oneri/yenile'
    o = istemci.post(yol, headers=ali)
    assert o.status_code == 200 and o.json()['durum'] == 'bekliyor' and len(o.json()['karisimlar']) == 3
    assert istemci.post(yol, headers=ali).json()['id'] == o.json()['id']          # bekleyen varsa aynısı döner
    istemci.post(f"{PF}/{portfoy3}/oneri/{o.json()['id']}/reddet", headers=ali, json={'neden': 'cost'})
    r = istemci.post(yol, headers=ali)
    assert r.status_code == 409 and 'Bugünün önerisine' in r.json()['detail']
    fiyat('XU100', G1, 102)                                                     # yeni iş günü
    y = istemci.post(yol, headers=ali).json()
    assert y['id'] != o.json()['id'] and y['durum'] == 'bekliyor'


@pytest.mark.db
def test_yapay_zeka_modeli_oneri_uretir(istemci, ali, portfoy3):
    gecmis_fiyatlar()
    klasik = istemci.post(f'{PF}/{portfoy3}/oneri/yenile', headers=ali).json()          # önce klasik modelin bugünkü önerisi
    assert klasik['model']['kod'] == 'maks_sharpe'
    m = istemci.put(f'{PF}/{portfoy3}/model', headers=ali, json={'model': 'sac_tkan'}).json()
    assert m['kod'] == 'sac_tkan' and m['hazir'] is True
    o = istemci.post(f'{PF}/{portfoy3}/oneri/yenile', headers=ali)
    assert o.status_code == 200, o.text
    o = o.json()
    assert o['id'] != klasik['id']                                                     # model değişti → aynı gün yeni öneri
    assert o['model']['kod'] == 'sac_tkan' and o['durum'] == 'bekliyor' and 'Yapay zekâ modeli' in o['aciklama']
    paylar = {w['varlik']: w['oneri'] for w in o['agirliklar']}
    assert set(paylar) <= {'THYAO', 'XAU_G', 'USDTRY'} and abs(sum(paylar.values()) - 100) < 0.5
    assert max(paylar.values()) <= 40.01 and o['karisimlar'] == [] and o['ayrinti']['yontem'] == 'yapay_zeka'
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/uygula", headers=ali).json()['durum'] == 'onaylandı'


@pytest.mark.db
def test_karari_geri_al(istemci, ali, portfoy3):
    son = gecmis_fiyatlar()
    assert calistir(hepsini_uret).get('uretildi') == 1
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert o['geri_alinabilir'] is False                                  # bekleyen: geri alınacak karar yok
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/geri-al", headers=ali).status_code == 409
    r = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/reddet", headers=ali, json={'neden': 'risky'}).json()
    assert r['durum'] == 'reddedildi' and r['geri_alinabilir'] is True
    g = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/geri-al", headers=ali)
    assert g.status_code == 200 and g.json()['durum'] == 'bekliyor' and g.json()['karar'] is None
    w = {x['varlik']: min(40, x['oneri']) for x in o['agirliklar']}
    d = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/duzenle", headers=ali, json={'agirliklar': w}).json()
    assert d['durum'] == 'düzenlendi' and d['geri_alinabilir'] is True
    g = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/geri-al", headers=ali).json()
    assert g['durum'] == 'bekliyor' and g['duzenlenen'] is None
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/uygula", headers=ali).json()['durum'] == 'onaylandı'
    for sem, x in son.items():
        fiyat(sem, G1, round(x * 1.01, 6))
    assert calistir(onaylilari_uygula)['uygulandi'] == 1                  # işlem yapıldı → artık geri alınamaz
    assert istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()['geri_alinabilir'] is False
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/geri-al", headers=ali).status_code == 409
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/geri-al", headers=ayse).status_code == 403   # başkasının portföyü
