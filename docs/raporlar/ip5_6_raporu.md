# İP5–6 Raporu: RL Deneyleri, Test Değerlendirmesi, Ablation ve Servise Bağlama

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 5–6 (İP5, İP6) · **Tarih:** 2026-12-20 · **Önceki:** [İP3 raporu](ip3_raporu.md) · **Defterler:** `10`–`17`

Bu rapor öneri formundaki iki iş paketinin çıktılarını bir arada sunar:

- **İP5:** *“Arayüz ve CRUD akışı; piyasa simülasyonu; Transformer-KAN ile PPO/SAC/TD3 deneyleri.”*
- **İP6:** *“Modelin servise bağlanması, girdi doğrulama; haber ve makro modülleri; ablation ve hata analizi.”*

İP4'ten sarkan öz-denetimli ön-eğitim (B1–B5) de burada raporlanır, çünkü İP5 ajanlarının gözlemi ona dayanır.

## 1. Özet

| # | Bulgu |
|---|---|
| 1 | Öz-denetimli PatchTST kodlayıcı (v2) temsil sınamasını geçti: 4 özniteliğe göre doğrusal sonda R² **0,265 → 0,384**. Ancak PPO'ya ham olarak verildiğinde doğrulama USD Sharpe'ı **0,497 → 0,124** düştü; bileşenler gürültülüydü (pürüzlülük oranı 6,1). 5 günlük nedensel yumuşatma ile **0,615** (+%24, p = 0,41). |
| 2 | Varlıklar arası **Transformer + KAN** politikası PPO, SAC ve TD3 ile 5'er seed eğitildi. Doğrulamada en iyisi **SAC-TKAN 0,634** (MLP referansı 0,615; +%3, p = 0,74). Önceden kayıtlı seçim kuralıyla RL test adayı SAC-TKAN oldu. |
| 3 | **Test dönemi (2023–2025) bir kez okundu.** SAC-TKAN USD Sharpe **−0,130 ± 0,143**; 1/N 0,174, Markowitz min-varyans **0,624**, maks-Sharpe **0,577**. **Hedef 1 ❌**, **Hedef 2 ❌** (+%54, p = 0,089). |
| 4 | Hata analizi: RL ajanları **1/N'ye benzeyen gürültülü bir BIST sepeti** tutuyor (XU100 ile korelasyon 0,96–0,98) ve **yılda 31–76× devir** yapıyor. Maliyetsiz koşuda SAC-TKAN 0,634 → 0,865; kaybın ana nedeni işlem maliyeti. |
| 5 | Makro modülü (enflasyon, faiz, reel faiz, kur ivmesi) eklendi: nokta tahminde iyileştirme (+%31 SSL'siz, +%6,5 SSL'li) ve **devir yarıya iniyor**, ama önceden kayıtlı eşik geçilmedi. Haber modülü risk planı gereği **ek deneye** çekildi. |
| 6 | Ürün tarafında öneri zinciri uçtan uca çalışıyor: günlük fiyat ve makro güncellemesi, serbest al/sat, performans ve risk, otomatik para, **Maks-Sharpe önerisi → onay → t+1 uygulama**. NFR-032 gereği varsayılan model **Markowitz maks-Sharpe**; SAC-TKAN “deneysel” olarak seçilebiliyor. Backend **84 test**. |

## 2. Kapsam ve plan eşleşmesi

| Madde | Yer | Durum |
|---|---|---|
| Öz-denetimli ön-eğitim (İP4'ten) | `10_ozdenetim`, `11_ozdenetim_v2`, `12_ppo_ssl`, `13_teshis` | ✅ |
| Piyasa simülasyonu | `src/rl/ortam.py` (motorla birebir aynı kurallar, defter 09) | ✅ |
| Transformer-KAN ile PPO/SAC/TD3 | `src/rl/politika.py`, `14_transformer_kan` | ✅ |
| Arayüz ve CRUD akışı | `backend/app/api/*`, `mobile/src/app/*` | ✅ |
| Test değerlendirmesi (nicel hedef 1–2) | `15_test_degerlendirme` | ✅ (iki hedef de geçmedi) |
| Ablation ve hata analizi | `16_ablasyon_hata`, `17_makro_ablasyon` | ✅ |
| Makro modülü | `17_makro_ablasyon` (ajan) · `backend/app/makro` (servis) | ✅ |
| Haber modülü | — | ⏸ ek deneye çekildi (§8) |
| Modelin servise bağlanması | `backend/app/oneri/*`, `backend/app/api/oneriler.py` | ✅ Maks-Sharpe · ⏸ SAC-TKAN çıkarımı |
| Girdi doğrulama | API şemaları (pydantic), test mührü, fiyat kalite bayrakları | 🟡 model girdisi doğrulaması İP7'ye |

## 3. Öz-denetimli ön-eğitim (B1–B5)

**Kodlayıcı.** PatchTST (d = 128, 3 katman, 4 başlık), her varlık ve her gün için o güne kadarki 60 günlük pencere; maskeleme + InfoNCE kaybı.

- **v1** (işaretli getiri hedefi): maskeleme öğrenemedi, işaretlendi.
- **v2** (mutlak getiri hedefi): sabit tahmine göre MSE %14,6 daha iyi.

**B4, temsil sınaması.** Kural: etkin rank ≥ 8 ve R² farkı ≥ 0,01. Sonuç: R² 0,265 → 0,384 (+0,119), etkin rank 83 → **geçti**.

**B5, ajana katkı.** Embedding PCA ile 8 bileşene indirildi; PCA yalnız eğitimden öğrenildi.

| Gözlem | Doğrulama USD Sharpe | Devir (yıllık) |
|---|---|---|
| 4 öznitelik (PPO basit) | 0,497 | 41× |
| 4 + SSL (ham) | 0,124 | 100× |
| 4 + SSL (5 gün yumuşatılmış) | **0,615** | 32× |

**Teşhis.** Ham SSL bileşenleri fiyat özniteliklerinden **6,1 kat daha pürüzlü** çıktı. Bu yüzden ajan her gün sepeti çeviriyordu. Yumuşatma bu sorunu çözdü, ancak Hedef 2 kuralını (≥ %15, p < 0,05) geçmedi: +%24, p = 0,41.

## 4. Transformer-KAN ve PPO / SAC / TD3

**Politika.** Varlıklar arası Transformer her günün varlık temsillerini birbirine baktırır; KAN katmanı her varlığa bir skor üretir.

**Ortam.** Skorlar sıcaklıkla softmax'tan geçer, ardından %40 sınırı ve %10 işlem bandı uygulanır. Kurallar ortak motorla aynıdır: t günü 18:30 karar, t+1 kapanış, maliyet %0,25.

| Ajan | Doğrulama USD Sharpe (5 seed) | Referansa göre | p |
|---|---|---|---|
| PPO MLP + SSL (referans) | 0,615 ± 0,017 | — | — |
| T1 PPO-TKAN | 0,313 ± 0,047 | −%49 | 1,00 |
| **T2 SAC-TKAN** | **0,634 ± 0,132** | +%3 | 0,74 |
| T3 TD3-TKAN | 0,346 ± 0,268 | −%44 | 1,00 |

Hiçbir ajan doğrulamada 1/N (0,829) veya Markowitz maks-Sharpe (0,890) baseline'ını geçmedi; NFR-032 yayın kapısı kapalı kaldı. Önceden kayıtlı seçim kuralı (*doğrulama ortalama USD Sharpe en yüksek*) ile RL test adayı **SAC-TKAN** oldu.

## 5. Test dönemi değerlendirmesi (defter 15)

**Prosedür.**

1. Aynı defter önce doğrulama verisiyle **kuru çalıştırıldı**. Kayıtlı sonuçların hepsi birebir çıktı: 1/N 0,829 · PPO basit 0,497 · MLP + SSL 0,615 · SAC 0,634 · Hedef 2 p = 0,405.
2. Kuru çalıştırma bir hatayı da yakaladı: geçmiş fiyatlara hedef dönem eklenmiyordu. Hata düzeltildi.
3. Test seti bundan sonra **bir kez** okundu (4 tablo, `erisim_log.csv`, 2026-12-19T22:55 UTC).
4. Hiçbir model eğitilmedi ya da ayarlanmadı.

| Model (USD) | Sharpe | Maks. düşüş | Devir |
|---|---|---|---|
| **Markowitz min-varyans** | **0,624** | **−7,2%** | 1,6× |
| Markowitz maks-Sharpe | 0,577 | −17,7% | 3,8× |
| 1/N | 0,174 | −22,1% | 1,5× |
| XU100 al-tut | −0,013 | −32,0% | 0 |
| **T2 SAC-TKAN** | −0,130 ± 0,143 | −27,4% | 33× |
| PPO MLP + SSL | −0,259 ± 0,048 | −31,1% | 40× |
| PPO basit | −0,282 ± 0,086 | −32,5% | 47× |
| T3 TD3-TKAN | −0,426 ± 0,397 | −37,5% | 67× |
| T1 PPO-TKAN | −0,621 ± 0,040 | −45,7% | 76× |

![Test dönemi USD değer eğrileri](sekiller/test_usd_deger.png)

**Hedef 1 ❌.** İki koşulun ikisi de sağlanmadı:

- **Sharpe:** SAC-TKAN −0,130, 1/N 0,174.
- **Maksimum düşüş:** SAC-TKAN −27,4%, sınır −24,0%. XU100'den %14 daha az düştü; gereken %25'ti.

**Hedef 2 ❌.** SAC-TKAN, PPO basite göre +%54 iyileşme gösterdi; %90 aralık +%12 … +%455, p = 0,089. İki Sharpe de negatif olduğu için göreli iyileşme zayıf bir göstergedir.

**Ürün kararı doğrulandı.** RL ajanları arasındaki sıralama doğrulamadakiyle aynı kaldı; en iyisi yine SAC-TKAN. Ancak hiçbiri klasik yöntemlere yaklaşmadı. Uygulamada varsayılan modelin Markowitz maks-Sharpe olması (NFR-032) test sonucuyla destekleniyor.

## 6. Ablation ve hata analizi (defter 16)

Test okunmadı; bütün deneyler eğitim ve doğrulama döneminde, çıkarım anında yapıldı (yeniden eğitim yok).

![Ablation: bant/maliyet ve dönemlere göre Sharpe](sekiller/ablation_hata.png)

1. **Aşırı uyum değil, öğrenememe.** RL ajanlarının **eğitim dönemi** USD Sharpe'ı ≈ 0 (SAC-TKAN −0,009, PPO basit −0,036). Karşılaştırma için 1/N 0,22, maks-Sharpe 0,34. Doğrulamadaki 0,5–0,6 büyük ölçüde 2022'nin ikinci yarısındaki genel yükselişten geliyor; o yarıyılda tüm stratejilerin Sharpe'ı ≈ 5.
2. **1/N benzeri davranış.** Ajanlar ortalama 28–32 varlık tutuyor, en büyük pay %5–6, XU100 ile korelasyon 0,96–0,98, beta 0,83–0,86. Altın ve dövize anlamlı kaymıyorlar. Markowitz'in testteki üstünlüğü bu çeşitlendirmeden geliyor: Türk hisseleri USD bazında düşerken altın ve döviz portföyü korudu.
3. **Maliyet ve devir.**

   | Deney (doğrulama) | PPO basit | PPO + SSL | SAC-TKAN |
   |---|---|---|---|
   | Bant %10 (eğitimdeki) | 0,497 · 41× | 0,615 · 32× | 0,634 · 31× |
   | Bant %30 | 0,640 · 22× | 0,726 · 17× | 0,775 · 12× |
   | Bant %50 | 0,776 · 11× | 0,759 · 10× | 0,823 · 5× |
   | Maliyetsiz | 0,801 | 0,850 | 0,865 |

4. **SSL katkısı (SAC-TKAN).**
   - Tam gözlem 0,634; SSL = 0 iken 0,640. Fark yok.
   - Zaman bağı koparılmış (karıştırılmış) SSL ile −0,043.
   - Yani politika SSL girdisine duyarlı ama bu girdiden yararlı sinyal çıkarmamış.

> Bant ve maliyet bulguları doğrulama üzerinde **sonradan yapılan** analizdir. Test seti harcandığı için bunlara göre yapılacak bir değişiklik ancak yeni bir örneklem dışı dönemde (2026 canlı veri) sınanabilir.

## 7. Makro modülü (defter 17)

**Öznitelikler.** Dört öznitelik, her gün tüm varlıklara aynı değer olarak verilir:

- yıllık enflasyon (TÜFE 252 gün log değişimi)
- politika faizi (TCMB fonlama)
- reel faiz
- kur ivmesi (USD/TRY 20 gün log değişimi)

Değerler yayın tarihine göre hizalıdır (FR-106) ve ölçek yalnız eğitimden alınır. CDS verisi kaynakta yok.

**Kural.** Sonuç görülmeden yazıldı: PPO MLP, defter 13 ile aynı ayarlar, 5 seed; katkı sayılması için ≥ %15 ve p < 0,05.

| Karşılaştırma (doğrulama USD) | Sharpe | İyileşme | p | Devir |
|---|---|---|---|---|
| M2 · PPO + makro vs PPO basit | 0,653 vs 0,497 | +%31,4 | 0,23 ❌ | 41× → 20× |
| M1 · PPO + SSL + makro vs PPO + SSL | 0,655 vs 0,615 | +%6,5 | 0,73 ❌ | 32× → 19× |

Makro bağlam nokta tahminde iyileştiriyor ve devri yarıya indiriyor, ama eşiği geçmiyor. Eğitim dönemi Sharpe'ı yine ≈ 0, yani makro “öğrenememe” sorununu çözmüyor. Bu modeller test edilmedi; canlı veride izlenecek aday olarak kaydedildi.

**Servis tarafında makro veri.** Makro veri `backend/app/makro` ile günlük güncelleniyor (EVDS, yayın tarihiyle). TÜİK Ocak 2026'da TÜFE'yi 2025 = 100 bazına geçirdi; eski seri (`TP.FG.J0`) yeni seriyle (`TP.TUKFIY2025.GENEL`) son ortak dönemde zincirlendi.

## 8. Haber modülü: ek deneye çekildi

Öneri formunun risk planındaki İP6 satırı: *“Geçmiş haber verisinin bulunamaması → Haber modülü ek deneye çekilir, ana sistem fiyat ve makro veriyle çalışır.”*

- 2011–2025 için KAP duyuruları ve Türkçe haber başlıklarından oluşan, tarih damgalı, sızıntısız bir arşiv bulunamadı. BERTurk ile geriye dönük skor bu yüzden üretilemedi.
- FR-108 gereği haber girdisi nötr (0) kabul edilir.
- Canlı haber toplama ve duygu skoru (FR-107) İP7 sonrasına ek iş olarak bırakıldı.

## 9. Ürün: arayüz, CRUD ve servise bağlama

| Alan | Ne yapıldı | İster |
|---|---|---|
| Portföy | Oluştur, listele, adlandır, sil, para ekle, **varlık listesini düzenle** | FR-028–031 |
| Otomatik para | Ayın X'inde düzenli ekleme, her vade bir kez | FR-032 |
| Fiyat verisi | Geçmiş yükleme (249.949 satır) + günlük Yahoo güncellemesi | FR-106 |
| Fiyat kuralları | Takvim, TL dönüşümü, limit testi, kalite bayrağı (ok / filled / suspect); eksik gün sonraki koşuda kendiliğinden onarılıyor | FR-106 |
| Makro veri | EVDS (TÜFE, fonlama, kur), yayın tarihiyle | FR-106 |
| Serbest al/sat | Emir, nakit ve miktar ayırma, t+1 kapanış, %0,25 maliyet | FR-035, FR-129 |
| Performans ve risk | Zaman ağırlıklı getiri, XU100 ve enflasyona göre, reel getiri, Sharpe/Sortino, VaR 95, maks. düşüş, yoğunlaşma uyarısı | FR-040–045 |
| **Model önerisi** | Maks-Sharpe ayda bir; öneri üretmek için en az %10 değişim (bant); tek varlık ≤ %40, toplam tam %100; masraf tahmini; açıklama | FR-053–057 |
| Onay ve ret | Onay → ertesi işlem günü kapanışında uygulama (önce satış, nakit hiç eksiye düşmez); ret nedeni kaydı | FR-033–036, FR-130 |
| Model seçimi | Maks-Sharpe (yayında) · SAC-TKAN (deneysel, “yayın kapısını geçmedi”) | FR-028, NFR-032 |
| Günlük zincir | Fiyat → makro → otomatik para → onaylı öneri → emir → yeni öneri → günlük değer; tek komut `scripts/hepsi.ps1`. Bir adım hata verirse zincirin kalanı yine çalışıyor | — |
| Testler | Backend **84 test**; şema v1.3 (48 tablo), göçler `app.sema_guncelle` | NFR-030 ve diğerleri |

Mobil uygulamada portföy, al/sat, işlem geçmişi, performans ve risk kartları, dağılım grafiği, otomatik para, öneri detayı ve onay ekranları gerçek API'ye bağlı. Ana sayfadaki makro ve döviz kartları, AI sekmesinin ajan katkıları ve “Modeli dinleseydin?” kartı hâlâ örnek veri gösteriyor (İP7).

## 10. Nicel hedeflerin durumu

| # | Hedef | Sonuç |
|---|---|---|
| 1 | Test USD Sharpe > 1/N ve USD maks. düşüş ≤ 0,75 × XU100 (SAC-TKAN, 5 seed) | ❌ −0,130 < 0,174 · −27,4% > −24,0% |
| 2 | Ön-eğitimli Transformer-KAN, ön-eğitimsiz temel ajana göre Sharpe ≥ +%15, p < 0,05 | ❌ +%54, p = 0,089 |
| 3 | ONNX öneri p95 < 50 ms; 100 kullanıcıda API p95 < 300 ms | ⏳ İP8–9 |

## 11. Sapmalar ve sınırlamalar

- **Haber modülü** ek deneye çekildi (§8). Makro modülü ajana yalnız PPO MLP ile eklendi; SAC-TKAN + makro, CPU süresi nedeniyle eğitilmedi.
- **Test günlük serileri saklanmadı.** Defter 15 yalnız özet metrikleri kaydetti; tek okuma kuralı nedeniyle test dönemi üzerinde ek analiz yapılamıyor. Hata analizi doğrulama döneminde yapıldı.
- **Erişim kaydında kullanıcı `root` görünüyor.** Defter 15 bulut çalışma ortamında çalıştırıldı; bu, kayıtta ve defterde açıkça not edildi.
- **SAC-TKAN canlı çıkarımı** uygulamada henüz yok. Seçilebiliyor ama öneri üretmiyor.

## 12. Sonraki adım: İP7

1. Açıklama ekranı gerçek veriyle: hangi varlık neden arttı veya azaldı, kovaryans ve getiri katkısı. Ajan katkısı yerine Markowitz için anlamlı bir açıklama.
2. Telegram bildirimi: yeni öneri, gerçekleşen emir, yoğunlaşma uyarısı.
3. Sürpriz girdi testi ve model girdisi doğrulaması: eksik fiyat, uç değer, boş evren.
4. İster durum tablosu: her FR ve NFR için tamamlandı / kısmen / ertelendi.
5. “Modeli dinleseydin?” kartı ve ana sayfa makro kartı gerçek veriyle.

## 13. Tekrarlanabilirlik

| Defter | Çıktı |
|---|---|
| `14_transformer_kan` | `config/tkan_metrikler.csv`, `config/tkan_ozet.json`, `data/models/tkan_*` |
| `15_test_degerlendirme` | `config/test_metrikler.csv`, `config/test_ozet.json`, `docs/raporlar/sekiller/test_usd_deger.png` · **yeniden çalıştırılmamalı** (test okuması) |
| `16_ablasyon_hata` | `config/ablation_metrikler.csv`, `config/ablation_ozet.json`, `docs/raporlar/sekiller/ablation_hata.png` |
| `17_makro_ablasyon` | `config/makro_metrikler.csv`, `config/makro_ozet.json`, `data/models/ppo_makro_*`, `ppo_ssl_v2_yum5_makro_*` |

**Ortam.** Python 3.13, Stable-Baselines3 2.9.0, Gymnasium 1.3.0. Defter 15–17 CPU'da çalıştı (PyTorch 2.16, pandas 3.0); kayıtlı doğrulama sonuçları bu ortamda birebir yeniden üretildi (TD3 için ±0,002).
