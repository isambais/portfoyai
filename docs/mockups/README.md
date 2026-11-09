# Mockup Ekranları

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 2 · **İlgili:** [use_case.md](../diagrams/use_case.md) · [fonksiyonel_isterler.md](../requirements/fonksiyonel_isterler.md) · [teknoloji_yigini.md](../teknoloji_yigini.md)

Öneri formunda Figma ile 9 ekranlık bir prototip planlanmıştı. Bunun yerine prototip **doğrudan kodla** (Expo / React Native, [`mobile/`](../../mobile) klasörü) yapıldı. Böylece tasarım iki kez yapılmıyor ve prototip gerçek uygulamaya dönüşüyor. Ekranlarda sahte (mock) veri kullanılır; backend İP4'te bağlanacak.

Aşağıda **35 ekran görüntüsü** ve her ekranın karşıladığı isterler var. Uzun ekranlar baştan sona tek görüntüdür.

**Kendin çalıştırmak için:**
```bash
cd mobile
npm install
npx expo start      # telefonda Expo Go ile QR kodu okut
```

**Demo hesap:** `isam@ornek.com` · şifre `portfoy123` · doğrulama kodu her zaman `123456`

## Gezinme

```mermaid
%%{init: {'theme':'base', 'themeVariables': {'fontFamily':'Arial', 'lineColor':'#64748B', 'primaryColor':'#E0E7FF', 'primaryBorderColor':'#6366F1', 'primaryTextColor':'#1E1B4B'}}}%%
flowchart LR
    W[Karşılama] --> G[Giriş] & K[Kayıt]
    K --> D[Doğrulama] --> HZ[Hesap hazır] --> R[Risk testi]
    G --> D2[Kod] --> T
    HZ --> T

    subgraph T[" Alt sekmeler · kaydırarak geçilir "]
        direction LR
        T1[Ana Sayfa] --- T2[Portföy] --- T3[AI] --- T4[Simülatör] --- T5[Piyasa]
    end

    T1 --> O[Öneri detayı] --> ON[Onay] & DZ[Düzenle] & RD[Reddet]
    T1 --> SC[Kısayollar:<br/>Raporlar · Cüzdan · Risk<br/>Hedefler · Alarmlar · Hesaplar]
    T3 --> AS[Asistan]
    T4 --> AR[6 araç]
    T5 --> OG[Öğren] & VR[Veri ve model]
    T1 --> P[Profil]
```

## 1. Giriş ve Kayıt

**Kullanım durumları:** UC-01 – UC-04

| **Karşılama** | **Giriş (e-posta / telefon)** | **Kayıt · bilgiler, şifre kuralları** |
|---|---|---|
| <img src="01-giris/01-hosgeldin.jpg" width="230" alt="Karşılama"> | <img src="01-giris/02-giris.jpg" width="230" alt="Giriş (e-posta / telefon)"> | <img src="01-giris/03-kayit-bilgiler.jpg" width="230" alt="Kayıt · bilgiler, şifre kuralları"> |
| NFR-054, NFR-058 | FR-006, FR-009, FR-010 | FR-001, FR-002, NFR-016 |

| **Kayıt · KVKK ve tavsiye değildir onayı** | **6 haneli doğrulama kodu** | **Şifre sıfırlama** |
|---|---|---|
| <img src="01-giris/04-kayit-onaylar.jpg" width="230" alt="Kayıt · KVKK ve tavsiye değildir onayı"> | <img src="01-giris/05-dogrulama-kodu.jpg" width="230" alt="6 haneli doğrulama kodu"> | <img src="01-giris/06-sifre-sifirlama.jpg" width="230" alt="Şifre sıfırlama"> |
| FR-005 | FR-003, FR-004, FR-007, FR-008 | FR-011 |

| **KVKK metni güncellendi, yeniden onay** |
|---|
| <img src="01-giris/07-kvkk-guncelleme.jpg" width="230" alt="KVKK metni güncellendi, yeniden onay"> |
| NFR-020 |

## 2. Ana Sayfa ve Portföy

**Kullanım durumları:** UC-07, UC-08, UC-12 – UC-22, UC-25, UC-37, UC-38

| **Ana Sayfa** | **Portföy: grafik, dağılım, risk metrikleri** | **Varlık detayı** |
|---|---|---|
| <img src="02-ana-sayfa/01-ana-sayfa.jpg" width="230" alt="Ana Sayfa"> | <img src="02-ana-sayfa/02-portfoy.jpg" width="230" alt="Portföy: grafik, dağılım, risk metrikleri"> | <img src="02-ana-sayfa/03-varlik-detay.jpg" width="230" alt="Varlık detayı"> |
| FR-017, FR-030, FR-039, FR-054 – 056, FR-091, FR-115 | FR-040 – 045, FR-047 | FR-038, FR-048, FR-049 |

| **Sanal cüzdan** | **Gerçek hesaplarım (sadece takip)** | **İşlem geçmişi ve karar karnesi** |
|---|---|---|
| <img src="02-ana-sayfa/04-cuzdan.jpg" width="230" alt="Sanal cüzdan"> | <img src="02-ana-sayfa/05-gercek-hesaplar.jpg" width="230" alt="Gerçek hesaplarım (sadece takip)"> | <img src="02-ana-sayfa/06-islem-gecmisi.jpg" width="230" alt="İşlem geçmişi ve karar karnesi"> |
| FR-031, FR-032 | FR-037 – 039 | FR-036, FR-062, FR-130, FR-131, FR-137 |

| **Raporlar ve dışa aktarma** | **Hedeflerim** | **Alarmlar ve bildirim ayarları** |
|---|---|---|
| <img src="02-ana-sayfa/07-raporlar.jpg" width="230" alt="Raporlar ve dışa aktarma"> | <img src="02-ana-sayfa/08-hedefler.jpg" width="230" alt="Hedeflerim"> | <img src="02-ana-sayfa/09-alarmlar.jpg" width="230" alt="Alarmlar ve bildirim ayarları"> |
| FR-051, FR-052, FR-117 | FR-019 – 021 | FR-096 – 100 |

| **Risk profili** |
|---|
| <img src="02-ana-sayfa/10-risk-profili.jpg" width="230" alt="Risk profili"> |
| FR-015 – 018 |

## 3. AI Öneri ve Asistan

**Kullanım durumları:** UC-14, UC-23 – UC-27, UC-52, UC-53, UC-55

| **AI sekmesi** | **Öneri detayı** | **Öneriyi düzenle** |
|---|---|---|
| <img src="03-ai/01-ai-sekmesi.jpg" width="230" alt="AI sekmesi"> | <img src="03-ai/02-oneri-detay.jpg" width="230" alt="Öneri detayı"> | <img src="03-ai/03-oneriyi-duzenle.jpg" width="230" alt="Öneriyi düzenle"> |
| FR-053 – 057, FR-062, FR-068, FR-132 | FR-053 – 058, FR-060, FR-061, FR-068 | FR-127, FR-128 |

| **Onay ekranı** | **Öneriyi reddet** | **AI Asistan** |
|---|---|---|
| <img src="03-ai/04-onay.jpg" width="230" alt="Onay ekranı"> | <img src="03-ai/05-oneriyi-reddet.jpg" width="230" alt="Öneriyi reddet"> | <img src="03-ai/06-asistan.jpg" width="230" alt="AI Asistan"> |
| FR-033 – 035 | FR-130, FR-131 | FR-064 – 067, FR-132, NFR-058 |

| **Asistan · cevap ve kaynak** |
|---|
| <img src="03-ai/07-asistan-sohbet.jpg" width="230" alt="Asistan · cevap ve kaynak"> |
| FR-065, FR-066, FR-068 |

## 4. Simülatör

**Kullanım durumları:** UC-28 – UC-33

| **Simülatör ana ekranı** | **Paramı nerede tutsam?** | **Geçmişte dene (backtest)** |
|---|---|---|
| <img src="04-simulator/01-simulator.jpg" width="230" alt="Simülatör ana ekranı"> | <img src="04-simulator/02-param-nerede.jpg" width="230" alt="Paramı nerede tutsam?"> | <img src="04-simulator/03-gecmiste-dene.jpg" width="230" alt="Geçmişte dene (backtest)"> |
| — | FR-069 – 071 | FR-071 – 076 |

| **Ya şöyle yapsaydım?** | **Stres testi** | **Ajan laboratuvarı** |
|---|---|---|
| <img src="04-simulator/04-ya-soyle-yapsaydim.jpg" width="230" alt="Ya şöyle yapsaydım?"> | <img src="04-simulator/05-stres-testi.jpg" width="230" alt="Stres testi"> | <img src="04-simulator/06-ajan-laboratuvari.jpg" width="230" alt="Ajan laboratuvarı"> |
| FR-077, FR-078 | FR-079, FR-080 | FR-028, FR-081 – 083 |

| **Masraf hesapla** |
|---|
| <img src="04-simulator/07-masraf-hesapla.jpg" width="230" alt="Masraf hesapla"> |
| FR-084, FR-085 |

## 5. Piyasa, Öğren ve Veri

**Kullanım durumları:** UC-20, UC-34 – UC-36, UC-41

| **Piyasa: duygu, fiyatlar, haberler, takvim** | **Öğren: eğitim kartları ve sözlük** | **Veri ve model** |
|---|---|---|
| <img src="05-piyasa/01-piyasa.jpg" width="230" alt="Piyasa: duygu, fiyatlar, haberler, takvim"> | <img src="05-piyasa/02-ogren.jpg" width="230" alt="Öğren: eğitim kartları ve sözlük"> | <img src="05-piyasa/03-veri-ve-model.jpg" width="230" alt="Veri ve model"> |
| FR-048, FR-089, FR-094, FR-107 | FR-086, FR-088 | FR-091 – 095 |

## 6. Profil

**Kullanım durumları:** UC-05, UC-06

| **Profil ve ayarlar** |
|---|
| <img src="06-profil/01-profil.jpg" width="230" alt="Profil ve ayarlar"> |
| FR-012 – 014 |

## Henüz yapılmayan ekranlar

| Ekran | İster | Plan |
|---|---|---|
| Yeni portföy oluşturma formu | FR-028, FR-029 | 2. hafta (devam) |
| Bildirimler listesi | FR-101 | 2. hafta (devam) |
| Serbest al / sat | FR-129 | İP5 |
| İçgörüler (sağlık raporu) | FR-046 | İP5 |
| Bütçe ve harcama | FR-022 – 027 (⚪ Could) | Zaman kalırsa |
