// Hedeflerim (UC-08 · FR-019–021) — backend/app/api/hedefler.py
// Backend kategori ('ev', 'araba' …) ve ay ('2029-06') ile konuşur; ekran simge ve {y, m} kullanır.
import { t } from '@/i18n';
import { api } from '@/api/istemci';
import type { Goal, GoalIcon, YM } from '@/data/mock';

type Kategori = 'ev' | 'araba' | 'egitim' | 'tatil' | 'acil' | 'diger';
type HedefYaniti = {
  id: string;
  ad: string;
  kategori: Kategori;
  hedef_tutar: string;
  biriken: string;
  hedef_tarih: string;
  olusturma: string;
  otomatik?: { tutar: string; gun: number; sonraki: string } | null;
  portfoy?: { id: string; ad: string } | null;
  tamamlanma?: string | null;
};
export type HareketTuru = 'baslangic' | 'ekleme' | 'cekme' | 'otomatik' | 'duzeltme';
export type HedefHareketi = { id: string; tutar: number; tur: HareketTuru; tarih: string };
export type HedefDetayi = { hedef: Goal; hareketler: HedefHareketi[] };
type DetayYaniti = { hedef: HedefYaniti; hareketler: { id: string; tutar: string; tur: HareketTuru; tarih: string }[] };

const SIMGE: Record<Kategori, GoalIcon> = { ev: 'home', araba: 'car', egitim: 'school', tatil: 'airplane', acil: 'shield-checkmark', diger: 'star' };
const KATEGORI = Object.fromEntries(Object.entries(SIMGE).map(([k, v]) => [v, k])) as Record<GoalIcon, Kategori>;

const ay = (s: string): YM => {
  const [y, m] = s.split('-').map(Number);
  return { y, m };
};
const ayMetni = (d: YM) => `${d.y}-${String(d.m).padStart(2, '0')}`;

const hedef = (h: HedefYaniti): Goal => ({
  id: h.id,
  name: h.ad,
  icon: SIMGE[h.kategori] ?? 'star',
  target: Number(h.hedef_tutar),
  saved: Number(h.biriken),
  due: ay(h.hedef_tarih),
  created: ay(h.olusturma),
  auto: h.otomatik ? { amount: Number(h.otomatik.tutar), day: h.otomatik.gun, next: h.otomatik.sonraki } : null,
  portfolio: h.portfoy ? { id: h.portfoy.id, name: h.portfoy.ad } : null,
  completedAt: h.tamamlanma ?? null,
});
const liste = (r: HedefYaniti[]) => r.map(hedef);
const detay = (r: DetayYaniti): HedefDetayi => ({ hedef: hedef(r.hedef), hareketler: r.hareketler.map((x) => ({ ...x, tutar: Number(x.tutar) })) });
const ortak = (g: Goal) => ({ ad: g.name.trim(), kategori: KATEGORI[g.icon], hedef_tutar: g.target, hedef_tarih: ayMetni(g.due) });
// Portföye bağlı hedefte birikim gönderilmez (portföyün değerinden gelir)
const yeniGovde = (g: Goal) => ({ ...ortak(g), ...(g.portfolio ? { portfoy_id: g.portfolio.id } : { biriken: g.saved }) });
const degisiklikGovde = (g: Goal) => ({ ...ortak(g), ...(g.portfolio ? { portfoy_id: g.portfolio.id } : { biriken: g.saved, portfoyu_kaldir: true }) });

export const hedefApi = {
  listele: () => api<HedefYaniti[]>('/api/v1/hedefler', { yetkili: true }).then(liste),
  olustur: (g: Goal) => api<HedefYaniti[]>('/api/v1/hedefler', { yontem: 'POST', yetkili: true, govde: yeniGovde(g) }).then(liste),
  degistir: (g: Goal) => api<HedefYaniti[]>(`/api/v1/hedefler/${g.id}`, { yontem: 'PATCH', yetkili: true, govde: degisiklikGovde(g) }).then(liste),
  biriktir: (id: string, tutar: number) =>
    api<HedefYaniti[]>(`/api/v1/hedefler/${id}/biriktir`, { yontem: 'POST', yetkili: true, govde: { tutar } }).then(liste),
  // Son 8 ayda hedeflere eklenen para (en eskiden en yeniye)
  aylik: () => api<{ ay: string; tutar: string }[]>('/api/v1/hedefler/aylik', { yetkili: true }).then((r) => r.map((x) => ({ ay: x.ay, tutar: Number(x.tutar) }))),
  detay: (id: string) => api<DetayYaniti>(`/api/v1/hedefler/${id}`, { yetkili: true }).then(detay),
  otomatikAc: (id: string, tutar: number, gun: number) =>
    api<DetayYaniti>(`/api/v1/hedefler/${id}/otomatik`, { yontem: 'PUT', yetkili: true, govde: { tutar, gun } }).then(detay),
  otomatikKapat: (id: string) => api<DetayYaniti>(`/api/v1/hedefler/${id}/otomatik`, { yontem: 'DELETE', yetkili: true }).then(detay),
  sil: (id: string) => api<HedefYaniti[]>(`/api/v1/hedefler/${id}`, { yontem: 'DELETE', yetkili: true }).then(liste),
};
