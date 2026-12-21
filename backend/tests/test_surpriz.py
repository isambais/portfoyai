"""Sürpriz girdi testleri (İP7): bozuk veri ve beklenmedik istekler sistemi çökertmemeli, 500 dönmemeli."""
import uuid

import numpy as np
import pandas as pd
import pytest

from app.oneri.markowitz import aciklama_verisi, maks_sharpe, maks_sharpe_ayrinti
from test_emir import PF, ali, fiyat, istemci, portfoy  # noqa: F401
from test_oneri import calistir, gecmis_fiyatlar
from app.oneri.uret import hepsini_uret


def _px(n=300, k=5, seed=0):
    rng = np.random.default_rng(seed)
    return pd.DataFrame(100 * np.exp(np.cumsum(rng.normal(0.0005, 0.01, (n, k)), axis=0)), columns=list('ABCDE')[:k])


def _gecerli(w):
    assert np.isfinite(w.values).all() and (w >= 0).all() and (w <= 0.40 + 1e-9).all()
    assert w.sum() == pytest.approx(1, abs=1e-6)


def test_bozuk_fiyatlar_cokertmez():
    px = _px()
    px.iloc[50:60, 0] = np.nan                    # boşluk
    px.iloc[100, 1] = 0                           # sıfır fiyat
    px.iloc[120, 1] = -5                          # negatif fiyat
    px.iloc[130, 2] = np.inf                      # sonsuz
    px.iloc[200, 3] = px.iloc[199, 3] * 40        # veri hatası: tek günde ×40
    px['F'] = 50.0                                # hiç oynamayan varlık
    a = maks_sharpe_ayrinti(px)
    _gecerli(a['w'])
    assert 'F' not in a['w'].index                # sabit fiyat optimizasyona girmez
    assert a['g'].abs().max().max() <= 0.5        # uç sıçrama temizlendi


def test_cogu_varlik_bossa_esit_agirlik():
    px = _px(k=4)
    px.iloc[:, 1:] = 50.0                         # yalnız 1 varlık oynuyor
    a = maks_sharpe_ayrinti(px)
    assert a['yontem'] == 'esit_az_varlik' and np.isfinite(a['w'].values).all()


def test_aciklama_verisi_tutarli():
    a = maks_sharpe_ayrinti(_px())
    d = aciklama_verisi(a, {c: c for c in 'ABCDE'})
    assert sum(v['risk_katkisi'] for v in d['varliklar']) == pytest.approx(1, abs=1e-3)
    assert all(-1 <= k['r'] <= 1 for k in d['korelasyon']) and d['portfoy']['oynaklik'] > 0


def test_kisa_gecmis_ve_tek_satir():
    _gecerli(maks_sharpe(_px(n=400)))
    assert np.isfinite(maks_sharpe(_px(n=2)).values).all()   # 2 günlük geçmiş: çökmez, eşit ağırlık


@pytest.mark.db
def test_api_beklenmedik_istekler(istemci, ali, portfoy):
    kotu = [
        ('post', f'{PF}/{portfoy}/emirler', dict(varlik='THYAO', yon='al', tutar=-5)),
        ('post', f'{PF}/{portfoy}/emirler', dict(varlik='THYAO', yon='al', tutar='abc')),
        ('post', f'{PF}/{portfoy}/emirler', dict(varlik='THYAO', yon='al', tutar=1e15)),
        ('post', f'{PF}/{portfoy}/emirler', dict(varlik='YOKBOYLE', yon='al', tutar=1000)),
        ('post', f'{PF}/{portfoy}/emirler', dict(varlik='THYAO', yon='uç', tutar=1000)),
        ('post', PF, dict(ad='x', baslangic_sermayesi=100000, varliklar=['THYAO', 'thyao '])),
        ('post', PF, dict(ad='x', baslangic_sermayesi=0, varliklar=['THYAO', 'XAU_G'])),
        ('post', PF, dict(ad='', baslangic_sermayesi=5000, varliklar=['THYAO', 'XAU_G'])),
        ('put', f'{PF}/{portfoy}/varliklar', dict(varliklar=[])),
        ('put', f'{PF}/{portfoy}/model', dict(model='gpt')),
        ('put', f'{PF}/{portfoy}/otomatik-para', dict(tutar=100, gun=31)),
        ('post', f'{PF}/{portfoy}/para-ekle', dict(tutar=-1)),
        ('post', f'{PF}/{portfoy}/oneri/{uuid.uuid4()}/uygula', None),
        ('post', f'{PF}/{portfoy}/oneri/{uuid.uuid4()}/reddet', dict(neden='cost', **{'not': 'x' * 141})),
        ('get', f'{PF}/{uuid.uuid4()}/oneri', None),
        ('get', f'{PF}/bu-bir-uuid-degil/pozisyonlar', None),
        ('get', f'{PF}/{portfoy}/performans?donem=10Y', None),
    ]
    for yontem, yol, govde in kotu:
        r = getattr(istemci, yontem)(yol, headers=ali, **({'json': govde} if govde is not None else {}))
        assert 400 <= r.status_code < 500, (yontem, yol, govde, r.status_code, r.text[:200])


@pytest.mark.db
def test_suphe_fiyat_oneriye_girmez(istemci, ali):
    from conftest import sorgu
    pid = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000,
                                                  varliklar=['THYAO', 'XAU_G', 'USDTRY'])).json()['id']
    gecmis_fiyatlar()
    sorgu("UPDATE prices_daily SET close_try = close_try * 50, quality = 'suspect' WHERE trade_date = "
          "(SELECT max(trade_date) FROM prices_daily) AND asset_id = (SELECT id FROM assets WHERE symbol = 'THYAO')")
    assert calistir(hepsini_uret) == {'uretildi': 1}
    o = istemci.get(f'{PF}/{pid}/oneri', headers=ali).json()
    d = o['ayrinti']
    assert d['yontem'] == 'optimizasyon' and d['varliklar'] and all(abs(v['getiri']) < 5 for v in d['varliklar'])


@pytest.mark.db
def test_eski_oneriye_aciklama_eklenir(istemci, ali):
    from conftest import sorgu
    pid = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000,
                                                  varliklar=['THYAO', 'XAU_G', 'USDTRY'])).json()['id']
    gecmis_fiyatlar()
    calistir(hepsini_uret)
    sorgu("UPDATE recommendations SET agent_contrib = agent_contrib - 'aciklama'")
    assert istemci.get(f'{PF}/{pid}/oneri', headers=ali).json()['ayrinti'] is None
    calistir(hepsini_uret)                                   # bu ay öneri var → yeni öneri yok, ama açıklama tamamlanır
    assert istemci.get(f'{PF}/{pid}/oneri', headers=ali).json()['ayrinti']['varliklar']
