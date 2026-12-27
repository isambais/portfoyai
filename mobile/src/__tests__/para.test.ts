// Para ve maliyet hesapları (FR-033, FR-060, NFR-029): backend ile aynı oranlar
import { MALIYET_ORANI, formatMiktar } from '@/api/emir';
import { calcCost, calcTrades } from '@/utils/cost';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

// Intl çıktısındaki bölünmez boşlukları sadeleştir
const sade = (s: string) => s.replace(/\u00a0|\u202f/g, ' ');

describe('biçimlendirme', () => {
  it('TL', () => {
    expect(sade(formatTL(125430.5))).toBe('₺125.430,50');
    expect(splitMoney(250)).toEqual({ main: '₺250', cents: '00' });
  });
  it('yüzde', () => expect(formatPct(1.24)).toBe('%1,24'));
  it('miktar: büyük sayıda 2, küçükte 4 ondalık', () => {
    expect(formatMiktar(4.987526)).toBe('4,9875');
    expect(formatMiktar(1200)).toBe('1.200');
  });
});

describe('işlem maliyeti (NFR-029: komisyon %0,2 + kayma %0,05)', () => {
  it('backend ile aynı toplam oran', () => expect(MALIYET_ORANI).toBeCloseTo(0.0025, 10));

  it('yalnız değişen varlıklar işlem görür, alış + satış hacmi üzerinden', () => {
    const t = calcTrades(
      [
        { asset: 'THYAO', from: 20, to: 40 },
        { asset: 'XAU_G', from: 30, to: 30 },
        { asset: 'USDTRY', from: 50, to: 30 },
      ],
      100_000,
    );
    expect(t.map((x) => [x.asset, x.amountTL])).toEqual([
      ['THYAO', 20_000],
      ['USDTRY', -20_000],
    ]);
    const c = calcCost(t, { commission: 0.002, slippage: 0.0005 });
    expect(c.volume).toBe(40_000);
    expect(c.total).toBeCloseTo(100, 6); // 40.000 × %0,25
  });
});
