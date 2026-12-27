// Portföyler arası para aktarma, hediye ve piyasa takvimi (backend/app/api/ek_islemler.py) — v1.16
import { api } from '@/api/istemci';

const Y = { yetkili: true } as const;
type Ham = Record<string, unknown>;

export type Hediye = {
  id: string;
  yon: 'giden' | 'gelen';
  kisi: string;
  varlik: string;
  ad: string;
  miktar: number;
  fiyat: number;
  deger: number;
  not_: string | null;
  zaman: string;
};
export type Olay = {
  gun: string;
  tur: 'faiz' | 'enflasyon' | 'temettu' | 'talimat' | 'otomatik_para' | 'emir';
  baslik: string;
  alt: string;
  tahmini: boolean;
};

const hediye = (h: Ham) => ({ ...(h as unknown as Hediye), miktar: Number(h.miktar), fiyat: Number(h.fiyat), deger: Number(h.deger) });

export const ekApi = {
  aktar: async (pid: string, hedef: string, tutar: number) => {
    const h = await api<Ham>(`/api/v1/portfoyler/${pid}/aktar`, { ...Y, yontem: 'POST', govde: { hedef, tutar } });
    return { kaynak_nakit: Number(h.kaynak_nakit), hedef_nakit: Number(h.hedef_nakit) };
  },
  hediyeler: async () => (await api<Ham[]>('/api/v1/hediyeler', Y)).map(hediye),
  hediyeGonder: async (pid: string, b: { eposta: string; varlik: string; miktar: number; not?: string }) =>
    hediye(await api<Ham>(`/api/v1/portfoyler/${pid}/hediye`, { ...Y, yontem: 'POST', govde: b })),
  takvim: (pid: string, gun = 90) => api<Olay[]>(`/api/v1/portfoyler/${pid}/takvim?gun=${gun}`, Y),
};
