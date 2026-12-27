// Portföy karnesi (backend/app/api/portfoy_karne.py): aylık getiri, masraflar, en iyi/kötü günler, kime göre iyiyim
import { api } from '@/api/istemci';

const Y = { yetkili: true } as const;
const yol = (pid: string, s: string) => `/api/v1/portfoyler/${pid}/${s}`;

export type Ay = { ay: string; getiri: number; eksik: boolean };
export type Takvim = { aylar: Ay[]; yillar: { yil: number; getiri: number }[]; en_iyi: Ay | null; en_kotu: Ay | null; artida_ay: number };

export type Masraflar = {
  toplam: number;
  komisyon: number;
  kayma: number;
  vergi: number;
  islem_sayisi: number;
  kendi: number;
  oneri: number;
  hacim: number;
  kazanc: number | null;
  aylar: { ay: string; masraf: number; islem: number }[];
  son_islemler: { gun: string; varlik: string; yon: 'al' | 'sat'; tutar: number; masraf: number; kaynak: 'kendi' | 'öneri' }[];
};

export type Gun = { gun: string; getiri: number; tl: number; etkileyen: string | null; etkileyen_getiri: number | null };
export type Gunler = { en_iyi: Gun[]; en_kotu: Gun[]; gun_sayisi: number };

export type Kiyas = { kod: string; ad: string; deger: number | null; fark: number | null };
// Riskini ne artırıyor? (varlık başına risk katkısı + riski dağıtabilecek varlıklar)
export type RiskPayi = { varlik: string; ad: string; agirlik: number; risk_payi: number; oynaklik: number };
export type Dagitici = { varlik: string; ad: string; tur: string; korelasyon: number; oynaklik: number };
export type RiskKatkisi = { gun_sayisi: number; oynaklik: number | null; varliklar: RiskPayi[]; dagiticilar: Dagitici[] };
export type KiyasYaniti = { yatirilan: number; sen: number; kiyaslar: Kiyas[]; sira: number; baslangic: string | null };

const n = (v: unknown) => (v == null ? null : Number(v));

export const karneApi = {
  takvim: (pid: string) => api<Takvim>(yol(pid, 'aylik-getiri'), Y),
  masraflar: async (pid: string) => {
    const h = await api<Record<string, unknown>>(yol(pid, 'masraflar'), Y);
    const s = (k: string) => Number(h[k]);
    return {
      ...(h as unknown as Masraflar),
      toplam: s('toplam'),
      komisyon: s('komisyon'),
      kayma: s('kayma'),
      vergi: s('vergi'),
      kendi: s('kendi'),
      oneri: s('oneri'),
      hacim: s('hacim'),
      kazanc: n(h.kazanc),
      aylar: (h.aylar as Record<string, unknown>[]).map((x) => ({ ...(x as Masraflar['aylar'][number]), masraf: Number(x.masraf) })),
      son_islemler: (h.son_islemler as Record<string, unknown>[]).map((x) => ({
        ...(x as Masraflar['son_islemler'][number]),
        tutar: Number(x.tutar),
        masraf: Number(x.masraf),
      })),
    } as Masraflar;
  },
  gunler: (pid: string) => api<Gunler>(yol(pid, 'en-iyi-gunler'), Y),
  kiyas: (pid: string) => api<KiyasYaniti>(yol(pid, 'kiyas'), Y),
  riskKatki: (pid: string) => api<RiskKatkisi>(yol(pid, 'risk-katki'), Y),
};
