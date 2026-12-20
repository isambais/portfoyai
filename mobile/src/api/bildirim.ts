// Bildirim merkezi ve tercihler (backend/app/api/bildirimler.py) — FR-096, FR-097, FR-101, FR-113
import { api } from '@/api/istemci';

export type Bildirim = { id: string; tur: string; baslik: string; metin: string; link: string | null; zaman: string; okundu: boolean };
export type BildirimListesi = { okunmamis: number; bildirimler: Bildirim[] };
export type BildirimAyarlari = { oneri: boolean; sessiz_bas: string; sessiz_bit: string };

const B = '/api/v1/bildirimler';
const Y = { yetkili: true } as const;

export const bildirimApi = {
  listele: () => api<BildirimListesi>(B, Y),
  okundu: (id: string) => api<void>(`${B}/${id}/okundu`, { ...Y, yontem: 'POST' }),
  hepsiOkundu: () => api<void>(`${B}/okundu`, { ...Y, yontem: 'POST' }),
  ayarlar: () => api<BildirimAyarlari>(`${B}/ayarlar`, Y),
  ayarKaydet: (a: BildirimAyarlari) => api<BildirimAyarlari>(`${B}/ayarlar`, { ...Y, yontem: 'PUT', govde: a }),
};
