import { t } from '@/i18n';
// FR-085: Vergi ve masraf oranları — YAPILANDIRMA DOSYASI.
// Oranlar değişince sadece bu dosya güncellenir; ekran kodu değişmez.
// Gerçek sistemde bu dosya backend'den (ör. /config/rates.json) indirilir.
// Tüm oranlar TAHMİNİDİR; kurumdan kuruma değişir.

export type AssetType = 'hisse' | 'altin' | 'doviz' | 'mevduat' | 'fon' | 'tahvil';

export type Rates = {
  label: string;
  commission: number; // her alım ya da satımda, tutarın yüzdesi
  spread: number; // alış-satış farkı, bir tam tur (al + sat) için
  stopaj: number; // kazançtan kesilen vergi
  fundFee: number; // yıllık yönetim ücreti (sadece fonlarda)
  tradeable: boolean; // "yılda kaç kez al-sat" sorusu anlamlı mı?
  defaultReturn: number; // örnek brüt yıllık getiri (kullanıcı değiştirebilir)
};

export const RATES_VALID_FROM = '01.11.2026';

export const RATES: Record<AssetType, Rates> = {
  hisse: { label: t('Hisse senedi'), commission: 0.002, spread: 0.001, stopaj: 0, fundFee: 0, tradeable: true, defaultReturn: 35 },
  altin: { label: t('Gram altın'), commission: 0, spread: 0.015, stopaj: 0, fundFee: 0, tradeable: true, defaultReturn: 30 },
  doviz: { label: t('Döviz'), commission: 0, spread: 0.008, stopaj: 0, fundFee: 0, tradeable: true, defaultReturn: 20 },
  mevduat: { label: t('Mevduat'), commission: 0, spread: 0, stopaj: 0.15, fundFee: 0, tradeable: false, defaultReturn: 40 },
  fon: { label: t('Yatırım fonu'), commission: 0, spread: 0, stopaj: 0.15, fundFee: 0.02, tradeable: false, defaultReturn: 38 },
  tahvil: { label: t('Devlet tahvili'), commission: 0.001, spread: 0.002, stopaj: 0.1, fundFee: 0, tradeable: false, defaultReturn: 32 },
};
