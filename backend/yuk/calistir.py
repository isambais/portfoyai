"""Yük testi (İP9 · NFR-042, nicel hedef 3'ün ikinci yarısı): 10, 50, 100, 200 eşzamanlı kullanıcı.

Önce:  python -m yuk.hazirla 200       (ayrı veritabanı + tokenlar)
Sonra: python -m yuk.calistir           (API'yi 8001'de portfoyai_yuk ile kendisi başlatır, sonra kapatır)
Çıktı: docs/raporlar/yuk_testi.md ve yuk/sonuc/*.csv
Hedef: 100 eşzamanlı kullanıcıda p95 < 300 ms. Hepsi tek IP'den geldiği için istek sınırı (NFR-013) bu testte kapalı.
"""
import csv
import os
import platform
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from pathlib import Path

KLASOR = Path(__file__).resolve().parent
BACKEND = KLASOR.parent
RAPOR = BACKEND.parent / 'docs' / 'raporlar' / 'yuk_testi.md'
SONUC = KLASOR / 'sonuc'
SEVIYELER = [10, 50, 100, 200]
SURE = os.environ.get('YUK_SURE', '60s')
PORT = 8001
# Canlıdaki gibi: Docker'da API_WORKERS (varsayılan 2). Bilgisayarda çekirdek sayısına göre en fazla 4.
ISCI = int(os.environ.get('YUK_ISCI', min(4, max(1, (os.cpu_count() or 2) // 2))))


def api_baslat():
    env = dict(os.environ, POSTGRES_DB='portfoyai_yuk', ISTEK_SINIRI='0', KIMLIK_SINIRI='0', ORTAM='test')
    p = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app.main:app', '--port', str(PORT), '--log-level', 'warning',
                          '--workers', str(ISCI)],
                         cwd=BACKEND, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)   # istek logları ekranı doldurmasın
    for _ in range(60):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{PORT}/health', timeout=2)
            return p
        except OSError:
            time.sleep(0.5)
    p.kill()
    raise RuntimeError('API açılmadı')


def toplam(n: int) -> dict:
    with (SONUC / f'{n}_stats.csv').open(encoding='utf-8') as f:
        satirlar = list(csv.DictReader(f))
    t = next(r for r in satirlar if r['Name'] == 'Aggregated')
    return dict(kullanici=n, istek=int(t['Request Count']), hata=int(t['Failure Count']), rps=float(t['Requests/s']),
                p50=float(t['50%']), p95=float(t['95%']), p99=float(t['99%']),
                uclar={r['Name']: float(r['95%']) for r in satirlar if r['Name'] != 'Aggregated'})


def main():
    SONUC.mkdir(exist_ok=True)
    api = api_baslat()
    sonuc = []
    try:
        for n in SEVIYELER:
            print(f'· {n} kullanıcı, {SURE}…', flush=True)
            subprocess.run([sys.executable, '-m', 'locust', '-f', str(KLASOR / 'locustfile.py'), '--headless', '-u', str(n),
                            '-r', str(min(n, 20)), '-t', SURE, '--host', f'http://127.0.0.1:{PORT}', '--csv', str(SONUC / str(n)),
                            '--only-summary', '--loglevel', 'WARNING'], check=False, cwd=KLASOR)   # hata varsa locust 1 döner; tabloya yazılır
            sonuc.append(toplam(n))
            s = sonuc[-1]
            print(f"  {s['istek']} istek · {s['rps']:.1f} istek/sn · p50 {s['p50']:.0f} ms · p95 {s['p95']:.0f} ms · hata {s['hata']}")
    finally:
        api.terminate()
    yuz = next(s for s in sonuc if s['kullanici'] == 100)
    gecti = yuz['p95'] < 300 and yuz['hata'] == 0
    uclar = sorted(sonuc[0]['uclar'])
    satir = ['| Eşzamanlı kullanıcı | İstek | İstek/sn | p50 (ms) | p95 (ms) | p99 (ms) | Hata |', '|---|---|---|---|---|---|---|']
    satir += [f"| {s['kullanici']} | {s['istek']} | {s['rps']:.1f} | {s['p50']:.0f} | **{s['p95']:.0f}** | {s['p99']:.0f} | {s['hata']} |" for s in sonuc]
    uc = ['| Uç nokta | ' + ' | '.join(f"{s['kullanici']} kişi" for s in sonuc) + ' |', '|---|' + '---|' * len(sonuc)]
    uc += [f'| {u} | ' + ' | '.join(f"{s['uclar'].get(u, 0):.0f}" for s in sonuc) + ' |' for u in uclar]
    RAPOR.parent.mkdir(parents=True, exist_ok=True)
    RAPOR.write_text('\n'.join([
        '# Yük Testi (İP9 · NFR-002, NFR-042 · Nicel hedef 3)', '',
        f"> Tarih: {datetime.now():%Y-%m-%d %H:%M} · Makine: {platform.system()} {platform.machine()}, {os.cpu_count()} çekirdek · "
        f'API: {ISCI} uvicorn süreci · PostgreSQL 16 · süre her seviye {SURE} · Locust aynı makinede · `backend/yuk/`', '',
        'Senaryo: her sanal kullanıcı kendi portföyüyle ana sayfa, portföy, öneri ve varlık ekranlarını gezer, aralarda 1–3 sn bekler. '
        'Veri ayrı bir yük testi veritabanındadır (200 kullanıcı, 68 varlık × 300 gün). Bütün istekler tek IP\'den geldiği için '
        'istek sınırı (NFR-013) bu testte kapatıldı.', '',
        '## Sonuç', '', *satir, '',
        f"**Hedef (100 kullanıcıda p95 < 300 ms, hatasız): {'✅ geçti' if gecti else '❌ geçemedi'}** — p95 = {yuz['p95']:.0f} ms.", '',
        '## Uç noktalara göre p95 (ms)', '', *uc, '',
        'Yeniden üretmek: `cd backend && python -m yuk.hazirla 200 && python -m yuk.calistir`', ''
    ]), encoding='utf-8')
    print(f"\nHedef 3 (API): 100 kullanıcıda p95 {yuz['p95']:.0f} ms →", '✅' if gecti else '❌', f'· rapor: {RAPOR}')


if __name__ == '__main__':
    main()
