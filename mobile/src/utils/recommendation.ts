import { mockRecommendation } from '@/data/mock';

type Rec = typeof mockRecommendation;

// Önerinin en büyük değişikliği (mutlak fark)
export const biggestChange = (r: Rec) =>
  [...r.changes].sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))[0];

// "Gram altın" → "gram altın", ama "THYAO" / "USD" olduğu gibi kalır
export const assetName = (a: string) => (/^[A-Z/]+$/.test(a) ? a : a.toLowerCase());

// Büyük cümle: önerideki en büyük değişiklikten üretilir (sabit değil, NFR-053 sade dil)
export const recommendationHeadline = (r: Rec) => {
  if (r.confidence === 'Düşük') return 'AI bugün kararsız, acele etme.';
  const top = biggestChange(r);
  return top.to > top.from
    ? `AI, ${assetName(top.asset)} tarafında fırsat görüyor`
    : `AI, ${top.asset} için temkinli olmayı öneriyor`;
};
