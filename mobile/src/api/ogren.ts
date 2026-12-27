// Öğren · günün kartı (backend/app/api/ogren.py): kartlar, sözlük ve kalıcı ilerleme
import { api } from '@/api/istemci';

export type OgrenKart = {
  id: string;
  baslik: string;
  dk: number;
  metin: string;
  ornek: string;
  uygulamada: { ad: string; yol: string; not_: string };
  tamamlandi: boolean;
};
export type Ogren = { gunun_karti: string; kartlar: OgrenKart[]; sozluk: { terim: string; anlam: string }[]; tamamlanan: number };

const Y = { yetkili: true } as const;
export const ogrenApi = {
  getir: () => api<Ogren>('/api/v1/ogren', Y),
  tamamla: (id: string) => api<void>(`/api/v1/ogren/${id}/tamamla`, { ...Y, yontem: 'POST' }),
  geriAl: (id: string) => api<void>(`/api/v1/ogren/${id}/tamamla`, { ...Y, yontem: 'DELETE' }),
};
