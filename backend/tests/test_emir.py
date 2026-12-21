"""Serbest al / sat (FR-129) ve t+1 kapanış kuralı (FR-035) — gerçek PostgreSQL ile."""
import asyncio
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.ayarlar import ayarlar
from app.emir import hesap
from app.emir.gerceklestir import bekleyenleri_gerceklestir
from app.main import app
from conftest import sorgu
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
PF = '/api/v1/portfoyler'
BUGUN = hesap.bugun()
G1, G2, G3 = (BUGUN + timedelta(days=i) for i in (1, 2, 3))


@pytest.fixture
def istemci(temiz_db):
    sorgu('TRUNCATE prices_daily, data_quality_issues, fetch_runs RESTART IDENTITY CASCADE')
    sorgu("INSERT INTO fetch_runs (source, status) VALUES ('yfinance', 'ok')")
    with TestClient(app) as c:
        yield c


@pytest.fixture
def ali(istemci):
    return giris_basligi(istemci, 'ali@ornek.com', '0532 111 11 11')


@pytest.fixture
def portfoy(istemci, ali):
    r = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000,
                                               varliklar=['THYAO', 'XAU_G', 'USDTRY']))
    return r.json()['id']


def fiyat(sembol, gun, deger, kalite='ok'):
    sorgu(f"INSERT INTO prices_daily (asset_id, trade_date, close, close_try, quality, fetch_run_id) "
          f"SELECT id, '{gun}', {deger}, {deger}, '{kalite}', 1 FROM assets WHERE symbol = '{sembol}'")


def gerceklestir():
    async def _():
        motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(motor, expire_on_commit=False)() as db:
                return await bekleyenleri_gerceklestir(db)
        finally:
            await motor.dispose()
    return asyncio.run(_())


def emir(c, h, pid, **govde):
    return c.post(f'{PF}/{pid}/emirler', headers=h, json=govde)


def test_alis_ertesi_gun_kapanisinda_gerceklesir(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    r = emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    assert r.status_code == 201, r.text
    e = r.json()
    assert e['durum'] == 'bekliyor' and Decimal(e['tahmin']['son_fiyat']) == 300

    assert gerceklestir()['gerceklesen'] == 0                    # bugünün fiyatı kullanılmaz (t+1)
    fiyat('THYAO', G1, 310)
    assert gerceklestir()['gerceklesen'] == 1

    beklenen = hesap.alis(Decimal('10000'), Decimal('310'))
    poz = istemci.get(f'{PF}/{portfoy}/pozisyonlar', headers=ali).json()
    assert Decimal(poz['pozisyonlar'][0]['miktar']) == beklenen.miktar
    assert Decimal(poz['nakit']) == Decimal('100000') + beklenen.nakit_degisimi
    assert Decimal(poz['nakit']) >= Decimal('90000')               # maliyet dahil 10.000 TL'yi aşmaz

    gecmis = istemci.get(f'{PF}/{portfoy}/islemler', headers=ali).json()
    assert len(gecmis) == 1 and gecmis[0]['tur'] == 'manuel' and gecmis[0]['gun'] == str(G1)   # FR-129
    i = gecmis[0]['islemler'][0]
    assert i['yon'] == 'al' and Decimal(i['fiyat']) == 310
    assert Decimal(i['komisyon']) + Decimal(i['kayma']) == Decimal(gecmis[0]['maliyet'])
    assert gecmis[0]['eski_agirliklar'] == {'NAKIT': 1.0}                                         # FR-036
    assert 0.09 < gecmis[0]['yeni_agirliklar']['THYAO'] < 0.11


def test_gercek_fiyat_olmayan_gun_atlanir(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=5000)
    fiyat('THYAO', G1, 300, 'filled')                             # işlem görmedi
    fiyat('THYAO', G2, 320, 'suspect')                            # şüpheli fiyat
    assert gerceklestir()['bekleyen'] == 1
    fiyat('THYAO', G3, 330)
    gerceklestir()
    assert istemci.get(f'{PF}/{portfoy}/islemler', headers=ali).json()[0]['gun'] == str(G3)


def test_nakit_bekleyen_emirlerle_birlikte_kontrol_edilir(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    assert emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=60000).status_code == 201
    r = emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=60000)
    assert r.status_code == 422 and r.json()['detail']['mesaj'] == 'Yetersiz nakit'
    assert emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=5).status_code == 422     # en az 10 TL


def test_satis_ve_pozisyon_kapanisi(istemci, ali, portfoy):
    fiyat('XAU_G', BUGUN, 4000)
    assert emir(istemci, ali, portfoy, varlik='XAU_G', yon='sat', miktar=1).status_code == 422   # elde yok
    emir(istemci, ali, portfoy, varlik='XAU_G', yon='al', tutar=20000)
    fiyat('XAU_G', G1, 4000)
    gerceklestir()
    q = Decimal(istemci.get(f'{PF}/{portfoy}/pozisyonlar', headers=ali).json()['pozisyonlar'][0]['miktar'])
    assert emir(istemci, ali, portfoy, varlik='XAU_G', yon='sat', miktar=str(q + 1)).status_code == 422
    assert emir(istemci, ali, portfoy, varlik='XAU_G', yon='sat', miktar=str(q)).status_code == 201
    assert emir(istemci, ali, portfoy, varlik='XAU_G', yon='sat', miktar='0.1').status_code == 422  # bekleyen düşülür
    fiyat('XAU_G', G2, 4100)
    gerceklestir()
    poz = istemci.get(f'{PF}/{portfoy}/pozisyonlar', headers=ali).json()
    assert poz['pozisyonlar'] == []                                # pozisyon kapandı
    # Satış emri de BUGÜN verildi → bugünden sonraki ilk gerçek fiyatlı gün G1 (4.000), G2 değil
    satis = hesap.satis(q, Decimal('4000'))
    alis = hesap.alis(Decimal('20000'), Decimal('4000'))
    assert Decimal(poz['nakit']) == Decimal('100000') + alis.nakit_degisimi + satis.nakit_degisimi
    assert [g['islemler'][0]['yon'] for g in istemci.get(f'{PF}/{portfoy}/islemler', headers=ali).json()] == ['sat', 'al']


def test_iptal(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    eid = emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=1000).json()['id']
    assert istemci.delete(f'{PF}/{portfoy}/emirler/{eid}', headers=ali).status_code == 204
    assert istemci.delete(f'{PF}/{portfoy}/emirler/{eid}', headers=ali).status_code == 409
    fiyat('THYAO', G1, 300)
    assert gerceklestir()['gerceklesen'] == 0
    liste = istemci.get(f'{PF}/{portfoy}/emirler', headers=ali).json()
    assert liste[0]['durum'] == 'iptal'
    assert istemci.get(f'{PF}/{portfoy}/emirler?durum=bekliyor', headers=ali).json() == []


def test_gerceklesirken_nakit_yetmezse_reddedilir(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=50000)
    sorgu("UPDATE portfolios SET cash = 1000")                     # ör. başka bir işlem nakdi azalttı
    fiyat('THYAO', G1, 300)
    assert gerceklestir()['reddedilen'] == 1
    e = istemci.get(f'{PF}/{portfoy}/emirler', headers=ali).json()[0]
    assert e['durum'] == 'reddedildi' and e['red_nedeni'] == 'Yetersiz nakit'
    assert sorgu('SELECT count(*) FROM rebalances') == 0


def test_kurallar_ve_yetki(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 300)
    r = emir(istemci, ali, portfoy, varlik='GARAN', yon='al', tutar=1000)          # evrende yok
    assert r.status_code == 422
    assert emir(istemci, ali, portfoy, varlik='USDTRY', yon='al', tutar=1000).status_code == 409   # fiyat yok
    assert emir(istemci, ali, portfoy, varlik='THYAO', yon='al', miktar=1).status_code == 422      # alışta miktar değil tutar
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert emir(istemci, ayse, portfoy, varlik='THYAO', yon='al', tutar=1000).status_code == 403   # NFR-012
    assert istemci.get(f'{PF}/{portfoy}/islemler', headers=ayse).status_code == 403
