"""PatchTST kodlayıcı ve kayıp testleri (CPU, küçük model). torch yoksa (CI) atlanır."""
import pytest

torch = pytest.importorskip('torch')

from ozdenetim.kayip import nt_xent, rastgele_maske, toplam_kayip   # noqa: E402
from ozdenetim.model import PatchTSTKodlayici                          # noqa: E402


@pytest.fixture
def model():
    torch.manual_seed(0)
    return PatchTSTKodlayici(d=32, katman=2, baslik=2, ileri=64, dropout=0.0)


@pytest.fixture
def x():
    torch.manual_seed(1)
    return 0.02 * torch.randn(16, 60)


def test_sekiller(model, x):
    assert model.parcala(x).shape == (16, 12, 5)
    assert model(x).shape == (16, 12, 32)
    assert model.yeniden_kur(model(x)).shape == (16, 12, 5)
    assert model.temsil(x).shape == (16, 32)


def test_maske_tam_oran():
    m = rastgele_maske(100, 12, 0.4)
    assert (m.sum(dim=1) == 5).all()                    # round(12 × 0,4) = 5, her satırda aynı


def test_maskelenen_parca_bilgisi_gercekten_gizli(model, x):
    """Kapalı parçanın İÇERİĞİ değişse de çıktı değişmemeli: model o parçayı göremiyor."""
    model.eval()
    m = torch.zeros(16, 12, dtype=torch.bool)
    m[:, 3] = True                                      # 4. parça (gün 15–19) kapalı
    x2 = x.clone()
    x2[:, 15:20] += 1.0                                 # kapalı parçayı tamamen değiştir
    assert torch.allclose(model(x, m), model(x2, m), atol=1e-6)
    assert not torch.allclose(model(x), model(x2), atol=1e-3)    # maskesizken fark görülür


def test_ntxent_esler_benzerse_dusuk():
    z = torch.randn(32, 8)
    assert nt_xent(z, z) < nt_xent(z, torch.randn(32, 8))


def test_kayip_geri_yayilir_ve_azalir(model, x):
    """Küçük bir yığında 60 adım: kayıp düşmeli (öğrenebiliyor mu?)."""
    torch.manual_seed(2)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3)
    ilk = None
    for _ in range(60):
        kayip, parca = toplam_kayip(model, x)
        opt.zero_grad()
        kayip.backward()
        opt.step()
        ilk = ilk if ilk is not None else kayip.item()
    assert torch.isfinite(kayip) and kayip.item() < ilk
