import { YEREL } from '@/i18n';
// Sayıyı Türk lirası formatında yaz: 125430.5 → "₺125.430,50"
export const formatTL = (value: number) =>
  new Intl.NumberFormat(YEREL, { style: 'currency', currencyDisplay: 'narrowSymbol', currency: 'TRY' }).format(value);

// Küsuratsız TL: 5000 → "₺5.000" (buton/çip gibi dar yerler için)
export const formatTL0 = (value: number) =>
  new Intl.NumberFormat(YEREL, { style: 'currency', currencyDisplay: 'narrowSymbol', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value);

// Yüzdeyi Türkçe yaz: 1.24 → "%1,24"
export const formatPct = (value: number) =>
  '%' + value.toLocaleString(YEREL, { maximumFractionDigits: 2 });

// "₺125.430,50" → { main: "₺125.430", cents: "50" } (küsuratı küçük yazmak için)
export const splitMoney = (value: number, currency = 'TRY') => {
  const s = new Intl.NumberFormat(YEREL, { style: 'currency', currencyDisplay: 'narrowSymbol', currency }).format(value);
  const i = s.lastIndexOf(',');
  if (i < 0) return { main: s, cents: '' }; // küsuratı olmayan para birimi (ör. yen)
  return { main: s.slice(0, i), cents: s.slice(i + 1) };
};

// Kuruşu varsa kuruşlu, yoksa küsuratsız TL: 5000 → "₺5.000", 5000.5 → "₺5.000,50"
export const formatTLK = (value: number) => (Number.isInteger(Math.round(value * 100) / 100) ? formatTL0(value) : formatTL(value));

// ── Kuruşlu tutar girişi (TR: binlik ".", kuruş ",") ──────────────────────
// Kutudaki ham metin "1234,5" gibi tutulur; ekranda "1.234,5" görünür.
// Yazılan metin: noktalar binlik ayıracıdır (silinir); en sondaki tek nokta kuruş virgülü sayılır
// (bazı klavyelerde ondalık tuşu "." yazar). En fazla 2 kuruş hanesi, tam kısımda en fazla `tamHane` rakam.
export function tutarTemizle(t: string, tamHane = 8): string {
  let s = t.replace(/\s|₺/g, '');
  if (s.endsWith('.') && !s.includes(',')) s = s.slice(0, -1) + ',';
  s = s.replace(/\./g, '').replace(/[^\d,]/g, '');
  const i = s.indexOf(',');
  let tam = (i < 0 ? s : s.slice(0, i)).replace(/^0+(?=\d)/, '').slice(0, tamHane);
  if (i >= 0 && tam === '') tam = '0';
  if (i < 0) return tam === '0' ? '' : tam;
  const kurus = s.slice(i + 1).replace(/,/g, '').slice(0, 2);
  return `${tam},${kurus}`;
}
export function tutarGoster(ham: string): string {
  if (!ham) return '';
  const [tam, kurus] = ham.split(',');
  const t = tam ? new Intl.NumberFormat(YEREL).format(Number(tam)) : '0';
  return kurus === undefined ? t : `${t},${kurus}`;
}
export const tutarSayi = (ham: string) => Number(ham.replace(',', '.')) || 0;
export const tutarHam = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
