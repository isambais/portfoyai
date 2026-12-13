"""Ön-eğitim kayıpları: maskeleme (yerel ayrıntı) + karşıt öğrenme (bütün)."""
import torch
import torch.nn.functional as F


def rastgele_maske(B: int, n: int, oran: float, device=None, uretec: torch.Generator | None = None) -> torch.Tensor:
    """Her satırda TAM k = round(n × oran) parça kapalı (B, n) bool maske."""
    k = max(1, round(n * oran))
    skor = torch.rand(B, n, device=device, generator=uretec)
    idx = skor.argsort(dim=1)[:, :k]
    m = torch.zeros(B, n, dtype=torch.bool, device=device)
    m.scatter_(1, idx, True)
    return m


def nt_xent(z1: torch.Tensor, z2: torch.Tensor, sicaklik: float = 0.1) -> torch.Tensor:
    """Karşıt kayıp (InfoNCE): i. satırın eşi diğer görünümün i. satırı; geri kalan B−1 satır 'yabancı'."""
    z1, z2 = F.normalize(z1, dim=1), F.normalize(z2, dim=1)
    benzerlik = z1 @ z2.T / sicaklik                       # (B, B)
    dogru = torch.arange(z1.shape[0], device=z1.device)
    return (F.cross_entropy(benzerlik, dogru) + F.cross_entropy(benzerlik.T, dogru)) / 2


def toplam_kayip(model, x: torch.Tensor, oran: float = 0.4, lam: float = 0.1, sicaklik: float = 0.1,
                 gurultu: float = 0.1, hedef: str = 'mutlak') -> tuple[torch.Tensor, dict]:
    """İki görünüm: farklı rastgele maske (+ küçük gürültü). Kayıp = MSE(kapalı parçalar) + λ · InfoNCE.

    hedef='isaretli': kapalı parçanın getirileri (v1 — yön tahmin edilemediği için öğrenilemedi)
    hedef='mutlak'  : kapalı parçanın |getiri|'leri = o haftanın oynaklığı (v2 — oynaklık kümelenir)
    """
    assert hedef in ('isaretli', 'mutlak')
    B, n = x.shape[0], model.n
    hedef_ = model.parcala(x)                                              # (B, 12, 5)
    if hedef == 'mutlak':
        hedef_ = hedef_.abs()
    m1, m2 = rastgele_maske(B, n, oran, x.device), rastgele_maske(B, n, oran, x.device)
    x2 = x + gurultu * model.olcek * torch.randn_like(x)                   # ikinci görünüm: hafif gürültülü

    h1, h2 = model(x, m1), model(x2, m2)
    hata1 = ((model.yeniden_kur(h1) - hedef_) ** 2).mean(dim=-1)            # (B, 12)
    hata2 = ((model.yeniden_kur(h2) - hedef_) ** 2).mean(dim=-1)
    mse = (hata1[m1].mean() + hata2[m2].mean()) / 2                        # YALNIZ kapalı parçalar

    nce = nt_xent(model.projeksiyon(h1.mean(1)), model.projeksiyon(h2.mean(1)), sicaklik)
    return mse + lam * nce, {'mse': mse.item(), 'nce': nce.item()}
