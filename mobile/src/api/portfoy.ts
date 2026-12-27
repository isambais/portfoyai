// Sanal portföy uç noktaları (backend/app/api/portfoyler.py, varliklar.py) — FR-028–031
// Not: backend Decimal alanları JSON'da metin olarak gönderir ("100000.00") → burada sayıya çevrilir.
import { api } from '@/api/istemci';

export type Portfoy = {
  id: string;
  ad: string;
  tur: 'sanal' | 'gerçek';
  nakit: number;
  baslangic_sermayesi: number | null;
  olusturma: string;
  otomatik_para: { tutar: number; gun: number; sonraki: string } | null; // FR-032
};
export type PortfoyDetay = Portfoy & { varliklar: string[] };
export type Varlik = { sembol: string; ad: string; tur: string; sektor: string | null; para_birimi: string };
export type NakitHareketi = { tur: 'baslangic' | 'ekleme' | 'otomatik_ekleme' | 'aktarim_gelen' | 'aktarim_giden'; tutar: number; zaman: string; kart?: string | null; kart_id?: string | null };

type Ham = Record<string, unknown>;
const sayi = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export const portfoy = <T extends Portfoy>(h: Ham) => {
  const o = h.otomatik_para as Ham | null | undefined;
  return {
    ...h,
    nakit: Number(h.nakit),
    baslangic_sermayesi: sayi(h.baslangic_sermayesi),
    otomatik_para: o ? { tutar: Number(o.tutar), gun: Number(o.gun), sonraki: String(o.sonraki) } : null,
  } as T;
};

const PF = '/api/v1/portfoyler';
const Y = { yetkili: true } as const;

export const portfoyApi = {
  listele: async () => (await api<Ham[]>(PF, Y)).map((h) => portfoy<Portfoy>(h)),
  detay: async (id: string) => portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}`, Y)),
  olustur: async (b: { ad: string; baslangic_sermayesi: number; varliklar: string[] }) =>
    portfoy<PortfoyDetay>(await api<Ham>(PF, { ...Y, yontem: 'POST', govde: b })),
  adlandir: async (id: string, ad: string) => portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}`, { ...Y, yontem: 'PATCH', govde: { ad } })),
  sil: (id: string) => api<void>(`${PF}/${id}`, { ...Y, yontem: 'DELETE' }),
  paraEkle: async (id: string, tutar: number) =>
    portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}/para-ekle`, { ...Y, yontem: 'POST', govde: { tutar } })),
  otomatikPara: async (id: string, tutar: number, gun: number) =>
    portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}/otomatik-para`, { ...Y, yontem: 'PUT', govde: { tutar, gun } })),
  varliklariDegistir: async (id: string, varliklar: string[]) =>
    portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}/varliklar`, { ...Y, yontem: 'PUT', govde: { varliklar } })),
  otomatikDurdur: async (id: string) => portfoy<PortfoyDetay>(await api<Ham>(`${PF}/${id}/otomatik-para`, { ...Y, yontem: 'DELETE' })),
  hareketler: async (id: string) =>
    (await api<Ham[]>(`${PF}/${id}/nakit-hareketleri`, Y)).map((h) => ({ ...h, tutar: Number(h.tutar) }) as NakitHareketi),
  varliklar: () => api<Varlik[]>('/api/v1/varliklar'),
};
