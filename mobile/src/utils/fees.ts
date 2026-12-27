// UC-33 · FR-084: brüt kazançtan net kazanca — her masraf kalemi ayrı.
import { t } from '@/i18n';
import { type AssetType, RATES } from '@/config/rates';

export type FeeInput = {
  type: AssetType;
  amount: number; // yatırılan TL
  months: number; // süre
  grossAnnual: number; // brüt yıllık getiri (%)
  tradesPerYear: number; // yılda kaç tam tur al-sat (sadece al-sat yapılabilen türlerde)
};

export type FeeItem = { key: 'commission' | 'spread' | 'fundFee' | 'stopaj'; label: string; why: string; tl: number };

/**
 * Hesap sırası:
 *   brüt kazanç   = tutar × ((1 + yıllık)^(ay/12) − 1)
 *   tur sayısı    = al-sat sayısı × ay/12  (en az 1: bir kere alıp bir kere satarsın)
 *   komisyon      = tutar × komisyon × 2 × tur      (her turda hem alış hem satış)
 *   alış-satış farkı = tutar × spread × tur
 *   yönetim ücreti   = tutar × yıllık ücret × ay/12
 *   stopaj        = (brüt − yukarıdaki masraflar) × stopaj oranı   (sadece kazanç varsa)
 *   net kazanç    = brüt − hepsi
 */
export function calcFees(i: FeeInput) {
  const r = RATES[i.type];
  const years = i.months / 12;
  const gross = i.amount * (Math.pow(1 + i.grossAnnual / 100, years) - 1);
  const rounds = r.tradeable ? Math.max(1, i.tradesPerYear * years) : 1;

  const commission = i.amount * r.commission * 2 * rounds;
  const spread = i.amount * r.spread * rounds;
  const fundFee = i.amount * r.fundFee * years;
  const beforeTax = gross - commission - spread - fundFee;
  const stopaj = Math.max(0, beforeTax) * r.stopaj;

  const items: FeeItem[] = [
    { key: 'commission' as const, label: t('Komisyon'), why: t('Aracı kurumun her alım ve satımda aldığı ücret (%{a})', { a: pct(r.commission) }), tl: commission },
    { key: 'spread' as const, label: t('Alış-satış farkı'), why: t('Alırken pahalı, satarken ucuz fiyat (%{a} her turda)', { a: pct(r.spread) }), tl: spread },
    { key: 'fundFee' as const, label: t('Yönetim ücreti'), why: t('Fonu yöneten şirketin yıllık ücreti (%{a})', { a: pct(r.fundFee) }), tl: fundFee },
    { key: 'stopaj' as const, label: 'Stopaj (vergi)', why: t('Kazançtan devletin kestiği vergi (%{a})', { a: pct(r.stopaj) }), tl: stopaj },
  ].filter((x) => x.tl > 0.005);

  const totalCost = items.reduce((s, x) => s + x.tl, 0);
  const net = gross - totalCost;
  const netAnnual = (Math.pow(Math.max(0.0001, (i.amount + net) / i.amount), 1 / years) - 1) * 100;
  return { gross, net, totalCost, items, rounds, netAnnual, costShare: gross > 0 ? (totalCost / gross) * 100 : 0 };
}

const pct = (v: number) => (v * 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
