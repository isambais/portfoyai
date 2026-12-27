import { t } from '@/i18n';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

// Favori varlıklar (FR-048): Ana Sayfa ve Piyasa aynı listeyi kullanır, telefonda saklanır.
// Anahtarlar varlık kodudur (ör. 'XAU_G', 'THYAO', 'USDTRY'); eski sürümün ad anahtarları çevrilir.
const ANAHTAR = 'pai_favoriler_v2';
const ESKI_ANAHTAR = 'pai_favoriler_v1';
const VARSAYILAN = ['XAU_G', 'THYAO', 'USDTRY'];
const ESKI: Record<string, string> = { [t('Gram altın')]: 'XAU_G', [t('Gümüş')]: 'XAG_G', USD: 'USDTRY', EUR: 'EURTRY' };

let liste: string[] = VARSAYILAN;
const dinleyiciler = new Set<() => void>();
const yay = () => dinleyiciler.forEach((d) => d());

// Uygulama açılınca kayıtlı listeyi bir kez oku
Promise.all([SecureStore.getItemAsync(ANAHTAR), SecureStore.getItemAsync(ESKI_ANAHTAR)]).then(
  ([v, eski]) => {
    const ham = v ?? eski;
    if (!ham) return;
    try {
      const l = JSON.parse(ham);
      if (Array.isArray(l)) {
        liste = [...new Set(l.filter((x) => typeof x === 'string').map((x: string) => ESKI[x] ?? x))];
        yay();
      }
    } catch {}
  },
  () => {},
);

function kaydet(yeni: string[]) {
  liste = yeni;
  yay();
  SecureStore.setItemAsync(ANAHTAR, JSON.stringify(yeni)).catch(() => {});
}

export const favoriler = {
  ekle: (k: string) => !liste.includes(k) && kaydet([...liste, k]),
  cikar: (k: string) => kaydet(liste.filter((x) => x !== k)),
  degistir: (k: string) => (liste.includes(k) ? favoriler.cikar(k) : favoriler.ekle(k)),
  // Toplu kayıt (takip paneli kapanınca): tek yazma, tek güncelleme
  ayarla: (yeni: string[]) => {
    const temiz = [...new Set(yeni)];
    if (temiz.length === liste.length && temiz.every((k, i) => k === liste[i])) return;
    kaydet(temiz);
  },
  hepsi: () => liste,
};

export function useFavoriler(): string[] {
  return useSyncExternalStore(
    (d) => {
      dinleyiciler.add(d);
      return () => dinleyiciler.delete(d);
    },
    () => liste,
  );
}
