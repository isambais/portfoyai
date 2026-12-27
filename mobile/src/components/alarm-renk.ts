// Alarmlarım ekranlarının renkleri — sistem tasarımı, pembe: siyah zemin, ince pembe kenarlı koyu kartlar, parlayan pembe buton.
// Anahtarlar hedef-renk ile aynıdır ('turuncu' burada pembe vurgudur), ekranlar ikisini de aynı şekilde kullanır.
import { karanlik } from '@/theme';

import { H_TABAN as HEDEF, useSayfaZemini } from './hedef-renk';

const ACIK = {
  ...HEDEF,
  zemin: '#FCEEF3',
  turuncu: '#E0457B',
  turuncuAcik: '#FBDDE8',
  simgeZemin: '#FBE6EE',
  tus: '#F8E1EA',
  cizgi: '#F7E7ED',
  kenar: '#F5DEE7',
  iz: '#F2D9E3',
};
const KOYU = {
  ...HEDEF,
  zemin: '#000000',
  kart: '#0C0C0E',
  turuncu: '#F472B6',
  turuncuAcik: 'rgba(244,114,182,0.12)',
  siyah: '#F472B6', // ana buton: parlayan pembe
  siyahUstu: '#2A0A1C',
  simgeZemin: 'rgba(244,114,182,0.1)',
  tus: '#121215',
  cizgi: 'rgba(255,255,255,0.05)',
  kenar: 'rgba(244,114,182,0.16)',
  iz: 'rgba(255,255,255,0.08)',
};
export const H = karanlik ? KOYU : ACIK;
export const useAlarmZemini = () => useSayfaZemini(H.zemin);
