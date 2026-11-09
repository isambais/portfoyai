// Sayıyı Türk lirası formatında yaz: 125430.5 → "₺125.430,50"
export const formatTL = (value: number) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(value);

// Küsuratsız TL: 5000 → "₺5.000" (buton/çip gibi dar yerler için)
export const formatTL0 = (value: number) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value);

// Yüzdeyi Türkçe yaz: 1.24 → "%1,24"
export const formatPct = (value: number) =>
  '%' + value.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

// "₺125.430,50" → { main: "₺125.430", cents: "50" } (küsuratı küçük yazmak için)
export const splitMoney = (value: number, currency = 'TRY') => {
  const s = new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(value);
  const i = s.lastIndexOf(',');
  if (i < 0) return { main: s, cents: '' }; // küsuratı olmayan para birimi (ör. yen)
  return { main: s.slice(0, i), cents: s.slice(i + 1) };
};
