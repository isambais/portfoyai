// Model önerisi (backend/app/api/oneriler.py) — FR-028, FR-033 – FR-036, FR-053 – FR-057, FR-130 · NFR-032
// Öneri kendiliğinden uygulanmaz: kullanıcı onaylarsa ertesi işlem günü kapanışında gerçekleşir.
import { t, YEREL } from '@/i18n';
import { api } from '@/api/istemci';

export type ModelKodu = 'maks_sharpe' | 'sac_tkan';
export type ModelBilgisi = {
  kod: ModelKodu;
  ad: string;
  yayinda: boolean; // Serviste etkin sürüm
  hazir: boolean; // uygulamada öneri üretebiliyor mu
  dogrulama_usd_sharpe: number | null;
  not: string | null;
};
export type OneriDurumu = 'bekliyor' | 'onaylandı' | 'düzenlendi' | 'reddedildi' | 'süresi doldu';
export type OneriAgirligi = { varlik: string; ad: string; onceki: number; oneri: number }; // yüzde
export type Oneri = {
  id: string;
  tarih: string;
  durum: OneriDurumu;
  model: ModelBilgisi;
  aciklama: string;
  aciklama_kaynak?: 'ai' | 'sablon'; // açıklamayı dil modeli mi yazdı
  ozet?: string | null; // dil modelinin tek cümlelik özeti
  tahmini_maliyet: number;
  agirliklar: OneriAgirligi[];
  nakit_onceki: number;
  nakit_oneri: number;
  karar: string | null;
  gerceklesme_gunu: string | null;
  ayrinti: OneriAyrinti | null;
  varsayilan_profil?: boolean;
  kucuk_degisiklik?: boolean;
  guncel_degil?: boolean;
  onceki_oneri_tarihi?: string | null;
  degisimler?: { varlik: string; onceki: number; guncel: number }[];
  profil?: RiskKodu | null; // önerinin hazırlandığı risk profili
  karisimlar?: Karisim[]; // temkinli / dengeli / cesur halleri
  duzenlenen?: Record<string, number> | null; // düzenleyerek uyguladıysa paylar
  portfoy_degeri?: number | null;
  geri_alinabilir?: boolean; // karar verildi ama işlem yapılmadı → geri alınıp düzeltilebilir
};
export type RiskKodu = 'temkinli' | 'dengeli' | 'cesur';
export type Karisim = { profil: RiskKodu; agirliklar: Record<string, number>; getiri: number | null; oynaklik: number | null };
// Açıklama verisi (FR-043, FR-057): yıllık beklenen getiri ve oynaklık geçmiş 1 yıldan; risk katkısı toplamı 1
export type OneriAyrinti = {
  yontem: 'optimizasyon' | 'esit_az_varlik' | 'esit_yakinsamadi' | 'risk_yakinsamadi';
  varliklar?: { varlik: string; agirlik: number; getiri: number; oynaklik: number; risk_katkisi: number }[];
  korelasyon?: { a: string; b: string; r: number }[];
  portfoy?: { getiri: number; oynaklik: number };
};
export type RetNedeni = 'risky' | 'cost' | 'disagree' | 'other';

type Ham = Record<string, unknown>;
const oneri = (h: Ham): Oneri => ({
  ...(h as Oneri),
  tahmini_maliyet: Number(h.tahmini_maliyet),
  portfoy_degeri: h.portfoy_degeri == null ? null : Number(h.portfoy_degeri),
});

const PF = '/api/v1/portfoyler';
const Y = { yetkili: true } as const;

// FR-137 karar karnesi: ay içindeki kararların öneri gününden bugüne sonucu
export type KarneSatiri = { adet: number; ortalama_getiri: number | null };
export type Karne = {
  ay: string;
  uygulanan: KarneSatiri;
  duzenlenen: KarneSatiri;
  reddedilen: KarneSatiri;
  dinleyince_tl: number | null;
  reddedince_tl: number | null;
};

export const oneriApi = {
  karne: async (pid: string) => {
    const k = await api<Ham>(`${PF}/${pid}/karne`, Y);
    const sayi = (v: unknown) => (v == null ? null : Number(v));
    return { ...(k as Karne), dinleyince_tl: sayi(k.dinleyince_tl), reddedince_tl: sayi(k.reddedince_tl) };
  },
  guncel: async (pid: string) => {
    const h = await api<Ham | null>(`${PF}/${pid}/oneri`, Y);
    return h ? oneri(h) : null;
  },
  yenile: async (pid: string) => oneri(await api<Ham>(`${PF}/${pid}/oneri/yenile`, { ...Y, yontem: 'POST' })),
  gecmis: async (pid: string) => (await api<Ham[]>(`${PF}/${pid}/oneriler`, Y)).map(oneri),
  uygula: async (pid: string, id: string) => oneri(await api<Ham>(`${PF}/${pid}/oneri/${id}/uygula`, { ...Y, yontem: 'POST' })),
  duzenle: async (pid: string, id: string, agirliklar: Record<string, number>) =>
    oneri(await api<Ham>(`${PF}/${pid}/oneri/${id}/duzenle`, { ...Y, yontem: 'POST', govde: { agirliklar } })),
  geriAl: async (pid: string, id: string) => oneri(await api<Ham>(`${PF}/${pid}/oneri/${id}/geri-al`, { ...Y, yontem: 'POST' })),
  reddet: async (pid: string, id: string, neden: RetNedeni, not?: string) =>
    oneri(await api<Ham>(`${PF}/${pid}/oneri/${id}/reddet`, { ...Y, yontem: 'POST', govde: { neden, not: not || null } })),
  model: (pid: string) => api<ModelBilgisi>(`${PF}/${pid}/model`, Y),
  modeller: (pid: string) => api<ModelBilgisi[]>(`${PF}/${pid}/modeller`, Y),
  modelSec: (pid: string, model: ModelKodu) => api<ModelBilgisi>(`${PF}/${pid}/model`, { ...Y, yontem: 'PUT', govde: { model } }),
};

// RejectSheet'in Türkçe seçenekleri → backend kodu (FR-130)
export function retNedeni(etiket: string | null): { neden: RetNedeni; not?: string } {
  if (etiket === t('Riskli buldum')) return { neden: 'risky' };
  if (etiket === t('Maliyet yüksek')) return { neden: 'cost' };
  if (etiket === t('Farklı düşünüyorum')) return { neden: 'disagree' };
  if (etiket?.startsWith('Diğer: ')) return { neden: 'other', not: etiket.slice(7, 147) };
  return { neden: 'other' };
}

// "2026-12-18" → "18 Aralık"
export const gunYaz = (g: string) => new Date(`${g}T12:00:00`).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });
// 12.5 → "%12,5"
export const yuzde = (v: number) => `%${v.toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;
