# İP3 Raporu: Veri Hattı, EDA, Test Ayrımı ve Temel Modeller

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 3 (İP3) · **Tarih:** 2026-12-02 · **İlgili:** [veri_hatti.md](../veri/veri_hatti.md) · [ai_pipeline.md](../diagrams/ai_pipeline.md) · [fonksiyonel_olmayan_isterler.md](../requirements/fonksiyonel_olmayan_isterler.md)

Bu rapor, öneri formundaki **İP3** iş paketinin çıktılarını özetler: *“Veri hattı ve EDA, test setinin ayrılması, temel modeller (1/N, XU100, Markowitz, basit PPO).”* Veri hattının bütün ayrıntıları ve gerekçeleri [veri_hatti.md](../veri/veri_hatti.md) dosyasındadır; bu rapor sonuçları ve kararları bir arada sunar.

## 1. Özet

| # | Bulgu |
|---|---|
| 1 | 68 varlık için 2010–2025 günlük veri, makro veri (EVDS) ve BIST 30'un **tarihsel bileşimi** kuruldu. Veri hattında 8 sessiz hata bulunup düzeltildi (§3.2). |
| 2 | Veri zamana göre bölündü (eğitim 2011–2020 · doğrulama 2021–2022 · test 2023–2025). Test seti **mühürlendi**; her erişim loglanıyor. Bu rapor yazılırken teste yalnızca 1 kez (erişim fonksiyonunun kendi testi) dokunuldu. |
| 3 | 2011–2020 Türk hisseleri için kayıp bir on yıldı: XU100 al-tut dolar bazında yılda **%−7,5**. Hiçbir tahmin yapmayan 1/N ise **%+2,5**. |
| 4 | Doğrulamada (2021–22) en güçlü baseline **Markowitz maks-Sharpe** (USD Sharpe 0,99), ardından **1/N** (0,84). |
| 5 | **Basit PPO** (yalnızca 4 fiyat özniteliği) 5 seed ortalamasında USD Sharpe **0,51 ± 0,11** ile dört baseline'ın hiçbirini geçemedi; NFR-032 yayın kapısı kapalı. Ana neden: gürültülü günlük ödülde işlem maliyetinden kaçınmayı öğrenememek. |
| 6 | Öneri formundaki **nicel hedef 1** (“reel TL Sharpe ≥ 1,0”), yüksek enflasyonda en basit stratejilerin bile kolayca aştığı bir eşik çıktı. Göreli bir hedefle değiştirildi (§9). |

## 2. Kapsam ve plan eşleşmesi

| İP3 maddesi | Defter | Ana çıktı | Durum |
|---|---|---|---|
| Veri çekme | `01_veri_cekme` | `data/raw/yfinance/2026-11-26/` (38 varlık) | ✅ |
| Temizleme | `02_temizleme` | `data/clean/prices_try.parquet` (v2, 68 varlık) | ✅ |
| EDA | `03_eda` | Getiri, risk, korelasyon, kuyruk analizi (v1 verisi) | ✅ |
| BIST 30 tarihsel bileşimi | `04_bist30` | `config/bist30_degisiklikler.csv`, günlük üyelik ve güven | ✅ (plana ek) |
| Kurumsal işlemler | `05_temettu` | `kurumsal_islemler.parquet` | ✅ (plana ek) |
| Makro veriler | `06_evds` | `makro_uzun.parquet`, `makro_gunluk.parquet` | ✅ |
| Test setinin ayrılması | `07_bolme` (hücre 0–4) | `data/splits/`, `config/test_muhur.json` | ✅ |
| Temel modeller: 1/N, XU100, Markowitz | `07_bolme` (hücre 5–11) | `config/baseline_metrikler.csv` | ✅ |
| Temel model: basit PPO | `09_ppo_basit` | `config/ppo_basit_metrikler.csv`, `data/models/` | ✅ |
| Nicel hedeflerin gözden geçirilmesi | bu rapor §9 | — | ✅ |

## 3. Veri hattı

### 3.1 Sayılarla

| Ölçü | Değer |
|---|---|
| Varlık | 68: 58 BIST hissesi, 2 endeks, 2 döviz, 3 emtia, S&P 500, 2 kripto |
| Dönem | 2010-01-04 – 2025-12-31, **4017** BIST işlem günü |
| Karantina (silinmedi, nedeniyle ayrıldı) | 5196 satır; korunum testi `temiz + karantina = ham` ✅ |
| İşaretli (karantinasız) | 302 satır, OHLC tutarsızlığı |
| BIST 30 değişiklik kaydı | 59 satır → 60 dönem, her dönem tam 30 hisse, 0 çelişki |
| Tarihsel BIST 30 üyelerinde fiyat kapsamı | %82 → ek çekimle **%99,1** (yalnız SODA, TRKCM yok) |
| Kurumsal işlem | 722 (629 temettü, 93 bölünme) |
| Makro seri | TÜFE, TCMB fonlama maliyeti, TCMB USD/TRY; her gözlem `available_at` ile |
| Temiz veri parmak izi | `ab0b69652ccf0159` · makro `c979dccc867ebed8` |

### 3.2 Bulunan ve düzeltilen sessiz hatalar

Aşağıdaki hataların hiçbiri kod hatası vermedi; hepsi bir test ya da beklenmeyen bir sayıyla yakalandı.

| # | Hata | Nasıl yakalandı | Çözüm |
|---|---|---|---|
| 1 | BIST 30 listesi 2013–2018'de 30'dan fazla | “Tam 30” testi | Duyuru dışı hızlı girişler eklendi (§veri_hatti 6.2) |
| 2 | Yeni hisseler ham, eskiler temiz: aynı günde çelişen veri | Seçilebilir hisse grafiğindeki dipler | 30 yeni hisse de aynı temizlemeden geçirildi (v2) |
| 3 | `runs[-1]` yeni ek klasörünü seçecekti | Kod incelemesi | Klasörler adına göre ayrıldı |
| 4 | Yahoo açılış fiyatı 2010–2013'te %68–100 oranında kapanışın kopyası | OHLC kontrolündeki 12 satırın deseni | İşlem fiyatı t+1 **kapanışı** (NFR-027 v1.1) |
| 5 | ENKAI ve CCOLA 2011–16 temettüleri ~1000 kat küçük | Temettü verimi testi | İşaretlendi; `adj_close` da aynı hatayı taşıyor (sınırlama) |
| 6 | EVDS yanıtı tam 1000 satırda kesildi | Satır sayısının yuvarlak olması | Yıllık parçalar + `assert n < 1000` |
| 7 | Fonlama maliyeti serisi 2010'da yok | İlk geçerli tarih | Eğitim 2011'de başlıyor (NFR-030 v1.2) |
| 8 | Güven etiketi ters yönde uygulanmıştı | 4. düşük güvenli dönemin varlığı | Belirsiz satır **önceki** dönemleri etkiler kuralı |

## 4. Keşifsel analiz (v1 verisi, 38 varlık)

| Bulgu | Sayı | Model için anlamı |
|---|---|---|
| Kalın kuyruk | 4σ üstü gün: XU100 21, altın 21, USDTRY 26 (normal dağılımda beklenen 0,25). USDTRY basıklığı **101** | Normal dağılım varsayan risk ölçüleri riski küçük gösterir |
| 18:30 hizalamasından sonra korelasyon | XU100 ile dolar, altın, S&P 500, BTC: −0,00 … +0,06 | Aynı gün korelasyonu (ör. S&P 0,18) modelin göremeyeceği bilgidir |
| Rejim değişimi | Yıllık XU100–dolar korelasyonu 2016'ya kadar negatif (−0,36 … −0,07), sonra sıfır civarı | Eğitim ve test dönemleri aynı dünya değil (dağılım kayması) |

EDA, ek hisseler gelmeden önceki v1 verisiyle yapıldı. v2 ile tekrarı açık iştir (§11).

## 5. Zaman sıralı bölme ve test mührü (NFR-030)

| Bölüm | Tarihler | Gün | Üyelik güveni |
|---|---|---|---|
| Eğitim | 2011-01-03 – 2020-12-31 | 2516 | %60 yüksek |
| Doğrulama | 2021-01-04 – 2022-12-30 | 501 | %100 yüksek |
| **Test** 🔒 | 2023-01-02 – 2025-12-31 | 749 | %100 yüksek |

- **Mühür:** `config/test_muhur.json`, test dosyası başına iki hash (bayt ve içerik). Mühür okumayı engellemez; değişikliği gösterir.
- **Erişim kapısı:** `src/veri/test_erisim.py → test_oku(tablo, neden)`. Neden ister, mührü doğrular, `erisim_log.csv`'ye yazar. `src/backtest/motor.py → yukle('test')` bilinçli olarak hata verir.
- **Erişim logu (2026-12-02 itibarıyla):** 1 kayıt, fonksiyonun kendi testi (“veri incelenmedi”). Bu rapordaki **hiçbir** sonuç test verisi kullanmaz.

## 6. Ortak backtest motoru

Bütün stratejiler `src/backtest/motor.py` ile, RL ajanı ise aynı kuralları uygulayan `src/rl/ortam.py` ile değerlendirilir.

| Kural | Değer | Kaynak |
|---|---|---|
| Karar ve işlem | Karar t günü 18:30, işlem t+1 kapanışı | NFR-027 v1.1 |
| Maliyet | Komisyon %0,2 + kayma %0,05, işlem tutarı üzerinden | NFR-029 |
| Evren | O günün BIST 30'u + döviz, altın, gümüş, Brent, S&P 500, kripto (fiyatı varsa) | NFR-028 |
| Sınırlar | Açığa satış yok, tek varlık ≤ %40 | Öneri formu |
| İşlem görmeyen varlık | Dokunulmaz, değeri korunur | §veri_hatti 6.3 |
| Metrikler | Sharpe, Sortino, maks. düşüş, Calmar, devir; nominal TL, reel TL (TÜFE), USD | NFR-031 |

**Doğrulama testleri:** Ortam ile motor, günlük 1/N stratejisinde 2516 günün her birinde aynı değeri verir (en büyük fark 2,9 × 10⁻¹⁴). İşlem bandı açıkken de aynıdır (1,9 × 10⁻¹⁴). Ödüllerin toplamı toplam log getiriye eşittir. 1/N'de maliyetli sonuç maliyetsizden düşüktür (6,10 → 6,25 milyon; NFR-029 kabul kriteri, kodda `assert`).

## 7. Temel modeller

| Model | Karar | Açıklama |
|---|---|---|
| 1/N | Aylık | Evrendeki her varlığa eşit ağırlık |
| XU100 al-tut | — | Endeksin kendisi, maliyetsiz (temettü içermez → hafif dezavantajlı) |
| Markowitz min-varyans | Aylık | Son 252 gün, Ledoit-Wolf kovaryans, oynaklığı en aza indirir |
| Markowitz maks-Sharpe | Aylık | Aynı veri, getiri ÷ oynaklığı en yükseğe çıkarır |

### 7.1 Eğitim, 2011–2020

| Model | Reel TL getiri | Reel Sharpe | USD getiri | USD Sharpe | USD maks. düşüş | Devir/yıl |
|---|---|---|---|---|---|---|
| Markowitz maks-Sharpe | %10,8 | 0,61 | %4,8 | 0,34 | %−46 | 5,2 |
| 1/N | %8,4 | 0,49 | %2,5 | 0,22 | %−49 | 1,0 |
| Markowitz min-varyans | %4,6 | 0,36 | %−1,1 | −0,01 | %−45 | 2,2 |
| XU100 al-tut | %−2,2 | −0,01 | %−7,5 | −0,17 | %−75 | 0 |

### 7.2 Doğrulama, 2021–2022 (NFR-032 referansı)

| Model | Reel TL getiri | Reel Sharpe | USD getiri | **USD Sharpe** | USD maks. düşüş | Devir/yıl |
|---|---|---|---|---|---|---|
| Markowitz maks-Sharpe | %39,5 | 1,96 | %31,4 | **0,99** | %−31 | 6,2 |
| 1/N | %33,6 | 2,04 | %25,8 | **0,84** | %−41 | 1,6 |
| XU100 al-tut | %28,6 | 1,80 | %21,1 | **0,68** | %−52 | 0 |
| Markowitz min-varyans | %19,7 | 1,78 | %12,7 | **0,57** | %−33 | 3,6 |
| *Basit PPO (5 seed, §8)* | %19,5 | 1,65 | %12,5 | **0,51 ± 0,11** | %−45 | 41 |

```mermaid
%%{init: {'themeVariables': {'xyChart': {'plotColorPalette': '#2563EB'}}}}%%
xychart-beta
    title "Doğrulama 2021–2022: USD Sharpe"
    x-axis ["Maks-Sharpe", "1/N", "XU100", "Min-varyans", "Basit PPO"]
    y-axis "Sharpe" 0 --> 1.2
    bar [0.985, 0.842, 0.681, 0.574, 0.509]
```

### 7.3 Yorum

- **Maliyetin etkisi:** 1/N'de 10 yılda reel getiriden yılda ~0,2 puan. Devri 5 kat olan maks-Sharpe'ta yılda ~1,3 puan. Yüksek devirli stratejiler maliyet varsayımına hassastır.
- **Maks-Sharpe neden iyi?** Bu dönemde TL'nin sürekli değer kaybı döviz, altın ve kriptoya kalıcı bir **momentum** verdi; son bir yılın getirisine bakan optimizasyon bu trendi yakaladı. Beklentimiz (getiri tahmini gürültüsü yüzünden 1/N'den kötü olacağı) tutmadı.
- **Rejim değişimi:** Eğitimde en kötü olan XU100, doğrulamada USD bazında %+21 kazandı.
- **Reel TL Sharpe neden ~2?** Doğrulamada enflasyon %70–85, fonlama faizi %14–19: TL nakit reel olarak yılda ~%40 eriyordu. Sharpe nakde göre ölçüldüğü için bütün stratejiler parlak görünür. Bu dönemde **USD Sharpe** daha anlamlıdır (§9).

## 8. Basit PPO

### 8.1 Tasarım

| Bileşen | Seçim |
|---|---|
| Gözlem | Her varlık için `ret5`, `ret20`, `ret60`, `vol20` (log getiri; ölçekleme yalnız eğitimden) + evrende mi + mevcut ağırlık → 66 × 6 = 396 |
| Eylem | Varlık başına skor ∈ [−1, 1] → evren dışı −∞ → softmax(skor × sıcaklık) → %40 sınırı |
| Ödül | Günlük log getiri, maliyet dahil |
| Bölüm | Eğitimde rastgele 1 yıllık pencere; değerlendirmede bölümün tamamı, deterministik |
| Algoritma | PPO (stable-baselines3), MLP 256-256, öğrenme hızı 3e-4, γ = 0,99, 300 bin adım |

SSL kodlayıcı, varlıklar arası Transformer, KAN, haber ve makro **bilinçli olarak yoktur**; bunlar İP4–İP6'nın katkısı olarak bu noktaya göre ölçülecektir.

### 8.2 Deneyler (bir seferde tek değişken)

| # | Değişiklik | Eğitim USD Sharpe | Doğrulama USD getiri | Doğrulama USD Sharpe | Devir/yıl | Sonuç |
|---|---|---|---|---|---|---|
| 1 | Başlangıç, 50 bin adım | — | %−3,1 | 0,10 | 92 | Çok kısa eğitim |
| 2 | 300 bin adım | −0,22 | %−11,5 | −0,16 | 117 | Daha uzun eğitim devri **artırdı** |
| 3 | + işlem bandı 0,10 | −0,22 | %−11,6 | −0,16 | 117 | Bant neredeyse hiç devreye girmedi |
| 4 | + sıcaklık 5 → 1 | −0,11 | %+8,3 | 0,40 | 47 | Devir 2,5 kat düştü, Sharpe pozitif |

**Teşhis (deney 2):** Aynı model eğitim döneminde de zarar etti (USD %−8,0). Sorun ezber değil, **yapısal**: ajan “dokunma” diyemiyordu. Fiyatlar her gün ağırlıkları kaydırdığı için ne söylerse söylesin işlem oluyordu.

**Deney 3'ün dersi:** Günlük devir ~0,46 idi, bant eşiği 0,10. Sorun küçük kaymalar değil, ajanın kararlarının her gün büyük ölçüde değişmesiydi. Sıcaklık 5'te +1 ve −1 skor arasındaki ağırlık oranı e¹⁰ ≈ 22.000 kat; sıcaklık 1'de e² ≈ 7 kat. Sıcaklık 1'de tek bir varlık en fazla ~%16,6 alabilir.

**Neden burada duruldu?** Deney 4'ten önce kural konmuştu: “devir düşer ve Sharpe pozitife dönerse bu ayar dondurulur ve 5 seed ile raporlanır.” Doğrulama setinde daha fazla ayar denemek, doğrulamayı da ezberlemek olurdu. Doğrulamada denenen ayar sayısı (4) Deflated Sharpe hesabında (NFR-034) kullanılacaktır.

### 8.3 Son sonuç: 5 seed (NFR-033)

Ayar: bant 0,10 · sıcaklık 1 · 300 bin adım.

| | Eğitim, USD | Doğrulama, USD |
|---|---|---|
| Yıllık getiri | %−3,2 ± 1,3 | %+12,5 ± 4,2 |
| Sharpe | −0,04 ± 0,06 | **0,51 ± 0,11** |
| Maks. düşüş | %−63 ± 4 | %−45 ± 2 |
| Devir/yıl | 42 ± 2 | 41 ± 4 |

Seed bazında doğrulama USD Sharpe: 0,40 · 0,64 · 0,58 · 0,54 · 0,39.

**NFR-032 yayın kapısı:**

| Baseline | USD Sharpe | PPO 0,51 |
|---|---|---|
| Markowitz min-varyans | 0,57 | ❌ geçemedi |
| XU100 al-tut | 0,68 | ❌ geçemedi |
| 1/N | 0,84 | ❌ geçemedi |
| Markowitz maks-Sharpe | 0,99 | ❌ geçemedi |

**Sonuç (NFR-036, olumsuz sonuç):** Yalnızca fiyat momentumu gören basit bir PPO ajanı, gerçekçi işlem maliyetleri altında hiçbir klasik baseline'ı geçemedi. Yılda ~41 kat devir, yılda ~%10 maliyet demektir. Doğrulamadaki pozitif getirinin büyük kısmı piyasanın genel yükselişinden gelir; eğitimde 5 seed'in hepsi dolar bazında zarar etti. Bu, öneri formundaki ana hipotezin (SSL temsilleri, KAN ve haber/makro verisinin bu farkı kapatması) **çıkış noktasıdır**.

## 9. Nicel hedeflerin gözden geçirilmesi

Öneri formu: *“Nicel hedefler 3. haftada temel modellerin sonuçlarına göre gözden geçirilecektir.”*

**Hedef 1 (öneri formu):** 2023–2025 test döneminde **reel TL bazında Sharpe ≥ 1,0** ve XU100'e göre en az %25 daha düşük maksimum düşüş (5 seed ortalaması).

**Sorun:** Doğrulamada (2021–22) hiçbir şey öğrenmeyen stratejilerin hepsi bu eşiği kolayca aşıyor: reel TL Sharpe 1/N 2,04, XU100 1,80, min-varyans 1,78, basit PPO 1,65. Sebep, yüksek enflasyonda TL nakdin reel olarak hızla erimesi ve Sharpe'ın nakde göre ölçülmesidir. 2023–2025'te de enflasyon %40–70 aralığında olduğu için aynı durum test döneminde de geçerli olacaktır. Bu hâliyle hedef, öğrenmeyi ölçmez.

**Revize hedef 1:** 2023–2025 test döneminde **USD bazında Sharpe oranı 1/N'den yüksek** ve **USD bazında** maksimum düşüş XU100'den en az %25 daha düşük (5 seed ortalaması).

| Gerekçe | |
|---|---|
| USD bazı | TL nakdin erimesinden doğan yapay şişmeyi ortadan kaldırır |
| 1/N'ye göre | Literatürde geçilmesi en zor basit baseline (DeMiguel vd., 2009); bizim doğrulamamızda ikinci en güçlü |
| Ulaşılabilir mi? | Doğrulamada Markowitz maks-Sharpe bu koşulu sağlıyor (USD Sharpe 0,99 > 0,84; düşüş %−31, XU100'ün %−52'sine göre %39 daha az). Hedef zor ama imkânsız değil |

**Hedef 2** (ön-eğitimli Transformer-KAN ajanının ön-eğitimsiz temel ajana göre Sharpe'ta en az %15 iyileşme, bootstrap p < 0,05) zaten göreli bir hedeftir; değişmedi. Karşılaştırma USD Sharpe ile yapılacaktır.

**Hedef 3** (ONNX p95 < 50 ms, API p95 < 300 ms) bu iş paketinden etkilenmez.

## 10. Öneri formundan sapmalar

| Öneri formunda | Uygulanan | Gerekçe | Kayıt |
|---|---|---|---|
| İşlem ertesi gün **açılışta** | Ertesi gün **kapanışta** | Yahoo açılış fiyatı 2010–2013'te güvenilmez (§3.2, #4) | NFR-027 v1.1; FR-035, FR-129 v1.3 |
| Eğitim 2010–2020 | Eğitim **2011–2020** | Fonlama maliyeti serisi 2011'de başlıyor; 2010 en düşük güvenli yıl | NFR-030 v1.2 |
| Risksiz getiri: TL politika faizi | TCMB ağırlıklı ortalama **fonlama maliyeti** | 2011–2017 faiz koridorunda fiilen ödenen faiz | veri_hatti §4.7 |
| Fiyatlar yfinance **ve TEFAS** | Yalnız yfinance | TEFAS henüz çekilmedi | Açık iş (§11) |
| Makro: TÜFE, faiz, **CDS** | TÜFE, fonlama, TCMB kuru | CDS için ücretsiz kaynak belirlenmedi | Açık iş, İP6 |
| Nicel hedef 1: reel TL Sharpe ≥ 1,0 | USD Sharpe > 1/N | §9 | Bu rapor |
| ~45 varlık | 68 (58 hisse, BIST 30'un tarihsel üyeleri dahil) | Hayatta kalma yanlılığı (NFR-028) | veri_hatti §6 |

## 11. Sınırlamalar ve açık işler

**Sınırlamalar** (ayrıntı: [veri_hatti.md §9](../veri/veri_hatti.md)):
1. 2010–2013/Q1 BIST 30 listesi bir varsayım; 2013/Q2–2014/Q3 orta, 2018 Şubat–Mayıs düşük güvenli. Doğrulama ve test %100 yüksek güvenli.
2. SODA ve TRKCM'nin (~4 yıl üyelik) fiyatı yok.
3. ENKAI ve CCOLA 2011–2016 temettüleri ve toplam getirileri eksik.
4. Baseline'larda temettü stopajı uygulanmadı (`adj_close`, hafif iyimser).
5. USD bazında risksiz getiri 0 alındı (USD faiz serisi yok).
6. Markowitz'in ilk yılı (2011) yeterli geçmiş olmadığı için 1/N gibi davranıyor.
7. Gün içi işlem durdurmaları günlük veriyle yakalanamıyor.

**Açık işler:**

| İş | Ne zaman |
|---|---|
| TEFAS fonları: alınacak mı? | Karar bekliyor |
| EDA'yı v2 verisiyle tekrar çalıştırma | İP4 |
| RL simülatörüne gerçek temettü nakdi ve stopaj, bölüm sonu purge | İP5 |
| Otomatik sızıntı testi (point-in-time) | İP4–İP5 |
| Onay ekranı görüntüsünün “kapanış” metniyle yenilenmesi | İP5 |
| ENKAI/CCOLA temettülerinin KAP'tan düzeltilmesi | Zaman kalırsa |

## 12. Sonraki adım: İP4

- **Backend:** FastAPI + PostgreSQL (`schema.sql` hazır), JWT, temel uç noktalar, Swagger, CI.
- **SSL ön-eğitim:** PatchTST kodlayıcı (60 günlük pencere, 5 günlük parçalar), maskeleme + karşıt öğrenme; temsil kontrolü (etkin rank, probe, t-SNE). Girdi: bu iş paketinin eğitim bölümü.

## 13. Tekrarlanabilirlik

| Öğe | Değer |
|---|---|
| Ham fiyat hash'leri | `2026-11-26`: `7edd7dedb1aaa794` · `2026-12-01_bist30_ek`: `7b3c2ef20f99a09f` |
| Temiz veri (v2) | `ab0b69652ccf0159` |
| Makro günlük | `c979dccc867ebed8` |
| Test mührü | `config/test_muhur.json` |
| Baseline metrikleri | `config/baseline_metrikler.csv` (4 model × 3 baz × 2 bölüm) |
| PPO metrikleri | `config/ppo_basit_metrikler.csv` (5 seed × 3 baz × 2 bölüm) |
| Modeller | `data/models/ppo_basit_bant010_sic1_s{0..4}_300k.zip` |
| Kod | `src/backtest/motor.py`, `src/rl/ortam.py`, `src/veri/test_erisim.py` |

Defterler `notebooks/01` → `09` sırasıyla çalıştırılarak bütün `data/` klasörü yeniden üretilebilir (NFR-022). İndirme hücreleri, ilgili ham klasör varsa atlanır.
