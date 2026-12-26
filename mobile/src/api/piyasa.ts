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

export type Fiyat = {
  sembol: string;
  ad: string;
  tur: string;
  sektor: string | null;
  fiyat: number | null;
  gun: string | null;
  degisim_1g: number | null;
  degisim_1h: number | null;
  degisim_1a: number | null;
  degisim_1y: number | null;
  seri: number[];
};

// FR-049: iki yatırımın gerçek kapanışları, ikisi de 100'den başlar
export type KarsilastirmaSerisi = { kod: string; ad: string; seri: number[]; getiri: number };
export type Karsilastirma = { tarihler: string[]; a: KarsilastirmaSerisi; b: KarsilastirmaSerisi };

export const piyasaApi = {
  karsilastir: (a: string, b: string, gun: number) =>
    api<Karsilastirma>(`/api/v1/piyasa/karsilastir?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}&gun=${gun}`, { yetkili: true }),
  ozet: () => api<PiyasaOzeti>('/api/v1/piyasa/ozet', { yetkili: true }),
  fiyatlar: () => api<Fiyat[]>('/api/v1/piyasa/fiyatlar', { yetkili: true }),
};
