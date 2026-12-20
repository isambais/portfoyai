"""İstek sınırı (NFR-013): bir IP'den dakikada en fazla N istek; aşılırsa 429 ve Retry-After.

Kimlik uç noktalarında (giriş, kayıt, kod, şifre sıfırlama) sınır daha sıkıdır: şifre/kod denemesini yavaşlatır.
Bellekte kayan pencere (tek süreç için yeterli; birden çok kopyada Redis gerekir — NFR-063 notu).
Ayar: ISTEK_SINIRI (genel, dakikada) ve KIMLIK_SINIRI; 0 = kapalı (yük testi bilerek kapatabilir).
"""
import time
from collections import defaultdict, deque

PENCERE = 60.0
KIMLIK_YOLLARI = ('/api/v1/auth/giris', '/api/v1/auth/kayit', '/api/v1/auth/sifre-sifirla')


class Sinirlayici:
    def __init__(self, genel: int, kimlik: int):
        self.genel, self.kimlik = genel, kimlik
        self._kayit: dict[tuple[str, str], deque] = defaultdict(deque)

    def kontrol(self, ip: str, yol: str, simdi: float | None = None) -> float | None:
        """İzin varsa None, yoksa kaç saniye sonra tekrar denenebileceği."""
        simdi = time.monotonic() if simdi is None else simdi
        for grup, sinir in (('genel', self.genel), ('kimlik', self.kimlik if yol.startswith(KIMLIK_YOLLARI) else 0)):
            if sinir <= 0:
                continue
            q = self._kayit[ip, grup]
            while q and q[0] <= simdi - PENCERE:
                q.popleft()
            if len(q) >= sinir:
                return round(q[0] + PENCERE - simdi, 1)
        for grup, sinir in (('genel', self.genel), ('kimlik', self.kimlik if yol.startswith(KIMLIK_YOLLARI) else 0)):
            if sinir > 0:
                self._kayit[ip, grup].append(simdi)
        if len(self._kayit) > 50_000:                      # bellek koruması: eski IP'leri unut
            self._kayit.clear()
        return None
