// Öneri ret nedeni eşlemesi (FR-130) ve zayıf PIN kuralı (FR-138)
import { zayifMi } from '@/api/kilit';
import { retNedeni, yuzde } from '@/api/oneri';

describe('ret nedeni → backend kodu (FR-130)', () => {
  it.each([
    ['Riskli buldum', { neden: 'risky' }],
    ['Maliyet yüksek', { neden: 'cost' }],
    ['Farklı düşünüyorum', { neden: 'disagree' }],
    [null, { neden: 'other' }],
    ['Diğer: zamanlama kötü', { neden: 'other', not: 'zamanlama kötü' }],
  ])('%s', (etiket, beklenen) => {
    expect(retNedeni(etiket)).toEqual(beklenen);
  });

  it('not 140 karakterle sınırlı (backend sınırı)', () => {
    expect(retNedeni('Diğer: ' + 'x'.repeat(300)).not).toHaveLength(140);
  });

  it('yüzde biçimi', () => {
    expect(yuzde(39.9)).toBe('%39,9');
    expect(yuzde(100)).toBe('%100');
  });
});

describe('zayıf PIN (FR-138)', () => {
  it.each(['111111', '123456', '654321', '000000'])('%s zayıf', (p) => expect(zayifMi(p)).toBe(true));
  it.each(['482915', '135790', '112233'])('%s kabul', (p) => expect(zayifMi(p)).toBe(false));
});
