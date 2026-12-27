import { t } from '@/i18n';
import { mockAnnualInflation, mockKeepOptions, type KeepOptionKey } from '@/data/mock';

// Her açılışta aynı "rastgele" sayılar (grafik değişmesin)
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Yıllık oranı aylığa çevir: (1 + yıllık)^(1/12) − 1   ör. %36 → aylık ≈ %2,6
const monthlyRate = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;

export type KeepResult = {
  key: KeepOptionKey;
  name: string;
  note: string;
  color: string;
  dashed?: boolean;
  nominal: number[]; // her ay sonundaki değer (TL)
  real: number[]; // aynı değer, başlangıç ayının fiyatlarıyla (enflasyondan arındırılmış)
};

/**
 * FR-069 / FR-070: aynı parayı 6 farklı yerde tutsaydın ne olurdu?
 * start: ilk yatırılan, monthly: her ay eklenen, years: süre
 *
 * Her ay:  değer = değer × (1 + o ayın getirisi) + aylık ekleme
 * Reel:    değer ÷ fiyat endeksi   (endeks başta 1, her ay enflasyon kadar büyür)
 */
export function simulateKeep(start: number, monthly: number, years: number) {
  const months = years * 12;
  const inf = monthlyRate(mockAnnualInflation);

  // Fiyat endeksi: 1 → 1,026 → 1,053 …
  const cpi = [1];
  for (let m = 1; m <= months; m++) cpi.push(cpi[m - 1] * (1 + inf));

  // Toplam yatırılan (nominal) ve her katkının yatırıldığı andaki alım gücü toplamı (reel)
  const invested = start + monthly * months;
  let investedReal = start;
  for (let m = 1; m <= months; m++) investedReal += monthly / cpi[m];

  const results: KeepResult[] = mockKeepOptions.map((o) => {
    const rnd = seeded(o.seed + years * 100); // süre değişince farklı ama sabit bir yol
    const base = monthlyRate(o.annual);
    const nominal = [start];
    for (let m = 1; m <= months; m++) {
      const r = base + (rnd() - 0.5) * 2 * o.vol; // o ayın getirisi
      nominal.push(nominal[m - 1] * (1 + r) + monthly);
    }
    const real = nominal.map((v, m) => v / cpi[m]);
    return { key: o.key, name: o.name, note: o.note, color: o.color, dashed: o.dashed, nominal, real };
  });

  return { results, invested, investedReal, cpi, months };
}
