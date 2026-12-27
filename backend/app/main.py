"""PortföyAI API — uygulamanın başladığı yer.

Çalıştırma (backend/ klasöründe):  uvicorn app.main:app --reload
Swagger:                           http://localhost:8000/docs
"""
import json
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse, Response

from app.api import (alarmlar, bildirimler, emirler, hedefler, kartlar, kimlik, oneriler, performans, piyasa, portfoyler,
                     raporlar, risk, saglik, sistem, varliklar, simulasyon, lab)
from app.api import durum, ek_islemler, gercek_hesaplar, ogren, portfoy_karne, talimatlar, varlik_detay
from app.core.ayarlar import ayarlar
from app.core.dil import DIL, ceviri, detay_cevir, dil_sec, veri_cevir
from app.core.kayit import ISTEK_KIMLIGI, kur
from app.core.sinir import Sinirlayici
from app.core.veritabani import motor

log = logging.getLogger('api')

DB_HATA_ADLARI = {'OperationalError', 'InterfaceError', 'CannotConnectNowError', 'ConnectionDoesNotExistError',
                  'ConnectionFailureError', 'TooManyConnectionsError', 'PostgresConnectionError', 'InvalidCatalogNameError'}


def veritabani_hatasi_mi(hata: BaseException) -> bool:
    """Hata zincirinde (SQLAlchemy → asyncpg → soket) veritabanına ulaşılamadığını gösteren bir hata var mı?"""
    gorulen: set[int] = set()
    h: BaseException | None = hata
    while h is not None and id(h) not in gorulen:
        gorulen.add(id(h))
        if isinstance(h, (ConnectionError, TimeoutError)) or type(h).__name__ in DB_HATA_ADLARI:
            return True
        if isinstance(h, OSError) and h.errno is not None:
            return True
        h = h.__cause__ or h.__context__
    return False


@asynccontextmanager
async def yasam_dongusu(app: FastAPI):
    yield                                  # uygulama burada çalışır
    await motor.dispose()                  # kapanırken bağlantı havuzunu temizle


def uygulama_olustur() -> FastAPI:
    a = ayarlar()
    app = FastAPI(
        title=a.uygulama_adi,
        version=a.surum,
        description='Türkiye piyasaları için pekiştirmeli öğrenme tabanlı portföy önerileri. '
                    'Gerçek para kullanılmaz; yatırım tavsiyesi değildir.',
        lifespan=yasam_dongusu,
    )
    kur('api', dosya=a.ortam != 'test')

    sinirlayici = Sinirlayici(a.istek_siniri, a.kimlik_siniri)
    app.state.sinirlayici = sinirlayici

    @app.exception_handler(HTTPException)
    async def cevrilmis_hata(istek: Request, hata: HTTPException):
        """Hata mesajları isteğin dilinde (Accept-Language): kaynak metin Türkçe, sözlükte varsa çevrilir."""
        hata.detail = detay_cevir(hata.detail)
        return await http_exception_handler(istek, hata)

    @app.middleware('http')
    async def yanit_cevir(istek: Request, sonraki):
        """Türkçe dışı dillerde JSON yanıtlarındaki metinler isteğin diline çevrilir (kaynak metin Türkçe; sözlükte
        olmayan aynen kalır). Kodlar, kimlikler ve sayılar değişmez; yalnız sözlükte karşılığı olan metinler."""
        yanit = await sonraki(istek)
        if DIL.get() == 'tr' or not yanit.headers.get('content-type', '').startswith('application/json'):
            return yanit
        govde = b''.join([parca async for parca in yanit.body_iterator])
        try:
            veri = json.loads(govde)
        except ValueError:
            veri = None
        yeni = json.dumps(veri_cevir(veri), ensure_ascii=False).encode() if veri is not None else govde
        basliklar = {k: v for k, v in yanit.headers.items() if k.lower() != 'content-length'}
        return Response(yeni, status_code=yanit.status_code, headers=basliklar, media_type='application/json')

    @app.middleware('http')
    async def guvenlik(istek: Request, sonraki):
        """NFR-013 istek sınırı + temel güvenlik başlıkları (NFR-014)."""
        DIL.set(dil_sec(istek.headers.get('accept-language')))   # tr · en · ar
        ip = istek.client.host if istek.client else '-'
        bekle = app.state.sinirlayici.kontrol(ip, istek.url.path) if istek.url.path != '/health' else None
        if bekle is not None:
            yanit = JSONResponse({'detail': ceviri('Çok fazla istek. Biraz sonra tekrar deneyin')}, status_code=429,
                                 headers={'Retry-After': str(int(bekle) + 1)})
        else:
            yanit = await sonraki(istek)
        yanit.headers.update({'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
                              'Referrer-Policy': 'no-referrer'})
        if istek.url.path.startswith('/api/'):
            yanit.headers['Cache-Control'] = 'no-store'           # kişisel veri ara belleklerde kalmasın
        return yanit

    @app.middleware('http')
    async def istek_kaydi(istek: Request, sonraki):
        """NFR-007: her istek tek satır (kimlik, yol, durum, süre); beklenmeyen hata yığınıyla loglanır, 500 döner."""
        kimlik = istek.headers.get('x-request-id', '')[:64] or uuid.uuid4().hex[:16]
        ISTEK_KIMLIGI.set(kimlik)
        t0 = time.perf_counter()
        try:
            yanit = await sonraki(istek)
        except Exception as hata:
            DIL.set(dil_sec(istek.headers.get('accept-language')))   # iç katmanın dil ayarı buraya taşınmaz
            if veritabani_hatasi_mi(hata):
                # Veritabanı kapalı/ulaşılamıyor: 500 değil 503 + kod; uygulama "bağlantı yok" ekranını gösterip tekrar dener
                log.error('veritabanı yok', extra=dict(yontem=istek.method, yol=istek.url.path, durum=503))
                yanit = JSONResponse({'detail': ceviri('Sunucu şu an verilere ulaşamıyor. Biraz sonra tekrar dene.'),
                                      'kod': 'veritabani_yok', 'istek': kimlik}, status_code=503, headers={'Retry-After': '5'})
            else:
                log.exception('beklenmeyen hata', extra=dict(yontem=istek.method, yol=istek.url.path, durum=500))
                yanit = JSONResponse({'detail': ceviri('Sunucuda bir sorun oluştu'), 'kod': 'sunucu_hatasi', 'istek': kimlik},
                                     status_code=500)
        sure = round((time.perf_counter() - t0) * 1000, 1)
        if istek.url.path != '/health':
            log.info('istek', extra=dict(yontem=istek.method, yol=istek.url.path, durum=yanit.status_code, sure_ms=sure))
        yanit.headers['X-Request-ID'] = kimlik
        return yanit

    app.include_router(saglik.router)
    app.include_router(kimlik.router)
    app.include_router(varliklar.router)
    app.include_router(portfoyler.router)
    app.include_router(kartlar.router)
    app.include_router(hedefler.router)
    app.include_router(alarmlar.router)
    app.include_router(risk.router)
    app.include_router(emirler.router)
    app.include_router(performans.router)
    app.include_router(durum.router)
    app.include_router(portfoy_karne.router)
    app.include_router(talimatlar.router)
    app.include_router(ek_islemler.router)
    app.include_router(ogren.router)
    app.include_router(varlik_detay.router)
    app.include_router(gercek_hesaplar.router)
    app.include_router(raporlar.router)
    app.include_router(oneriler.router)
    app.include_router(bildirimler.router)
    app.include_router(piyasa.router)
    app.include_router(simulasyon.router)
    app.include_router(lab.router)
    app.include_router(sistem.router)
    return app


app = uygulama_olustur()
