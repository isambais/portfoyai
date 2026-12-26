// Çok dil (Türkçe · English · العربية) — uygulamanın tek çeviri kapısı.
// Kaynak metin Türkçedir ve anahtar olarak kullanılır: t('Kişisel bilgiler') → seçili dildeki karşılığı.
// Sözlükte olmayan metin Türkçe kalır; böylece ekranlar parça parça çevrilebilir.
// Dil, uygulama açılırken bir kez okunur (tema gibi); değişince uygulama yeniden açılır.
// Arapça seçilince düzen sağdan sola döner (I18nManager.forceRTL — yeniden açılışta geçerli olur).
import * as SecureStore from 'expo-secure-store';
import { DevSettings, I18nManager } from 'react-native';

import { AR } from './ar';
import { EN } from './en';

export type Dil = 'tr' | 'en' | 'ar';
const ANAHTAR = 'uygulama_dili';

function oku(): Dil {
  try {
    const v = SecureStore.getItem(ANAHTAR);
    if (v === 'tr' || v === 'en' || v === 'ar') return v;
  } catch {
    // okunamazsa Türkçe
  }
  return 'tr';
}

export const dil: Dil = oku();
export const rtl = dil === 'ar';
// Sayı ve tarih biçimi: Arapçada rakamlar Latin kalır (fiyatlar için daha okunaklı)
export const YEREL = dil === 'en' ? 'en-GB' : dil === 'ar' ? 'ar-u-nu-latn' : 'tr-TR';
export const DIL_ADI: Record<Dil, string> = { tr: 'Türkçe', en: 'English', ar: 'العربية' };

// Telefonun yönü seçili dile uysun (uyuşmuyorsa bir sonraki açılışta düzelir)
try {
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  }
} catch {
  // web'de yok sayılır
}

const SOZLUK: Record<Exclude<Dil, 'tr'>, Record<string, string>> = { en: EN, ar: AR };

/** Türkçe kaynak metni seçili dile çevirir. {ad} yer tutucuları p ile doldurulur: t('{n} aktif', { n: 3 }) */
export function t(metin: string, p?: Record<string, string | number | null | undefined>): string {
  const h = dil === 'tr' ? metin : (SOZLUK[dil][metin] ?? metin);
  return p ? h.replace(/\{(\w+)\}/g, (_, a: string) => String(p[a] ?? '')) : h;
}

/** Yeni dili kaydeder, yönü ayarlar ve uygulamayı yeniden açar. Yeniden açamazsa false döner (kullanıcıya söylenir). */
export function dilKaydet(yeni: Dil): boolean {
  try {
    SecureStore.setItem(ANAHTAR, yeni);
    I18nManager.allowRTL(yeni === 'ar');
    I18nManager.forceRTL(yeni === 'ar');
  } catch {
    return false;
  }
  if (typeof DevSettings?.reload === 'function') {
    setTimeout(() => DevSettings.reload(), 150);
    return true;
  }
  return false;
}
