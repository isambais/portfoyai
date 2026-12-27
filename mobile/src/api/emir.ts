// Serbest al / sat, pozisyonlar ve işlem geçmişi (backend/app/api/emirler.py) — FR-035, FR-036, FR-129
// Not: backend Decimal alanlarını metin gönderir ("5000.00") → burada sayıya çevrilir.
import { YEREL } from '@/i18n';
import { api } from '@/api/istemci';

export type Yon = 'al' | 'sat';
export type EmirDurumu = 'bekliyor' | 'gerçekleşti' | 'iptal' | 'reddedildi';

export type Emir = {
  id: string;
  varlik: string;
  yon: Yon;
  tutar: number | null; // alış: harcanacak TL (maliyet dahil)
  miktar: number | null; // satış: satılacak miktar
  durum: EmirDurumu;
  verildi: string;
  gerceklesme_gunu: string | null;
  red_nedeni: string | null;
  tahmin: null | {
    son_fiyat: number;
    son_fiyat_gunu: string;
    tahmini_miktar: number | null;
    tahmini_tutar: number | null;
    tahmini_maliyet: number;
    gerceklesme: string;
    tahmini_gun: string;
  };
};

export type Pozisyon = {
  varlik: string;
  ad: string;
  tur: string;
  miktar: number;
  ort_maliyet: number | null;
  son_fiyat: number | null;
  son_fiyat_gunu: string | null;
  deger: number | null;
  kar_zarar: number | null;
  kar_zarar_yuzde: number | null;
  agirlik: number | null;
};
export type Pozisyonlar = { nakit: number; kullanilabilir_nakit: number; toplam_deger: number; pozisyonlar: Pozisyon[] };

export type IslemKaydi = {
  id: string;
  tur: 'manuel' | 'öneri' | 'düzenlendi';
  gun: string;
  onay: string;
  deger_oncesi: number;
  maliyet: number;
  eski_agirliklar: Record<string, number>;
  yeni_agirliklar: Record<string, number>;
  islemler: { varlik: string; yon: Yon; miktar: number; fiyat: number; komisyon: number; kayma: number }[];
};

type Ham = Record<string, unknown>;
const sayi = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const sayilar = <T,>(h: Ham, alanlar: string[]) => {
  const o: Ham = { ...h };
  for (const a of alanlar) o[a] = sayi(h[a]);
  return o as T;
};

const emir = (h: Ham): Emir => ({
  ...sayilar<Emir>(h, ['tutar', 'miktar']),
  tahmin: h.tahmin
    ? sayilar<NonNullable<Emir['tahmin']>>(h.tahmin as Ham, ['son_fiyat', 'tahmini_miktar', 'tahmini_tutar', 'tahmini_maliyet'])
    : null,
});

const PF = '/api/v1/portfoyler';
const Y = { yetkili: true } as const;

export type Donem = '1H' | '1A' | '3A' | '1Y' | 'tumu';
export type Performans = {
  donem: Donem;
  gunler: string[];
  portfoy: number[]; // zaman ağırlıklı getiri endeksi (ilk gün 100): para eklemek getiri sayılmaz
  xu100: (number | null)[];
  enflasyon: (number | null)[]; // TÜFE, ilk gün 100 (o gün bilinen değer)
  getiri: number | null; // 0.012 = %1,2 (nominal TL)
  xu100_getiri: number | null;
  enflasyon_getiri: number | null;
  reel_getiri: number | null; // enflasyondan arındırılmış (FR-041)
  sharpe: number | null; // risksiz getiri: TCMB fonlama (FR-043)
  sortino: number | null;
  oynaklik: number | null; // yıllık; en az 20 günlük getiri gerekir
  en_buyuk_dusus: number | null; // −0.08
  riskteki_deger_95: number | null; // TL
  gun_sayisi: number;
  en_az_gun: number;
  son_deger: number | null;
  yatirilan: number;
  kazanc: number | null;
  yogunlasma: { en_buyuk_varlik: string | null; en_buyuk_pay: number; en_buyuk_sektor: string | null; sektor_payi: number; uyari: boolean };
};

// Maliyet backend ile aynı (NFR-029): komisyon %0,2 + kayma %0,05
export const MALIYET_ORANI = 0.0025;
export const EN_AZ_TUTAR = 10;

export const emirApi = {
  ver: async (pid: string, b: { varlik: string; yon: Yon; tutar?: number; miktar?: number }) =>
    emir(await api<Ham>(`${PF}/${pid}/emirler`, { ...Y, yontem: 'POST', govde: b })),
  listele: async (pid: string, durum: 'bekliyor' | 'tumu' = 'tumu') =>
    (await api<Ham[]>(`${PF}/${pid}/emirler?durum=${durum}`, Y)).map(emir),
  iptal: (pid: string, id: string) => api<void>(`${PF}/${pid}/emirler/${id}`, { ...Y, yontem: 'DELETE' }),
  pozisyonlar: async (pid: string): Promise<Pozisyonlar> => {
    const h = await api<Ham>(`${PF}/${pid}/pozisyonlar`, Y);
    return {
      nakit: Number(h.nakit),
      kullanilabilir_nakit: Number(h.kullanilabilir_nakit),
      toplam_deger: Number(h.toplam_deger),
      pozisyonlar: (h.pozisyonlar as Ham[]).map((p) =>
        sayilar<Pozisyon>(p, ['miktar', 'ort_maliyet', 'son_fiyat', 'deger', 'kar_zarar', 'kar_zarar_yuzde', 'agirlik']),
      ),
    };
  },
  performans: (pid: string, donem: Donem) => api<Performans>(`${PF}/${pid}/performans?donem=${donem}`, Y),
  islemler: async (pid: string) =>
    (await api<Ham[]>(`${PF}/${pid}/islemler`, Y)).map((h) => ({
      ...sayilar<IslemKaydi>(h, ['deger_oncesi', 'maliyet']),
      islemler: (h.islemler as Ham[]).map((i) => sayilar<IslemKaydi['islemler'][number]>(i, ['miktar', 'fiyat', 'komisyon', 'kayma'])),
    })),
};

// Miktarı sade yaz: 4.987526 → "4,9875"; 1200 → "1.200"
export const formatMiktar = (m: number) => m.toLocaleString(YEREL, { maximumFractionDigits: m >= 100 ? 2 : 4 });
