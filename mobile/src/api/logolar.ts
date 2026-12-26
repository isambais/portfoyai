// Şirket logoları: backend config/logolar/ klasöründeki dosyalar (THYAO.png …). Liste bir kez alınır, tüm ekranlar paylaşır.
import { useEffect, useState } from 'react';

import { API, api } from '@/api/istemci';

let liste: Set<string> | null = null;
let istek: Promise<Set<string>> | null = null;
const dinleyenler = new Set<(l: Set<string>) => void>();

function yukle(): Promise<Set<string>> {
  if (!istek) {
    istek = api<string[]>('/api/v1/varliklar/logolar').then(
      (r) => {
        liste = new Set(r.map((x) => x.toUpperCase()));
        dinleyenler.forEach((f) => f(liste!));
        return liste;
      },
      () => {
        istek = null; // sunucuya ulaşılamadı: sonraki ekranda yeniden denenir
        return new Set<string>();
      },
    );
  }
  return istek;
}

export const logoAdresi = (sembol: string) => `${API}/api/v1/varliklar/logolar/${encodeURIComponent(sembol.toUpperCase())}`;

export function useLogolar(): Set<string> {
  const [l, setL] = useState<Set<string>>(liste ?? new Set());
  useEffect(() => {
    dinleyenler.add(setL);
    if (!liste) yukle();
    return () => {
      dinleyenler.delete(setL);
    };
  }, []);
  return l;
}
