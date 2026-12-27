// Sistem/veri durumu ve canlı model izleme (backend/app/api/sistem.py) — İP8 · UC-36
import { api } from '@/api/istemci';

export type Kaynak = { ad: string; kaynak: string; guncelleme: string | null; durum: string; tamlik: number | null; not_: string | null };
export type SistemDurumu = {
  kaynaklar: Kaynak[];
  zamanlayici: { son: { baslangic: string; sonuc: string; sure_sn: number } | null; son_7_basarili: number; son_7: number };
  api: { istek: number; hata_orani: number | null; p50_ms: number | null; p95_ms: number | null };
  model: { surum: string; ad: string | null; egitim: string; veri_sonu: string } | null;
};
type Olcu = { getiri: number; sharpe: number | null; max_dusus: number };
export type ModelIzleme =
  | { durum: 'hesaplanmadi' | 'veri_yok'; aciklama?: string }
  | {
      durum: 'ok';
      baslangic: string;
      son_gun: string;
      gun: number;
      varlik_sayisi: number;
      aciklama: string;
      modeller: Record<string, { TL: Olcu; USD?: Olcu; seri: number[] }>;
      gunler: string[];
    };

const Y = { yetkili: true } as const;
export const sistemApi = {
  durum: () => api<SistemDurumu>('/api/v1/sistem/durum', Y),
  modelIzleme: () => api<ModelIzleme>('/api/v1/sistem/model-izleme', Y),
};
