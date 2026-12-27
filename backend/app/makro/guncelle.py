"""TCMB EVDS'ten yeni makro gözlemler (TÜFE, fonlama maliyeti, USD/TRY) → macro_values.

Çalıştırma (backend/ klasöründe):  python -m app.makro.guncelle
Fiyat güncellemesiyle (python -m app.fiyat.guncelle) birlikte kendiliğinden çalışır.

Anahtar: proje kökündeki .env dosyasında EVDS_API_KEY (ya da aynı adlı ortam değişkeni). Anahtar hiçbir
yere yazılmaz, yazdırılmaz; yalnız EVDS'e giden isteğin 'key' başlığında kullanılır.
EVDS tek istekte en fazla 1000 satır döndürür ve fazlasını HATA VERMEDEN keser: seriler yıl yıl çekilir,
her yanıt < 1000 satır mı diye kontrol edilir (defter 06 ile aynı).
"""
import asyncio
import hashlib
import json
import os
import re
from datetime import date, datetime, timedelta
from typing import Callable

import pandas as pd

from app.fiyat import depo as fdepo
from app.makro import depo

BASE = 'https://evds3.tcmb.gov.tr/igmevdsms-dis/'
SINIR = 1000
GERI_GUN = 75            # son dönemden geriye pay: geç açıklanan / düzeltilen son gözlemler de yeniden istenir
HAM_KOK = fdepo.PROJE / 'data' / 'raw' / 'evds' / 'gunluk'


def _anahtar() -> str:
    if os.environ.get('EVDS_API_KEY'):
        return os.environ['EVDS_API_KEY']
    env = fdepo.PROJE / '.env'
    if env.exists():
        for satir in env.read_text(encoding='utf-8').splitlines():
            if satir.strip().startswith('EVDS_API_KEY='):
                return satir.split('=', 1)[1].strip()
    raise RuntimeError('EVDS_API_KEY bulunamadı (proje kökündeki .env dosyasına ekleyin)')


def evds_indir(kod: str, bas: date, bit: date) -> bytes:
    import requests
    url = f"{BASE}series={kod}&startDate={bas:%d-%m-%Y}&endDate={bit:%d-%m-%Y}&type=json"
    r = requests.get(url, headers={'key': _anahtar()}, timeout=120)
    r.raise_for_status()
    return r.content


def cozumle(icerik: bytes, kod: str, ad: str) -> pd.DataFrame:
    """EVDS JSON → seri, gozlem, deger, available_at."""
    items = json.loads(icerik)['items']
    if len(items) >= SINIR:
        raise RuntimeError(f'{kod}: {len(items)} satır — EVDS sınırına takıldı, veri kesilmiş olabilir')
    df = pd.DataFrame(items)
    if df.empty or kod.replace('.', '_') not in df:
        return pd.DataFrame(columns=['seri', 'gozlem', 'deger', 'available_at'])
    df = df[['Tarih', kod.replace('.', '_')]].copy()
    df.columns = ['tarih', 'deger']
    fmt = '%d-%m-%Y' if re.match(r'\d+-\d+-\d{4}$', str(df['tarih'].iloc[0])) else '%Y-%m'
    df['gozlem'] = pd.to_datetime(df['tarih'], format=fmt)
    df['deger'] = pd.to_numeric(df['deger'], errors='coerce')
    df = df.dropna(subset=['deger'])
    df['seri'] = ad
    df['available_at'] = depo.SERILER[ad][3](pd.DatetimeIndex(df['gozlem']))
    return df[['seri', 'gozlem', 'deger', 'available_at']]


async def guncelle(b, indir: Callable = evds_indir, bugun: date | None = None, ham_kok=HAM_KOK) -> dict:
    bugun = bugun or date.today()
    ids = await depo.seri_idleri(b)
    son = dict(await b.fetch('SELECT s.code, max(v.period) FROM macro_values v JOIN macro_series s '
                             'ON s.id = v.series_id GROUP BY s.code'))
    run_id = await b.fetchval("INSERT INTO fetch_runs (source) VALUES ('evds') RETURNING id")
    klasor = ham_kok / datetime.now().strftime('%Y-%m-%d_%H%M%S_%f')
    klasor.mkdir(parents=True)
    parcalar, log = [], []
    try:
        for ad, (kod, *_rest) in depo.SERILER.items():
            if ad == 'tufe' and son.get(kod) and son[kod] >= date(2026, 1, 1):
                continue                                        # arşiv seri: Ocak 2026'dan sonra yayımlanmıyor
            ilk = date(2024, 12, 1) if ad == 'tufe2025' else date(2010, 1, 1)   # yeni seri: zincir için 2025 yeterli
            bas = (son.get(kod) or ilk) - timedelta(days=GERI_GUN)
            for yil in range(bas.year, bugun.year + 1):          # yıl yıl: 1000 satır sınırı
                a, z = max(bas, date(yil, 1, 1)), min(bugun, date(yil, 12, 31))
                icerik = indir(kod, a, z)
                dosya = f'{ad}_{yil}.json'
                (klasor / dosya).write_bytes(icerik)
                log.append(dict(seri=kod, yil=yil, dosya=dosya, sha256=hashlib.sha256(icerik).hexdigest()))
                parcalar.append(cozumle(icerik, kod, ad))
    except Exception as e:
        await fdepo.cekim_kapat(b, run_id, 'failed', 0, hata=f'{type(e).__name__}: {e}'[:300])
        return dict(durum='failed', hata=f'{type(e).__name__}: {e}'[:300])
    (klasor / 'manifest.json').write_text(json.dumps(dict(source='TCMB EVDS', base_url=BASE,
                                                          cekildi=datetime.now().isoformat(timespec='seconds'),
                                                          dosyalar=log), indent=2, ensure_ascii=False), encoding='utf-8')
    dolu = [x for x in parcalar if not x.empty]             # boş yıllar (ör. yeni yılın ilk günü) birleştirilmez
    uzun = (pd.concat(dolu, ignore_index=True).drop_duplicates(['seri', 'gozlem']) if dolu
            else pd.DataFrame(columns=['seri', 'gozlem', 'deger', 'available_at']))
    n = await depo.yaz(b, ids, uzun, run_id)
    try:
        raw = klasor.relative_to(fdepo.PROJE).as_posix()
    except ValueError:
        raw = str(klasor)
    await fdepo.cekim_kapat(b, run_id, 'ok', n, raw_path=raw)
    yeni_son = dict(await b.fetch('SELECT s.code, max(v.period) FROM macro_values v JOIN macro_series s '
                                  'ON s.id = v.series_id GROUP BY s.code'))
    return dict(durum='ok', eklenen=n, son=yeni_son, ham=raw)


async def _ana():
    b = await fdepo.baglan()
    try:
        s = await guncelle(b)
    finally:
        await b.close()
    if s['durum'] == 'failed':
        print('❌ EVDS çekimi başarısız:', s['hata'])
        return
    print(f"Makro · yeni gözlem: {s['eklenen']} · son dönemler: " +
          ', '.join(f'{k} {v}' for k, v in sorted(s['son'].items())))


if __name__ == '__main__':
    asyncio.run(_ana())
