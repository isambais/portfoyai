"""Yapılandırılmış log (NFR-007, NFR-018): her satır tek JSON; kişisel veri maskelenir.

Her API isteği bir kimlik (X-Request-ID) alır; aynı kimlik yanıt başlığında döner ve o isteğin bütün log
satırlarında görünür. Log hem ekrana (docker logs) hem `logs/` klasörüne (günlük döner, 14 gün saklanır) yazılır.
"""
import contextvars
import json
import logging
import logging.handlers
import re
from datetime import datetime, timezone
from pathlib import Path

ISTEK_KIMLIGI: contextvars.ContextVar[str] = contextvars.ContextVar('istek', default='-')
LOG_KLASORU = Path(__file__).resolve().parents[3] / 'logs'

_EPOSTA = re.compile(r'([A-Za-z0-9._%+-]{1,2})[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})')
_TELEFON = re.compile(r'(\+?90)?[\s-]?(5\d{2})[\s-]?\d{3}[\s-]?\d{2}[\s-]?(\d{2})')


def maskele(metin: str) -> str:
    """isambais@gmail.com → is***@gmail.com · 0532 123 45 67 → 532 *** ** 67 (NFR-018)."""
    metin = _EPOSTA.sub(lambda m: f'{m.group(1)}***@{m.group(2)}', metin)
    return _TELEFON.sub(lambda m: f'{m.group(2)} *** ** {m.group(3)}', metin)


class JsonBicim(logging.Formatter):
    def format(self, r: logging.LogRecord) -> str:
        satir = {'zaman': datetime.fromtimestamp(r.created, timezone.utc).isoformat(timespec='milliseconds'),
                 'seviye': r.levelname, 'bilesen': r.name, 'istek': ISTEK_KIMLIGI.get(), 'mesaj': maskele(r.getMessage())}
        for k in ('yontem', 'yol', 'durum', 'sure_ms', 'is', 'sonuc'):
            if hasattr(r, k):
                satir[k] = getattr(r, k)
        if r.exc_info:
            satir['hata'] = maskele(self.formatException(r.exc_info))[-4000:]
        return json.dumps(satir, ensure_ascii=False)


def kur(ad: str = 'api', dosya: bool = True) -> None:
    """Kök logger'ı JSON biçimine çevirir. Birden çok çağrı güvenli."""
    kok = logging.getLogger()
    if getattr(kok, '_portfoyai', False):
        return
    kok.setLevel(logging.INFO)
    kok.handlers.clear()
    ekran = logging.StreamHandler()
    ekran.setFormatter(JsonBicim())
    kok.addHandler(ekran)
    if dosya:
        try:
            LOG_KLASORU.mkdir(exist_ok=True)
            d = logging.handlers.TimedRotatingFileHandler(LOG_KLASORU / f'{ad}.jsonl', when='midnight', backupCount=14,
                                                          encoding='utf-8')
            d.setFormatter(JsonBicim())
            kok.addHandler(d)
        except OSError:
            pass                                               # salt okunur dosya sistemi: yalnız ekrana
    for gurultu in ('uvicorn.access',):                         # erişim satırlarını kendi ara katmanımız yazar
        logging.getLogger(gurultu).handlers.clear()
        logging.getLogger(gurultu).propagate = False
    kok._portfoyai = True
