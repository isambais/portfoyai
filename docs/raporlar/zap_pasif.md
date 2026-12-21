# ZAP pasif API taraması

21 Aralık 2026 tarihinde `cf8fce9` sürümü, Docker iç ağındaki geçici FastAPI ve PostgreSQL 16 örneğinde tarandı. ZAP 2.17.1, API'nin `/openapi.json` tanımından 50 URL içe aktardı. Tarama güvenli modda ve oturum açılmadan çalıştırıldı.

```text
zap-api-scan.py -t http://api:8000/openapi.json -f openapi -S -T 3 -s -J rapor.json
```

| Ölçüm | Sonuç |
|---|---:|
| ZAP çıkış kodu | 0 |
| Başarılı kurallar | 114 |
| Yüksek, orta veya düşük önem düzeyinde bulgu | 0 |
| Bilgi düzeyindeki bulgu türü | 1 |

Bilgi düzeyindeki bulgu, 43 istemci hata yanıtını kaydetti. Bunların 37'si `401`, beşi `422` ve biri `400` yanıtıydı. Bu sonuçlar oturum açılmadan erişilebilen kapsamı temsil eder.

Aynı sürüm PostgreSQL 16 ile 116 backend testini geçti. Uygulamanın yetki ve istek sınırı senaryoları `backend/tests/test_guvenlik_api.py` içinde ayrıca çalıştırıldı. Kimlik doğrulamalı ZAP taraması hâlâ açık.

[ZAP API tarama kipleri](https://www.zaproxy.org/docs/docker/api-scan/)
