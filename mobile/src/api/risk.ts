// Risk profilleri ve doğrulama dönemindeki gerçek sonuçları (backend/app/api/risk.py · FR-015–018, FR-135)
import { api } from '@/api/istemci';
import type { RiskProfilKodu } from '@/api/kimlik';

// Enflasyon çıkarılmış (reel TL) sonuçlar: 0.18 = yılda %18 gerçek kazanç; en_buyuk_dusus −0.34 = en kötü anda %34 aşağıda
export type ProfilSonucu = { yillik_getiri: number; oynaklik: number; en_buyuk_dusus: number };
export type ProfilBilgisi = { kod: RiskProfilKodu; ad: string; puan_araligi: string; aciklama: string; katsayi: number; dogrulama: ProfilSonucu | null;
  dagilim?: Record<string, number> }; // AI'ın bu profilde parayı ortalama nasıl böldüğü: { Hisse: 0.53, Döviz: 0.32, … }
export type Kiyas = { ad: string; sonuc: ProfilSonucu }; // aynı dönemde elde tutup beklemek / mevduat
export type Profiller = { profiller: ProfilBilgisi[]; kiyas: ProfilSonucu | null; kiyaslar?: Kiyas[]; donem?: string; not_: string };

// Risk testi soruları: yapay zekâ kişiye göre üretir (kaynak 'ai'); olmazsa sabit sorular (kaynak 'sabit').
// Puanlama sabit: her soruda 1 (temkinli) · 2 · 3 (cesur) puanlık birer seçenek.
export type RiskSorusu = { soru: string; ipucu: string; secenekler: { metin: string; puan: 1 | 2 | 3 }[] };
export type RiskSorulari = { kaynak: 'ai' | 'sabit'; kisisel: boolean; sorular: RiskSorusu[] };

export const riskApi = {
  profiller: () => api<Profiller>('/api/v1/risk/profiller'),
  sorular: () => api<RiskSorulari>('/api/v1/risk/sorular', { yetkili: true, sure: 35_000 }), // yapay zekâ birkaç kez deneyebilir
};
