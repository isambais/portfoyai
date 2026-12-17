// Ekranlar arasında ORTAK portföy durumu: liste + seçili portföy.
// Ana sayfa, Portföy sekmesi ve Cüzdan aynı seçimi görür; birinde para eklenince hepsi güncellenir.
// (Basit bir "dış depo" + useSyncExternalStore: ek kütüphane gerekmez.)
import { useEffect, useSyncExternalStore } from 'react';

import { hataMetni } from '@/api/istemci';
import { type Portfoy, portfoyApi } from '@/api/portfoy';

type Durum = { liste: Portfoy[]; seciliId: string | null; yukleniyor: boolean; hata: string | null; yuklendi: boolean };

let durum: Durum = { liste: [], seciliId: null, yukleniyor: false, hata: null, yuklendi: false };
const dinleyiciler = new Set<() => void>();
const ayarla = (d: Partial<Durum>) => {
  durum = { ...durum, ...d };
  dinleyiciler.forEach((f) => f());
};

export async function portfoyleriYenile() {
  ayarla({ yukleniyor: true, hata: null });
  try {
    const liste = await portfoyApi.listele();
    const seciliId = liste.some((p) => p.id === durum.seciliId) ? durum.seciliId : (liste[0]?.id ?? null);
    ayarla({ liste, seciliId, yukleniyor: false, yuklendi: true });
  } catch (e) {
    ayarla({ yukleniyor: false, hata: hataMetni(e) });
  }
}

export const portfoySec = (id: string) => ayarla({ seciliId: id });

// Tek bir portföy değişince (para ekleme, yeniden adlandırma) listeyi yeniden çekmeden güncelle
export const portfoyGuncelle = (p: Portfoy) => ayarla({ liste: durum.liste.map((x) => (x.id === p.id ? { ...x, ...p } : x)) });

// Çıkışta başka kullanıcının portföyü ekranda kalmasın
export const portfoyleriSifirla = () => ayarla({ liste: [], seciliId: null, yuklendi: false, hata: null });

export function usePortfoyler() {
  const d = useSyncExternalStore(
    (f) => {
      dinleyiciler.add(f);
      return () => dinleyiciler.delete(f);
    },
    () => durum,
  );
  useEffect(() => {
    if (!durum.yuklendi && !durum.yukleniyor) portfoyleriYenile();
  }, []);
  return { ...d, secili: d.liste.find((p) => p.id === d.seciliId) ?? null, yenile: portfoyleriYenile, sec: portfoySec };
}
