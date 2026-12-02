"""Test setine kontrollü erişim (NFR-030).

Test verisi yalnızca bu fonksiyonla okunur: her okuma mühürle doğrulanır ve loglanır.
"""
from pathlib import Path
import csv, getpass, hashlib, json
from datetime import datetime, timezone
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
TEST = ROOT / 'data' / 'splits' / 'test'
MUHUR = ROOT / 'config' / 'test_muhur.json'
LOG = TEST / 'erisim_log.csv'


def test_oku(tablo: str, neden: str) -> pd.DataFrame:
    if len(neden.strip()) < 10:
        raise ValueError('Test setini neden okuduğunu en az 10 karakterle yaz.')

    df = pd.read_parquet(TEST / f'{tablo}.parquet')
    icerik = hashlib.sha256(pd.util.hash_pandas_object(df, index=True).values.tobytes()).hexdigest()[:16]
    beklenen = json.loads(MUHUR.read_text(encoding='utf-8'))['dosyalar'][f'{tablo}.parquet']['icerik']
    if icerik != beklenen:
        raise RuntimeError(f'Mühür bozuk: {tablo} — test verisi değişmiş!')

    yeni = not LOG.exists()
    with LOG.open('a', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        if yeni:
            w.writerow(['zaman_utc', 'kullanici', 'tablo', 'neden'])
        w.writerow([datetime.now(timezone.utc).isoformat(timespec='seconds'),
                    getpass.getuser(), tablo, neden])
    return df
