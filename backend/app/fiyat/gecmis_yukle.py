"""Veri hattının temiz fiyatlarını (data/clean, 2010–2025) prices_daily tablosuna yükler.

Çalıştırma (backend/ klasöründe):  python -m app.fiyat.gecmis_yukle
Tekrar çalıştırmak güvenlidir: var olan günler değişmez (ON CONFLICT DO NOTHING).

  close_try  = prices_try.parquet (modellerin kullandığı TL fiyat; sermaye artırımı düzeltmeli)
  close      = orijinal para birimi (USD varlıklar ÷ USD/TRY; altın/gümüş gram → ons)
  quality    = 'ok'     o gün gerçek fiyat var (tradable_mask) → işlem yapılabilir
               'filled' son bilinen fiyatla dolduruldu → yalnız değerleme için

Not: Bu, uygulamanın piyasa verisidir; model değerlendirmesi değildir. Test mührü (data/splits/test)
okunmaz ve hiçbir model bu tabloyla değerlendirilmez.
"""
import asyncio

import pandas as pd

from app.fiyat import depo
from app.fiyat.donustur import orijinale_cevir

TEMIZ = depo.PROJE / 'data' / 'clean'


def kayitlara_cevir(try_px: pd.DataFrame, mask: pd.DataFrame, harita: pd.DataFrame, run_id: int) -> list[tuple]:
    usd = [t for t in harita.index if harita.at[t, 'para'] == 'USD']
    orj = orijinale_cevir(try_px, usd)
    kayit = []
    for t in try_px.columns:
        if t not in harita.index:
            continue
        aid = int(harita.at[t, 'asset_id'])
        s, o, m = try_px[t], orj[t], mask[t].reindex(try_px.index).fillna(False)
        for d in s.index[s.notna().to_numpy()]:
            kayit.append((aid, d.date(), depo.ondalik(o[d]), depo.ondalik(s[d]), 'ok' if m[d] else 'filled', run_id))
    return kayit


async def yukle(b, try_px: pd.DataFrame, mask: pd.DataFrame, kaynak: str = 'data/clean/prices_try.parquet') -> int:
    harita = await depo.varlik_haritasi(b)
    run_id = await depo.cekim_ac(b, kaynak)
    try:
        n = await depo.satirlari_yaz(b, kayitlara_cevir(try_px, mask, harita, run_id))
    except Exception as e:
        await depo.cekim_kapat(b, run_id, 'failed', 0, hata=type(e).__name__)
        raise
    await depo.cekim_kapat(b, run_id, 'ok', n)
    return n


async def _ana():
    try_px = pd.read_parquet(TEMIZ / 'prices_try.parquet')
    mask = pd.read_parquet(TEMIZ / 'tradable_mask.parquet')
    b = await depo.baglan()
    try:
        n = await yukle(b, try_px, mask)
        toplam = await b.fetchval('SELECT count(*) FROM prices_daily WHERE is_current')
        ilk, son = await b.fetchrow('SELECT min(trade_date), max(trade_date) FROM prices_daily WHERE is_current')
    finally:
        await b.close()
    print(f'Yeni eklenen: {n:,} satır · tabloda toplam: {toplam:,} · {ilk} → {son}')


if __name__ == '__main__':
    asyncio.run(_ana())
