"""İP5: varlıklar arası Transformer + KAN karar başlığı (stable-baselines3 öznitelik çıkarıcısı).

Gözlem (ortam.py): her varlık için k öznitelik + evren üyeliği + mevcut ağırlık → (n × (k+2)) düzleştirilmiş.
Burada her varlık bir token olur:

    token (k+2) → Linear → d ─┐
                              ├─ Transformer (varlıklar arası dikkat; evren dışı varlıklar maskelenir)
                              └─ KAN (2 katman, her token için ayrı ayrı) → varlık başına m öznitelik
    çıktı = (n · m) düzleştirilmiş → SB3'ün aktör/kritik başları

Konum kodlaması YOK: model varlık sırasına eşdeğişkendir (sırayı karıştırınca çıktı da aynı şekilde karışır).
KAN katmanı FastKAN tarzıdır (B-spline yerine Gauss tabanları): teknoloji yığınındaki B planı, hızlı ve kararlı.
"""
import torch
from torch import nn
from stable_baselines3.common.torch_layers import BaseFeaturesExtractor


class KANKatmani(nn.Module):
    """y_j = Σ_i φ_ij(x_i): her (girdi, çıktı) çifti için öğrenilebilir tek değişkenli fonksiyon.

    φ_ij(x) = Σ_g c_ijg · exp(−((x̂ − μ_g)/h)²)  +  w_ij · SiLU(x)      (x̂ = LayerNorm(x))
    Gauss tabanlarının katsayıları c öğrenilir; SiLU yolu MLP'ye benzer bir 'taban' sağlar.
    """

    def __init__(self, giris: int, cikis: int, izgara: int = 8, aralik=(-2.0, 2.0)):
        super().__init__()
        self.norm = nn.LayerNorm(giris)
        self.register_buffer('merkez', torch.linspace(aralik[0], aralik[1], izgara))
        self.h = (aralik[1] - aralik[0]) / (izgara - 1)
        self.spline = nn.Linear(giris * izgara, cikis, bias=False)
        self.taban = nn.Linear(giris, cikis)

    def forward(self, x):
        z = self.norm(x)
        phi = torch.exp(-((z.unsqueeze(-1) - self.merkez) / self.h) ** 2)      # (..., giris, izgara)
        return self.spline(phi.flatten(-2)) + self.taban(nn.functional.silu(x))


class VarlikTransformerKAN(BaseFeaturesExtractor):
    def __init__(self, observation_space, n: int, d: int = 64, katman: int = 2, baslik: int = 4,
                 kan_gizli: int = 16, kan_cikis: int = 8, izgara: int = 8):
        super().__init__(observation_space, features_dim=n * kan_cikis)
        self.n = n
        self.k = observation_space.shape[0] // n                                  # öznitelik + üyelik + ağırlık
        assert self.n * self.k == observation_space.shape[0]
        self.giris = nn.Linear(self.k, d)
        kat = nn.TransformerEncoderLayer(d, baslik, 2 * d, dropout=0.0, activation='gelu',
                                         batch_first=True, norm_first=True)
        self.kodlayici = nn.TransformerEncoder(kat, katman, enable_nested_tensor=False)
        self.kan = nn.Sequential(KANKatmani(d, kan_gizli, izgara), KANKatmani(kan_gizli, kan_cikis, izgara))

    def forward(self, gozlem):
        x = gozlem.view(gozlem.shape[0], self.n, self.k)
        uye = x[..., self.k - 2] > 0.5                                            # evrende mi
        bos = ~uye.any(dim=1, keepdim=True)                                       # evren tamamen boşsa maskeleme
        maske = ~(uye | bos)                                                      # True = dikkat edilmez
        h = self.kodlayici(self.giris(x), src_key_padding_mask=maske)
        return self.kan(h).flatten(1)
