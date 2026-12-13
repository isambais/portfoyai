"""Sızıntı testleri: model karar anında GELECEKTEN hiçbir bilgi görmemeli (NFR-027, NFR-030)."""
import hashlib, json
import numpy as np
import pandas as pd
import pytest

from rl.oznitelik import ham_oznitelikler, egitim_istatistigi


# ── 1) Makro: karar anında yalnız AÇIKLANMIŞ değer kullanılır ──────────────────
def test_makro_point_in_time(clean):
    uzun = pd.read_parquet(clean / 'makro_uzun.parquet')
    gun = pd.read_parquet(clean / 'makro_gunluk.parquet')
    karar = pd.DataFrame({'karar': gun.index + pd.Timedelta(hours=18, minutes=30)})

    for seri in uzun['seri'].unique():
        s = uzun[uzun['seri'] == seri].sort_values(['available_at', 'gozlem'])
        beklenen = pd.merge_asof(karar, s[['available_at', 'deger']],
                                 left_on='karar', right_on='available_at', direction='backward')['deger']
        assert np.allclose(beklenen.to_numpy(), gun[seri].to_numpy(), equal_nan=True), \
            f'{seri}: günlük tabloda karar anında henüz açıklanmamış bir değer var!'


# ── 2) Öznitelikler: geleceği bozunca geçmiş değişmemeli ─────────────────────
def _gelecegi_boz(px, t, seed=0):
    rng = np.random.default_rng(seed)
    bozuk = px.copy()
    gelecek = bozuk.index > t
    bozuk.loc[gelecek] = bozuk.loc[gelecek].to_numpy() * rng.uniform(0.5, 2.0, size=bozuk.loc[gelecek].shape)
    return bozuk


@pytest.fixture(scope='module')
def px(clean):
    return pd.read_parquet(clean / 'prices_try.parquet').loc['2011':'2022']


@pytest.mark.parametrize('t', ['2015-06-30', '2020-12-31', '2022-06-30'])
def test_oznitelik_gelecegi_gormez(px, t):
    t = px.index[px.index <= t][-1]
    F1 = ham_oznitelikler(px)
    F2 = ham_oznitelikler(_gelecegi_boz(px, t))
    for ad in F1:
        pd.testing.assert_frame_equal(F1[ad].loc[:t], F2[ad].loc[:t], obj=ad)


def test_olcekleme_yalniz_egitimden(px):
    """Doğrulama dönemini bozmak ölçekleme istatistiğini değiştirmemeli."""
    a = egitim_istatistigi(ham_oznitelikler(px))
    b = egitim_istatistigi(ham_oznitelikler(_gelecegi_boz(px, pd.Timestamp('2020-12-31'))))
    for k in a:
        assert np.allclose(a[k], b[k]), k


def test_dedektor_sizintiyi_yakalar(px):
    """Testin testi: kasıtlı sızıntılı bir öznitelik (yarının getirisi) YAKALANMALI."""
    sizintili = lambda p: {'yarin': np.log(p).diff().shift(-1)}
    t = px.index[1500]
    a, b = sizintili(px), sizintili(_gelecegi_boz(px, t))
    assert not a['yarin'].loc[:t].equals(b['yarin'].loc[:t]), 'Dedektör sızıntıyı göremedi!'


# ── 3) Bölme ve test kilidi ───────────────────────────────────────────────────
def test_bolumler_sirali_ve_ayrik(splits, config):
    eg = pd.read_parquet(splits / 'egitim' / 'prices_try.parquet').index
    dg = pd.read_parquet(splits / 'dogrulama' / 'prices_try.parquet').index
    test_bas = pd.Timestamp(json.loads((config / 'test_muhur.json').read_text(encoding='utf-8'))['aralik'][0])
    assert eg.max() < dg.min()
    assert dg.max() < test_bas


def test_motor_test_bolumunu_reddeder():
    from backtest.motor import yukle
    with pytest.raises(AssertionError):
        yukle('test')


def test_test_dosyalari_muhurle_ayni(splits, config):
    """Yalnız dosya baytlarının hash'i: test verisi açılıp OKUNMAZ."""
    muhur = json.loads((config / 'test_muhur.json').read_text(encoding='utf-8'))
    for ad, h in muhur['dosyalar'].items():
        bayt = hashlib.sha256((splits / 'test' / ad).read_bytes()).hexdigest()[:16]
        assert bayt == h['bayt'], f'{ad}: test dosyası mühürden sonra değişmiş!'