"""Model kaydı (model_versions). Model dosyaları MLflow yerine projede tutulur (mlflow_run_id = 'yerel')."""
from datetime import date, datetime, timezone
import json

from sqlalchemy import text

# kod → (semver, durum, görünen ad, yapılandırma, doğrulama ölçüleri)
MODELLER = {
    'maks_sharpe': ('v1.1', 'live', 'Markowitz (risk profilli)',
                    dict(tur='markowitz', amac='maks_sharpe', pencere=252, kovaryans='ledoit_wolf', ust=0.40,
                         risk_ayari='minimum_varyans_karisimi', minimum_varyans_payi='lambda / (1 + lambda)',
                         siklik='günlük'),
                    dict(durum='Maks-Sharpe referansının risk profilli demo sürümü; ayrı backtest bekliyor')),
    'sac_tkan': ('v0.1', 'candidate', 'SAC Transformer-KAN (deneysel)',
                 dict(tur='rl', algoritma='SAC', politika='VarlikTransformerKAN', gozlem='4 öznitelik + 8 SSL (yumuşak 5)',
                      sicaklik=1.0, bant=0.10, seed=5, siklik='günlük'),
                 dict(dogrulama_usd_sharpe=0.634, yayin_kapisi='geçemedi (NFR-032: 1/N 0,829, maks-Sharpe 0,890)')),
}
VARSAYILAN = 'maks_sharpe'


async def kaydet(db) -> dict[str, int]:
    """Model kayıtlarını ekler (yoksa) ve {kod: model_versions.id} döner."""
    await db.execute(text("UPDATE model_versions SET status = 'retired' "
                          "WHERE semver = 'v1.0' AND config->>'kod' = 'maks_sharpe' AND status = 'live'"))
    ids = {}
    for kod, (semver, durum, ad, ayar, olcu) in MODELLER.items():
        ids[kod] = await db.scalar(text(
            "INSERT INTO model_versions (semver, mlflow_run_id, artifact_uri, config, metrics, trained_at, data_until, status) "
            "VALUES (:s, 'yerel', :u, CAST(:c AS jsonb), CAST(:m AS jsonb), :t, :d, :st) "
            "ON CONFLICT (semver) DO UPDATE SET config = EXCLUDED.config, metrics = EXCLUDED.metrics RETURNING id"),
            dict(s=semver, u=f'proje:{kod}', c=json.dumps(dict(kod=kod, ad=ad, **ayar), ensure_ascii=False),
                 m=json.dumps(olcu, ensure_ascii=False), t=datetime(2026, 12, 1, tzinfo=timezone.utc),
                 d=date(2025, 12, 31), st=durum))
    return ids


def portfoy_modeli(model_config: dict | None) -> str:
    kod = (model_config or {}).get('model', VARSAYILAN)
    return kod if kod in MODELLER else VARSAYILAN
