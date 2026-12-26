// Piyasa kategori fotoğrafları: backend config/kategoriler/ klasöründeki dosyalar (bankalar.jpg …).
// Liste bir kez alınır, Piyasa sekmesi ve kategori sayfası paylaşır.
import { useEffect, useState } from 'react';

import { API, api } from '@/api/istemci';

let liste: Map<string, number> | null = null; // kod → sürüm (dosyanın değişme zamanı)
let istek: Promise<Map<string, number>> | null = null;
const dinleyenler = new Set<(l: Map<string, number>) => void>();

function yukle(): Promise<Map<string, number>> {
  if (!istek) {
    istek = api<{ kod: string; surum: number }[]>('/api/v1/varliklar/kategori-fotolari').then(
      (r) => {
        liste = new Map(r.map((x) => [x.kod.toLowerCase(), x.surum]));
        dinleyenler.forEach((f) => f(liste!));
        return liste;
      },
      () => {
        istek = null;
        return new Map<string, number>();
      },
    );
  }
  return istek;
}

// Klasöre sonradan eklenen fotoğraflar için: Piyasa sekmesine her girişte listeyi yeniden al
export function kategoriFotolariYenile() {
  istek = null;
  yukle();
}

export const kategoriFotoAdresi = (kod: string, surum?: number) =>
  `${API}/api/v1/varliklar/kategori-fotolari/${encodeURIComponent(kod)}?v=${surum ?? 0}`;

export function useKategoriFotolari(): Map<string, number> {
  const [l, setL] = useState<Map<string, number>>(liste ?? new Map());
  useEffect(() => {
    dinleyenler.add(setL);
    if (!liste) yukle();
    return () => {
      dinleyenler.delete(setL);
    };
  }, []);
  return l;
}
