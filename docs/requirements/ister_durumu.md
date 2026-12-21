# İster Durum Tablosu

> Bu tablo `scripts/ister_durumu.py` ile üretilir. Kod, defter ve testlerdeki ister ID eşleşmeleri uygulama izi gösterir. Kabul durumu için her maddenin kriteri ve test sonucu ayrıca doğrulanır. Bilinen açıklar ve doğrulanmış raporlar betikte kayıtlıdır.

**Durumlar:** ✅ backend/model kodunda uygulandı · 🟡 kısmen · 🟨 yalnız arayüzde (örnek veri) · ⏸ gerekçesiyle ertelendi · ⚪ başlanmadı

## Özet

| Tür | ✅ uygulandı | 🟡 kısmen | 🟨 arayüzde | ⏸ ertelendi | ⚪ başlanmadı | Toplam |
|---|---|---|---|---|---|---|
| FR | 38 | 8 | 54 | 2 | 34 | 136 |
| NFR | 32 | 9 | 6 | 0 | 17 | 64 |

## Fonksiyonel isterler

| ID | İster | Öncelik | Durum | Kanıt / not |
|---|---|---|---|---|
| FR-001 | Sistem, kullanıcının ad, e-posta, telefon numarası ve şifreyle kayıt olmasını sağlamalıdır. | 🔴 M | ✅ uygulandı | `kimlik.py`, `guvenlik.py`, `test_guvenlik.py` +1 |
| FR-002 | Şifre en az 8 karakter olmalı, en az bir harf ve bir rakam içermelidir. | 🔴 M | ✅ uygulandı | `kimlik.py`, `guvenlik.py`, `test_guvenlik.py` +1 |
| FR-003 | Sistem, kayıt sırasında e-posta adresine 6 haneli bir doğrulama kodu göndermeli; kod doğrulanmadan hesap ak… | 🔴 M | 🟡 kısmen | SMTP üzerinden e-posta gönderimi uygulanmış ve taklit sunucuyla test edilmiş. Gerçek sağlayıcıyla canlı doğrulama açık. |
| FR-004 | Sistem, kayıt sırasında telefon numarasına SMS ile 6 haneli bir doğrulama kodu göndermelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-005 | Sistem, KVKK aydınlatma metni ve "yatırım tavsiyesi değildir" onayı verilmeden kaydı tamamlamamalıdır. | 🔴 M | ✅ uygulandı | `kimlik.py`, `test_kimlik.py` |
| FR-006 | Kullanıcı, e-posta + şifre veya telefon + şifre ile giriş yapabilmelidir. | 🔴 M | ✅ uygulandı | `kimlik.py`, `test_kimlik.py` |
| FR-007 | Şifre doğrulandıktan sonra sistem, girişte kullanılan kanala (e-posta ise e-postaya, telefon ise SMS'e) tek… | 🔴 M | 🟡 kısmen | TLS üzerinden SMTP desteği mevcut. Canlı SMTP yapılandırması ve SMS sağlayıcısı açık. |
| FR-008 | Doğrulama kodları 5 dakika geçerli ve tek kullanımlık olmalıdır; "Kodu tekrar gönder" 60 saniyede bir kulla… | 🔴 M | ✅ uygulandı | `kimlik.py`, `guvenlik.py`, `test_kimlik.py` |
| FR-009 | Hatalı şifre veya kodla yapılan giriş reddedilmeli; hangi bilginin yanlış olduğu belirtilmemeli ve 5 hatalı… | 🔴 M | ✅ uygulandı | `kimlik.py`, `guvenlik.py`, `test_kimlik.py` |
| FR-010 | Erişim token'ının süresi dolduğunda kullanıcı tekrar giriş yapmaya yönlendirilmelidir. | 🔴 M | ✅ uygulandı | `bagimliliklar.py`, `kimlik.py`, `guvenlik.py` +2 |
| FR-011 | Sistem, şifresini unutan kullanıcıya seçtiği kanaldan (e-posta veya SMS) bir sıfırlama kodu göndermelidir. | 🟡 S | 🟡 kısmen | Şifre sıfırlama ve SMTP desteği mevcut. Canlı SMTP yapılandırması ve SMS sağlayıcısı açık. |
| FR-012 | Kullanıcı, kişisel verilerinin tamamını JSON dosyası olarak indirebilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-013 | Kullanıcı hesabını silebilmeli; silme işleminde tüm kişisel verileri kalıcı olarak silinmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-014 | Kullanıcı uygulama dilini (Türkçe / İngilizce / Arapça) ve temasını (aydınlık / karanlık) seçebilmelidir. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-138 | Kod ile yapılan ilk girişten sonra kullanıcı 6 haneli bir uygulama PIN'i belirlemeli; uygulama her açılışta… | 🔴 M | ✅ uygulandı | `kimlik.py`, `test_kimlik.py` |
| FR-015 | Sistem, 6 soruluk bir risk profili testi sunmalı ve cevaplara göre kullanıcıyı temkinli, dengeli veya cesur… | 🔴 M | 🟡 kısmen | Altı yanıt mobilde tamamlanıyor. API puanı ve profili hesaplayıp veritabanına kaydediyor. Cihaz kabul testi açık. |
| FR-016 | Risk profili, modelin öneri üretirken kullandığı risk katsayısını (λ) belirlemelidir. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-017 | Risk profili testi tamamlanmamışsa sistem varsayılan olarak "dengeli" profili kullanmalı ve kullanıcıya tes… | 🔴 M | 🟡 kısmen | İlk öneri Dengeli profille hesaplanıyor ve öneri ekranında risk testi bağlantısı çıkıyor. Cihaz kabul testi açık. |
| FR-018 | Kullanıcı testi istediği zaman tekrar çözebilmeli; yeni profil bir sonraki öneriden itibaren geçerli olmalı… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-019 | Kullanıcı ad, hedef tutar, hedef tarihi ve mevcut birikim girerek birden fazla finansal hedef oluşturabilme… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-020 | Sistem, her hedef için gereken aylık birikimi ve enflasyona göre hedefin gelecekteki maliyetini hesaplamalı… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-021 | Hedef ilerlemesi yüzde olarak ve "yolunda / geride" durumuyla gösterilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-022 | Kullanıcı aylık gelirini ve kategori bazlı giderlerini (kira, fatura, market, diğer) girebilmelidir. | ⚪ C | ⚪ başlanmadı |  |
| FR-023 | Sistem, aylık toplam giderin 3 ve 6 katı olarak bir acil durum fonu hedefi önermelidir. | ⚪ C | ⚪ başlanmadı |  |
| FR-024 | Sistem tasarruf oranı, acil durum fonu, portföy çeşitliliği ve reel getiriden 0-100 arası bir finansal sağl… | ⚪ C | ⚪ başlanmadı |  |
| FR-025 | Sağlık skorunun yanında hangi verilerle hesaplandığı ve "tahmini bir göstergedir" uyarısı yer almalıdır. | ⚪ C | ⚪ başlanmadı |  |
| FR-026 | Kullanıcı harcamalarını kategorilere ayırarak kaydedebilmeli ve aylık harcama özetini görebilmelidir. | ⚪ C | ⚪ başlanmadı |  |
| FR-027 | Kullanıcı maaş, kira, fatura gibi tekrarlayan tarihleri ekleyebilmeli ve tarihten bir gün önce hatırlatma a… | ⚪ C | ⚪ başlanmadı |  |
| FR-028 | Kullanıcı başlangıç sermayesi, varlık evreni ve ajan seçerek sanal portföy oluşturabilmelidir. | 🔴 M | ✅ uygulandı | `oneriler.py`, `portfoyler.py`, `varliklar.py` +2 |
| FR-029 | Portföy oluştururken başlangıç sermayesi en az 1.000 TL olmalı ve en az 2 varlık seçilmelidir. | 🔴 M | ✅ uygulandı | `portfoyler.py`, `test_portfoy.py` |
| FR-030 | Kullanıcı birden fazla sanal portföy oluşturabilmeli, adlandırabilmeli ve silebilmelidir. | 🔴 M | ✅ uygulandı | `portfoyler.py`, `test_portfoy.py` |
| FR-031 | Kullanıcı sanal bakiyeye tek seferlik para ekleyebilmeli; eklenen tutar işlem geçmişine kaydedilmelidir. | 🔴 M | ✅ uygulandı | `portfoyler.py`, `test_portfoy.py` |
| FR-032 | Kullanıcı aylık otomatik sanal para ekleme planı tanımlayabilmelidir. | 🟡 S | ✅ uygulandı | `portfoyler.py`, `guncelle.py`, `modeller.py` +2 |
| FR-033 | Öneri uygulanmadan önce sistem değişen ağırlıkları, tahmini komisyon ve kayma maliyetini gösteren bir onay… | 🔴 M | ✅ uygulandı | `oneriler.py`, `__init__.py`, `test_oneri.py` |
| FR-034 | Öneri, kullanıcı açıkça onaylamadan sanal portföye uygulanmamalıdır. | 🔴 M | ✅ uygulandı | `oneriler.py`, `uygula.py` |
| FR-035 | Öneri, bir sonraki işlem günü kapanış fiyatıyla gerçekleşmiş sayılmalıdır (t+1 kuralı). | 🔴 M | ✅ uygulandı | `emirler.py`, `oneriler.py`, `__init__.py` +9 |
| FR-036 | Uygulanan her işlem tarih, eski ve yeni ağırlıklar, maliyet ve portföy değeriyle birlikte kaydedilmelidir. | 🔴 M | ✅ uygulandı | `emirler.py`, `oneriler.py`, `__init__.py` +5 |
| FR-037 | Kullanıcı sahip olduğu varlıkları tür, miktar ve isteğe bağlı alış fiyatıyla girebilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-038 | Gerçek varlıkların değeri günlük güncel fiyatla hesaplanmalı ve kâr/zarar gösterilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-039 | Gerçek ve sanal portföy verileri ayrı saklanmalı ve arayüzde her zaman açıkça etiketlenmelidir. | 🟡 S | ✅ uygulandı | `portfoyler.py`, `test_portfoy.py` |
| FR-040 | Portföy değer grafiği 1H / 1A / 3A / 1Y / Tümü dönemleriyle gösterilmelidir. | 🔴 M | ✅ uygulandı | `performans.py`, `__init__.py`, `deger.py` +1 |
| FR-041 | Değerler nominal TL, reel TL (TÜFE'den arındırılmış) ve USD olarak görüntülenebilmelidir. | 🔴 M | ✅ uygulandı | `performans.py`, `piyasa.py`, `__init__.py` +1 |
| FR-042 | Grafikte XU100 ve enflasyon karşılaştırma çizgileri yer almalıdır. | 🔴 M | ✅ uygulandı | `performans.py`, `deger.py`, `test_performans.py` |
| FR-043 | Sistem portföy için volatilite, maksimum düşüş, Sharpe, Sortino, %95 VaR ve varlıklar arası korelasyonu hes… | 🔴 M | ✅ uygulandı | `oneriler.py`, `performans.py`, `markowitz.py` +2 |
| FR-044 | Her risk metriğinin yanında kısa ve sade bir açıklama gösterilmelidir. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-045 | Tek bir varlık %40'ı veya tek bir sektör %50'yi aşarsa sistem yoğunlaşma uyarısı göstermelidir. | 🔴 M | ✅ uygulandı | `performans.py`, `__init__.py`, `deger.py` +1 |
| FR-046 | Sistem, risk profiline uyum, yoğunlaşma ve tek faktöre bağımlılığı kontrol eden kural tabanlı bir sağlık ra… | ⚪ C | ⚪ başlanmadı |  |
| FR-047 | Kullanıcının portföyü, AI portföyü, sadece altın ve XU100 aynı dönemde getiri, maksimum düşüş, volatilite v… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-048 | Kullanıcı varlıkları favori listesine ekleyip çıkarabilmelidir. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-049 | Kullanıcı iki varlığı aynı grafikte, başlangıç değeri 100'e normalize edilmiş olarak karşılaştırabilmelidir. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-050 | Kullanıcı bir işleme veya tarihe bağlı yatırım notu ekleyebilmelidir. | ⚪ C | ⚪ başlanmadı |  |
| FR-051 | İşlem geçmişi CSV ve Excel formatında dışa aktarılabilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-052 | Sistem, portföy performansını ve risk metriklerini içeren bir PDF rapor oluşturabilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-127 | Kullanıcı öneriyi uygulamadan önce her varlığın ağırlığını kaydırıcıyla değiştirebilmelidir. Ağırlık toplam… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-128 | Düzenleme sırasında portföyün tahmini volatilitesi, işlem maliyeti ve modelin önerisinden uzaklığı canlı ol… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-129 | Kullanıcı sanal portföyde öneriden bağımsız al / sat işlemi yapabilmelidir; işlem t+1 kuralı ve maliyet hes… | 🟡 S | ✅ uygulandı | `emirler.py`, `__init__.py`, `gerceklestir.py` +2 |
| FR-053 | Sistem her portföy için günlük önerilen ağırlıkları göstermelidir; ağırlıkların toplamı %100 olmalı ve tek… | 🔴 M | 🟡 kısmen | Her işlem günü için ağırlık önerisi üretiliyor. FR-053 ağırlık limitleri backend testinde doğrulanıyor. Cihaz kabul testi açık. |
| FR-054 | Her öneriyle birlikte bir güven seviyesi (Yüksek / Orta / Düşük) gösterilmelidir. Güven seviyesi, farklı se… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-055 | Güven seviyesi "Düşük" olduğunda kullanıcıya "Model bu öneride kararsız" uyarısı gösterilmelidir. | 🔴 M | ⚪ başlanmadı |  |
| FR-056 | Her öneride, bir önceki güne göre ağırlık değişimleri (▲ / ▼) gösterilmelidir. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-057 | Sistem her öneri için Türkçe ve sade bir açıklama üretmelidir. Açıklama yalnızca modelin gerçekten kullandı… | 🔴 M | ✅ uygulandı | `oneriler.py`, `markowitz.py`, `uret.py` |
| FR-058 | Açıklama ekranında varlıklar arası ilişkiyi gösteren bir attention ısı haritası yer almalıdır. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-059 | Gelişmiş görünümde, KAN katmanının öğrendiği eğriler (girdi → karara etkisi) gösterilmelidir. | 🟡 S | ⚪ başlanmadı |  |
| FR-060 | Açıklamada önerinin tahmini işlem maliyeti ve "bu değişikliğe değer mi?" bilgisi yer almalıdır. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-061 | Sistem tüm geçmiş önerileri tarih, ağırlıklar, güven seviyesi, açıklama ve modelin sürüm numarasıyla birlik… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-062 | Her geçmiş karar için, sonraki 1 hafta ve 1 ay içindeki sonuç hesaplanmalıdır: önerilen dağılım, bir önceki… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-063 | Kullanıcı karar geçmişini varlığa ve tarihe göre filtreleyebilmelidir. | 🔴 M | ✅ uygulandı | `__init__.py` |
| FR-064 | Kullanıcı Türkçe doğal dille soru sorabilmeli; sistem cevabı LLM servisi aracılığıyla üretmelidir. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-065 | LLM'e bağlam olarak yalnızca kullanıcının kendi portföy verisi, model çıktıları ve metrikler verilmelidir.… | ⚪ C | ⚪ başlanmadı |  |
| FR-066 | Asistan kesin "al / sat" talimatı vermemeli ve her cevapta "yatırım tavsiyesi değildir" uyarısı yer almalıdır. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-067 | Asistan kullanımı kullanıcı başına günde 20 soruyla sınırlandırılmalıdır. | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-068 | Sistem, karar üzerindeki trend, risk, haber ve makro bileşenlerinin katkısını yüzde olarak göstermelidir. | ⚪ C | 🟡 kısmen | Maks-Sharpe ajan kullanmıyor; ajan katkıları yerine varlık getiri/oynaklık/risk katkısı gösteriliyor |
| FR-130 | Kullanıcı öneriyi reddedebilmeli ve isteğe bağlı bir sebep seçebilmelidir (Riskli buldum / Maliyet yüksek /… | 🔴 M | ✅ uygulandı | `oneriler.py`, `test_oneri.py` |
| FR-131 | Her önerinin durumu kaydedilmelidir: bekliyor, uygulandı, düzenlenerek uygulandı, reddedildi veya süresi do… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-132 | Her öneride en az 3 hazır soru sunulmalıdır ("Neden bu değişiklik?", "Riskim ne?", "Uygulamazsam ne olur?")… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-135 | Kullanıcı temkinli / dengeli / cesur kaydırıcısıyla günün önerisinin her risk seviyesindeki halini görebilm… | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-136 | Sistem her gün, her portföy için üç risk profilinin (temkinli, dengeli, cesur) önerisini üretip saklamalıdır. | ⚪ C | ⚪ başlanmadı |  |
| FR-137 | Sistem aylık karar karnesi göstermelidir: uygulanan, reddedilen ve düzenlenen öneri sayıları, her grubun or… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-069 | Kullanıcı başlangıç tutarı, aylık ekleme tutarı ve süre (1 / 3 / 5 yıl) girerek "Paramı nerede tutsam?" sim… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-070 | Sistem aynı parayı yastık altı, mevduat (stopaj düşülmüş net faiz), gram altın, USD, XU100 ve PortföyAI str… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-071 | Simülasyon ve backtest sonuçlarında "Geçmiş performans geleceği garanti etmez" uyarısı gösterilmelidir. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-072 | Kullanıcı tarih aralığı, varlık seti ve ajan seçerek backtest çalıştırabilmelidir. Tarih aralığı 2010 ile s… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-073 | Backtest yalnızca ilgili tarihte bilinen verileri kullanmalıdır (point-in-time): o tarihteki BIST 30 bileşi… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-074 | Backtest sonucunda değer grafiği, toplam ve yıllık getiri, maksimum düşüş, Sharpe ve işlem sayısı gösterilm… | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-075 | 30 saniyeden uzun sürecek backtest'ler arka planda çalışmalı ve bittiğinde kullanıcıya bildirim gönderilmel… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-076 | Aynı parametrelerle daha önce çalıştırılmış bir backtest'in sonucu önbellekten getirilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-077 | Kullanıcı mevcut portföyünün bir kopyası üzerinde varlık ekleyip çıkarabilmeli ve ağırlıkları değiştirebilm… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-078 | Kopya senaryonun geçmiş performansı orijinal portföyle karşılaştırılmalı ve senaryo kaydedilebilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-079 | Kullanıcı hazır şok senaryolarını (dolar +%20, altın −%15, BIST −%25, faiz +5 puan) veya kendi tanımladığı… | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-080 | Sistem şokun portföye tahmini etkisini varlık bazında göstermeli ve kullanılan hesaplama yöntemini açıklama… | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-081 | Ajan laboratuvarı; RL algoritmalarının (PPO, SAC, TD3 vb.), SSL var/yok ve KAN/MLP deneylerinin sonuçlarını… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-082 | Ajan laboratuvarında dönem seçilebilmeli (test dönemi, kriz dönemleri); sonuçlar 5 seed'in ortalaması ± sta… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-083 | Kullanıcı, modelin en kötü performans gösterdiği dönemleri inceleyebilmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-084 | Sistem varlık türüne göre komisyon, stopaj, spread ve fon yönetim ücretini hesaplayarak tahmini net getiriy… | ⚪ C | ✅ uygulandı | `hesap.py` |
| FR-085 | Vergi ve komisyon oranları bir yapılandırma dosyasından okunmalı ve ekranda geçerlilik tarihi ile "tahmini… | ⚪ C | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-086 | Uygulamada en az 10 finans eğitim kartı yer almalıdır (enflasyon, faiz, hisse, XU100, döviz, altın, fon, ri… | 🟡 S | ⚪ başlanmadı |  |
| FR-087 | Her kartın sonunda tek soruluk bir mini test olmalı; cevap verildikten sonra doğru/yanlış geri bildirimi gö… | 🟡 S | ⚪ başlanmadı |  |
| FR-088 | Uygulamada geçen finans terimleri için aranabilir bir sözlük olmalı; ekranlardaki terimlere dokununca sözlü… | 🟡 S | ⚪ başlanmadı |  |
| FR-089 | Ekonomik takvim; TCMB faiz kararı, TÜİK enflasyon açıklaması ve FED kararlarını tarih, önceki değer ve açık… | ⚪ C | ⚪ başlanmadı |  |
| FR-090 | Takvimdeki olay tarihleri bir yapılandırma dosyasından okunmalı; açıklanan değerler EVDS'ten otomatik günce… | ⚪ C | ⚪ başlanmadı |  |
| FR-091 | Fiyat veya öneri gösteren her ekranda verinin son güncellenme zamanı ve kaynağı gösterilmelidir. | 🔴 M | ✅ uygulandı | `piyasa.py`, `sistem.py`, `__init__.py` +1 |
| FR-092 | Veri 1 iş gününden eskiyse veya son veri çekimi başarısız olduysa kullanıcıya uyarı gösterilmelidir. | 🔴 M | ✅ uygulandı | `sistem.py` |
| FR-093 | Eksik veya hatalı olarak işaretlenmiş verisi olan varlıklar arayüzde belirtilmelidir. | 🔴 M | ⚪ başlanmadı |  |
| FR-094 | Fiyatların gün sonu fiyatı olduğu, gerçek zamanlı olmadığı açıkça belirtilmelidir. | 🔴 M | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-095 | Her öneride, öneriyi üreten modelin sürümü ve modelin hangi tarihe kadarki veriyle eğitildiği gösterilmelidir. | 🔴 M | ⚪ başlanmadı |  |
| FR-096 | Kullanıcı öneri değişikliği, kriz alarmı, kişisel alarm, günlük özet ve haftalık e-posta bildirimlerini ayr… | 🟡 S | 🟡 kısmen | Uygulama içi bildirim merkezi + Expo push altyapısı; push yalnız dev build ile (Expo Go desteklemiyor) |
| FR-097 | Kullanıcının belirlediği sessiz saatlerde (varsayılan 22:00–08:00) bildirim gönderilmemeli; bu sürede oluşa… | 🟡 S | ✅ uygulandı | `bildirimler.py`, `__init__.py`, `olustur.py` +1 |
| FR-098 | Kullanıcı; varlık fiyatı (yüzde değişim veya seviye), portföy değeri (yüzde kayıp) ve reel getiri (negatife… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-099 | Kullanıcı en fazla 10 aktif alarm tanımlayabilmeli; alarmları düzenleyebilmeli, duraklatabilmeli ve silebil… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-100 | Aynı alarm 24 saat içinde en fazla bir kez tetiklenmelidir. | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-101 | Kullanıcı son 90 günün bildirimlerini okundu/okunmadı durumuyla görebilmeli; bir bildirime dokununca ilgili… | 🟡 S | ✅ uygulandı | `bildirimler.py`, `__init__.py`, `test_bildirim.py` |
| FR-102 | Zamanlayıcı, veri çekme işini her iş günü saat 18:30'da (İstanbul saati) başlatmalı; hafta sonları ve resmi… | 🔴 M | ✅ uygulandı | `piyasa.py` |
| FR-103 | Veriler yfinance, TEFAS ve TCMB EVDS'ten alınmalı, tüm fiyatlar TL'ye çevrilmeli ve işlem günlerine hizalan… | 🔴 M | ✅ uygulandı | `__init__.py` |
| FR-104 | Bir veri kaynağı yanıt vermezse sistem 5 dakika arayla 3 kez yeniden denemeli; yine başarısız olursa önceki… | 🔴 M | ✅ uygulandı | `piyasa.py`, `sistem.py`, `guncelle.py` +1 |
| FR-105 | Sistem çekilen verileri doğrulamalıdır: eksik günler, sıfır veya negatif fiyatlar ve olağandışı sıçramalar… | 🔴 M | ✅ uygulandı | `guncelle.py` |
| FR-106 | Makro veriler yayın tarihleriyle birlikte saklanmalı; BIST 30 bileşimi tarih bazında tutulmalıdır (point-in… | 🔴 M | ✅ uygulandı | `__init__.py`, `17_makro_ablasyon.ipynb` |
| FR-107 | Sistem KAP duyurularını ve haber başlıklarını günlük olarak çekmeli; BERTurk ile her varlık ve tarih için −… | 🟡 S | ⏸ ertelendi | Haber modülü ek deneye çekildi (İP5–6 raporu §8) |
| FR-108 | Haber verisi alınamazsa model, haber girdisini nötr (0) kabul ederek çalışmaya devam etmelidir. | 🟡 S | ⏸ ertelendi | Haber girdisi nötr kabul ediliyor (haber modülü ertelendi) |
| FR-109 | Veri çekimi başarıyla tamamlanınca sistem her aktif portföy için yeni bir öneri üretmelidir; tüm portföyler… | 🔴 M | ⚪ başlanmadı |  |
| FR-110 | Öneri üretiminde 5 farklı seed ile eğitilmiş model çalıştırılmalı; nihai öneri bu modellerin ortalama ağırl… | 🔴 M | ⚪ başlanmadı |  |
| FR-111 | Üretilen öneri kurallara uymalıdır: ağırlık toplamı %100, tek varlık en fazla %40, düşük hacimli varlıklard… | 🔴 M | ⚪ başlanmadı |  |
| FR-112 | Model yüklenemez veya hata verirse son geçerli öneri "güncel değil" etiketiyle korunmalı ve hata loglanmalı… | 🔴 M | ⚪ başlanmadı |  |
| FR-113 | Ağırlıklardaki toplam değişim belirli bir eşiği (varsayılan %10) aşarsa kullanıcıya öneri bildirimi gönderi… | 🟡 S | ✅ uygulandı | `bildirimler.py`, `__init__.py`, `olustur.py` +1 |
| FR-114 | Yeni veri geldikten sonra tüm aktif kişisel alarmlar kontrol edilmeli ve koşulu gerçekleşenler için bildiri… | 🟡 S | ⚪ başlanmadı |  |
| FR-115 | USD/TRY'de günlük %3'ten fazla artış, CDS'te 50 baz puandan fazla artış veya VIX'in 30'u aşması gibi duruml… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-116 | Sistem her sabah 09:00'da günlük özet bildirimi göndermelidir: portföy değişimi, reel getiri, en çok yüksel… | 🟡 S | ⚪ başlanmadı |  |
| FR-117 | Sistem her pazartesi 09:00'da haftalık e-posta raporu göndermelidir: haftalık performans, önceki haftayla k… | 🟡 S | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| FR-118 | Sistem her gün kayan 20 günlük Sharpe değerini ve girdi verisinin dağılım değişimini (PSI) hesaplayıp kayde… | 🟡 S | ⚪ başlanmadı |  |
| FR-119 | PSI 0,25'i aşarsa veya kayan Sharpe sıfırın altına düşerse sistem admin'e uyarı göndermeli ve yeniden eğiti… | 🟡 S | ⚪ başlanmadı |  |
| FR-120 | Yönetim ekranı ve admin API'leri yalnızca admin rolündeki kullanıcılara açık olmalıdır. | 🟡 S | ⚪ başlanmadı |  |
| FR-121 | Admin canlı model performansını (kayan Sharpe grafiği) ve drift uyarılarını görebilmelidir. | 🟡 S | ⚪ başlanmadı |  |
| FR-122 | Model yeniden eğitimi admin tarafından elle, Zamanlayıcı tarafından her ayın 1'inde veya drift uyarısıyla b… | 🟡 S | ⚪ başlanmadı |  |
| FR-123 | Tüm model sürümleri saklanmalı ve admin yayındaki modeli tek işlemle önceki bir sürüme geri alabilmelidir. | 🟡 S | ⚪ başlanmadı |  |
| FR-124 | Admin model sürümlerini ve deney kayıtlarını (parametreler, metrikler, eğitim tarihi) görüntüleyebilmelidir. | 🟡 S | ⚪ başlanmadı |  |
| FR-125 | Admin sistem durumunu görebilmelidir: son veri çekme zamanı ve sonucu, kaynak bazında hatalar ve servisleri… | 🟡 S | ⚪ başlanmadı |  |
| FR-126 | Admin işlemleri (yeniden eğitim, geri alma) kim, ne zaman ve ne yaptı bilgisiyle denetim kaydına (audit log… | 🟡 S | ⚪ başlanmadı |  |

## Fonksiyonel olmayan isterler

| ID | İster | Öncelik | Durum | Kanıt / not |
|---|---|---|---|---|
| NFR-001 | Model çıkarımı (bir portföy için öneri üretimi) CPU üzerinde hızlı olmalıdır. | ONNX modeliyle tek portföy için p95 çıkarım süresi < 50 ms. | ✅ uygulandı | `18_onnx_sure.ipynb` |
| NFR-002 | API, eşzamanlı kullanıcı yükü altında hızlı yanıt vermelidir. | 100 eşzamanlı kullanıcıda p95 yanıt süresi < 300 ms ve hata oranı < %1 (Locust stres testi). | ✅ uygulandı | `sistem.py` |
| NFR-003 | Mobil uygulamada ekranlar hızlı açılmalıdır. | Ana sayfa, uygulama açıldıktan sonra orta seviye bir Android telefonda 2 saniye içinde yüklenir. | ⚪ başlanmadı |  |
| NFR-004 | Günlük öneri üretimi zamanında tamamlanmalıdır. | 18:30'da başlayan veri çekme ve öneri üretimi en geç 18:45'te biter. | ✅ uygulandı | `sistem.py`, `zamanlayici.py` |
| NFR-005 | Tek bir bileşenin (veri kaynağı, model, haber servisi, SMS servisi) arızası uygulamayı çökertmemelidir. | Her bileşen tek tek kapatıldığında uygulama açılır, son geçerli veriyle çalışmaya devam eder ve kullanıcıya uyarı gösterir. | ✅ uygulandı | Günlük zincirde her adım ayrı try/except; biri hata verirse kalanı çalışır (`guncelle.py`) |
| NFR-006 | Canlı sistem yüksek erişilebilirlikte olmalıdır. | Canlı takip süresince (8.–10. hafta) API erişilebilirliği ≥ %99. | ⚪ başlanmadı |  |
| NFR-007 | Sistemdeki tüm hatalar kayıt altına alınmalıdır. | Her hata zaman, bileşen, hata mesajı ve istek kimliğiyle yapılandırılmış (JSON) log olarak yazılır. | ✅ uygulandı | `sistem.py`, `kayit.py`, `main.py` +1 |
| NFR-008 | Mobil uygulama internet bağlantısı yokken son verileri gösterebilmelidir. | Uçak modunda uygulama açıldığında son kaydedilmiş portföy ve öneri "çevrimdışı" etiketiyle görünür. | ⚪ başlanmadı |  |
| NFR-009 | Şifreler asla açık metin olarak saklanmamalıdır. | Veritabanında şifreler bcrypt ile hash'lenmiş olarak bulunur. | ✅ uygulandı | `guvenlik.py`, `test_guvenlik.py`, `test_kimlik.py` |
| NFR-010 | Mobil uygulama ile sunucu arasındaki tüm iletişim şifreli olmalıdır. | API yalnızca HTTPS (TLS 1.2+) üzerinden erişilebilir; HTTP istekleri reddedilir. | ⚪ başlanmadı |  |
| NFR-011 | Erişim token'ları kısa ömürlü olmalı ve telefonda güvenli alanda saklanmalıdır. | Erişim token'ı 15 dakika, yenileme token'ı 7 gün geçerlidir; token'lar Expo SecureStore'da tutulur. | ✅ uygulandı | `kimlik.py`, `guvenlik.py`, `test_guvenlik_api.py` +1 |
| NFR-012 | Her API isteğinde kimlik ve yetki kontrol edilmelidir (rol tabanlı yetkilendirme). | Bir kullanıcı başka bir kullanıcının portföyüne erişmeye çalıştığında 403 hatası alır. | ✅ uygulandı | `bagimliliklar.py`, `emirler.py`, `portfoyler.py` +3 |
| NFR-013 | API, kötüye kullanıma karşı istek sınırı uygulamalıdır. | Bir IP adresinden dakikada 100'den fazla istek gelirse 429 hatası döner; giriş ve kod gönderme uç noktalarında sınır dakikada 5'tir. | ✅ uygulandı | `ayarlar.py`, `sinir.py`, `main.py` +1 |
| NFR-014 | Sistem, yaygın web saldırılarına (SQL injection, XSS) karşı korunmalıdır. | Tüm veritabanı sorguları ORM / parametreli sorgu ile yapılır; OWASP ZAP taramasında yüksek seviyeli açık bulunmaz. | 🟡 kısmen | Parametreli SQL ve [pasif ZAP raporu](../raporlar/zap_pasif.md) mevcut. Kimlik doğrulamalı tarama açık. |
| NFR-015 | API anahtarları ve şifreler kod deposunda bulunmamalıdır. | Gizli bilgiler `.env` dosyasında tutulur ve `.gitignore`'dadır; repoda gizli anahtar taraması (gitleaks) temiz çıkar. | ✅ uygulandı | Gizli bilgiler yalnız `.env` (gitignore); EVDS anahtarı ekrana basılmaz |
| NFR-016 | Sistem yalnızca gerekli kişisel verileri toplamalıdır (veri minimizasyonu). | Kayıtta yalnızca ad, e-posta, telefon ve şifre istenir; TC kimlik no, adres veya banka bilgisi istenmez. | ✅ uygulandı | `ayarlar.py` |
| NFR-017 | E-posta ve telefon numarası veritabanında şifrelenmiş olarak saklanmalıdır. | Veritabanı doğrudan okunduğunda bu alanlar okunamaz durumdadır (AES-256). | ✅ uygulandı | `ayarlar.py`, `guvenlik.py`, `test_guvenlik.py` +1 |
| NFR-018 | Loglarda kişisel veri açık olarak yer almamalıdır. | Loglarda e-posta ve telefon maskelenmiş görünür (ör. `is***@gmail.com`, `+90 5** *** **12`). | ✅ uygulandı | `kayit.py`, `test_zamanlayici.py` |
| NFR-019 | Hesap silme talebinden sonra kullanıcının verileri, yedekler dahil 30 gün içinde tamamen silinmelidir. | Silmeden 30 gün sonra hiçbir tabloda ve yedekte kullanıcıya ait kayıt bulunmaz. | ⚪ başlanmadı |  |
| NFR-020 | KVKK aydınlatma metni sürümlü olmalı; metin değiştiğinde kullanıcıdan yeniden onay alınmalıdır. | Metin sürümü güncellendiğinde, kullanıcı bir sonraki girişte yeni metni onaylamadan devam edemez. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-021 | LLM servisine kişisel tanımlayıcı bilgi (ad, e-posta, telefon) gönderilmemelidir. | LLM'e giden istekler loglandığında içlerinde kişisel bilgi bulunmaz, yalnızca anonim portföy verisi bulunur. | ⚪ başlanmadı |  |
| NFR-022 | Ham veriler hiç değiştirilmeden ayrı saklanmalı; temizleme ve dönüştürme işlemleri ayrı bir katmanda yapılm… | Ham veriden işlenmiş veri, aynı kodla tekrar üretildiğinde aynı sonucu verir. | ✅ uygulandı | `guncelle.py`, `01_veri_cekme.ipynb`, `02_temizleme.ipynb` +1 |
| NFR-023 | Her veri kaydı kaynağı, çekilme zamanı ve yayın tarihiyle saklanmalıdır. | Rastgele seçilen bir kayıtta kaynak, çekilme zamanı ve yayın tarihi alanları doludur. | ✅ uygulandı | `guncelle.py`, `01_veri_cekme.ipynb` |
| NFR-024 | Sonradan düzeltilen veriler eski kaydın üzerine yazılmamalı, yeni bir sürüm olarak eklenmelidir. | Bir fiyat düzeltildiğinde eski ve yeni değer tarihleriyle birlikte veritabanında bulunur. | ✅ uygulandı | `01_veri_cekme.ipynb`, `04_bist30.ipynb` |
| NFR-025 | Günlük veri tamlık oranı en az %98 olmalıdır. | Beklenen varlık-gün kayıtlarının en az %98'i veritabanında mevcuttur; oran admin ekranında görünür. | ✅ uygulandı | `02_temizleme.ipynb`, `test_veri_kalitesi.py` |
| NFR-026 | Veri doğrulama kuralları (eksik gün, sıfır/negatif fiyat, olağandışı sıçrama, kur tutarsızlığı) her çekimde… | Her veri çekiminden sonra karantinaya alınan kayıtların listesi ve nedenleri loglanır. | ✅ uygulandı | `02_temizleme.ipynb`, `test_veri_kalitesi.py` |
| NFR-027 | Geleceği görme yanlılığı (look-ahead bias) olmamalıdır: t tarihindeki her karar yalnızca t ve öncesindeki b… | Sızıntı testi: t tarihinden sonraki veriler bozulduğunda t ve öncesine ait hiçbir öznitelik, öneri veya backtest sonucu değişmez. | ✅ uygulandı | `performans.py`, `__init__.py`, `depo.py` +6 |
| NFR-028 | Hayatta kalma yanlılığı (survivorship bias) olmamalıdır: her tarihte o tarihteki BIST 30 bileşimi kullanılm… | 2015 tarihli bir sorgu, bugünkü değil 2015'teki BIST 30 listesini döndürür. | ✅ uygulandı | `04_bist30.ipynb` |
| NFR-029 | Tüm backtest ve simülasyonlarda gerçekçi işlem maliyetleri uygulanmalıdır: komisyon (%0,2), kayma (%0,05–0,… | Maliyetsiz ve maliyetli backtest sonuçları raporda ayrı ayrı gösterilir; maliyetli sonuç her zaman daha düşüktür. | ✅ uygulandı | `hesap.py`, `07_bolme.ipynb`, `09_ppo_basit.ipynb` +2 |
| NFR-030 | Veri zaman sırasına göre bölünmelidir: eğitim (2011–2020), doğrulama (2021–2022), test (2023–2025). Test se… | Test seti ayrı bir dosyada tutulur, özeti (hash) proje başında kaydedilir ve her erişim loglanır. | ✅ uygulandı | `04_bist30.ipynb`, `07_bolme.ipynb`, `09_ppo_basit.ipynb` +6 |
| NFR-031 | Modeller sınıflandırma doğruluğu (accuracy) ile değil, risk ayarlı yatırım performansıyla değerlendirilmeli… | Deney raporundaki her model için bu metriklerin tamamı reel TL ve USD olarak yer alır. | ✅ uygulandı | Değerlendirme USD/reel TL Sharpe, Sortino, maks. düşüş ile (`motor.py`, defter 15) |
| NFR-032 | Her model en az 1/N, XU100 al-tut ve Markowitz ile karşılaştırılmalıdır. Doğrulama setinde en az bir baseli… | Yayın öncesi otomatik kontrol, koşulu sağlamayan modeli reddeder. | 🟡 kısmen | RL deneysel. Varsayılan günlük risk profilli Markowitz sürümünün ayrı backtest ve yayın eşiği değerlendirmesi açık. |
| NFR-033 | Her model yapılandırması en az 5 farklı seed ile eğitilmeli ve sonuçlar ortalama ± standart sapma olarak ra… | Deney tablosundaki her değer "ortalama ± std" formatındadır. | ✅ uygulandı | `09_ppo_basit.ipynb` |
| NFR-034 | Model karşılaştırmalarının anlamlılığı bootstrap testi (10.000 örnek) ve çoklu deney etkisine karşı Deflate… | Her ana karşılaştırmanın yanında p-değeri ve DSR değeri raporlanır. | ✅ uygulandı | `13_teshis.ipynb`, `14_transformer_kan.ipynb` |
| NFR-035 | Değerlendirme walk-forward yöntemiyle yapılmalıdır: model geçmiş veriyle eğitilip sonraki dönemde test edil… | Raporda en az 3 walk-forward penceresinin sonuçları ayrı ayrı gösterilir. | 🟡 kısmen | Zaman sıralı tek bölme (eğitim/doğrulama/test); kayan pencereli walk-forward yapılmadı |
| NFR-036 | Olumsuz sonuçlar da dürüstçe raporlanmalıdır; başarısız deneyler gizlenmemelidir. | Final raporda tüm deneyler, beklentiyi karşılamayanlar dahil, listelenir. | ✅ uygulandı | Geçemeyen hedefler ve başarısız deneyler raporlandı (İP3, İP5–6 raporları) |
| NFR-037 | **Backend:** Tüm API uç noktaları için birim ve entegrasyon testleri yazılmalıdır. Her uç noktanın en az bi… | pytest ile kod kapsamı ≥ %70. | 🟡 kısmen | Backend pytest paketi mevcut. Kabul kriterindeki kapsam ölçümü ayrıca doğrulanmalı. |
| NFR-038 | **Finansal hesaplar:** Getiri, reel getiri, Sharpe, Sortino, VaR, komisyon ve stopaj hesapları, sonucu elle… | Test sonuçları referans kütüphaneyle ±%1 içinde uyuşur. | ✅ uygulandı | Getiri, Sharpe, Sortino, VaR, maliyet elle hesaplanan beklenen değerlerle test (`test_performans.py`, `test_emir.py`) |
| NFR-039 | **Veri hattı:** Doğrulama kuralları bilerek bozulmuş test verisiyle (negatif fiyat, eksik gün, sıçrama) tes… | Bozuk test verisinin tamamı karantinaya alınır; sızıntı testi geçer. | ✅ uygulandı | Bozuk veri testleri: negatif/sıfır fiyat, boşluk, sıçrama (`test_fiyat_donustur.py`, `test_surpriz.py`) |
| NFR-040 | **AI modeli:** Model çıktıları kurallara (toplam %100, tek varlık ≤ %40) uymalı, aynı seed ve girdiyle her… | Tüm varlıkların düştüğü test senaryosunda nakit/altın payı artar; ONNX ve PyTorch çıktıları arasındaki fark < 0,0001. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-041 | **Mobil uygulama:** Bileşenler için birim testleri, kritik akışlar (kayıt, giriş, öneriyi uygulama) için uç… | Jest birim testleri ve Maestro uçtan uca testleri CI'da başarıyla çalışır. | 🟡 kısmen | 31 Jest birim ve bileşen testi yerelde geçti. Mobil uçtan uca akış testleri açık. |
| NFR-042 | **Stres testi:** API 10, 50, 100 ve 200 eşzamanlı kullanıcıyla test edilmeli ve sonuçlar raporlanmalıdır. | Locust raporunda her senaryo için p50 / p95 / p99 yanıt süresi ve hata oranı bulunur. | ✅ uygulandı | [Locust raporu](../raporlar/yuk_testi.md): 10, 50, 100 ve 200 kullanıcıda p50, p95, p99 ve hata oranı |
| NFR-043 | **Güvenlik testi:** OWASP ZAP taraması yapılmalı; başkasının verisine erişim (IDOR) ve istek sınırı testler… | ZAP raporunda yüksek seviyeli açık yoktur; IDOR ve rate limit testleri geçer. | 🟡 kısmen | IDOR ve istek sınırı testleri ile [pasif ZAP raporu](../raporlar/zap_pasif.md) mevcut. Kimlik doğrulamalı tarama açık. |
| NFR-044 | **Sürekli entegrasyon (CI):** Her push'ta lint ve tüm testler otomatik çalışmalı; testi kırmızı olan kod an… | GitHub Actions'ta başarısız test varken pull request birleştirme butonu pasiftir. | 🟡 kısmen | Actions iş akışı mevcut. Başarılı uzak koşu ve PR birleştirme koruması doğrulanmalı. |
| NFR-045 | Model eğitimleri tekrarlanabilir olmalıdır: aynı yapılandırma ve seed ile yapılan eğitim aynı sonucu vermel… | Aynı deney iki kez çalıştırıldığında test Sharpe değerleri arasındaki fark < 0,01. | ✅ uygulandı | Her deney 5 sabit seed; kayıtlı modellerle sonuçlar birebir yeniden üretildi (defter 15 kuru çalıştırma) |
| NFR-046 | Tüm bağımlılıkların sürümleri sabitlenmelidir. | `requirements.txt` ve `package-lock.json` dosyalarında tüm paketlerin tam sürüm numarası yazılıdır. | ⚪ başlanmadı |  |
| NFR-047 | Her deney; yapılandırma dosyası, metrikler, kullanılan verinin özeti (hash) ve kodun commit numarasıyla MLf… | MLflow'daki her deneyden, hangi kod ve hangi veriyle üretildiği bulunabilir. | ⚪ başlanmadı |  |
| NFR-048 | Tüm sistem tek bir komutla ayağa kaldırılabilmelidir. | Temiz bir bilgisayarda `docker compose up` komutuyla backend, veritabanı ve model servisi çalışır. | 🟡 kısmen | Docker Compose API, PostgreSQL ve zamanlayıcıyı tanımlıyor. Temiz ortamda tüm servislerin kabul testi açık. |
| NFR-049 | API dokümantasyonu otomatik üretilmeli ve her uç nokta açıklamalı olmalıdır. | Swagger sayfasında tüm uç noktalar istek ve yanıt örnekleriyle görünür. | ✅ uygulandı | FastAPI Swagger (`/docs`), her uç noktada `summary` |
| NFR-050 | Kod belirli bir stil standardına uymalıdır. | Python için ruff, TypeScript için ESLint ve Prettier kontrolleri CI'da hatasız geçer. | 🟡 kısmen | Python: ruff (backend/ruff.toml) CI'da; mobilde TypeScript tür denetimi, ESLint/Prettier henüz yok |
| NFR-051 | Model sürümleri anlamsal sürümleme (v1.0, v1.1, v2.0) ile yönetilmeli; her sürümle birlikte model dosyası,… | Herhangi bir model sürümü için bu üç bilgiye erişilebilir. | ⚪ başlanmadı |  |
| NFR-052 | Eşik değerleri, vergi ve komisyon oranları ile takvim verileri kod içinde değil, yapılandırma dosyalarında… | Bir eşik değeri, kod değiştirilmeden yalnızca yapılandırma dosyası güncellenerek değiştirilebilir. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-053 | Arayüz sade bir Türkçe kullanmalı; finans terimleri ilk geçtikleri yerde açıklanmalıdır. | Finans bilgisi olmayan 5 test kullanıcısından en az 4'ü ana sayfadaki bilgileri doğru yorumlar. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-054 | Yeni bir kullanıcı kayıttan ilk öneriyi görmeye kadar olan süreci kısa sürede tamamlayabilmelidir. | 5 test kullanıcısının ortalama süresi 3 dakikanın altındadır. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-055 | Arayüz erişilebilirlik standartlarına uymalıdır: dokunma alanları en az 44×44 pt, metin kontrastı en az 4,5… | Android erişilebilirlik tarayıcısında kritik hata çıkmaz; yazı boyutu en büyüğe çıkarıldığında ekranlar bozulmaz. | ⚪ başlanmadı |  |
| NFR-056 | Renk, tek başına anlam taşımamalıdır; artış ve azalış hem renk hem simgeyle (▲ ▼) gösterilmelidir. | Ekran gri tonlamada görüntülendiğinde tüm artış/azalış bilgileri yine anlaşılır. | ⚪ başlanmadı |  |
| NFR-057 | Uygulama Android 10 ve üzeri sürümlerde, 5–7 inç ekranlarda düzgün çalışmalıdır. | Test edilen en küçük ve en büyük ekranda yatay kaydırma veya taşan metin olmaz. | ⚪ başlanmadı |  |
| NFR-058 | Öneri, simülasyon ve asistan ekranlarının tamamında "yatırım tavsiyesi değildir" uyarısı görünmelidir. | İlgili ekranların hepsinde uyarı metni bulunur. | 🟨 arayüzde | Ekran var; backend bağlantısı yok ya da örnek veri |
| NFR-059 | Veritabanı her gün otomatik olarak yedeklenmeli ve yedekler 30 gün saklanmalıdır. | Son 30 günün yedekleri mevcuttur. | ⚪ başlanmadı |  |
| NFR-060 | Yedekten geri yükleme düzenli olarak test edilmelidir. | Haftada bir, yedek ayrı bir test veritabanına geri yüklenir ve kayıt sayıları karşılaştırılır. | ⚪ başlanmadı |  |
| NFR-061 | Sistem bir arızadan sonra makul sürede geri getirilebilmelidir: en fazla 24 saatlik veri kaybı (RPO) ve en… | Test amaçlı geri yükleme 4 saatin altında tamamlanır. | ⚪ başlanmadı |  |
| NFR-062 | Model dosyaları ve ham veriler veritabanından ayrı ve yedekli bir depolamada tutulmalıdır. | Veritabanı silindiğinde model dosyaları ve ham veri etkilenmez. | ⚪ başlanmadı |  |
| NFR-063 | API durumsuz (stateless) tasarlanmalı ve yatay olarak ölçeklenebilmelidir. | API'nin ikinci bir kopyası çalıştırıldığında istekler iki kopyaya dağıtılır ve sistem hatasız çalışır. | ✅ uygulandı | `sinir.py` |
| NFR-064 | Öneri üretimi 1.000 portföye kadar ölçeklenebilmelidir. | 1.000 test portföyü için günlük öneri üretimi 15 dakika içinde tamamlanır. | ⚪ başlanmadı |  |
