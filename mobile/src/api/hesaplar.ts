// Gerçek hesaplarım (backend/app/api/gercek_hesaplar.py): elle yazılan bakiyeler, yalnız takip
import { api } from '@/api/istemci';

export type HesapTuru = 'vadesiz' | 'vadeli' | 'doviz' | 'altin';
export type GercekHesap = { id: string; ad: string; tur: HesapTuru; bakiye: number; not_: string | null; guncellendi: string };
type Ham = Omit<GercekHesap, 'bakiye'> & { bakiye: number | string };
const cevir = (l: Ham[]): GercekHesap[] => l.map((h) => ({ ...h, bakiye: Number(h.bakiye) }));
const Y = '/api/v1/gercek-hesaplar';

export const hesapApi = {
  listele: async () => cevir(await api<Ham[]>(Y, { yetkili: true })),
  ekle: async (g: { ad: string; tur: HesapTuru; bakiye: number; not_?: string | null }) =>
    cevir(await api<Ham[]>(Y, { yetkili: true, yontem: 'POST', govde: g })),
  degistir: async (id: string, g: Partial<{ ad: string; tur: HesapTuru; bakiye: number; not_: string | null }>) =>
    cevir(await api<Ham[]>(`${Y}/${id}`, { yetkili: true, yontem: 'PATCH', govde: g })),
  sil: async (id: string) => cevir(await api<Ham[]>(`${Y}/${id}`, { yetkili: true, yontem: 'DELETE' })),
};
export const EN_FAZLA_HESAP = 20;
