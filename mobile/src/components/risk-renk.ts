// Risk profilim ekranının renkleri — sistem tasarımı, dört renk birlikte:
//   mavi: sayfanın ana rengi (ışık, butonlar, test) · yeşil / sarı / kırmızı: Temkinli / Dengeli / Cesur (risk göstergesi gibi)
//   dağılımda dördü: Hisse mavi, Döviz yeşil, Altın sarı, Diğer kırmızı
import { karanlik } from '@/theme';

import { H_TABAN as HEDEF, useSayfaZemini } from './hedef-renk';

const ACIK = {
  ...HEDEF,
  zemin: '#EEF5F1',
  vurgu: '#2E9E6B',
  vurguAcik: '#DDF0E6',
  simgeZemin: '#E4F1EA',
  tus: '#E2EFE8',
  cizgi: '#E6F0EA',
  kenar: '#DCEBE2',
  iz: '#D5E6DC',
};
const KOYU = {
  ...HEDEF,
  zemin: '#000000',
  kart: '#0C0C0E',
  vurgu: '#60A5FA',
  vurguAcik: 'rgba(96,165,250,0.12)',
  simgeZemin: '#121215',
  tus: '#121215',
  cizgi: 'rgba(255,255,255,0.05)',
  kenar: 'rgba(96,165,250,0.14)',
  iz: 'rgba(255,255,255,0.08)',
};
export const G = karanlik ? KOYU : ACIK;
export const useRiskZemini = () => useSayfaZemini(G.zemin);

// Dört renk (koyu temada parlak, açık temada koyu tonlar)
export const DORT = karanlik
  ? { mavi: '#60A5FA', yesil: '#4ADE80', sari: '#FACC15', kirmizi: '#F87171' }
  : { mavi: '#2563EB', yesil: '#16A34A', sari: '#CA8A04', kirmizi: '#DC2626' };
