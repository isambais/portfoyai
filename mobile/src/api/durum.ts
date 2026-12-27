// Portföyünün durumu (backend/app/api/durum.py): gerçek verilerden sade dilde kısa bulgular — UC-18
import { api } from '@/api/istemci';

export type Bulgu = {
  tur: 'iyi' | 'uyari' | 'bilgi';
  baslik: string;
  metin: string;
  // basınca ne olur (backend/app/api/durum.py): al / sat (Al/Sat), varlik (grafikli varlık sayfası), oneri (AI),
  // risk (risk testi), risk_katki (Riskini ne artırıyor?), nerede (Paramı nerede tutsam?), para (Cüzdan), islemler (İşlem geçmişi)
  eylem: 'al' | 'sat' | 'varlik' | 'oneri' | 'risk' | 'risk_katki' | 'nerede' | 'para' | 'islemler' | null;
  eylem_ad: string | null; // düğmede yazan kısa metin
  varlik: string | null;
};
export type Durum = { dikkat: number; bulgular: Bulgu[] };

export const durumApi = {
  getir: (pid: string) => api<Durum>(`/api/v1/portfoyler/${pid}/durum`, { yetkili: true }),
};

// Satış simülatörü: emir vermeden "şunu satarsam ne olur?"
export type SatisSonucu = {
  varlik: string;
  ad: string;
  miktar: number;
  son_fiyat: number;
  son_fiyat_gunu: string;
  brut: number;
  masraf: number;
  eline_gecen: number;
  kar_zarar: number | null;
  kar_zarar_yuzde: number | null;
  paylar: { varlik: string; once: number; sonra: number }[];
  not_: string;
};

export const satisApi = {
  simule: async (pid: string, varlik: string, oran: number) => {
    const h = await api<Record<string, unknown>>(`/api/v1/portfoyler/${pid}/satis-simulasyonu`, {
      yetkili: true,
      yontem: 'POST',
      govde: { varlik, oran },
    });
    const n = (k: string) => (h[k] == null ? null : Number(h[k]));
    return {
      ...(h as unknown as SatisSonucu),
      miktar: n('miktar')!,
      son_fiyat: n('son_fiyat')!,
      brut: n('brut')!,
      masraf: n('masraf')!,
      eline_gecen: n('eline_gecen')!,
      kar_zarar: n('kar_zarar'),
    };
  },
};

// Temettülerim: elindeki hisselerin son 12 aydaki temettüsü ve sana düşen tahmini pay
export type TemettuSatiri = {
  varlik: string;
  ad: string;
  miktar: number;
  son_12_ay: number;
  verim: number | null;
  sana_yillik: number;
  son_odeme: string | null;
  son_tutar: number | null;
  genelde: string | null;
  odemedi: boolean;
};
export type Temettu = { toplam_yillik: number; verim: number | null; hisseler: TemettuSatiri[]; veri_var: boolean; not_: string };

// Gelecekte ne olur?: bugünkü dağılımla geçmiş aylardan simülasyon
export type GelecekYil = { yil: number; kotu: number; orta: number; iyi: number; yatirilan: number };
export type Gelecek = { bugun: number; aylik: number; yillar: GelecekYil[]; kayip_olasiligi: number; ay_sayisi: number; donem: string; not_: string };

const sayiYap = <T,>(h: Record<string, unknown>, alanlar: string[]) =>
  ({ ...h, ...Object.fromEntries(alanlar.map((k) => [k, h[k] == null ? null : Number(h[k])])) }) as T;

export const temettuApi = {
  getir: async (pid: string) => {
    const h = await api<Record<string, unknown>>(`/api/v1/portfoyler/${pid}/temettu`, { yetkili: true });
    return {
      ...(h as unknown as Temettu),
      toplam_yillik: Number(h.toplam_yillik),
      hisseler: (h.hisseler as Record<string, unknown>[]).map((x) =>
        sayiYap<TemettuSatiri>(x, ['miktar', 'son_12_ay', 'sana_yillik', 'son_tutar']),
      ),
    };
  },
};

export const gelecekApi = {
  getir: (pid: string, yil: number, aylik: number) =>
    api<Gelecek>(`/api/v1/portfoyler/${pid}/gelecek?yil=${yil}&aylik=${aylik}`, { yetkili: true }),
};
