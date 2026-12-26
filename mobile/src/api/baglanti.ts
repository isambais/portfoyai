// Uygulama genelinde "sunucuya ulaşabiliyor muyuz?" durumu.
//  · istemci her başarısız bağlantıda `kopukBildir`, her yanıtta `tamamBildir` çağırır
//  · kopukken bağlantı paneli açılır; `kontrolEt` /health'e sorar, gelirse panel kapanır
//  · bağlantı geri gelince odaktaki ekranlar verilerini yeniden yükler (hooks/odak.ts)
import { useSyncExternalStore } from 'react';

export type BaglantiTuru = 'internet' | 'sunucu';   // internet: hiç yanıt yok · sunucu: yanıt var ama veri yok (503)
type Durum = { kopuk: boolean; tur: BaglantiTuru; deniyor: boolean };

let durum: Durum = { kopuk: false, tur: 'internet', deniyor: false };
const dinleyiciler = new Set<() => void>();
const geriGelinceler = new Set<() => void>();

function ayarla(yeni: Partial<Durum>) {
  durum = { ...durum, ...yeni };
  dinleyiciler.forEach((f) => f());
}

export const baglanti = {
  durum: () => durum,
  kopukBildir(tur: BaglantiTuru) {
    if (!durum.kopuk || durum.tur !== tur) ayarla({ kopuk: true, tur });
  },
  tamamBildir() {
    if (!durum.kopuk) return;
    ayarla({ kopuk: false, deniyor: false });
    geriGelinceler.forEach((f) => f());
  },
  // Sunucu ve veritabanı ayakta mı? (kendi kısa fetch'i: istemciye bağımlılık döngüsü olmasın)
  async kontrolEt(api: string): Promise<boolean> {
    ayarla({ deniyor: true });
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), 5000);
    try {
      const c = await fetch(api + '/health', { signal: iptal.signal });
      if (c.ok) {
        baglanti.tamamBildir();
        return true;
      }
      ayarla({ kopuk: true, tur: 'sunucu', deniyor: false });
    } catch {
      ayarla({ kopuk: true, tur: 'internet', deniyor: false });
    } finally {
      clearTimeout(zaman);
    }
    return false;
  },
  geriGelince(f: () => void) {
    geriGelinceler.add(f);
    return () => {
      geriGelinceler.delete(f);
    };
  },
};

export function useBaglanti(): Durum {
  return useSyncExternalStore(
    (f) => {
      dinleyiciler.add(f);
      return () => {
        dinleyiciler.delete(f);
      };
    },
    () => durum,
  );
}
