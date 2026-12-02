# Veri Hattı (İP3)

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 3 · **İlgili:** [ai_pipeline.md](../diagrams/ai_pipeline.md) · [fonksiyonel_isterler.md](../requirements/fonksiyonel_isterler.md) · [fonksiyonel_olmayan_isterler.md](../requirements/fonksiyonel_olmayan_isterler.md) · [teknoloji_yigini.md](../teknoloji_yigini.md)

Bu doküman, modelin eğitileceği fiyat verisinin **nereden geldiğini, nasıl temizlendiğini ve hangi varsayımlarla kullanıldığını** anlatır. Her karar, karşıladığı isterle birlikte verilmiştir. Kodun kendisi `notebooks/01–04` defterlerindedir; bu doküman o defterlerin “neden”ini kayda geçirir.

## 1. Genel akış

```mermaid
%%{init: {'theme':'base', 'themeVariables': {'fontFamily':'Arial', 'lineColor':'#64748B'}}}%%
flowchart LR
    Y[(yfinance)] --> R1["raw/2026-11-26<br/>38 varlık"]
    Y --> R2["raw/2026-12-01_bist30_ek<br/>30 hisse"]
    C[config/bist30_degisiklikler.csv<br/>Borsa İstanbul duyuruları] --> B
    R1 --> T[02 · Temizleme<br/>karantina + takvim + TL]
    R2 --> T
    T --> K[(clean/<br/>prices_try · tradable_mask<br/>karantina · manifest)]
    K --> E[03 · EDA]
    K --> B[04 · BIST 30 bileşimi]
    B --> S[(bist30_secilebilir<br/>4017 gün × 60 hisse)]
```

| Defter | Görev | Ana çıktı |
|---|---|---|
| `01_veri_cekme` | Ham fiyatları indirir, **değiştirmeden** saklar | `data/raw/yfinance/<tarih>/` |
| `02_temizleme` | Hatalı satırları karantinaya alır, takvimi kurar, TL'ye çevirir | `data/clean/prices_try.parquet`, `tradable_mask.parquet` |
| `03_eda` | Getiri, risk, korelasyon ve kuyruk analizi | Grafikler, bulgular (§7) |
| `04_bist30` | Her gün için BIST 30 üyeliği ve seçilebilir hisse evreni | `data/clean/bist30_*.parquet` |

## 2. Kaynak ve varlık evreni

**Kaynak:** Yahoo Finance (`yfinance` kütüphanesi), günlük veri, 2010-01-01 – 2025-12-31.

| Grup | Adet | Örnek | Para birimi |
|---|---|---|---|
| BIST hisseleri: ilk çekim | 28 | AKBNK, THYAO, TRALT | TRY |
| BIST hisseleri: ek çekim (tarihsel BIST 30 üyeleri) | 30 | MAVI, SOKM, ENJSA, DOHOL | TRY |
| Endeksler (yalnızca karşılaştırma) | 2 | XU100, XU030 | TRY |
| Döviz | 2 | USDTRY, EURTRY | TRY |
| Emtia | 3 | Altın, gümüş, Brent | USD |
| Global endeks | 1 | S&P 500 | USD |
| Kripto | 2 | BTC, ETH | USD |
| **Toplam** | **68** | | |

Ek çekim, tarihte BIST 30'a girip çıkmış hisselerin de veri setinde bulunması için yapıldı (§6, NFR-028). İki hisse çekilemedi: **SODA** ve **TRKCM** 2020'deki Şişecam birleşmesiyle borsadan çıktı; Yahoo'da verileri yok.

## 3. Ham katman (NFR-022, NFR-023, NFR-024)

- Her çekim **ayrı ve tarihli** bir klasöre yazılır; eski klasörün üzerine yazılmaz. Kayıt hücresi klasör varsa hiçbir şey yazmaz.
- Her klasörde `prices.parquet`, `fetch_report.csv` ve `manifest.json` bulunur. Manifest kaynağı, çekim zamanını, kütüphane sürümlerini, başarısız kodları ve **başarısızlık nedenini** kaydeder.
- Her satırda `source` ve `fetched_at` alanları vardır (NFR-023).
- Ham veride hem `close` hem `adj_close` saklanır; seçim temizleme katmanında yapılır.

**Yeniden deneme (FR-104):** Defterlerde her kod için 3 deneme, aralarda 5–10 saniye bekleme kullanıldı. FR-104'teki **5 dakika** aralık canlı sistemdeki zamanlanmış görev (APScheduler) için geçerlidir; defterde etkileşimli çalışıldığı için kısaltıldı.

**Teknik not:** Ek çekimde yfinance'in saat dilimi sorgusu (kütüphanede 10 sn ile sabit) sürekli zaman aşımına uğradı. BIST hisselerinin saat dilimi bilindiği için yfinance önbelleğine `Europe/Istanbul` elle yazıldı. Bu bilgi manifestte de kayıtlıdır.

## 4. Temizleme kuralları (FR-105, NFR-026)

Hiçbir satır silinmez. Sorunlu satır **karantinaya** taşınır ve nedeni yazılır. Her çalıştırmada **korunum testi** çalışır: `temiz + karantina = ham`.

### 4.1 BIST işlem takvimi

| Adım | Kural |
|---|---|
| 1 | Bir gün, o gün satırı olan hisselerin en az **yarısında işlem varsa** (hacim > 0) işlem günüdür (çoğunluk oylaması) |
| 2 | XU100'ün değer ürettiği günler de takvime eklenir (birleşim) |
| 3 | Resmî istisna: **2023-02-08** (deprem sonrası tüm işlemler iptal edildi) takvimden çıkarılır |
| Sonuç | **4017 işlem günü** (2010-01-04 – 2025-12-31) |

### 4.2 Karantina nedenleri

| Neden | Anlamı | v1 (38 varlık) | v2 (68 varlık) |
|---|---|---|---|
| `tatil_sahte_satir` | Takvimde olmayan güne Yahoo'nun eklediği satır | 2537 | 4706 |
| `islem_yok` | Takvimdeki günde hacim 0; dört fiyat da önceki kapanışın kopyası | 254 | 422 |
| `islemler_iptal` | 2023-02-08 | 28 | 56 |
| `fiyat_kopya` | Hisse dışı varlıkta hacim 0 ve değişim 0 | 11 | 11 |
| `izole_satir` | 20 işlem gününden kısa, büyük boşluklarla çevrili veri parçası | 1 | 1 |
| **Toplam** | | **2831** | **5196** |

### 4.3 Sıçrama kontrolü

- **Hisseler:** FR-105'teki %25 eşiği uygulanır. Eşiği aşan günler `close` ve `adj_close` için ayrı ayrı listelenip incelenir.
- **Diğer varlıklar:** FR-105 eşiği yalnızca hisse için tanımlıdır. Diğer türlerde oynaklık farklı olduğu için **türe göre eşik** kullanıldı:

| Tür | Eşik |
|---|---|
| Kripto | %50 |
| Döviz, altın, gümüş, emtia | %25 |
| Endeksler | %15 |

Bu satırlar **karantinaya alınmaz**, yalnızca `isaretli.csv`'ye yazılır. Gerçek piyasa hareketleri (ör. kur şokları) veriden silinmemelidir.

### 4.4 Fiyat türü

- Yahoo'nun `close` değeri zaten **bölünmeye** göre düzeltilmiştir; bedelsiz sermaye artırımlarında `close` sıçrama göstermez. `adj_close` buna ek olarak **temettüyü** de içerir. Bu yüzden bölünme düzeltmesi bir kez daha uygulanmamalıdır.
- Yatırımcı düzeltilmiş fiyattan alım-satım yapamaz. Bu yüzden her fiyat türünün kullanım yeri ayrıdır:

| Kullanım | Veri | Durum |
|---|---|---|
| Getiri, risk ve model girdileri | `adj_close` **getirileri** (toplam getiri serisi) | ✅ `prices_try.parquet` |
| Simülasyonda işlem fiyatı (t+1 **kapanışı**, NFR-027 v1.1) | Yahoo `close`: **temettüye göre düzeltilmemiş**, bölünmeye göre geriye doğru düzeltilmiş kapanış fiyatı. Açılış fiyatı neden kullanılmıyor: §4.5 | 🔜 §10 |
| Temettü geliri ve stopaj (NFR-029) | Temettü tablosu: hak kullanım tarihi, hisse başı tutar. Nakit olarak portföye eklenir, stopaj düşülür | 🔜 §10 |

**Kural: düzeltilmiş fiyatın *seviyesi* model girdisi olamaz.** `adj_close`, veri **çekildiği gün** geriye doğru hesaplanır. t günündeki düzeltilmiş fiyat, t'den **sonra** dağıtılan temettülere göre ölçeklenmiştir. Yani seviye gelecekten bilgi taşır. Getiri ve oranlar bu ölçekten etkilenmez. Yahoo düzeltmesi çarpımsaldır: her temettü için `f = 1 − temettü / önceki kapanış` katsayısı, o günden **önceki** bütün fiyatlara uygulanır. Bu durumda s₁ < s₂ ≤ t için:

> adj(s₁) / adj(s₂) = close(s₁) / close(s₂) × (s₁ ile s₂ **arasındaki** temettülerin katsayıları)

t'den sonraki temettülerin katsayıları pay ve paydada aynıdır ve sadeleşir. Geriye yalnızca s₁ ile s₂ arasındaki, yani **t anında zaten gerçekleşmiş** temettüler kalır. Bu yüzden pencerenin içinde temettü olsa bile, t gününe kadar olan fiyatlardan hesaplanan her oran yalnızca t'de bilinen bilgiyi içerir. Model bu nedenle yalnızca getiri ve oran görür; simülatör ise gerçek fiyat ve gerçek temettü nakit akışıyla çalışır.

Bu sonucun iki ön koşulu var ve ikisi de test edilecektir (§10):
1. **Düzeltme gerçekten bu formülle mi yapılmış?** Temettü tablosu çekildikten sonra `adj_close`, `close` ve temettülerden yeniden üretilip Yahoo'nunkiyle karşılaştırılacak.
2. **Sağlayıcı geçmiş düzeltmeleri sonradan değiştirebilir.** Ham veri tarihli ve değiştirilemez klasörlerde tutulduğu için (NFR-024) bir veri sürümü içinde tutarlılık garanti altındadır. Farklı tarihli iki çekim karşılaştırılarak revizyon olup olmadığı ölçülebilir.

**Not:** Aynı mantık bölünmeler için de geçerlidir. Yahoo'nun `open` ve `close` değerleri de gelecekteki bölünmelere göre geriye doğru düzeltilmiştir. Bu yüzden `close` seviyesi de model girdisi olamaz. Bu yüzden Yahoo'nun `close` değeri, o gün piyasada görülen **nominal** fiyatla aynı olmayabilir (aradaki fark sonraki bölünmelerin katsayısıdır).

**Simülatörün ölçek kuralı:** Fiyat, hisse adedi ve hisse başı temettü **aynı bölünme ölçeğinde** tutulur, yani Yahoo'nun bugünkü ölçeğinde. Portföyün TL değeri (adet × fiyat) ölçekten bağımsızdır; komisyon ve kayma da oransaldır. Bu nedenle sonuçlar nominal fiyatla yapılan hesapla aynı çıkar. Nominal fiyat gerekirse (ör. ekranda göstermek için) bölünme tablosundan geri hesaplanır.

Bu varsayım test edilecektir (§10): her temettü kaydında `temettü / önceki kapanış` oranı makul aralıkta olmalıdır. Örneğin bir bölünme ölçeği uyuşmazlığında bu oran 10 kat büyük ya da küçük görünür.

### 4.5 Açılış fiyatının güvenilirliği ve OHLC tutarlılığı

**OHLC tutarlılığı** (`high ≥ max(open, close)`, `low ≤ min(open, close)`, `high ≥ low`) ham veride 302 satırda bozuk çıktı. Negatif hacim yok.

| Tür | Satır | Karar |
|---|---|---|
| Döviz | 178 | Yalnızca kapanış kullanıldığı için karantina yok; `isaretli.csv` → `ohlc_tutarsiz` |
| Gümüş, altın, emtia | 112 | Aynı |
| Hisse | 12 | Hepsi 2012–2013; sapma < %1. İşaretlenir |

Hisse satırlarının hepsinde `open = close` ve ikisi de günün en yüksek–en düşük aralığının dışında. Bu, açılış fiyatının kapanıştan kopyalandığını düşündürdü. Bunun üzerine işlem günlerinde (hacim > 0) `open = close` oranı yıllara göre ölçüldü:

| Yıl | 2010 | 2011 | 2012 | 2013 | 2014 | 2015 | 2016–2025 |
|---|---|---|---|---|---|---|---|
| `open = close` oranı | %84,5 | %98,5 | %99,6 | %67,8 | %17,5 | %13,9 | %1,9–7,2 |

**Sonuç:** Yahoo'nun BIST açılış fiyatı 2010–2013'te neredeyse hiç gerçek değil, 2014–2015'te kısmen kopyadır. Eğitim dönemi (2011–2020) 2011–2015'i kapsadığı için açılış fiyatıyla gerçekçi işlem simüle edilemez.

**Karar:** İşlem fiyatı eğitim, backtest ve canlı uygulamada **t+1 kapanışıdır** (NFR-027 v1.1, FR-035 ve FR-129 v1.3). Karar t günü 18:30'da verildiği için işlem her zaman karardan sonradır; sızıntı yoktur. Bedeli bir seanslık ek gecikmedir. Açılışın güvenilir olduğu test döneminde (2023–2025) aynı ajan açılış fiyatıyla da çalıştırılıp fark raporlanacaktır (§10).

### 4.6 Kurumsal işlemler: temettü ve bölünme (NFR-029)

**Kaynak:** `yf.Ticker(t).history(actions=True)`. Fiyatlarla aynı istek kullanıldığı için temettüler fiyatlarla **aynı bölünme ölçeğindedir**. Ham veri `data/raw/yfinance_actions/2026-12-02/` (58/58 hisse); temiz tablo `data/clean/kurumsal_islemler.parquet`.

| | Sayı |
|---|---|
| Olay | 722 |
| Temettü | 629 (temettüsüz işlemin başladığı güne yazılı) |
| Bölünme / bedelsiz | 93 |

**Test 1, ölçek (temettü verimi = temettü / önceki kapanış):** Medyan %2,5, üst çeyrek %4,4, en yüksek %15,5. %20'yi aşan temettü yok. Çok düşük verimli 26 olay işaretlendi:

| İşaret | Olay | Hisse ve yıllar | Verim |
|---|---|---|---|
| `olcek_hatasi` | 17 | ENKAI 2011–2016 (11), CCOLA 2011–2016 (6) | %0,0003 – %0,016: normalin yüzlerce–binlerce katı küçük |
| `cok_dusuk_verim` | 9 | KONTR, ASELS, CCOLA (2017–2025) | %0,05 – %0,10: gerçek küçük temettü de olabilir |

**Test 2, §4.4 formülünün doğrulanması:** Her temettü gününde `adj_close / close` oranındaki sıçramadan temettü geri hesaplandı: `temettü_ima = önceki kapanış × (1 − r_önceki / r)`.

| Sonuç | Değer |
|---|---|
| `temettü_ima / Yahoo temettüsü` (628 olay) | ortalama 1,000 · std 0,004 |
| %5'ten fazla sapan | 2 (CCOLA'nın 0,0001 düzeyindeki tutarları; yuvarlama) |
| Olay olmayan günde `r` değişimi | 58 hisse × 16 yıl içinde 1 gün |

Yahoo düzeltmeyi §4.4'teki çarpımsal formülle yapıyor; düzeltilmiş fiyat oranlarının sızıntısız olduğu ispatının ön koşulu sağlanıyor.

**Test 2'nin kötü haberi:** `olcek_hatasi` olaylarında da oran ≈ 1 çıktı. Yani Yahoo `adj_close`'u **aynı yanlış küçük temettülerle** hesaplamış. ENKAI ve CCOLA'nın 2011–2016 temettüleri hem temettü tablosunda hem toplam getiri serisinde neredeyse yok sayılıyor. İki kaynak aynı hatayı taşıdığı için birbirini düzeltemez; düzeltme için bağımsız bir kaynak (KAP) gerekir (§9, §10).

**Tek olay dışı `r` değişimi, KCHOL 2016-04-26:** KCHOL'ün 2016-04-12 temettüsü, hissenin 2016-04-08 – 2016-04-25 arasındaki veri boşluğuna düşüyor. `r` sıçraması boşluktan sonraki ilk fiyat gününde (04-26) görünüyor. Bu bir sızıntı değil: düzeltme, temettüden sonraki ilk gerçek fiyata uygulanmış.

**Simülatör kuralı:** Temettü nakdi, temettü tarihinde **ya da ondan sonraki, hissenin gerçek fiyatı olan ilk günde** (`tradable = True`) eklenir ve stopaj düşülür. Böylece nakit, fiyattaki düşüşle aynı güne yazılır. Boşluk günlerinde portföy önceki fiyatla değerlendiği için (`ffill`), nakdi temettü tarihinde eklemek temettüyü iki kez saymak olurdu.

### 4.7 Makro veriler: EVDS (FR-106)

**Kaynak:** TCMB EVDS, `https://evds3.tcmb.gov.tr/igmevdsms-dis/`. API anahtarı istek başlığında (`headers={'key': ...}`) gönderilir ve repoya girmeyen `.env` dosyasında tutulur. Ham yanıtlar **bayt bayt** `data/raw/evds/2026-12-02_v2/` klasörüne yazıldı; her dosyanın SHA-256 değeri manifestte.

| Seri | EVDS kodu | Sıklık | Neden bu seri |
|---|---|---|---|
| TÜFE (2003=100) | `TP.FG.J0` | Aylık | Enflasyon |
| TCMB ağırlıklı ortalama fonlama maliyeti | `TP.APIFON4` | İş günü | 2011–2017 faiz koridoru döneminde politika faizi fiilen geçerli faizi göstermiyordu; fonlama maliyeti fiilen ödenen faizi gösterir |
| USD/TRY gösterge kuru (satış) | `TP.DK.USD.S.YTL` | İş günü | 15:30'da açıklanır, 18:30 kararında kesin olarak bilinir |

**EVDS'nin 1000 satır sınırı:** İlk indirme (`2026-12-02_kesik`) günlük serilerde tam 1000 satırda **hata vermeden** kesildi: fonlama 2022'den, kur 2023'ten başlıyordu. Seriler yıl yıl yeniden çekildi; her istekte `satır < 1000` doğrulanıyor. Kesik klasör kanıt olarak saklanır, kullanılmaz.

**Fonlama maliyeti 2011-01-03'te başlıyor:** 2010 dosyası tarih satırları içeriyor ama tüm değerler boş; seri o tarihte hesaplanmıyordu. Geriye doldurmak sızıntı olacağı için eğitim dönemi 2011'de başlatıldı (NFR-030 v1.2).

**Ne zaman biliniyordu? (`available_at`)** Her gözlem, açıklandığı anla birlikte `data/clean/makro_uzun.parquet` dosyasına yazılır:

| Seri | Gözlem | `available_at` | Varsayım |
|---|---|---|---|
| USD/TRY gösterge kuru | d günü | d günü 15:30 | TCMB'nin 15:30 yayın saati; 2010–2025 boyunca aynı olduğu varsayıldı |
| Fonlama maliyeti | d günü | d + 1 gün | Yayın saati bilinmediği için ihtiyatlı |
| TÜFE | M ayı | M+1 ayının **5'i** | TÜİK ayın 3'ünde 10:00'da açıklar; tatil için 2 gün pay |

Günlük tablo (`makro_gunluk.parquet`, 4017 gün × 6 sütun, parmak izi `c979dccc867ebed8`), her BIST günü için **18:30'da** `available_at ≤ karar anı` olan en son değeri alır (`merge_asof`, geriye doğru). Her seri için bu koşul kodla doğrulanır.

| Kontrol (2011–2025) | Sonuç |
|---|---|
| Kullanılan değerin yaşı: USD/TRY | her gün 0 |
| Fonlama | 1 gün (bayram sonrası en fazla 7) |
| TÜFE | 32–65 gün: her zaman **açıklanmış** son ay |
| Örnek | 2025-01-02'de Kasım 2024, 2025-01-06'da Aralık 2024, 2025-02-05'te Ocak 2025 TÜFE'si |

**Revizyon:** EVDS bugünkü değeri verir. TÜFE açıklandıktan sonra revize edilmez, fonlama maliyeti gerçekleşmiş işlemlerden hesaplanır. Bu iki seride revizyon sızıntısı riski düşüktür. GSYH gibi revize edilen bir seri eklenirse her değerin **ilk açıklanan** sürümü ayrıca saklanmalıdır.

## 5. Zaman hizalama ve TL dönüşümü (NFR-027)

**Karar zamanı:** 18:30. Ajan t günü 18:30'da karar verir, işlem **takvimdeki bir sonraki işlem gününün kapanışında** yapılır (NFR-027 v1.1, §4.5). Hafta sonu ve tatiller bu yüzden ayrıca ele alınmaz: cuma kararı pazartesi kapanışında, bayram öncesi karar bayram sonrası ilk gün gerçekleşir.

**Yarım günler** (bayram arifeleri, ör. 2024-04-09'da 13:00): Seans erken bittiği için kapanış 18:30'da zaten bilinir; karar ve işlem kuralı değişmez. Takvimde yarım günler henüz işaretli değil. Arife günleri işlem hacmi düşük olduğu için `session_type` (tam / yarım) alanı eklenecek; yarım gün listesi Borsa İstanbul'un tatil duyurularından alınacaktır (§10). `next_trading_day` alanı da takvime eklenecek; böylece simülatör bir sonraki işlem gününü takvimden okur, kendisi hesaplamaz.

| Varlık | 18:30'da bilinen değer | Uygulama |
|---|---|---|
| BIST hisseleri ve endeksleri (`.IS`) | O günün kapanışı (seans ~18:00'de biter) | Olduğu gibi |
| Diğer tüm varlıklar: döviz (USDTRY, EURTRY), altın, gümüş, Brent, S&P 500, kripto | **Bir önceki günün** kapanışı | Tarih +1 gün kaydırılır |

Kural kodda tek satırdır: `.IS` ile bitmeyen her kod kaydırılır. Döviz de buna dahildir. Yahoo'nun günlük döviz çubuğu Türkiye saatiyle gece yarısına doğru kapanır, yani 18:30'da henüz bilinmez.

**Yaz/kış saati kontrolü:** Kaydırma kuralı saat değişimlerinden etkilenmez. Her varlığın günlük kapanışı 18:30'dan **sonra** gerçekleşir:

| Piyasa | Günlük kapanış (Türkiye saati) |
|---|---|
| ABD hisseleri, yaz saati (EDT) | 23:00 |
| ABD hisseleri, kış saati (EST) | 00:00 (ertesi gün) |
| Kripto (Yahoo çubuğu UTC 24:00'te biter) | 03:00 (ertesi gün) |

**Bilinen ihtiyatlılık:** Döviz ve altın gün içinde sürekli işlem görür; 18:30'da güncel kur bilinir, ama kural bir önceki günün kapanışını kullanır. Bu bilgi bir gün eskidir, ama geleceği göstermez. Kur için daha güncel ve resmî bir değer EVDS adımında gelecek: TCMB gösterge kuru her gün 15:30'da yayımlanır, yani 18:30'da kesin olarak bilinir. Bu değer `available_at` alanıyla saklanacak ve sabit +1 gün kuralının yerini alabilecektir (§10).

Bu kural, “veri hangi güne ait” sorusuna değil, “veri karar anında biliniyor muydu” sorusuna göre kurulmuştur. Kuralın kodla doğrulanması sızıntı testinin işidir (NFR-027, §10).

- **TL dönüşümü:** USD fiyat × USDTRY. Altın ve gümüş: ons → gram (÷ 31,1035). Çarpılan iki değer de aynı kuraldan geçmiştir: ikisi de +1 gün kaydırılıp BIST takvimine yalnızca geçmişten doldurularak (`ffill`) yerleştirilir. Böylece her BIST gününde, iki değer de **o gün 18:30'da bilinen son değerdir**. Kural her varlık için **kendi son gözlemini** seçer: pazartesi günü altın ve USDTRY için cuma kapanışı, hafta sonu da işlem gören kripto için **pazar** kapanışı kullanılır (pazar çubuğu Türkiye saatiyle pazartesi 03:00'te biter). Bu eşleşmenin hafta sonu ve tatil günlerinde doğru çalıştığı sızıntı testinde ayrıca kontrol edilecektir (§10).
- **Değerleme ve işlem ayrımı:**
  - `prices_try` boşlukları yalnızca **geçmişten** doldurur (`ffill`). Bu dosya değerleme içindir.
  - `tradable_mask` o gün **gerçek** fiyat olup olmadığını gösterir. Ajan yalnızca `tradable = True` olan varlıkta işlem yapabilir.

## 6. BIST 30 tarihsel bileşimi (NFR-028, FR-106)

### 6.1 Yöntem

1. Borsa İstanbul'un 2013/Q2 – 2026/Q4 arasındaki tüm çeyreklik endeks duyuruları okundu. Her satır kaynak duyuru numarasıyla `config/bist30_degisiklikler.csv` dosyasına yazıldı.
2. Bilinen güncel listeden (Aralık 2026) **geriye doğru** gidildi: her değişiklikte girenler çıkarıldı, çıkanlar eklendi.
3. Her adımda iki test çalıştı:
   - **Tam 30:** Her dönemde tam 30 hisse var mı?
   - **Tutarlılık:** Giren hisse o tarihte listede mi, çıkan hisse listede değil mi?
4. Kod değişiklikleri Yahoo kodlarına eşlendi: KOZAA → TRMET, IPEKE → TRENJ (KOZAL zaten TRALT olarak yazıldı).

### 6.2 Testin yakaladığı hatalar

| Bulgu | Düzeltme | Güven |
|---|---|---|
| 2013/Q2'de 2 giren / 1 çıkan görünüyordu | AKFEN BIST 50/100 satırıydı; yalnızca TAVHL girdi. Aslan (2019) tezindeki 1/1 sayısıyla uyumlu | orta |
| MAVI halka arzdan hemen sonra endekse girmişti | 21.06.2017 duyuru dipnotu: MAVI hızlı giriş, DOHOL çıkış; 03.07.2017'de DOHOL geri alındı | yüksek |
| ENJSA, MPARK, SOKM hızlı girişleri duyurularda yok | Tam 30 testinden **çıkarım**: SKBNK, ECILC, OTKAR çıkmış olmalı. Tarih = Yahoo'daki ilk işlem günü | **düşük** |

Son durum: **59 değişiklik satırı** (54 yüksek, 2 orta, 3 düşük güven) → **60 dönem**, her dönemde tam 30 hisse, **0 çelişki**.

**Testin sınırı:** “Tam 30” testi sayıyı kontrol eder, **hangi** hissenin çıktığını kontrol etmez. 2018'deki üç çıkarım yanlış eşleştirilmiş olsa bile test geçer. Bu satırlar bu yüzden `dusuk` etiketlidir.

### 6.3 Seçilebilir evren

Bir hisse, bir günde yalnızca **iki şart birden** sağlanırsa seçilebilir:

> **seçilebilir = o gün BIST 30'da ∧ o gün gerçek fiyatı var (`tradable`)**

| Ölçü | Değer |
|---|---|
| Tarihsel BIST 30 üyesi | 61 kod / 60 Yahoo kodu |
| Fiyatı olan | 58 / 60 (eksik: SODA, TRKCM) |
| Üyelik günlerinde fiyat kapsamı | **%99,1** (ek çekimden önce %82) |
| Ortalama seçilebilir hisse | 29,59 / 30 |
| Tam 30 olan gün | 2763 / 4017 |
| Hiç işlem yapılamayan gün | 3 (2012-10-24, 2016-01-22, 2024-04-09) |

**Hiç işlem yapılamayan üç gün resmî kaynaklarla kontrol edildi.** Üçünde de borsa **açıktı**; eksiklik Yahoo verisinden kaynaklanıyor:

| Gün | Gerçekte | Kanıt |
|---|---|---|
| 2012-10-24 | Kurban Bayramı arifesi, **yarım gün** işlem | Borsa İstanbul duyurusu (12329) |
| 2016-01-22 | Normal işlem günü | XU100 o gün %+2,44 değişti; hisse satırlarının tamamı hacim 0 |
| 2024-04-09 | Ramazan Bayramı arifesi, işlem **13:00'e kadar** | Basın haberi; XU100 %+0,59 |

Bu günlerde portföy önceki fiyatla değerlenir, ajan işlem yapmaz. Bu yaklaşım ihtiyatlıdır: gerçekte mümkün olan bir işlemi yasaklar, ama olmayan bir fiyattan işlem yaptırmaz.

**İşlem maskesi:** `tradable` verinin **analiz için** geçerli olduğunu gösterir. Simülasyonda emrin gerçekleşmesi için ayrıca **t+1 günü** gerçek kapanış fiyatının bulunması (`tradable`) ve hacmin 0'dan büyük olması gerekir. Bu ikinci maske (`execution_mask`) simülatörle birlikte kurulacaktır.

**Likidite sınırı:** BIST 30 üyeliği her emir büyüklüğü için likidite garantisi vermez. Simülatörde bir hissedeki emir, o hissenin son 20 günlük ortalama işlem değerinin **%1'ini** aşamaz. Aşan kısım gerçekleşmez ve nakitte kalır. Oran bir yapılandırma parametresidir; bireysel yatırımcı ölçeğinde bu sınıra nadiren ulaşılması beklenir, ama kural ölçeklenmede yanlış sonuçları önler.

**İşlem durdurmaları:** Günlük OHLCV verisi durdurmaları ancak kısmen gösterir. Gün boyu süren bir durdurma hacim 0 olarak görünür. Ama gün içinde başlayıp biten bir durdurmada hacim pozitiftir ve günlük veriden anlaşılamaz. Simülatör emirleri t+1 **kapanış** fiyatından gerçekleştirir. Kapanıştan önce başlayıp kapanışa kadar süren bir durdurmada Yahoo'nun kapanış fiyatı aslında durdurma anındaki son fiyattır; gerçekte o fiyattan işlem yapılamazdı. Bu bir simülasyon sınırlamasıdır (§9). Borsa İstanbul ve KAP'taki işlem durdurma duyuruları ileride ayrı bir tablo olarak eklenebilir.

### 6.4 Belirsizlik hangi dönemi etkiliyor?

Liste bugünden **geriye** doğru kurulduğu için bir dönemin listesi, o dönemi başlatan değişiklikten değil, **sonraki** değişikliklerden hesaplanır. Bu yüzden belirsiz bir değişiklik satırı, kendisinden **önceki** dönemlerin güvenini düşürür. Etiketler bu kurala göre pencereler hâlinde verilmiştir:

| Pencere | Güven | Gerekçe | Gün (NFR-030 bölümü) |
|---|---|---|---|
| 2010-01-04 – 2013-03-31 | `varsayim` | Duyuru yok; en eski bilinen liste kullanıldı | 820 (eğitim) |
| 2013-04-01 – 2014-09-30 | `orta` | 2014/Q4'te duyuru 1 giren / 1 çıkan, Aslan (2019) 2 / 2 diyor; fark büyük olasılıkla Asya Katılım (ASYAB). ASYAB eksikse bu pencerede bir hisse eksik, bir hisse fazladır | 375 (eğitim) |
| 2018-02-08 – 2018-05-17 | `dusuk` | 3 hızlı girişte çıkan hisse çıkarımla bulundu | 69 (eğitim) |
| Diğer bütün günler | `yuksek` | Her değişiklik resmî duyuruya dayanıyor | 1503 eğitim · 501 doğrulama · **749 test** |

**2018 penceresi neden dar?** SKBNK (giriş 2018-01), ECILC (giriş 2017-10) ve OTKAR (giriş 2015-04) resmî duyurularla girdi; sonraki hiçbir duyuruda “çıkan” olarak geçmiyor. Duyuru dışındaki tek olaylar ENJSA, MPARK ve SOKM'nin hızlı girişleri olduğuna göre, üçü de 2018-02-08 ile 2018-05-18 arasında çıkmış olmalıdır. Hangi hissenin hangi tarihte çıktığı belirsizdir, ama pencereden önce üçü de kesin olarak endekste, sonra kesin olarak dışarıdadır. Bu akıl yürütmenin dayandığı varsayım (“duyuru dışı her çıkış bilinen bir olayla oldu”) yanlış olsaydı “tam 30” testi bozulurdu. Testin yakalayamayacağı tek durum, aynı anda bir girişin de kayıp olmasıdır.

**Sonuç:** Doğrulama ve test dönemlerinin **tamamı** yüksek güvenlidir. Belirsizlik yalnızca eğitim verisindedir: eğitim günlerinin %54'ü `yuksek`, %30'u `varsayim`, %14'ü `orta`, %2'si `dusuk`. Etiketler `data/clean/bist30_guven_gunluk.parquet` (günlük) ve `bist30_uyelik_donem.parquet` (`guven`, `kaynak` sütunları) dosyalarındadır. Eğitimde belirsizliğin etkisi iki eğitimle ölçülecektir: tüm günler ↔ yalnızca `yuksek` günler (§10).

## 7. Keşifsel analiz bulguları (v1 verisi)

| Bulgu | Sonuç | Model için anlamı |
|---|---|---|
| Kalın kuyruk | 4σ üstü gün sayısı XU100'de 21, normal dağılımda beklenen 0,25 (~84 kat). USDTRY basıklığı 101 | Normal dağılım varsayan risk ölçüleri riski olduğundan küçük gösterir |
| Korelasyon | 18:30 hizalamasından sonra XU100'ün döviz, altın ve S&P 500 ile günlük korelasyonu ≈ 0 | Aynı gün korelasyonu (analiz için) farklıdır; model yalnızca hizalı veriyi görür |
| Rejim değişimi | XU100–dolar korelasyonu 2017 sonrası değişiyor | Dağılım kayması: eğitim (2011–20) ile test (2023–25) aynı dünya değil |
| Dolar bazında getiri | TL getirisinden dolar etkisi çıkarıldığında tablo değişiyor | Ödül fonksiyonunda para birimi seçimi kritik |

EDA, v2 verisi geldikten sonra tekrar çalıştırılmalıdır (§9).

## 8. Veri sürümleri

| Sürüm | Varlık | Kaynak klasörler | Parmak izi (SHA-256, ilk 16) | Kullanım |
|---|---|---|---|---|
| v1 | 38 | `2026-11-26` | `014329516fb6ce6a` | 03 EDA |
| **v2** | **68** | `2026-11-26` + `2026-12-01_bist30_ek` | **`ab0b69652ccf0159`** | 04 BIST 30 ve sonrası |

v1'in temiz dosyaları ayrı saklanmadı. Ancak temizleme deterministiktir (NFR-022): `02_temizleme` yalnızca `2026-11-26` klasörüyle çalıştırılırsa v1 aynı parmak iziyle yeniden üretilir.

**Deney kaydı:** Bir modelin hangi veriyle eğitildiği kesin olarak izlenebilmelidir. Bu yüzden her eğitim çalıştırmasında MLflow'a (`ai_pipeline.md`, NFR-045) şunlar yazılır:

| Alan | Örnek |
|---|---|
| Ham veri hash'i | Her ham klasörün `prices.parquet` SHA-256 değeri |
| Temiz veri hash'i | `ab0b69652ccf0159` |
| Yatırım evreni | `bist30_degisiklikler.csv` hash'i + kullanılan güven seviyeleri |
| Tarih aralıkları | Eğitim / doğrulama / test sınırları (NFR-030) |
| Yapılandırma | Hiperparametreler, maliyet varsayımları, likidite sınırı |
| Kod sürümü | Git commit |

Ham veri hash'i bugün manifestte yok; temizleme defteri tarafından hesaplanıp temiz manifeste yazılacaktır (§10).

## 8b. Zaman sıralı bölme ve test mührü (NFR-030)

`07_bolme` defteri günlük tabloları (fiyat, işlem maskesi, seçilebilir evren, üyelik güveni, makro) ve kurumsal işlemleri üç bölüme ayırır. Bölmeden önce beş günlük tablonun tarih indeksinin birebir aynı olduğu doğrulanır.

| Bölüm | İlk gün | Son gün | BIST günü | Üyelik güveni |
|---|---|---|---|---|
| Eğitim | 2011-01-03 | 2020-12-31 | 2516 | %60 yüksek; geri kalanı orta / düşük / varsayım (§6.4) |
| Doğrulama | 2021-01-04 | 2022-12-30 | 501 | %100 yüksek |
| **Test** 🔒 | 2023-01-02 | 2025-12-31 | 749 | %100 yüksek |

Toplam 3766 gün, 2011–2025 arasındaki bütün BIST günlerine eşit: hiçbir gün kaybolmadı ya da iki bölüme girmedi. 2010 verisi `data/clean` içinde kalır, hiçbir bölüme girmez (NFR-030 v1.2).

**Test mührü:** `config/test_muhur.json` (repoda) her test dosyası için iki hash tutar:

| Hash | Kaynağı | Cevapladığı soru |
|---|---|---|
| `bayt` | Dosyanın baytları | Dosya diskte değişti mi? |
| `icerik` | `pd.util.hash_pandas_object` ile tablonun değerleri | Veri değişti mi? (kütüphane sürümünden bağımsız) |

Mühür, test verisine bakmayı **engellemez**; değiştiğini ya da değiştirildiğini **gösterir**. Mührün tarihi, repodaki commit tarihidir.

**Erişim kapısı:** Test verisi yalnızca `src/veri/test_erisim.py` → `test_oku(tablo, neden)` ile okunur. Fonksiyon en az 10 karakterlik bir neden ister, içerik hash'ini mühürle karşılaştırır (bozuksa okumayı reddeder) ve her okumayı `data/splits/test/erisim_log.csv` dosyasına yazar (zaman, kullanıcı, tablo, neden). İlk kayıt, fonksiyonun kendi testidir (2026-12-02; veri incelenmedi).

**Bölüm sınırında sızıntı (purge):** Ödül t+1 kapanışıyla hesaplandığı için bir bölümün son gününün ödülü, sonraki bölümün ilk fiyatını kullanır (ör. 2020-12-31 → 2021-01-04). Simülatör her bölümün **son gününü ödül hesabından çıkarır**. Geçmişe bakan öznitelikler (ör. doğrulamanın ilk günü için 2020'nin son 60 günü) sızıntı değildir.

## 9. Sınırlamalar

1. **2010-01-01 – 2013-03-31:** Bu dönemin duyuruları elde edilemedi; en eski bilinen liste kullanıldı. Bu listede EKGYO (halka arz Aralık 2010) ve TRALT (ilk fiyat Şubat 2010) gibi o tarihte işlem görmeyen hisseler var. Eğitim döneminin ilk ~3 yılında hayatta kalma yanlılığı **tamamen giderilemedi**.
2. **2018 hızlı girişleri:** ENJSA, MPARK ve SOKM'nin yerine çıkan hisseler ve kesin tarihler çıkarımdır (`dusuk`).
3. **SODA, TRKCM:** İkisinin toplam ~4 yıllık üyeliğinde fiyat yok. Borsadan çıkarken ortaklar Şişecam payı aldı; bu getiri veri setinde yok.
4. **Yahoo veri boşlukları:** ISCTR (2010'un ilk 44 günü), MGROS (ilk 49 gün) ve 3 tam gün.
5. **Gün içi işlem durdurmaları:** Günlük veriyle tam olarak yakalanamaz (§6.3). Simülasyon bu durumlarda iyimser olabilir.
6. **ENKAI ve CCOLA temettüleri, 2011–2016:** Yahoo'da 17 temettü yanlış ölçekte; `adj_close` da aynı hatayı taşıyor. Bu iki hissenin o yıllardaki toplam getirisi, temettü verimi kadar (yılda birkaç yüzde) olduğundan düşük. Yalnızca eğitim dönemini etkiler (§4.6).
7. **Tek kaynak:** Fiyatlar tek kaynaktan (Yahoo) geliyor; ikinci bir kaynakla çapraz kontrol yapılmadı.

## 10. Açık işler

Sıra önceliğe göredir. “Aşama” sütunu `ai_pipeline.md`'deki aşamadır. 1. aşama dışındaki işler planda zaten vardır; burada yalnızca veri hattıyla bağlantıları gösterilir.

| # | İş | Öncelik | İster | Aşama |
|---|---|---|---|---|
| 1 | Ek kalite kuralları: OHLC tutarlılığı ve negatif hacim. ✅ 302 satır `isaretli.csv` → `ohlc_tutarsiz` (§4.5) | Yüksek | FR-105, NFR-026 | 1 · Veri |
| 2 | v2 için hisse bazında tamlık (≥ %98). ✅ 58/58 hisse geçti (en düşük PGSUS %98,0) | Yüksek | NFR-025 | 1 · Veri |
| 3 | Günlük üyelik verisine güven etiketi ve kaynak duyuru numarası. ✅ Tamamlandı (§6.4) | Kritik | NFR-028 | 1 · Veri |
| 3b | **Veri kalite raporu:** her çalıştırmada eksik fiyat oranı, karantina sayıları, geçersiz OHLC, üyelik kapsamı, hizalama ihlali → `kalite_raporu.json` | Yüksek | NFR-025, NFR-026 | 1 · Veri |
| 3c | Ham veri hash'lerini temiz manifeste ekleme. ✅ | Yüksek | NFR-022, NFR-045 | 1 · Veri |
| 3d | Takvime `next_trading_day` ve `session_type` (yarım gün listesi Borsa İstanbul duyurularından) | Orta | NFR-027 | 1 · Veri |
| 4 | Temettü ve bölünme tablosu, ölçek testi, `adj_close` formül testi. ✅ Tamamlandı (§4.6) | Kritik | NFR-027, NFR-029 | 1 · Veri |
| 4b | ENKAI ve CCOLA'nın 2011–2016 temettülerini KAP'tan doğrulayıp `olcek_hatasi` olaylarını düzeltme | Düşük (zaman kalırsa) | NFR-029 | 1 · Veri |
| 5 | EVDS: TÜFE, fonlama maliyeti, TCMB gösterge kuru, `available_at` ile. ✅ Tamamlandı (§4.7). Açık kalan: TL dönüşümünde Yahoo USDTRY yerine TCMB kurunun kullanılması | Kritik | FR-106, NFR-023 | 1 · Veri |
| 6 | Eğitim / doğrulama / test bölmesi; test mührü ve erişim kapısı. ✅ Tamamlandı (§8b) | Kritik | NFR-030 | 1 · Veri |
| 7 | EDA'yı v2 ile tekrar çalıştırma | Orta | — | 1 · Veri |
| 8 | Bozuk test verisiyle kural testi. **Point-in-time testi:** t gününden sonraki veriler değiştirilir, t günü ve öncesi için üretilen özellikler yeniden hesaplanır; değişen tek bir değer bile sızıntı demektir. Özellikle düzeltilmiş fiyatlar, hafta sonu/tatil TL dönüşümü ve EVDS revizyonları için | Kritik | NFR-039, NFR-027 | 1 · Veri, 4 · Değerlendirme |
| 9 | Simülatör: t+1 kapanış fiyatı, temettü nakit akışı, `execution_mask`, likidite sınırı, komisyon, kayma, stopaj, bölüm sonu purge (§8b) | Kritik | NFR-029 | 3 · RL eğitimi (ortam) |
| 10 | Walk-forward backtest, baseline kıyası, duyarlılık analizleri: belirsiz üyelik dönemleri hariç; test döneminde t+1 açılış ↔ kapanış | Kritik | NFR-031 – 036 | 4 · Değerlendirme |
| 11 | Canlı sistemde 5 dakika aralıklı yeniden deneme ve izleme | Sonra | FR-104 | Canlı sistem |

## 11. İzlenebilirlik

| İster | Nerede karşılandı |
|---|---|
| FR-104 | `01`, `04` · `fetch_one` (3 deneme) |
| FR-105 | `02` · karantina nedenleri, sıçrama eşikleri |
| FR-106 | `04` · `config/bist30_degisiklikler.csv`, `bist30_uyelik_*.parquet`; `06` · `makro_uzun.parquet` (`available_at`), `makro_gunluk.parquet` |
| NFR-022 | Ham klasörler değişmez; temiz veri ham veriden aynı kodla yeniden üretilir |
| NFR-023 | Her satırda `source`, `fetched_at`; her klasörde `manifest.json` |
| NFR-024 | Tarihli klasörler; kayıt hücresi mevcut klasörün üzerine yazmaz |
| NFR-025 | `02` · hisse bazında tamlık tablosu (v2: 58/58 hisse ≥ %98) |
| NFR-026 | `karantina.csv` (neden + satır), korunum testi |
| NFR-027 | 18:30 hizalaması, yabancı varlıklarda +1 gün, yalnızca geçmişten `ffill` |
| NFR-028 | `bist30_secilebilir.parquet`: her gün o günkü BIST 30; `bist30_guven_gunluk.parquet`: her günün üyelik güveni |
| NFR-030 | `07` · `data/splits/{egitim,dogrulama,test}`, `config/test_muhur.json`, `src/veri/test_erisim.py` (erişim logu) |

## Kaynaklar

- Borsa İstanbul, çeyreklik “BIST Pay Endeksleri kapsamında yer alacak paylarda değişiklik” duyuruları (2013–2026). Duyuru numaraları `config/bist30_degisiklikler.csv` → `kaynak_id`.
- Borsa İstanbul, Genel Mektup 4019 (2013/Q2).
- Borsa İstanbul, duyuru 12329: 24 Ekim 2012'nin yarım gün olması.
- Türkiye Gazetesi: “Borsa İstanbul 8 Nisan tam gün, 9 Nisan saat 13:00'e kadar işlem görecek” (2024).
- Mavi Giyim, BIST 30'a dahil edilme duyurusu (21.06.2017).
- Aslan, 2019, Boğaziçi Üniversitesi yüksek lisans tezi, Tablo 3: BIST 30 çeyreklik giriş/çıkış sayıları (doğrulama için).
