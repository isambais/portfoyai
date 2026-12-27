// Aylık raporlar ve dışa aktarma (backend/app/api/raporlar.py) — FR-051, FR-052
import { api } from '@/api/istemci';

export type OneCikan = { varlik: string; ad: string; getiri: number };
export type AylikRapor = {
  ay: string; // '2026-12'
  bas: string;
  bit: string;
  suruyor: boolean; // ay henüz bitmedi
  getiri: number | null; // 0.042 = %4,2 · eklenen para getiri sayılmaz
  degisim_tl: number; // piyasadan gelen değişim (eklenen para hariç)
  eklenen_tl: number;
  bas_deger: number;
  son_deger: number;
  xu100_getiri: number | null;
  enflasyon_getiri: number | null;
  uygulanan: number;
  duzenlenen: number;
  reddedilen: number;
  kendi_islem: number;
  en_iyi: OneCikan | null;
  en_kotu: OneCikan | null;
};
export type DisaAktarDonem = 'bu_ay' | 'son_3_ay' | 'tumu';
export type Dosya = { ad: string; icerik: string; satir: number };

const PF = '/api/v1/portfoyler';
const Y = { yetkili: true } as const;

export const raporApi = {
  listele: (pid: string) => api<AylikRapor[]>(`${PF}/${pid}/raporlar`, Y),
  islemlerCsv: (pid: string, donem: DisaAktarDonem) => api<Dosya>(`${PF}/${pid}/disa-aktar/islemler?donem=${donem}`, Y),
};
