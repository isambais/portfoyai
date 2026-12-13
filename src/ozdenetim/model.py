"""PatchTST kodlayıcı (öz-denetimli ön-eğitim için).

Akış:  60 getiri → ölçekle → 12 × 5 parça → doğrusal gömme (+ konum) → [maske jetonu]
       → Transformer kodlayıcı → 12 × d gizli durum
         ├─ yeniden_kur : her parçanın 5 değerini tahmin eder (maskeleme kaybı)
         └─ temsil      : parçaların ortalaması → d boyutlu embedding (ajan bunu görecek)

Ölçekleme bilerek PENCERE BAŞINA değil (RevIN değil), sabit bir sayıyla yapılır:
pencere başına normalize etseydik oynaklık seviyesi silinirdi; oysa "piyasa sakin mi,
fırtınalı mı?" bilgisi portföy kararı için en önemli bilgilerden biri.
"""
import torch
from torch import nn


class PatchTSTKodlayici(nn.Module):
    def __init__(self, pencere: int = 60, parca: int = 5, d: int = 128, katman: int = 3, baslik: int = 4,
                 ileri: int = 256, dropout: float = 0.1, proj: int = 64, olcek: float = 0.02):
        super().__init__()
        assert pencere % parca == 0, 'pencere, parça uzunluğuna tam bölünmeli'
        self.pencere, self.parca, self.n = pencere, parca, pencere // parca
        self.register_buffer('olcek', torch.tensor(float(olcek)))       # eğitim verisinin getiri std'si

        self.gomme = nn.Linear(parca, d)
        self.konum = nn.Parameter(torch.randn(1, self.n, d) * 0.02)
        self.maske_jetonu = nn.Parameter(torch.randn(1, 1, d) * 0.02)
        katman_ = nn.TransformerEncoderLayer(d, baslik, ileri, dropout, activation='gelu',
                                             batch_first=True, norm_first=True)
        self.kodlayici = nn.TransformerEncoder(katman_, katman, enable_nested_tensor=False)
        self.norm = nn.LayerNorm(d)
        self.yeniden = nn.Linear(d, parca)                                 # maskeleme başı
        self.projeksiyon = nn.Sequential(nn.Linear(d, d), nn.GELU(), nn.Linear(d, proj))   # karşıt baş

    def parcala(self, x: torch.Tensor) -> torch.Tensor:
        """(B, 60) → ölçeklenmiş (B, 12, 5)."""
        x = (x / self.olcek).clamp(-10, 10)                               # 10 std'den uç değerler kırpılır
        return x.reshape(x.shape[0], self.n, self.parca)

    def forward(self, x: torch.Tensor, maske: torch.Tensor | None = None) -> torch.Tensor:
        """x: (B, 60) log getiri · maske: (B, 12) bool, True = kapalı parça → (B, 12, d)."""
        z = self.gomme(self.parcala(x))
        if maske is not None:
            z = torch.where(maske.unsqueeze(-1), self.maske_jetonu.expand_as(z), z)
        return self.norm(self.kodlayici(z + self.konum))

    def yeniden_kur(self, h: torch.Tensor) -> torch.Tensor:
        """(B, 12, d) → (B, 12, 5): her parçanın ölçekli getirileri."""
        return self.yeniden(h)

    @torch.no_grad()
    def temsil(self, x: torch.Tensor) -> torch.Tensor:
        """Maskesiz pencere → (B, d) embedding. Ajanın göreceği şey budur."""
        return self.forward(x).mean(dim=1)
