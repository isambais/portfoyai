// FR-001, FR-002: kayıt/giriş alanı kuralları (sunucudakiyle aynı olmalı: backend sifre_eksikleri)
import { digits, emailOk, maskTarget, mmss, passwordOk, passwordRules, phoneOk, prettyPhone } from '@/utils/auth';

describe('şifre kuralları (FR-002)', () => {
  it.each([
    ['Portfoy2026', true],
    ['kisa1', false], // 8 karakterden kısa
    ['sadeceharf', false], // rakam yok
    ['12345678', false], // harf yok
    ['şifreÇok12', true], // Türkçe harf de harf sayılır
  ])('%s → %s', (sifre, gecerli) => {
    expect(passwordOk(sifre)).toBe(gecerli);
  });

  it('eksik kuralı gösterir', () => {
    const r = passwordRules('abc');
    expect(r.filter((x) => !x.ok).map((x) => x.label)).toEqual(['En az 8 karakter', 'En az bir rakam']);
  });
});

describe('e-posta ve telefon', () => {
  it('e-posta biçimi', () => {
    expect(emailOk(' isam@ornek.com ')).toBe(true);
    expect(emailOk('isam@ornek')).toBe(false);
    expect(emailOk('isam ornek@a.com')).toBe(false);
  });
  it('telefon: baştaki 0 ve boşluklar atılır, 5 ile başlayan 10 hane', () => {
    expect(digits('0532 123 45 67')).toBe('5321234567');
    expect(phoneOk('0532 123 45 67')).toBe(true);
    expect(phoneOk('0212 123 45 67')).toBe(false);
    expect(prettyPhone('5321234567')).toBe('532 123 45 67');
  });
  it('kod hedefi maskelenir (NFR-018)', () => {
    expect(maskTarget('email', 'isambais@gmail.com')).toBe('i***@gmail.com');
    expect(maskTarget('sms', '5321234567')).toBe('+90 5•• ••• 45 67');
  });
  it('geri sayım biçimi', () => {
    expect(mmss(300)).toBe('5:00');
    expect(mmss(65)).toBe('1:05');
  });
});
