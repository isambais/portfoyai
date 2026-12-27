// UC-30 · FR-077 / FR-078: "Ya şöyle yapsaydım?" — portföyün KOPYASI üzerinde deneme.
// Sahte (mock) fiyat serileri; gerçekte backend geçmiş fiyatlarla hesaplayacak.
import { t } from '@/i18n';
import { metricsOf } from './backtest';

export type AssetGroup = 'Hisse senetleri' | 'Altın ve gümüş' | 'Döviz' | 'Faiz ve fon';

type Asset = {
  key: string; // portföydeki adıyla aynı (mockPortfolio.holdings[].asset)
  label: string; // kullanıcıya görünen sade ad
  group: AssetGroup;
  drift: number; // aylık ortalama getiri
  vol: number; // aylık oynaklık (kendine özgü)
  beta: number; // piyasanın genel hareketine ne kadar bağlı (hisseler ~1, altın negatif)
  seed: number;
};

export const UNIVERSE: Asset[] = [
  { key: 'THYAO', label: 'THY', group: 'Hisse senetleri', drift: 0.02, vol: 0.06, beta: 1.2, seed: 1 },
  { key: 'GARAN', label: t('Garanti'), group: 'Hisse senetleri', drift: 0.019, vol: 0.05, beta: 1.1, seed: 2 },
  { key: 'ASELS', label: t('Aselsan'), group: 'Hisse senetleri', drift: 0.022, vol: 0.06, beta: 0.9, seed: 3 },
  { key: 'BIMAS', label: t('BİM'), group: 'Hisse senetleri', drift: 0.018, vol: 0.035, beta: 0.7, seed: 4 },
  { key: 'KCHOL', label: t('Koç Holding'), group: 'Hisse senetleri', drift: 0.019, vol: 0.04, beta: 1.0, seed: 5 },
  { key: 'AKBNK', label: t('Akbank'), group: 'Hisse senetleri', drift: 0.018, vol: 0.05, beta: 1.1, seed: 6 },
  { key: 'EREGL', label: t('Ereğli Demir'), group: 'Hisse senetleri', drift: 0.015, vol: 0.05, beta: 1.0, seed: 7 },
  { key: 'TUPRS', label: t('Tüpraş'), group: 'Hisse senetleri', drift: 0.02, vol: 0.05, beta: 0.9, seed: 8 },
  { key: t('Gram altın'), label: t('Gram altın'), group: 'Altın ve gümüş', drift: 0.022, vol: 0.04, beta: -0.3, seed: 9 },
  { key: t('Gümüş'), label: t('Gümüş'), group: 'Altın ve gümüş', drift: 0.02, vol: 0.07, beta: 0.2, seed: 10 },
  { key: 'USD', label: t('Dolar'), group: 'Döviz', drift: 0.016, vol: 0.025, beta: -0.4, seed: 11 },
  { key: 'EUR', label: t('Euro'), group: 'Döviz', drift: 0.016, vol: 0.025, beta: -0.3, seed: 12 },
  { key: t('Mevduat / Para piyasası'), label: t('Mevduat'), group: 'Faiz ve fon', drift: 0.015, vol: 0, beta: 0, seed: 13 },
  { key: t('Devlet tahvili'), label: t('Devlet tahvili'), group: 'Faiz ve fon', drift: 0.014, vol: 0.015, beta: 0.1, seed: 14 },
];

const byKey = Object.fromEntries(UNIVERSE.map((a) => [a.key, a]));
export const labelOf = (key: string) => byKey[key]?.label ?? key;

export type Row = { key: string; w: number }; // w: yüzde (tam sayı)
export const MAX_WEIGHT = 40; // tek varlık en fazla %40 (NFR-040 ile aynı kural)

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Her varlığın aylık getirileri. Hepsi aynı "piyasa" hareketini paylaşır → birlikte düşüp çıkarlar.
function assetReturns(years: number) {
  const months = years * 12;
  const mrnd = seeded(777 + years);
  // Piyasa: her ay rastgele bir hareket + ara sıra sert düşüş (kriz). Hisseler bundan çok etkilenir, altın tersine.
  const market = Array.from({ length: months }, (_, m) => (mrnd() - 0.5) * 2 * 0.07 + (m === 7 || m === 31 ? -0.16 : 0) + 0.004);
  const out: Record<string, number[]> = {};
  for (const a of UNIVERSE) {
    const rnd = seeded(a.seed * 31 + years);
    out[a.key] = market.map((m) => a.drift + a.beta * m + (rnd() - 0.5) * 2 * a.vol);
  }
  return out;
}

/**
 * Bir dağılımın geçmişteki yolu: 100 TL ile başla, her ay dağılımı koru (aylık dengeleme).
 *   ay sonu değer = önceki değer × (1 + Σ ağırlık × o varlığın getirisi)
 */
export function simulateMix(rows: Row[], years: number) {
  const rets = assetReturns(years);
  const values = [100];
  for (let m = 0; m < years * 12; m++) {
    const r = rows.reduce((s, row) => s + (row.w / 100) * (rets[row.key]?.[m] ?? 0), 0);
    values.push(values[m] * (1 + r));
  }
  return { values, metrics: metricsOf(values, 0.5) };
}

// ── Hızlı fikirler: mevcut dağılımdan yeni bir dağılım üret ─────────────
const STOCKS = new Set(UNIVERSE.filter((a) => a.group === t('Hisse senetleri')).map((a) => a.key));
const GOLD = t('Gram altın');
const DEPOSIT = t('Mevduat / Para piyasası');
const BOND = t('Devlet tahvili');

const clone = (rows: Row[]) => rows.map((r) => ({ ...r }));
const get = (rows: Row[], key: string) => {
  let r = rows.find((x) => x.key === key);
  if (!r) {
    r = { key, w: 0 };
    rows.push(r);
  }
  return r;
};

// "Kalan" yüzdeyi en düşük ağırlıklılara birer birer dağıt (%40 sınırını aşmadan)
export function fillRemainder(rows: Row[]): Row[] {
  const next = clone(rows);
  let rest = 100 - next.reduce((s, r) => s + r.w, 0);
  while (rest > 0 && next.some((r) => r.w < MAX_WEIGHT)) {
    const low = next.filter((r) => r.w < MAX_WEIGHT).sort((a, b) => a.w - b.w)[0];
    low.w += 1;
    rest -= 1;
  }
  return next;
}

export const IDEAS: { label: string; apply: (rows: Row[]) => Row[] }[] = [
  {
    label: t('Daha çok altın'),
    apply: (rows) => {
      const next = clone(rows);
      const gold = get(next, GOLD);
      const add = Math.min(10, MAX_WEIGHT - gold.w);
      // en büyük (altın dışı) kalemden al
      const from = next.filter((r) => r.key !== GOLD).sort((a, b) => b.w - a.w)[0];
      const take = Math.min(add, from?.w ?? 0);
      gold.w += take;
      if (from) from.w -= take;
      return next;
    },
  },
  {
    label: t('Hisseleri azalt'),
    apply: (rows) => {
      const next = clone(rows);
      let freed = 0;
      for (const r of next)
        if (STOCKS.has(r.key)) {
          const cut = Math.round(r.w * 0.5);
          r.w -= cut;
          freed += cut;
        }
      const bond = get(next, BOND);
      const toBond = Math.min(freed, MAX_WEIGHT - bond.w);
      bond.w += toBond;
      const dep = get(next, DEPOSIT);
      dep.w += Math.min(freed - toBond, MAX_WEIGHT - dep.w);
      return fillRemainder(next);
    },
  },
  {
    label: t('Hepsine eşit'),
    apply: (rows) => {
      const n = rows.length;
      const base = Math.floor(100 / n);
      return rows.map((r, i) => ({ key: r.key, w: base + (i < 100 - base * n ? 1 : 0) }));
    },
  },
];
