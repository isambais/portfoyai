import { t } from '@/i18n';
// UC-31 · FR-079 / FR-080: Stres testi — "piyasada sert bir şey olursa portföyüm ne olur?"
//
// Yöntem (ekranda da anlatılıyor):
//   Her varlığın her şoka karşı bir DUYARLILIĞI var (geçmiş verideki ilişkiden tahmin edilir).
//   varlığın değişimi (%) = Σ  duyarlılık × şok
//   ör. THY: borsa duyarlılığı 1,2 → borsa %25 düşerse THY ≈ 1,2 × (−25) = −%30
//   Faiz için şok "puan", duyarlılık "her 1 puanda %"dir.

export type Factor = 'usd' | 'gold' | 'bist' | 'rate';
export type Shock = Record<Factor, number>;

export const FACTORS: { key: Factor; label: string; unit: '%' | 'puan'; min: number; max: number; step: number }[] = [
  { key: 'usd', label: t('Dolar kuru'), unit: '%', min: -30, max: 60, step: 5 },
  { key: 'gold', label: t('Altın fiyatı'), unit: '%', min: -40, max: 40, step: 5 },
  { key: 'bist', label: 'Borsa (BIST 100)', unit: '%', min: -50, max: 30, step: 5 },
  { key: 'rate', label: t('Faiz'), unit: 'puan', min: -10, max: 10, step: 1 },
];

// Duyarlılıklar (sahte ama mantıklı). Anahtar: mockPortfolio.holdings[].asset
export const SENSITIVITY: Record<string, Shock> = {
  THYAO: { usd: 0.3, gold: 0, bist: 1.2, rate: -0.8 }, // gelirinin çoğu döviz → kur artışı biraz yarar
  GARAN: { usd: -0.1, gold: 0, bist: 1.1, rate: -0.6 },
  ASELS: { usd: 0.2, gold: 0, bist: 0.9, rate: -1.0 },
  BIMAS: { usd: -0.2, gold: 0, bist: 0.7, rate: -0.8 },
  KCHOL: { usd: 0.1, gold: 0, bist: 1.0, rate: -1.0 },
  [t('Mevduat / Para piyasası')]: { usd: 0, gold: 0, bist: 0, rate: 0 }, // TL olarak sabit (faiz artışı ileride yarar)
  [t('Gram altın')]: { usd: 1.0, gold: 1.0, bist: 0, rate: -0.3 }, // gram altın = ons × dolar
  USD: { usd: 1.0, gold: 0, bist: 0, rate: 0 },
};

export const ZERO: Shock = { usd: 0, gold: 0, bist: 0, rate: 0 };

// FR-079: hazır senaryolar (tek dokunuş)
export const SCENARIOS: { id: string; title: string; story: string; icon: string; shock: Shock }[] = [
  { id: 'usd', title: t('Dolar %20 artarsa'), story: t('Kur bir anda sıçrarsa'), icon: 'cash-outline', shock: { ...ZERO, usd: 20 } },
  { id: 'gold', title: t('Altın %15 düşerse'), story: t('Altın sert değer kaybederse'), icon: 'diamond-outline', shock: { ...ZERO, gold: -15 } },
  { id: 'bist', title: t('Borsa %25 düşerse'), story: t('Hisseler toptan çökerse'), icon: 'trending-down-outline', shock: { ...ZERO, bist: -25 } },
  { id: 'rate', title: t('Faiz 5 puan artarsa'), story: t('Merkez Bankası sıkılaştırırsa'), icon: 'stats-chart-outline', shock: { ...ZERO, rate: 5 } },
  { id: '2018', title: t('2018 kur krizi tekrar olursa'), story: t('Dolar +%40, borsa −%20, faiz +6 puan'), icon: 'flash-outline', shock: { usd: 40, gold: 0, bist: -20, rate: 6 } },
];

export type Impact = { key: string; value: number; pct: number; tl: number; parts: Shock };

// Bir varlığın şoka tepkisi: her faktörün katkısı ayrı ayrı (açıklamada gösterilir)
export function assetImpact(key: string, value: number, shock: Shock): Impact {
  const s = SENSITIVITY[key] ?? ZERO;
  const parts: Shock = { usd: s.usd * shock.usd, gold: s.gold * shock.gold, bist: s.bist * shock.bist, rate: s.rate * shock.rate };
  const pct = Math.max(-100, parts.usd + parts.gold + parts.bist + parts.rate); // %100'den fazla kaybedilemez
  return { key, value, pct, tl: (value * pct) / 100, parts };
}

export function runStress(holdings: { asset: string; pct: number }[], total: number, shock: Shock) {
  const impacts = holdings.map((h) => assetImpact(h.asset, (total * h.pct) / 100, shock));
  const totalTl = impacts.reduce((s, i) => s + i.tl, 0);
  return { impacts, totalTl, totalPct: (totalTl / total) * 100, after: total + totalTl };
}
