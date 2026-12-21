// Piyasa özeti (backend/app/api/piyasa.py): kurlar, makro, kriz uyarısı, veri güncelliği — FR-041, FR-091, FR-102, FR-104
import { api } from '@/api/istemci';

export type Kur = { kod: string; etiket: string; ad: string; deger: number; gun: string | null };
export type Gosterge = { ad: string; deger: number | null; birim: string; not_: string; yon: 'up' | 'down' | 'flat' };
export type PiyasaOzeti = {
  kurlar: Kur[];
  reel_baz: string;
  makro: Gosterge[];
  kriz: string | null;
  son_fiyat_gunu: string | null;
  son_guncelleme: string | null;
  veri_eski: boolean;
};

export const piyasaApi = { ozet: () => api<PiyasaOzeti>('/api/v1/piyasa/ozet', { yetkili: true }) };
