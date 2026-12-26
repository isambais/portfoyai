// Sanal kartlar · Cüzdan → Kartlarım (backend/app/api/kartlar.py, şema v1.4–v1.5)
// Gerçek kart değildir: kart numarası istenmez; son 4 hane backend'in ürettiği rastgele sayıdır, ödeme yapılamaz.
import { api } from '@/api/istemci';
import { portfoy, type PortfoyDetay } from '@/api/portfoy';

export type KartRengi = 'black' | 'gray' | 'rose' | 'almond' | 'teal' | 'indigo' | 'green' | 'orange' | 'pink' | 'sky' | 'slate';
export type KartTasarimi = 'klasik' | 'cizgili' | 'dalga' | 'minimal' | 'sanal';
export type KartAgi = 'visa' | 'mastercard' | 'troy'; // kart tipi (yalnız görünüm)
export type SanalKart = {
  id: string;
  ad: string;
  renk: KartRengi;
  tasarim: KartTasarimi;
  ag: KartAgi;
  son4: string;
  olusturma: string;
  aktif: boolean;
  aylik_limit: number | null;
  yuklenen: number;
  yukleme_sayisi: number;
  bu_ay_yuklenen: number;
};
export type KartDetayi = SanalKart & { hareketler: { tutar: number; zaman: string }[] };
export type KartDegisikligi = { ad?: string; renk?: KartRengi; tasarim?: KartTasarimi; ag?: KartAgi; aktif?: boolean; aylik_limit?: number; limiti_kaldir?: boolean };

type Ham = Record<string, unknown>;
const kart = (h: Ham) =>
  ({ ...h, ag: (h.ag as string | undefined) ?? 'troy', tasarim: (h.tasarim as string | undefined) ?? 'klasik', aktif: h.aktif ?? true, yuklenen: Number(h.yuklenen), bu_ay_yuklenen: Number(h.bu_ay_yuklenen), aylik_limit: h.aylik_limit == null ? null : Number(h.aylik_limit) }) as SanalKart;
const liste = (l: Ham[]) => l.map(kart);
const yol = (pid: string) => `/api/v1/portfoyler/${pid}/kartlar`;
const Y = { yetkili: true } as const;

export const EN_FAZLA_KART = 5;
export const kartApi = {
  listele: async (pid: string) => liste(await api<Ham[]>(yol(pid), Y)),
  detay: async (pid: string, id: string) => {
    const h = await api<Ham>(`${yol(pid)}/${id}`, Y);
    return { ...kart(h), hareketler: (h.hareketler as Ham[]).map((x) => ({ tutar: Number(x.tutar), zaman: String(x.zaman) })) } as KartDetayi;
  },
  olustur: async (pid: string, ad: string, renk: KartRengi, tasarim: KartTasarimi, ag: KartAgi) =>
    liste(await api<Ham[]>(yol(pid), { ...Y, yontem: 'POST', govde: { ad, renk, tasarim, ag } })),
  degistir: async (pid: string, id: string, b: KartDegisikligi) => liste(await api<Ham[]>(`${yol(pid)}/${id}`, { ...Y, yontem: 'PATCH', govde: b })),
  sil: async (pid: string, id: string) => liste(await api<Ham[]>(`${yol(pid)}/${id}`, { ...Y, yontem: 'DELETE' })),
  yukle: async (pid: string, id: string, tutar: number) =>
    portfoy<PortfoyDetay>(await api<Ham>(`${yol(pid)}/${id}/yukle`, { ...Y, yontem: 'POST', govde: { tutar } })),
};
