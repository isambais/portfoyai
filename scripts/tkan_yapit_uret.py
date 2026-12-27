"""SAC-TKAN canlı çıkarımı için yapıtları üretir (backend/app/oneri/tkan/) ve doğrulama sonucunu ONNX ile yeniden üretir.

Çalıştırma (proje kökünde, torch kurulu ortamda):  python scripts/tkan_yapit_uret.py
Beklenen: doğrulama USD Sharpe ≈ 0,594 (config/tkan_metrikler.csv, seed 0)."""
import sys, json
from pathlib import Path
import numpy as np, pandas as pd, torch, onnxruntime as ort
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / 'src'))
from backtest.motor import yukle, evren, metrikler
from rl.ortam import PortfoyOrtami
from rl.oznitelik import ham_oznitelikler, egitim_istatistigi, olcekle
from ozdenetim.veri import pencereler
from ozdenetim.model import PatchTSTKodlayici
from ozdenetim.gozlem import pca_ogren, pca_uygula, yerlestir, gecerli_maske, yumusat
torch.set_num_threads(2)

egitim, dogrulama = yukle('egitim'), yukle('dogrulama')
E_eg, E_dg = evren(egitim), evren(dogrulama)
GECMIS = pd.concat([egitim['prices_try'], dogrulama['prices_try']])[E_eg.columns]
F = ham_oznitelikler(GECMIS); istat = egitim_istatistigi(F); X4 = olcekle(F, istat); n_eg = len(E_eg)
ssl = json.loads((ROOT / 'config' / 'ozdenetim_v2.json').read_text(encoding='utf-8'))
kod = PatchTSTKodlayici(**ssl['ayar'], olcek=ssl['olcek']); kod.load_state_dict(torch.load(ROOT / ssl['model_dosyasi'], map_location='cpu')); kod.eval()
Xp, meta = pencereler(GECMIS)
with torch.no_grad():
    Z = torch.cat([kod.temsil(torch.from_numpy(Xp[i:i + 4096])) for i in range(0, len(Xp), 4096)]).numpy()
pca = pca_ogren(Z[(meta.bitis <= '2020-12-31').to_numpy()], 8)
S = yerlestir(pca_uygula(Z, pca), meta, GECMIS.index, GECMIS.columns)
GECERLI = gecerli_maske(meta, GECMIS.index, GECMIS.columns)
g_eg = GECERLI[:n_eg] & E_eg.to_numpy()
S_y = yumusat(S, GECERLI, L=5); sd = S_y[:n_eg][g_eg].std(axis=0)
S_y = np.clip(S_y / sd, -5, 5).astype(np.float32) * GECERLI[..., None]
X_y = np.concatenate([X4, S_y], axis=2)

# ── ONNX politika ile doğrulama backtest'i ──
pol = ort.InferenceSession(str(ROOT / 'data/models/onnx/SAC-TKAN.onnx'))
class M:
    def predict(self, o, deterministic=True):
        return pol.run(None, {'gozlem': o[None].astype(np.float32)})[0][0], None
env = PortfoyOrtami(dogrulama, E_dg, X_y[n_eg:], bant=0.10, sicaklik=1.0)
obs, _ = env.reset(); deg, dev, bitti = [1.0], [0.0], False
while not bitti:
    a, _ = M().predict(obs); obs, _, bitti, _, info = env.step(a); deg.append(info['deger']); dev.append(info['devir'])
r = pd.DataFrame({'deger': deg, 'devir': dev}, index=E_dg.index)
print(metrikler(r, dogrulama, 'onnx').loc['USD', ['sharpe', 'devir_yillik']].to_dict(), '(beklenen 0.5943 / 28.53)')

# ── Yapıtlar ──
CIK = ROOT / 'backend' / 'app' / 'oneri' / 'tkan'; CIK.mkdir(exist_ok=True)
import shutil; shutil.copy(ROOT / 'data/models/onnx/SAC-TKAN.onnx', CIK / 'politika.onnx')
class Temsil(torch.nn.Module):
    def __init__(s, k): super().__init__(); s.k = k
    def forward(s, x): return s.k(x).mean(dim=1)
torch.onnx.export(Temsil(kod), (torch.zeros(1, 60),), CIK / 'kodlayici.onnx', input_names=['pencere'], output_names=['temsil'],
                  opset_version=17, dynamic_axes={'pencere': {0: 'b'}, 'temsil': {0: 'b'}}, dynamo=False)
ko = ort.InferenceSession(str(CIK / 'kodlayici.onnx'))
print('kodlayıcı ONNX farkı:', float(np.abs(ko.run(None, {'pencere': Xp[:512]})[0] - Z[:512]).max()))
np.savez(CIK / 'gozlem.npz', sutunlar=np.array(list(E_eg.columns)), hisse=np.array([c.endswith('.IS') for c in E_eg.columns]),
         oz_ad=np.array(list(istat)), oz_mu=np.array([v[0] for v in istat.values()]), oz_sd=np.array([v[1] for v in istat.values()]),
         pca_mu=pca['mu'], pca_V=pca['V'], pca_sd=pca['sd'], ssl_sd=sd)
print('Yapıtlar:', CIK)
