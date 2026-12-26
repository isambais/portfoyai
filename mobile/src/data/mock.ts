import { t } from '@/i18n';
export type Confidence = 'Yüksek' | 'Orta' | 'Düşük'; // FR-054

export const mockUser = {
  firstName: 'Isam',
  riskProfile: t('Dengeli'),
  riskTestCompleted: false,
};

export const mockPortfolio = {
  name: t('Ana portföy'),
  type: 'Sanal',
  totalValue: 125430.5,
  dailyChange: 1536.2,
  dailyChangePct: 1.24,
  realReturnPct: 2.1, // FR-041: bu yıl enflasyondan arındırılmış getiri (%)
  // Her yatırımın hangi türe ait olduğu ve portföydeki payı (dünkü öneri uygulanmış hali)
  holdings: [
    { asset: 'THYAO', type: 'Hisse (BIST)', pct: 12 },
    { asset: 'GARAN', type: 'Hisse (BIST)', pct: 11 },
    { asset: 'ASELS', type: 'Hisse (BIST)', pct: 9 },
    { asset: 'BIMAS', type: 'Hisse (BIST)', pct: 7 },
    { asset: 'KCHOL', type: 'Hisse (BIST)', pct: 6 },
    { asset: t('Mevduat / Para piyasası'), type: t('Mevduat / Fon'), pct: 30 },
    { asset: t('Gram altın'), type: t('Altın'), pct: 15 },
    { asset: 'USD', type: t('Döviz'), pct: 10 },
  ],
  allocation: [
    { label: 'Hisse (BIST)', pct: 45 },
    { label: t('Mevduat / Fon'), pct: 30 },
    { label: t('Altın'), pct: 15 },
    { label: t('Döviz'), pct: 10 },
  ],
};

export const mockRecommendation = {
  teaser: t('Enflasyon beklentisi bugün yükseldi.'), // FR-133: tahmin sorusunda cevabı ele vermeyen ipucu
  id: '2026-11-07',                    // FR-061: her önerinin kimliği
  date: '07.11.2026',
  modelVersion: 'v1.3',                // FR-061
  confidence: t('Yüksek') as Confidence,  // FR-054
  // FR-053: tam ağırlık listesi. from = dünkü, to = bugün önerilen. Toplam = 100.
  weights: [
    { asset: t('Mevduat / Para piyasası'), from: 30, to: 30 },
    { asset: t('Gram altın'), from: 15, to: 20 },
    { asset: 'THYAO', from: 12, to: 8 },
    { asset: 'GARAN', from: 11, to: 11 },
    { asset: 'USD', from: 10, to: 9 },
    { asset: 'ASELS', from: 9, to: 9 },
    { asset: 'BIMAS', from: 7, to: 7 },
    { asset: 'KCHOL', from: 6, to: 6 },
  ],
  // Ana Sayfa'da sadece değişenler gösterilir (FR-056)
  changes: [
    { asset: t('Gram altın'), from: 15, to: 20 },
    { asset: 'THYAO', from: 12, to: 8 },
    { asset: 'USD', from: 10, to: 9 },
  ],
  explanation:                         // FR-057
    t('Enflasyon beklentisi yükseldi ve haber duygu skoru altın lehine döndü.'),
  // FR-068: kararı hangi ajan ne kadar etkiledi? Toplam = 100.
  contributions: [
    { agent: t('Trend'), pct: 40 },
    { agent: t('Makro'), pct: 30 },
    { agent: t('Haber'), pct: 20 },
    { agent: t('Risk'), pct: 10 },
  ],
  // FR-058: attention ısı haritası. Satır varlık, sütunlardaki varlıklara ne kadar "baktı"? (0–1)
  attention: {
    labels: [t('Altın'), 'USD', 'THYAO', 'GARAN', t('Mevduat')],
    matrix: [
      [0.40, 0.35, 0.05, 0.05, 0.15],
      [0.30, 0.45, 0.10, 0.05, 0.10],
      [0.05, 0.15, 0.40, 0.30, 0.10],
      [0.05, 0.10, 0.35, 0.40, 0.10],
      [0.20, 0.15, 0.05, 0.05, 0.55],
    ],
  },
};

export const mockDataStatus = {
  updatedAt: '07.11.2026 18:32',
  source: 'yfinance',
  isStale: false,
};

export const mockUnreadNotifications = 2;

export const mockCrisisAlert = {
  active: true,
  message: t('Kriz alarmı: USD/TRY bugün %3,4 yükseldi.'),
};

export const mockFavorites = [
  { asset: t('Gram altın'), price: 3125.4, changePct: 0.8 },
  { asset: 'THYAO', price: 312.5, changePct: -1.2 },
  { asset: 'USD/TRY', price: 41.85, changePct: 3.4 },
];

// NFR-052: oranlar kodda değil yapılandırmada durur. Şimdilik burada.
export const mockCostRates = {
  commission: 0.002, // binde 2
  slippage: 0.001,   // binde 1
};

export const mockExpectedBenefitTL = 410; // FR-060: modelin tahmini faydası
export const mockNextTradingDay = t('09.11.2026 Pazartesi'); // FR-035: t+1

// FR-132: "Riskim ne?" sorusu için tahmini yıllık oynaklık (%)
export const mockRisk = { volatilityBefore: 14.2, volatilityAfter: 13.1 };

// FR-128: her varlığın tahmini yıllık oynaklığı (%). Düzenleme ekranında yaklaşık risk için.
export const mockAssetVolatility: Record<string, number> = {
  [t('Mevduat / Para piyasası')]: 1,
  [t('Gram altın')]: 18,
  THYAO: 38,
  GARAN: 35,
  USD: 12,
  ASELS: 36,
  BIMAS: 28,
  KCHOL: 30,
};

// FR-043: varlık çiftleri arasındaki korelasyon (son 1 yıl, −1 ile +1 arası)
export const mockCorrelations = [
  { a: t('Gram altın'), b: 'USD', value: 0.62 },
  { a: 'THYAO', b: 'GARAN', value: 0.71 },
  { a: t('Gram altın'), b: 'THYAO', value: -0.15 },
];

export const mockBenefitHorizon = '1 ay'; // FR-060: tahmin hangi süre için?

// FR-030: kullanıcının portföyleri (en az 3). FR-039: sanal / gerçek ayrı etiketli.
export const mockPortfolios = [
  { id: 'ana', name: t('Ana portföy'), type: t('Sanal'), totalValue: 125430.5, dailyChange: 1536.2 },
  { id: 'emeklilik', name: t('Emeklilik'), type: t('Sanal'), totalValue: 48210.75, dailyChange: -212.4 },
  { id: 'gercek', name: t('Gerçek varlıklarım'), type: t('Gerçek'), totalValue: 375566, dailyChange: 2104.9 }, // = mockRealHoldings toplamı
];

// FR-041: reel TL (TÜFE'den arındırılmış) ve USD görünümü için
export const mockMacro = { cpiRatio: 1.32, cpiBase: t('Ocak 2026'), usdTry: 41.85 };

// 1 birim = kaç TL (sahte kurlar). 'REEL' özel: TÜFE'den arındırılmış TL (FR-041).
export const mockCurrencies = [
  { code: 'TRY', label: 'TL', name: t('Türk lirası'), rate: 1 },
  { code: 'USD', label: '$', name: t('ABD doları'), rate: 41.85 },
  { code: 'EUR', label: '€', name: t('Euro'), rate: 48.6 },
  { code: 'GBP', label: '£', name: t('İngiliz sterlini'), rate: 55.2 },
  { code: 'CHF', label: 'CHF', name: t('İsviçre frangı'), rate: 51.9 },
  { code: 'SAR', label: 'SAR', name: t('Suudi riyali'), rate: 11.16 },
  { code: 'JPY', label: '¥', name: t('Japon yeni'), rate: 0.27 },
  { code: 'REEL', label: t('Reel TL'), name: t('Enflasyondan arındırılmış TL'), rate: 1.32 },
];

// ── FR-040 / FR-042: performans grafiği için sahte seriler ─────────────
// Her dönem için gün sayısı. Seriler 100'den başlar (normalize).
export const PERIODS = [
  { key: '1H', label: '1H', days: 7 },
  { key: '1A', label: '1A', days: 22 },
  { key: '3A', label: '3A', days: 66 },
  { key: '1Y', label: '1Y', days: 252 },
  { key: 'ALL', label: t('Tümü'), days: 400 },
] as const;

// Her seferinde aynı "rastgele" sayıları üreten basit üreteç (grafik her açılışta aynı görünsün)
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// drift: günlük ortalama artış, vol: günlük oynaklık
const walk = (days: number, drift: number, vol: number, seed: number) => {
  const rnd = seeded(seed);
  const out = [100];
  for (let i = 1; i < days; i++) out.push(out[i - 1] * (1 + drift + (rnd() - 0.5) * 2 * vol));
  return out;
};

export const mockPerformance = (days: number) => ({
  portfolio: walk(days, 0.0012, 0.012, 7),
  xu100: walk(days, 0.0008, 0.016, 11),
  inflation: walk(days, 0.0011, 0, 1), // enflasyon: düzgün artan çizgi
});

// ── FR-043: risk ölçüleri (son 1 yıl) ──────────────────────────────────
export const mockRiskMetrics = {
  volatility: 14.2, // yıllık %
  maxDrawdown: -8.7, // %
  sharpe: 1.12,
  sortino: 1.48,
  var95: 2950, // TL, 1 günlük
};

// ── Toplam kazanç: şimdiye kadar eklenen para (FR-031 kayıtlarından) ──
export const mockTotalDeposited = 100000;

// ── FR-032: otomatik aylık para ekleme planı ──
export const mockAutoDeposit = { active: true, amount: 2000, day: 1, next: '01.12.2026' };

// ── FR-047: aynı dönemde dört portföyün karşılaştırması (son 1 yıl) ──
export const mockComparison = [
  { name: t('Senin portföyün'), ret: 18.6, mdd: -8.7, vol: 14.2, sharpe: 1.12 },
  { name: t('AI portföyü'), ret: 21.4, mdd: -7.9, vol: 13.1, sharpe: 1.38 },
  { name: t('Sadece altın'), ret: 15.2, mdd: -11.4, vol: 18.0, sharpe: 0.71 },
  { name: 'BIST 100', ret: 9.8, mdd: -19.6, vol: 24.5, sharpe: 0.32 },
];

// ── FR-037 / FR-038: gerçek varlıklar (miktar, alış fiyatı, güncel fiyat) ──
export const mockRealHoldings = [
  { asset: t('Gram altın'), qty: 40, unit: 'gram', buyPrice: 2900, price: 3125.4 },
  { asset: 'USD', qty: 3000, unit: '$', buyPrice: 38.2, price: 41.85 },
  { asset: 'THYAO', qty: 400, unit: 'lot', buyPrice: 330, price: 312.5 },
];

// ── FR-036: işlem geçmişi. status FR-131'deki durumlar ──
// FR-131: bekliyor · uygulandı · düzenlenerek uygulandı · reddedildi · süresi doldu
export type TxStatus = 'Bekliyor' | 'Uygulandı' | 'Düzenlendi' | 'Reddedildi' | 'Süresi doldu' | 'Para ekleme';
// FR-130: reddetme sebepleri (isteğe bağlı)
export const REJECT_REASONS = [t('Riskli buldum'), t('Maliyet yüksek'), t('Farklı düşünüyorum'), t('Diğer')] as const;
export type Tx = {
  id: string;
  date: string;
  title: string;
  status: TxStatus;
  cost: number;
  value: number;
  amount?: number;
  reason?: string; //        FR-130: reddetme sebebi
  ifAppliedTL?: number; //   FR-062: reddedilen/süresi dolan öneri uygulansaydı 1 ayda ne olurdu
};
export const mockTransactions: Tx[] = [
  { id: '2026-11-07', date: '07.11.2026', title: t('Altın ▲ +5 · THYAO ▼ −4 · USD ▼ −1'), status: 'Bekliyor', cost: 37.63, value: 125430.5 },
  { id: '2026-11-03', date: '03.11.2026', title: t('GARAN ▲ +3 · Mevduat ▼ −3'), status: 'Uygulandı', cost: 22.4, value: 123180.2 },
  { id: '2026-10-28', date: '28.10.2026', title: t('USD ▲ +4 · ASELS ▼ −4'), status: 'Düzenlendi', cost: 30.1, value: 121904.7 },
  { id: '2026-10-24', date: '24.10.2026', title: t('Mevduat ▲ +2 · THYAO ▼ −2'), status: 'Süresi doldu', cost: 0, value: 121020.4, ifAppliedTL: -180 },
  { id: '2026-10-21', date: '21.10.2026', title: t('BIMAS ▲ +2 · Altın ▼ −2'), status: 'Reddedildi', cost: 0, value: 120650.0, reason: t('Riskli buldum'), ifAppliedTL: 1090 },
  { id: '2026-10-15', date: '15.10.2026', title: t('Sanal para eklendi'), status: 'Para ekleme', cost: 0, value: 119880.3, amount: 2000 },
  { id: '2026-10-09', date: '09.10.2026', title: t('KCHOL ▼ −3 · Altın ▲ +3'), status: 'Uygulandı', cost: 18.9, value: 116410.9 },
];

// ── FR-058'e benzer: karar karnesi (FR-137) ──
export const mockReportCard = { applied: 5, rejected: 2, edited: 1, appliedAvg: 1.4, rejectedAvg: 0.9, editedAvg: 1.1, modelVsYouTL: 640 };

// ── Yatırım detay / FR-049: her yatırımın fiyat serisi (100'e normalize) ──
const ASSET_SEEDS: Record<string, [number, number, number]> = {
  [t('Gram altın')]: [0.0011, 0.009, 21],
  USD: [0.0007, 0.004, 23],
  THYAO: [0.0006, 0.02, 29],
  GARAN: [0.0009, 0.019, 31],
  ASELS: [0.001, 0.021, 37],
  BIMAS: [0.0005, 0.014, 41],
  KCHOL: [0.0004, 0.017, 43],
  [t('Mevduat / Para piyasası')]: [0.0012, 0.0002, 47],
};
export const mockAssetSeries = (asset: string, days: number) => {
  const [d, v, s] = ASSET_SEEDS[asset] ?? [0.0005, 0.01, 53];
  const rnd = seeded(s);
  const out = [100];
  for (let i = 1; i < days; i++) out.push(out[i - 1] * (1 + d + (rnd() - 0.5) * 2 * v));
  return out;
};

// Yatırım detay: güncel fiyat ve AI'nin bu yatırıma verdiği ağırlığın geçmişi (son 8 öneri)
export const mockAssetInfo: Record<string, { price: number; weightHistory: number[] }> = {
  [t('Gram altın')]: { price: 3125.4, weightHistory: [10, 10, 12, 12, 15, 15, 15, 20] },
  USD: { price: 41.85, weightHistory: [12, 12, 10, 14, 14, 10, 10, 9] },
  THYAO: { price: 312.5, weightHistory: [10, 12, 12, 12, 12, 12, 12, 8] },
  GARAN: { price: 128.3, weightHistory: [8, 8, 8, 8, 8, 11, 11, 11] },
  ASELS: { price: 96.4, weightHistory: [9, 9, 13, 13, 9, 9, 9, 9] },
  BIMAS: { price: 541.0, weightHistory: [7, 7, 5, 5, 7, 7, 7, 7] },
  KCHOL: { price: 176.2, weightHistory: [12, 9, 9, 9, 6, 6, 6, 6] },
  [t('Mevduat / Para piyasası')]: { price: 1, weightHistory: [32, 33, 31, 27, 30, 33, 30, 30] },
};

// ── AI sekmesi ─────────────────────────────────────────────────────────
// Çok ajanlı yapı: her ajan bugün ne düşünüyor? (FR-068, UC-27)
export const mockAgents = [
  { key: t('Trend'), view: t('Altın son 3 ayda yükseliş trendinde.'), stance: 'up' as const, pct: 40 },
  { key: t('Makro'), view: t('Enflasyon beklentisi arttı; faiz değişmedi.'), stance: 'up' as const, pct: 30 },
  { key: t('Haber'), view: t('Son 7 günün haberleri altın lehine (skor +0,6).'), stance: 'up' as const, pct: 20 },
  { key: t('Risk'), view: t('Piyasa dalgalanması orta; hisse payını biraz azalt.'), stance: 'down' as const, pct: 10 },
];

// FR-054: 5 farklı seed ile eğitilmiş modelin, en çok değişen yatırım için önerdiği ağırlık (%)
export const mockSeedWeights = [19, 20, 20, 21, 20];

// FR-062: modelin geçmiş başarısı (son 30 öneri)
export const mockModelStats = { hitRate: 63, avgMonthly: 1.4, vsEqualWeight: 0.6, recs: 30 };

// ── Cüzdan (FR-031, FR-032) ────────────────────────────────────────────
export const mockWalletHistory = [
  { date: '15.10.2026', amount: 2000, note: t('Otomatik aylık ekleme') },
  { date: '15.09.2026', amount: 2000, note: t('Otomatik aylık ekleme') },
  { date: '02.09.2026', amount: 10000, note: t('Tek seferlik ekleme') },
  { date: '01.08.2026', amount: 86000, note: t('Başlangıç sermayesi') },
];

// Kartlarım: GELECEK ÖZELLİK DEMOSU. Gerçek yayında kart bilgisi lisanslı ödeme kuruluşunda
// tutulur, bize sadece maskeli numara ve bir "token" döner. Burada hiçbir gerçek kart yok.
// loaded: bu kartla yapılmış (demo) yüklemelerin toplamı — kartın banka bakiyesi DEĞİL (onu göremeyiz)
export const mockSavedCards = [
  { id: 'tok_demo_1', label: t('Banka kartı'), last4: '4242', expiry: '08/29', loaded: 9324 },
  { id: 'tok_demo_2', label: t('Kredi kartı'), last4: '3318', expiry: '11/30', loaded: 5450 },
];

// ── Gerçek hesaplarım (sadece takip, elle girilir) ──────────────────────
export const mockRealAccounts = [
  { id: 'a1', name: t('Maaş hesabı'), kind: t('Vadesiz'), balance: 18450, note: '' },
  { id: 'a2', name: t('Vadeli mevduat'), kind: t('Vadeli'), balance: 120000, note: t('Yıllık %42 · vade 15.12.2026') },
  { id: 'a3', name: t('Döviz hesabı'), kind: t('Döviz'), balance: 125550, note: '3.000 $' },
];

// ── UC-28 / FR-069–070: "Paramı nerede tutsam?" seçenekleri ─────────────
// annual: geçmiş dönemdeki ortalama yıllık nominal getiri (sahte ama makul)
// vol: aylık oynaklık (aylık getirinin ± ne kadar sapabildiği). seed: her açılışta aynı grafik
export type KeepOptionKey = 'yastik' | 'mevduat' | 'altin' | 'usd' | 'xu100' | 'portfoyai';
export const mockKeepOptions: {
  key: KeepOptionKey;
  name: string;
  note: string;
  color: string;
  annual: number;
  vol: number;
  seed: number;
  dashed?: boolean;
}[] = [
  { key: 'portfoyai', name: 'PortföyAI', note: t('AI stratejisi, masraflar düşülmüş'), color: '#4F46E5', annual: 0.44, vol: 0.035, seed: 3 },
  { key: 'altin', name: t('Gram altın'), note: t('Alış-satış farkı düşülmüş'), color: '#EDA100', annual: 0.47, vol: 0.05, seed: 5 },
  { key: 'xu100', name: 'BIST 100', note: t('Endeks, temettüler dahil'), color: '#EB6834', annual: 0.33, vol: 0.08, seed: 9 },
  { key: 'mevduat', name: t('Mevduat'), note: t('Stopaj düşülmüş net faiz'), color: '#0EA5E9', annual: 0.34, vol: 0, seed: 1 },
  { key: 'usd', name: t('Dolar'), note: t('Kur farkı'), color: '#1BAF7A', annual: 0.24, vol: 0.025, seed: 13 },
  { key: 'yastik', name: t('Yastık altı'), note: t('Hiç getirisi yok'), color: '#94A3B8', annual: 0, vol: 0, seed: 1, dashed: true },
];

// Aynı dönemde ortalama yıllık enflasyon (TÜFE). Reel TL hesabında kullanılır.
export const mockAnnualInflation = 0.36;
export const mockSimEndDate = { month: t('Kasım'), year: 2026 };

// ── Piyasa sekmesi ───────────────────────────────────────────────────────
// Son 30 günün kapanışları (sahte, her açılışta aynı) — küçük çizgi grafik için
const spark = (seed: number, drift: number, vol: number) => {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296), s / 4294967296);
  const out = [100];
  for (let i = 1; i < 30; i++) out.push(out[i - 1] * (1 + drift + (rnd() - 0.5) * 2 * vol));
  return out;
};

export type MarketGroup = 'Hisse' | 'Emtia' | 'Döviz' | 'Endeks';
export const mockMarket: { key: string; name: string; group: MarketGroup; price: number; changePct: number; unit: string; spark: number[] }[] = [
  { key: 'XU100', name: 'BIST 100', group: 'Endeks', price: 10842.6, changePct: -0.9, unit: 'puan', spark: spark(1, 0.002, 0.015) },
  { key: t('Gram altın'), name: t('Gram altın'), group: 'Emtia', price: 3125.4, changePct: 0.8, unit: '₺', spark: spark(2, 0.004, 0.01) },
  { key: t('Gümüş'), name: t('Gram gümüş'), group: 'Emtia', price: 38.2, changePct: 1.4, unit: '₺', spark: spark(3, 0.003, 0.02) },
  { key: 'USD', name: t('Dolar'), group: 'Döviz', price: 41.85, changePct: 0.2, unit: '₺', spark: spark(4, 0.0015, 0.004) },
  { key: 'EUR', name: t('Euro'), group: 'Döviz', price: 48.6, changePct: 0.3, unit: '₺', spark: spark(5, 0.0015, 0.005) },
  { key: 'THYAO', name: 'THY', group: 'Hisse', price: 312.5, changePct: -1.2, unit: '₺', spark: spark(6, 0.001, 0.02) },
  { key: 'GARAN', name: t('Garanti'), group: 'Hisse', price: 128.3, changePct: 0.6, unit: '₺', spark: spark(7, 0.002, 0.018) },
  { key: 'ASELS', name: t('Aselsan'), group: 'Hisse', price: 96.4, changePct: 2.1, unit: '₺', spark: spark(8, 0.004, 0.02) },
  { key: 'BIMAS', name: t('BİM'), group: 'Hisse', price: 542.0, changePct: -0.4, unit: '₺', spark: spark(9, 0.001, 0.012) },
  { key: 'KCHOL', name: t('Koç Holding'), group: 'Hisse', price: 188.7, changePct: -1.8, unit: '₺', spark: spark(10, -0.001, 0.015) },
];

// BERTurk ile analiz edilen haberler. score: −1 (çok olumsuz) … +1 (çok olumlu)
export const mockNews: { id: string; title: string; source: string; time: string; assets: string[]; score: number; summary: string }[] = [
  { id: 'n1', title: t('Merkez bankaları altın alımını sürdürüyor'), source: t('AA Ekonomi'), time: t('1 sa önce'), assets: [t('Gram altın')], score: 0.62, summary: t('Dünya genelinde merkez bankalarının rezervlerine altın eklemeye devam ettiği bildirildi. Talep, fiyatları destekliyor.') },
  { id: 'n2', title: t('THY yolcu sayısında rekor beklentisi düşürüldü'), source: t('Bloomberg HT'), time: t('2 sa önce'), assets: ['THYAO'], score: -0.48, summary: t('Şirket, yakıt maliyetleri nedeniyle yıllık hedefini güncelledi. Analistler kısa vadede baskı bekliyor.') },
  { id: 'n3', title: t('Aselsan yeni ihracat sözleşmesi imzaladı'), source: 'KAP', time: t('3 sa önce'), assets: ['ASELS'], score: 0.71, summary: t('Şirket, yurt dışı bir müşteriyle çok yıllık bir savunma sistemi sözleşmesi imzaladığını açıkladı.') },
  { id: 'n4', title: t('Piyasalar TCMB kararını bekliyor'), source: t('Dünya'), time: t('5 sa önce'), assets: ['XU100', 'USD'], score: -0.05, summary: t('Perşembe günü açıklanacak faiz kararı öncesi işlem hacmi düşük seyrediyor. Beklenti sabit kalması yönünde.') },
  { id: 'n5', title: t('Bankacılık endeksinde kâr satışları'), source: t('Bloomberg HT'), time: t('Dün'), assets: ['GARAN'], score: -0.32, summary: t('Son haftalardaki yükselişin ardından banka hisselerinde kâr realizasyonu görüldü.') },
  { id: 'n6', title: t('Euro Bölgesi enflasyonu beklentinin altında'), source: t('Reuters'), time: t('Dün'), assets: ['EUR'], score: 0.18, summary: t('Euro Bölgesi’nde yıllık enflasyon beklentilerin hafif altında geldi; ECB’nin faiz indirimi beklentisi güçlendi.') },
];

// UC-35: ekonomik takvim. actual boşsa henüz açıklanmadı.
export const mockCalendar: { day: string; time: string; flag: string; title: string; importance: 1 | 2 | 3; prev: string; expected: string; actual?: string }[] = [
  { day: t('Bugün'), time: '10:00', flag: '🇹🇷', title: t('Sanayi üretimi (yıllık)'), importance: 2, prev: '%2,1', expected: '%1,8', actual: '%2,4' },
  { day: t('Salı'), time: '16:30', flag: '🇺🇸', title: t('ABD enflasyonu (TÜFE)'), importance: 3, prev: '%2,9', expected: '%2,8' },
  { day: t('Perşembe'), time: '14:00', flag: '🇹🇷', title: t('TCMB faiz kararı'), importance: 3, prev: '%38', expected: '%38' },
  { day: t('Perşembe'), time: '21:00', flag: '🇺🇸', title: t('FED tutanakları'), importance: 2, prev: '—', expected: '—' },
  { day: t('Cuma'), time: '10:00', flag: '🇹🇷', title: t('İşsizlik oranı'), importance: 1, prev: '%8,6', expected: '%8,5' },
];

export const mockMacroIndicators = [
  { label: t('Yıllık enflasyon'), value: '%32,9', note: t('TÜİK · Ekim'), trend: 'down' as const },
  { label: t('Politika faizi'), value: '%38', note: 'TCMB', trend: 'flat' as const },
  { label: t('Dolar/TL'), value: '₺41,85', note: t('bugün'), trend: 'up' as const },
];

// UC-36: veri kaynakları ve güncellik
export const mockDataSources = [
  { name: t('Fiyatlar'), source: 'Yahoo Finance (yfinance)', updated: t('5 dk önce'), status: 'ok' as const, completeness: 99.6 },
  { name: t('Makro veriler'), source: t('TCMB EVDS · TÜİK'), updated: '07.11.2026', status: 'ok' as const, completeness: 100 },
  { name: t('Haberler'), source: 'RSS (AA, KAP, Bloomberg HT) · BERTurk', updated: t('12 dk önce'), status: 'ok' as const, completeness: 98.1 },
  { name: t('Döviz kurları'), source: t('TCMB gösterge kurları'), updated: t('1 gün önce'), status: 'stale' as const, completeness: 97.4 },
];
export const mockModelInfo = { trainedAt: '01.10.2026', dataUntil: '30.09.2026', version: 'v1.3.0', nextTraining: '01.12.2026' };

// UC-34: 1 dakikalık eğitim kartları ve sözlük
export const mockLessons: { id: string; title: string; minutes: number; body: string; example: string }[] = [
  { id: 'l1', title: t('Enflasyon paranı nasıl eritir?'), minutes: 1, body: t('Fiyatlar yükseldikçe aynı parayla daha az şey alırsın. Paran artmasa bile "değeri" düşer.'), example: t('₺100’lük alışveriş bir yıl sonra ₺133 olduysa, yastık altındaki ₺100 artık 3/4 sepete yeter.') },
  { id: 'l2', title: t('Çeşitlendirme neden işe yarar?'), minutes: 1, body: t('Her şey aynı anda düşmez. Farklı yatırımlar birbirinin kaybını dengeleyebilir.'), example: t('2018 kur krizinde hisseler düşerken altın ve dolar yükseldi.') },
  { id: 'l3', title: 'Reel getiri nedir?', minutes: 1, body: t('Kazancından enflasyonu çıkarınca kalan gerçek kazançtır.'), example: t('%40 kazandın ama enflasyon %33’se, reel getirin yaklaşık %5’tir.') },
  { id: 'l4', title: t('Risk ve getiri dengesi'), minutes: 1, body: t('Daha yüksek getiri genelde daha büyük iniş-çıkış demektir. Önemli olan sana uygun dengeyi bulmak.'), example: t('Borsa uzun vadede çok kazandırabilir ama bir yılda %25 düşebilir.') },
];
export const mockGlossary: { term: string; meaning: string }[] = [
  { term: t('Stopaj'), meaning: t('Kazancından kaynağında kesilen vergi.') },
  { term: t('Spread'), meaning: t('Alış ve satış fiyatı arasındaki fark.') },
  { term: t('Sharpe oranı'), meaning: t('Alınan riske göre ne kadar kazanıldığını gösteren ölçü.') },
  { term: t('Maksimum düşüş'), meaning: t('En yüksek noktadan sonra yaşanan en büyük kayıp.') },
  { term: t('Volatilite'), meaning: t('Fiyatın ne kadar iniş-çıkış yaptığı (oynaklık).') },
  { term: t('Politika faizi'), meaning: t('Merkez Bankası’nın belirlediği temel faiz oranı.') },
];

// ── UC-07 · FR-015–018: risk profili testi ───────────────────────────────
export type RiskProfile = 'Temkinli' | 'Dengeli' | 'Cesur';

// 6 soru; her cevap 1 (temkinli) … 3 (cesur) puan
export const mockRiskQuestions: { q: string; hint: string; options: { text: string; points: 1 | 2 | 3 }[] }[] = [
  {
    q: t('Bu paraya ne zaman ihtiyacın olacak?'),
    hint: t('Uzun bekleyebilirsen düşüşler daha az önemli.'),
    options: [
      { text: t('1 yıl içinde'), points: 1 },
      { text: t('1–5 yıl içinde'), points: 2 },
      { text: t('5 yıldan sonra'), points: 3 },
    ],
  },
  {
    q: t('Paran bir ayda 1.000 TL\'den 800 TL\'ye düşse?'),
    hint: t('Doğru cevap yok, sana en yakını seç.'),
    options: [
      { text: t('Hemen satarım'), points: 1 },
      { text: t('Beklerim'), points: 2 },
      { text: t('Biraz daha eklerim'), points: 3 },
    ],
  },
  {
    q: t('Senin için hangisi daha önemli?'),
    hint: t('Çok kazanç genelde çok iniş-çıkış demek.'),
    options: [
      { text: t('Param azalmasın'), points: 1 },
      { text: t('Biraz kazanayım'), points: 2 },
      { text: t('Çok kazanayım'), points: 3 },
    ],
  },
  {
    q: t('Daha önce nereye para koydun?'),
    hint: t('Deneyim, düşüşte sakin kalmayı kolaylaştırır.'),
    options: [
      { text: t('Banka ya da altın'), points: 1 },
      { text: t('Fon ya da döviz'), points: 2 },
      { text: t('Hisse senedi'), points: 3 },
    ],
  },
  {
    q: t('Bu para birikiminin ne kadarı?'),
    hint: t('Küçük bir kısmıysa daha çok risk alabilirsin.'),
    options: [
      { text: t('Neredeyse hepsi'), points: 1 },
      { text: t('Yarısı kadar'), points: 2 },
      { text: t('Küçük bir kısmı'), points: 3 },
    ],
  },
  {
    q: t('100 TL koysan, 1 yıl sonra ne olsun?'),
    hint: t('Aralık büyüdükçe kazanç da kayıp da büyür.'),
    options: [
      { text: t('95–110 TL arası'), points: 1 },
      { text: t('85–125 TL arası'), points: 2 },
      { text: t('70–145 TL arası'), points: 3 },
    ],
  },
];

// Puan → profil (6–18 puan). Aynı cevaplar her zaman aynı profili verir (FR-015).
export const riskProfileOf = (score: number): RiskProfile => (score <= 9 ? 'Temkinli' : score <= 14 ? 'Dengeli' : 'Cesur');

// FR-016: profil, modelin risk katsayısını (λ) belirler. Örnek dağılımlar FR-135 önizlemesi için.
export const mockRiskProfiles: Record<RiskProfile, { lambda: number; vol: number; desc: string; alloc: { hisse: number; altin: number; doviz: number; mevduat: number } }> = {
  Temkinli: { lambda: 8, vol: 8, desc: t('Paranı korursun. Kazanç az, düşüş de az.'), alloc: { hisse: 20, altin: 25, doviz: 15, mevduat: 40 } },
  Dengeli: { lambda: 4, vol: 14, desc: t('Biraz risk, biraz güvenlik. Kazanç da düşüş de orta.'), alloc: { hisse: 45, altin: 15, doviz: 10, mevduat: 30 } },
  Cesur: { lambda: 1.5, vol: 22, desc: t('Daha çok kazanç için büyük düşüşleri göze alırsın.'), alloc: { hisse: 65, altin: 15, doviz: 10, mevduat: 10 } },
};

// ── Raporlarım (FR-051 / FR-052 / FR-117) ────────────────────────────────
// ret: portföyün aylık getirisi (%), bist ve infl: aynı ayın BIST 100 ve enflasyonu (%)
export const mockMonthlyReports: {
  id: string;
  month: string;
  ret: number;
  retTL: number;
  bist: number;
  infl: number;
  applied: number;
  rejected: number;
  edited: number;
  best: string;
  worst: string;
}[] = [
  { id: '2026-10', month: t('Ekim 2026'), ret: 4.2, retTL: 5020, bist: 2.1, infl: 2.6, applied: 5, rejected: 2, edited: 1, best: t('Gram altın +%7,8'), worst: t('THY −%4,1') },
  { id: '2026-09', month: t('Eylül 2026'), ret: 1.6, retTL: 1880, bist: 3.4, infl: 2.9, applied: 4, rejected: 1, edited: 0, best: t('Aselsan +%9,2'), worst: t('Garanti −%2,0') },
  { id: '2026-08', month: t('Ağustos 2026'), ret: -1.3, retTL: -1540, bist: -3.8, infl: 2.5, applied: 3, rejected: 2, edited: 1, best: t('Dolar +%2,4'), worst: t('Koç Holding −%6,7') },
  { id: '2026-07', month: t('Temmuz 2026'), ret: 3.1, retTL: 3480, bist: 2.7, infl: 3.1, applied: 5, rejected: 0, edited: 2, best: t('BİM +%6,1'), worst: t('Gram altın −%1,2') },
];

// ── Alarmlarım (UC-37 / UC-38 · FR-096–100) ──────────────────────────────
export type AlarmKind = 'price' | 'portfolio' | 'real';
export type Alarm = {
  id: string;
  kind: AlarmKind;
  asset?: string; // mockMarket anahtarı (sadece fiyat alarmında)
  dir: 'down' | 'up';
  mode: 'pct' | 'level'; // yüzde değişim mi, fiyat seviyesi mi?
  value: number;
  active: boolean;
  lastFired?: string; // en son ne zaman tetiklendi (FR-100: 24 saatte en fazla 1)
};
export const MAX_ALARMS = 10; // FR-099

export const mockAlarms: Alarm[] = [
  { id: 'a1', kind: 'price', asset: t('Gram altın'), dir: 'down', mode: 'pct', value: 3, active: true },
  { id: 'a2', kind: 'price', asset: 'USD', dir: 'up', mode: 'level', value: 43, active: true, lastFired: t('Dün 14:20') },
  { id: 'a3', kind: 'portfolio', dir: 'down', mode: 'pct', value: 5, active: true },
  { id: 'a4', kind: 'real', dir: 'down', mode: 'pct', value: 0, active: false },
];

export const mockNotifSettings = [
  { key: 'oneri', label: t('Öneri değişikliği'), sub: t('AI dağılımı önemli ölçüde değiştirince'), on: true },
  { key: 'kriz', label: t('Kriz alarmı'), sub: t('Piyasada sert bir hareket olunca'), on: true },
  { key: 'kisisel', label: t('Kişisel alarmlar'), sub: t('Yukarıda kurduğun alarmlar'), on: true },
  { key: 'ozet', label: t('Günlük özet'), sub: t('Her akşam 19:00'), on: false },
  { key: 'haftalik', label: t('Haftalık e-posta'), sub: 'Her pazartesi 09:00', on: true },
];

// ── Hedeflerim (UC-08 · FR-019–021) ──────────────────────────────────────
export type YM = { y: number; m: number }; // yıl + ay (1–12)
export type GoalIcon = 'home' | 'car' | 'school' | 'airplane' | 'shield-checkmark' | 'star';
export type Goal = {
  id: string;
  name: string;
  icon: GoalIcon;
  target: number;
  saved: number;
  due: YM;
  created: YM;
  auto?: { amount: number; day: number; next: string } | null; // otomatik aylık birikim (v1.9)
  portfolio?: { id: string; name: string } | null; // bağlıysa birikim = portföyün değeri (v1.10)
  completedAt?: string | null; // hedefe ulaşıldığı an (v1.10)
};

const _bugun = new Date();
export const TODAY_YM: YM = { y: _bugun.getFullYear(), m: _bugun.getMonth() + 1 }; // gerçek bugün (uygulama açılışında)
export const EXPECTED_INFLATION = 0.25; // önümüzdeki yıllar için beklenen yıllık enflasyon (tahmini)

export const mockGoals: Goal[] = [
  { id: 'g1', name: t('Ev peşinatı'), icon: 'home', target: 500000, saved: 230000, due: { y: 2029, m: 6 }, created: { y: 2025, m: 1 } },
  { id: 'g2', name: t('Araba'), icon: 'car', target: 400000, saved: 60000, due: { y: 2027, m: 12 }, created: { y: 2025, m: 6 } },
  { id: 'g3', name: t('Acil durum fonu'), icon: 'shield-checkmark', target: 150000, saved: 110000, due: { y: 2027, m: 3 }, created: { y: 2026, m: 1 } },
  { id: 'g4', name: t('Yaz tatili'), icon: 'airplane', target: 60000, saved: 20000, due: { y: 2027, m: 8 }, created: { y: 2026, m: 9 } },
];

// ── Profil (UC-01–06 · FR-003/004/005/012/013/014) ───────────────────────
// Örnek kişi bilgileri (gerçek bilgi değildir)
export const mockAccount = {
  fullName: 'Isam B.',
  email: 'isam@ornek.com',
  phone: '+90 5•• ••• 12 34',
  emailVerified: true,
  phoneVerified: true,
  memberSince: t('Kasım 2026'),
  twoFactor: true, // FR-007: her girişte kod
  consent: { date: '01.11.2026', version: t('KVKK metni v1.2') }, // FR-005
};
