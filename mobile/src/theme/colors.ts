import { t } from '@/i18n';
import * as SecureStore from 'expo-secure-store';
import { Appearance, DevSettings } from 'react-native';

// Figma'daki renk stillerinin birebir karşılığı.
// Bir rengi değiştirmek için sadece burayı değiştirmek yeterli,
// bütün ekranlar otomatik güncellenir.

// ── Tema seçimi (Profil → Tema): Aydınlık / Karanlık / Sistem ─────────────
// Seçim telefonda saklanır ve uygulama AÇILIRKEN okunur; bu yüzden değişince uygulama yeniden yüklenir.
export type TemaSecimi = 'Aydınlık' | 'Karanlık' | 'Sistem';
const TEMA_ANAHTAR = 'pai_tema_v1';

function temaOku(): TemaSecimi {
  try {
    const v = SecureStore.getItem(TEMA_ANAHTAR);
    if (v === 'Aydınlık' || v === 'Karanlık' || v === 'Sistem') return v;
  } catch {}
  return 'Karanlık';   // uygulamanın tasarımı siyah zemin üzerine: ilk kurulumda karanlık
}

export const temaSecimi: TemaSecimi = temaOku();
export const karanlik = temaSecimi === 'Karanlık' || (temaSecimi === 'Sistem' && Appearance.getColorScheme() === 'dark');

// Yeni seçimi kaydet ve uygulamayı yeniden yükle (bütün ekranlar yeni renklerle çizilir)
export function temaKaydet(secim: TemaSecimi): boolean {
  try {
    SecureStore.setItem(TEMA_ANAHTAR, secim);
  } catch {
    return false;
  }
  if (typeof DevSettings?.reload === 'function') {
    setTimeout(() => DevSettings.reload(), 150);
    return true;
  }
  return false; // yeniden yükleme yoksa: uygulama kapatılıp açılınca geçerli olur
}

const aydinlikRenkler = {
  primary: { default: '#1E293B', pressed: '#0F172A' },
  accent: { default: '#4F46E5', light: '#EEF2FF' },
  background: { screen: '#FFFFFF', card: '#F1F5F9' },
  text: { primary: '#1E293B', secondary: '#64748B', inverse: '#FFFFFF' },
  positive: { text: '#047857', background: '#D1FAE5' },
  negative: { text: '#B91C1C', icon: '#EF4444', background: '#FEE2E2' },
  warning: { text: '#B45309', background: '#FEF3C7' },
  // Yeni tasarım: renk geçişli zemin üstünde yarı saydam kartlar
  glass: 'rgba(255,255,255,0.75)',
  edge: 'rgba(30,41,59,0.06)',
  // Kart / buton zemini (eskiden elle '#FFFFFF' yazılıyordu)
  surface: '#FFFFFF',
  // İnce çizgiler, ilerleme çubuğu zemini
  line: '#E2E8F0',
  lineStrong: '#CBD5E1',
  // Ekran arkasındaki renk geçişi (üst → orta → alt)
  bg: ['#DDE7F0', '#EEF3F6', '#FFFFFF'],
  // Grafikler için kategori renkleri. Sıra sabit, durum renkleri (yeşil/kırmızı) bilerek yok.
  chart: ['#4F46E5', '#EB6834', '#1BAF7A', '#EDA100'],
};

const karanlikRenkler: typeof aydinlikRenkler = {
  // Karanlık tema: saf siyah zemin (OLED), kartlar nötr koyu gri, vurgu indigo
  primary: { default: '#2A2A2A', pressed: '#4F46E5' }, // ana butonlar indigo
  accent: { default: '#818CF8', light: '#1C1B33' },
  background: { screen: '#000000', card: '#161616' },
  text: { primary: '#F5F5F5', secondary: '#A1A1AA', inverse: '#FFFFFF' },
  positive: { text: '#34D399', background: '#06291F' },
  negative: { text: '#F87171', icon: '#EF4444', background: '#2E0F11' },
  warning: { text: '#FBBF24', background: '#2E2006' },
  glass: '#121212',
  edge: 'rgba(255,255,255,0.09)',
  surface: '#1A1A1A',
  line: '#262626',
  lineStrong: '#333333',
  bg: ['#000000', '#000000', '#000000'],
  chart: ['#818CF8', '#F28B5B', '#34D399', '#F5B83D'],
};

export const colors = karanlik ? karanlikRenkler : aydinlikRenkler;

// Hafif koyu/açık örtü: aydınlıkta lacivert, karanlıkta açık gri (çip zemini, çizgi, iz)
export const tint = (a: number) => (karanlik ? `rgba(226,232,240,${Math.min(1, a * 1.4).toFixed(3)})` : `rgba(30,41,59,${a})`);

// ── Canlı tema: her bölümün kendi rengi (renk geçişli butonlar, seçili sekme, simge zeminleri) ──
// a → a2: butonlardaki renk geçişi. light: simge zemini. Yazı rengi geçişin üstünde hep beyaz.
const aydinlikBolumler = {
  home: { a: '#4F46E5', a2: '#7C3AED', light: '#EEF2FF' }, // Ana Sayfa, Portföy, Giriş, Profil
  ai: { a: '#7C3AED', a2: '#C026D3', light: '#F5F3FF' }, // AI
  sim: { a: '#C2410C', a2: '#E11D48', light: '#FFF1E8' }, // Simülatör
  market: { a: '#047857', a2: '#0E7490', light: '#E7F8F1' }, // Piyasa
  danger: { a: '#B91C1C', a2: '#E11D48', light: '#FEE2E2' }, // Reddet, sil
};
const karanlikBolumler: typeof aydinlikBolumler = {
  home: { a: '#4F46E5', a2: '#7C3AED', light: '#1E1B4B' },
  ai: { a: '#7C3AED', a2: '#C026D3', light: '#2A1650' },
  sim: { a: '#C2410C', a2: '#E11D48', light: '#3A1608' },
  market: { a: '#047857', a2: '#0E7490', light: '#06302A' },
  danger: { a: '#B91C1C', a2: '#E11D48', light: '#3B1114' },
};
export const sections = karanlik ? karanlikBolumler : aydinlikBolumler;
export type SectionKey = keyof typeof sections;
