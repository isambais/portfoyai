// Düzenli yatırım, şartlı emirler ve temettü ayarı (backend/app/api/talimatlar.py) — v1.15
import { api } from '@/api/istemci';

const Y = { yetkili: true } as const;
const yol = (pid: string, s: string) => `/api/v1/portfoyler/${pid}/${s}`;
type Ham = Record<string, unknown>;
const sayilar = <T,>(h: Ham, alanlar: string[]) =>
  ({ ...h, ...Object.fromEntries(alanlar.map((k) => [k, h[k] == null ? null : Number(h[k])])) }) as T;

export type Siklik = 'haftalik' | 'aylik';
export type Duzenli = {
  id: string;
  varlik: string;
  ad: string;
  tutar: number;
  siklik: Siklik;
  gun: number;
  sonraki: string;
  aktif: boolean;
  son_calisma: string | null;
  son_sonuc: string | null;
};

export type SartliTur = 'limit_al' | 'limit_sat' | 'zarar_durdur' | 'kar_al';
export type Sartli = {
  id: string;
  varlik: string;
  ad: string;
  tur: SartliTur;
  esik: number;
  yuzde: number | null;
  tutar: number | null;
  miktar: number | null;
  durum: 'bekliyor' | 'tetiklendi' | 'iptal' | 'başarısız';
  son_fiyat: number | null;
  uzaklik: number | null;
  tetiklendi: string | null;
  not_: string | null;
  kuruldu: string;
};

export type TemettuMod = 'kapali' | 'nakit' | 'yeniden';
export type TemettuAyari = {
  mod: TemettuMod;
  baslangic: string | null;
  toplam: number;
  odemeler: { varlik: string; gun: string; adet: number; tutar: number; yeniden: boolean }[];
};

const duzenli = (h: Ham) => sayilar<Duzenli>(h, ['tutar']);
const sartli = (h: Ham) => sayilar<Sartli>(h, ['esik', 'yuzde', 'tutar', 'miktar', 'son_fiyat']);
const temettu = (h: Ham) =>
  ({
    ...(h as unknown as TemettuAyari),
    toplam: Number(h.toplam),
    odemeler: (h.odemeler as Ham[]).map((x) => sayilar<TemettuAyari['odemeler'][number]>(x, ['adet', 'tutar'])),
  }) as TemettuAyari;

export const talimatApi = {
  duzenliListe: async (pid: string) => (await api<Ham[]>(yol(pid, 'duzenli'), Y)).map(duzenli),
  duzenliKur: async (pid: string, b: { varlik: string; tutar: number; siklik: Siklik; gun: number }) =>
    duzenli(await api<Ham>(yol(pid, 'duzenli'), { ...Y, yontem: 'POST', govde: b })),
  duzenliAktif: async (pid: string, id: string, aktif: boolean) =>
    duzenli(await api<Ham>(yol(pid, `duzenli/${id}`), { ...Y, yontem: 'PATCH', govde: { aktif } })),
  duzenliSil: (pid: string, id: string) => api<void>(yol(pid, `duzenli/${id}`), { ...Y, yontem: 'DELETE' }),

  sartliListe: async (pid: string) => (await api<Ham[]>(yol(pid, 'sartli-emirler'), Y)).map(sartli),
  sartliKur: async (
    pid: string,
    b: { varlik: string; tur: SartliTur; fiyat?: number; yuzde?: number; tutar?: number; miktar?: number },
  ) => sartli(await api<Ham>(yol(pid, 'sartli-emirler'), { ...Y, yontem: 'POST', govde: b })),
  sartliIptal: (pid: string, id: string) => api<void>(yol(pid, `sartli-emirler/${id}`), { ...Y, yontem: 'DELETE' }),

  temettuAyari: async (pid: string) => temettu(await api<Ham>(yol(pid, 'temettu-ayari'), Y)),
  temettuKaydet: async (pid: string, mod: TemettuMod) =>
    temettu(await api<Ham>(yol(pid, 'temettu-ayari'), { ...Y, yontem: 'PUT', govde: { mod } })),
};
