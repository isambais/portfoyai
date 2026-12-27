// Hedeflerim ekranlarının ortak renkleri (referans: açık gri zemin, beyaz kartlar, turuncu vurgu, siyah ana buton).
// Karanlık temada aynı düzen: nötr siyah zemin, koyu gri kartlar, turuncu vurgu, beyaz ana buton.
import * as SystemUI from 'expo-system-ui';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { colors, karanlik } from '@/theme';

const ACIK = {
  zemin: '#F2F2F0',
  kart: '#FFFFFF',
  turuncu: '#F28C28',
  turuncuAcik: '#FDF0E3',
  siyah: '#111111',
  siyahUstu: '#FFFFFF',
  simgeZemin: '#F1EFEC',
  tus: '#EEEDEB',
  yazi: '#141414',
  ikinci: '#8A8A8A',
  cizgi: '#EFEFED',
  kenar: '#ECEBE8',
  iz: '#ECEBE8', // boş çubuk
  yesil: '#2E9E5B',
  kirmizi: '#D64545',
  durum: 'dark' as 'dark' | 'light',
};
const KOYU: typeof ACIK = {
  zemin: '#000000',
  kart: '#161616',
  turuncu: '#F59A3E',
  turuncuAcik: '#2B1E12',
  siyah: '#F5F5F4',
  siyahUstu: '#111111',
  simgeZemin: '#2A2A2A',
  tus: '#262626',
  yazi: '#F5F5F4',
  ikinci: '#9A9A9A',
  cizgi: '#262626',
  kenar: '#242424',
  iz: '#2E2E2E',
  yesil: '#4CC47F',
  kirmizi: '#F06464',
  durum: 'light',
};
// Alarmlarım ve Risk profilim bu tabanın üstüne kendi renklerini koyar (Hedeflerim'in yeni renkleri onlara geçmesin)
export const H_TABAN = karanlik ? KOYU : ACIK;

// Hedeflerim — sistem tasarımı: siyah zemin, ince kenarlı koyu kartlar, turuncu + sarı (çubuklar turuncudan sarıya geçer)
const KOYU_HEDEF: typeof ACIK = {
  ...KOYU,
  kart: '#0C0C0E',
  turuncu: '#FB923C',
  turuncuAcik: 'rgba(251,146,60,0.12)',
  siyah: '#FB923C', // ana buton: parlayan turuncu
  siyahUstu: '#2A1204',
  simgeZemin: 'rgba(250,204,21,0.12)',
  tus: '#121215',
  cizgi: 'rgba(255,255,255,0.05)',
  kenar: 'rgba(251,146,60,0.16)',
  iz: 'rgba(255,255,255,0.08)',
};
export const H = karanlik ? KOYU_HEDEF : ACIK;
export const SARI = karanlik ? '#FACC15' : '#CA8A04';

// Telefonun en alt şeridi (gezinme çubuğu) da sayfanın rengini alsın; sayfadan çıkınca genel renge döner.
export function useSayfaZemini(zemin: string) {
  useFocusEffect(
    useCallback(() => {
      SystemUI.setBackgroundColorAsync(zemin).catch(() => {});
      return () => {
        SystemUI.setBackgroundColorAsync(colors.background.screen).catch(() => {});
      };
    }, [zemin]),
  );
}
export const useHedefZemini = () => useSayfaZemini(H.zemin);
