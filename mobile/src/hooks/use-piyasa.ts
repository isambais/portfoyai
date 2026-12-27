import { t, YEREL } from '@/i18n';
import { useEffect, useSyncExternalStore } from 'react';

import { type Fiyat, piyasaApi } from '@/api/piyasa';
import { hataMetni } from '@/api/istemci';

// Piyasa fiyat listesi (backend/app/api/piyasa.py → /fiyatlar): Piyasa sekmesi, kategori sayfası ve Ana Sayfa
// favorileri aynı listeyi kullanır. Bellekte tutulur, 60 sn'den eskiyse yeniden çekilir.
type Durum = { liste: Fiyat[]; yukleniyor: boolean; hata: string | null; zaman: number };

let durum: Durum = { liste: [], yukleniyor: false, hata: null, zaman: 0 };
const dinleyiciler = new Set<() => void>();
const ayarla = (d: Partial<Durum>) => {
  durum = { ...durum, ...d };
  dinleyiciler.forEach((f) => f());
};

export function piyasaYenile(zorla = false) {
  if (durum.yukleniyor || (!zorla && Date.now() - durum.zaman < 60_000 && durum.liste.length)) return;
  ayarla({ yukleniyor: true, hata: null });
  piyasaApi.fiyatlar().then(
    (liste) => ayarla({ liste, yukleniyor: false, zaman: Date.now() }),
    (e) => ayarla({ yukleniyor: false, hata: hataMetni(e) }),
  );
}

export function usePiyasa(): Durum {
  const d = useSyncExternalStore(
    (f) => {
      dinleyiciler.add(f);
      return () => dinleyiciler.delete(f);
    },
    () => durum,
  );
  useEffect(() => piyasaYenile(), []);
  return d;
}

export type Donem = '1g' | '1h' | '1a' | '1y';
export const degisim = (f: Fiyat, d: Donem) =>
  d === '1g' ? f.degisim_1g : d === '1h' ? f.degisim_1h : d === '1a' ? f.degisim_1a : f.degisim_1y;

// Görünen kısa ad: hisselerde kod, diğerlerinde sade ad
const ADLAR: Record<string, string> = {
  XAU_G: t('Gram altın'),
  XAG_G: t('Gram gümüş'),
  USDTRY: t('Dolar'),
  EURTRY: t('Euro'),
  BRENT: t('Brent petrol'),
  BTC: t('Bitcoin'),
  ETH: t('Ethereum'),
  XU100: 'BIST 100',
  XU030: 'BIST 30',
  SPX: 'S&P 500',
};
export const kisaAd = (f: Pick<Fiyat, 'sembol' | 'tur'>) => ADLAR[f.sembol] ?? f.sembol;
export const altAd = (f: Fiyat) => (f.tur === 'stock' ? f.ad : TUR_AD[f.tur] ?? f.ad);
export const TUR_AD: Record<string, string> = {
  stock: t('Hisse'),
  gold: t('Altın'),
  silver: t('Gümüş'),
  commodity: t('Emtia'),
  fx: t('Döviz'),
  crypto: t('Kripto'),
  index: t('Endeks'),
};

const sayi = (v: number, d: number) => v.toLocaleString(YEREL, { minimumFractionDigits: d, maximumFractionDigits: d });
export function fiyatYaz(f: Fiyat): string {
  if (f.fiyat == null) return '—';
  if (f.tur === 'index') return sayi(f.fiyat, f.fiyat > 1000 ? 0 : 2);
  if (f.fiyat >= 1_000_000) return `₺${sayi(f.fiyat / 1_000_000, 2)} Mn`;
  return `₺${sayi(f.fiyat, f.fiyat >= 1000 ? 0 : 2)}`;
}
export const yuzdeYaz = (v: number | null | undefined) =>
  v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}%${sayi(Math.abs(v), 2)}`;

// Ana Sayfa favori kartları için eski biçim (key, name, group, price, changePct, unit, spark)
export function kartBicimi(f: Fiyat) {
  return {
    key: f.sembol,
    name: kisaAd(f),
    group: TUR_AD[f.tur] ?? '',
    price: f.fiyat ?? 0,
    changePct: f.degisim_1g ?? 0,
    unit: f.tur === 'index' ? 'puan' : '₺',
    spark: f.seri.length > 1 ? f.seri : [0, 0],
  };
}
