"""Model önerisi (Maks-Sharpe): üretim, onay, t+1 uygulama, ret, model seçimi (FR-033 – 036, FR-053, FR-130)."""
import asyncio
from datetime import timedelta
from decimal import Decimal

import numpy as np
import pandas as pd
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.ayarlar import ayarlar
from app.oneri.markowitz import maks_sharpe, sinirla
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
    assert calistir(hepsini_uret).get('bu_ay_var') == 1                 # ayda bir
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert o['durum'] == 'bekliyor' and o['model']['kod'] == 'maks_sharpe' and o['model']['yayinda']
    assert all(w['oneri'] <= 40 for w in o['agirliklar']) and o['nakit_onceki'] == 100
    assert 'yatırım tavsiyesi değildir' in o['aciklama']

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
def test_reddet_model_sec_ve_yetki(istemci, ali, portfoy3):
    gecmis_fiyatlar()
    calistir(hepsini_uret)
    o = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    r = istemci.post(f"{PF}/{portfoy3}/oneri/{o['id']}/reddet", headers=ali, json={'neden': 'cost', 'not': 'masraf yüksek'})
    assert r.status_code == 200 and r.json()['durum'] == 'reddedildi'
    assert sorgu("SELECT reject_reason FROM recommendations") == 'cost'

    m = istemci.put(f'{PF}/{portfoy3}/model', headers=ali, json={'model': 'sac_tkan'}).json()
    assert m['kod'] == 'sac_tkan' and m['yayinda'] is False and 'NFR-032' in m['not']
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
