// Varlık sayfası (backend/app/api/varlik_detay.py): grafik serisi, getiri/risk, pozisyon, temettü, AI önerisi
import { api } from '@/api/istemci';

export type VarlikDonemi = '1H' | '1A' | '3A' | '1Y' | '5Y';
export type Mum = { g: string; a: number | null; y: number | null; d: number | null; k: number };
export type VarlikIslemi = { gun: string; yon: 'al' | 'sat'; miktar: number; fiyat: number };
export type VarlikDetayi = {
  sembol: string;
  ad: string;
  tur: string;
  sektor: string | null;
  son_fiyat: number | null;
  son_gun: string | null;
  degisim_1g: number | null;
  seri: Mum[];
  getiriler: { donem: string; varlik: number | null; xu100: number | null }[];
  risk: { oynaklik: number | null; en_buyuk_dusus: number | null; yuksek_52: number | null; dusuk_52: number | null };
  pozisyon: {
    miktar: number;
    ort_maliyet: number | null;
    deger: number | null;
    kar_zarar: number | null;
    kar_zarar_yuzde: number | null;
    pay: number | null;
    islemler: VarlikIslemi[];
  } | null;
  temettuler: { gun: string; tutar: number }[];
  temettu_verimi: number | null;
  oneri: { tarih: string; durum: string; simdi: number; oneri: number } | null;
  alarm_sayisi: number;
};

export const varlikApi = {
  detay: (sembol: string, donem: VarlikDonemi, portfoy?: string) =>
    api<VarlikDetayi>(
      `/api/v1/varliklar/${encodeURIComponent(sembol)}/detay?donem=${donem}${portfoy ? `&portfoy=${portfoy}` : ''}`,
      { yetkili: true },
    ),
};
