// Alarmlarım (UC-38 · FR-098–100) — backend/app/api/alarmlar.py
import { YEREL } from '@/i18n';
import { api } from '@/api/istemci';

export type AlarmYonu = 'ustune' | 'altina';
export type FiyatAlarmi = {
  id: string;
  sembol: string;
  ad: string;
  yon: AlarmYonu;
  esik: number;
  fiyat: number | null; // şu anki fiyat
  aktif: boolean;
  sonCalma: string | null;
};
export type AlarmVarligi = {
  sembol: string;
  ad: string;
  tur: string;
  fiyat: number;
  degisim: number | null;
};
export type Donem = '1a' | '3a' | '1y' | '5y' | 'tum';
export type FiyatGrafigi = {
  sembol: string;
  ad: string;
  fiyat: number;
  tarih: string;
  noktalar: { t: string; f: number }[];
};

type AlarmYaniti = {
  id: string;
  sembol: string;
  ad: string;
  yon: AlarmYonu;
  esik: string;
  fiyat: string | null;
  aktif: boolean;
  son_calma: string | null;
};
const alarm = (a: AlarmYaniti): FiyatAlarmi => ({
  id: a.id,
  sembol: a.sembol,
  ad: a.ad,
  yon: a.yon,
  esik: Number(a.esik),
  fiyat: a.fiyat == null ? null : Number(a.fiyat),
  aktif: a.aktif,
  sonCalma: a.son_calma,
});
const liste = (r: AlarmYaniti[]) => r.map(alarm);
const A = '/api/v1/alarmlar';

export const alarmApi = {
  listele: () => api<AlarmYaniti[]>(A, { yetkili: true }).then(liste),
  varliklar: () =>
    api<
      {
        sembol: string;
        ad: string;
        tur: string;
        fiyat: string;
        degisim: string | null;
      }[]
    >(`${A}/varliklar`, { yetkili: true }).then((r) =>
      r.map((v) => ({
        ...v,
        fiyat: Number(v.fiyat),
        degisim: v.degisim == null ? null : Number(v.degisim),
      })),
    ),
  grafik: (sembol: string, donem: Donem) =>
    api<{
      sembol: string;
      ad: string;
      fiyat: string;
      tarih: string;
      noktalar: { t: string; f: string }[];
    }>(`${A}/grafik/${encodeURIComponent(sembol)}?donem=${donem}`, {
      yetkili: true,
    }).then((g) => ({
      ...g,
      fiyat: Number(g.fiyat),
      noktalar: g.noktalar.map((n) => ({ t: n.t, f: Number(n.f) })),
    })),
  kur: (sembol: string, esik: number) =>
    api<AlarmYaniti[]>(A, {
      yontem: 'POST',
      yetkili: true,
      govde: { sembol, esik },
    }).then(liste),
  degistir: (id: string, d: { aktif?: boolean; esik?: number }) =>
    api<AlarmYaniti[]>(`${A}/${id}`, {
      yontem: 'PATCH',
      yetkili: true,
      govde: d,
    }).then(liste),
  sil: (id: string) => api<AlarmYaniti[]>(`${A}/${id}`, { yontem: 'DELETE', yetkili: true }).then(liste),
};

// "Gram altın ₺3.300 üstüne çıkarsa"
export const fiyatYaz = (n: number) =>
  '₺' +
  n.toLocaleString(YEREL, {
    maximumFractionDigits: n >= 1000 ? 0 : 2,
    minimumFractionDigits: n >= 1000 ? 0 : 2,
  });
export const alarmCumlesi = (a: { yon: AlarmYonu; esik: number }) => `${fiyatYaz(a.esik)} ${a.yon === 'ustune' ? 'üstüne çıkarsa' : 'altına inerse'}`;
export const EN_FAZLA_ALARM = 10;
