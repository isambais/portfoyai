"""Günlük zamanlayıcı (İP8, NFR-004): her gün 19:15'te (İstanbul) günlük zinciri çalıştırır.

Zincir (`python -m app.fiyat.guncelle`): fiyatlar → makro → otomatik para → onaylı öneriler → emirler → yeni öneriler
→ bildirimler → günlük portföy değerleri. Ayrı bir süreçte çalışır: takılırsa ZAMAN_ASIMI sonunda durdurulur,
çökse bile zamanlayıcı ayakta kalır ve ertesi gün yine dener.

Çalıştırma:  python -m app.zamanlayici            (docker compose'ta 'zamanlayici' servisi)
             python -m app.zamanlayici --simdi    (beklemeden bir kez çalıştır ve çık)
Kaçırılan koşu: başlarken bugünün saati geçmiş ve bugün başarılı koşu yoksa hemen çalıştırır (bilgisayar kapalıydıysa).
Her koşu logs/zamanlayici.jsonl'a bir satır yazar (başlangıç, süre, sonuç, çıktının son satırları).
"""
import asyncio
import json
import logging
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

from app.core.kayit import LOG_KLASORU, kur
from app.emir.hesap import ISTANBUL

SAAT, DAKIKA = 19, 15                  # Yahoo günlük çubuğu 19:00'dan sonra kesin (fiyat/guncelle.KAPANIS_SAATI)
ZAMAN_ASIMI = 45 * 60                  # NFR-004 hedefi 15 dk; Yahoo istek sınırında yeniden denemeler uzatabilir
KAYIT = LOG_KLASORU / 'zamanlayici.jsonl'
BACKEND = Path(__file__).resolve().parents[1]
log = logging.getLogger('zamanlayici')


def sonraki_an(simdi: datetime) -> datetime:
    hedef = simdi.replace(hour=SAAT, minute=DAKIKA, second=0, microsecond=0)
    return hedef if hedef > simdi else hedef + timedelta(days=1)


def son_basarili() -> datetime | None:
    if not KAYIT.exists():
        return None
    son = None
    for satir in KAYIT.read_text(encoding='utf-8').splitlines():
        try:
            k = json.loads(satir)
        except json.JSONDecodeError:
            continue
        # Aynı dosyaya log satırları da yazılır ("günlük zincir bitti: basarili", içinde 'baslangic' yok): onları atla
        if isinstance(k, dict) and k.get('sonuc') == 'basarili' and k.get('baslangic'):
            try:
                son = datetime.fromisoformat(k['baslangic'])
            except ValueError:
                continue
    return son


def kacirildi_mi(simdi: datetime, son: datetime | None) -> bool:
    """Bugünün koşu saati geçtiyse ve o saatten sonra başarılı koşu yoksa: kaçırılmış."""
    bugun_hedef = simdi.replace(hour=SAAT, minute=DAKIKA, second=0, microsecond=0)
    return simdi >= bugun_hedef and (son is None or son < bugun_hedef)


async def kos() -> dict:
    bas = datetime.now(ISTANBUL)
    t0 = time.monotonic()
    log.info('günlük zincir başladı', extra={'is': 'gunluk'})
    p = await asyncio.create_subprocess_exec(sys.executable, '-u', '-m', 'app.fiyat.guncelle', cwd=BACKEND,
                                             stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        cikti, _ = await asyncio.wait_for(p.communicate(), ZAMAN_ASIMI)
        sonuc = 'basarili' if p.returncode == 0 else f'hata (çıkış kodu {p.returncode})'
    except TimeoutError:
        p.kill()
        cikti, sonuc = (await p.communicate())[0], 'zaman_asimi'
    satirlar = [s for s in cikti.decode('utf-8', 'replace').splitlines()
                if s.strip() and 'possibly delisted' not in s and 'Failed download' not in s]
    k = dict(baslangic=bas.isoformat(timespec='seconds'), sure_sn=round(time.monotonic() - t0, 1), sonuc=sonuc,
             son_satirlar=satirlar[-25:])
    LOG_KLASORU.mkdir(exist_ok=True)
    with KAYIT.open('a', encoding='utf-8') as f:
        f.write(json.dumps(k, ensure_ascii=False) + '\n')
    (log.info if sonuc == 'basarili' else log.error)(
        f"günlük zincir bitti: {sonuc} ({k['sure_sn']} sn)", extra={'is': 'gunluk', 'sonuc': sonuc})
    return k


async def ana(bir_kez: bool = False):
    kur('zamanlayici')
    if bir_kez:
        await kos()
        return
    if kacirildi_mi(datetime.now(ISTANBUL), son_basarili()):
        log.info('bugünkü koşu kaçırılmış, hemen çalıştırılıyor', extra={'is': 'gunluk'})
        await kos()
    while True:
        simdi = datetime.now(ISTANBUL)
        hedef = sonraki_an(simdi)
        log.info(f'sonraki koşu: {hedef:%Y-%m-%d %H:%M}', extra={'is': 'gunluk'})
        await asyncio.sleep((hedef - simdi).total_seconds())
        await kos()


if __name__ == '__main__':
    asyncio.run(ana(bir_kez='--simdi' in sys.argv))
