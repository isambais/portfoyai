# Yük Testi (İP9 · NFR-002, NFR-042 · Nicel hedef 3)

> Tarih: 2026-12-20 18:06 · Makine: Windows AMD64, 16 çekirdek · API: 4 uvicorn süreci · PostgreSQL 16 · süre her seviye 60s · Locust aynı makinede · `backend/yuk/`

Senaryo: her sanal kullanıcı kendi portföyüyle ana sayfa, portföy, öneri ve varlık ekranlarını gezer, aralarda 1–3 sn bekler. Veri ayrı bir yük testi veritabanındadır (200 kullanıcı, 68 varlık × 300 gün). Bütün istekler tek IP'den geldiği için istek sınırı (NFR-013) bu testte kapatıldı.

## Sonuç

| Eşzamanlı kullanıcı | İstek | İstek/sn | p50 (ms) | p95 (ms) | p99 (ms) | Hata |
|---|---|---|---|---|---|---|
| 10 | 634 | 10.7 | 12 | **38** | 170 | 0 |
| 50 | 3160 | 53.5 | 12 | **33** | 85 | 0 |
| 100 | 6048 | 102.9 | 14 | **41** | 82 | 0 |
| 200 | 11369 | 192.3 | 21 | **74** | 160 | 0 |

**Hedef (100 kullanıcıda p95 < 300 ms, hatasız): ✅ geçti** — p95 = 41 ms.

## Uç noktalara göre p95 (ms)

| Uç nokta | 10 kişi | 50 kişi | 100 kişi | 200 kişi |
|---|---|---|---|---|
| GET /bildirimler | 16 | 18 | 26 | 49 |
| GET /oneri | 150 | 21 | 28 | 53 |
| GET /performans | 46 | 41 | 52 | 100 |
| GET /piyasa/ozet | 12 | 15 | 22 | 40 |
| GET /portfoyler | 16 | 19 | 34 | 60 |
| GET /pozisyonlar | 71 | 37 | 49 | 100 |
| GET /varliklar | 16 | 18 | 25 | 49 |

Yeniden üretmek: `cd backend && python -m yuk.hazirla 200 && python -m yuk.calistir`
