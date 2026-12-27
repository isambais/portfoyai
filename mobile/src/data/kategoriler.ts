import { t } from '@/i18n';
import type { Fiyat } from '@/api/piyasa';
import type { IkonAdi } from '@/components/ikon';

// Piyasa kategorileri: varlıklar türüne ve sektörüne göre gruplanır (config/varliklar.csv)
export type Kategori = { kod: string; ad: string; aciklama: string; ikon: IkonAdi; renk: string; uye: (f: Fiyat) => boolean };

const sektor = (...s: string[]) => (f: Fiyat) => f.tur === 'stock' && !!f.sektor && s.includes(f.sektor);
const tur = (...t: string[]) => (f: Fiyat) => t.includes(f.tur);

export const KATEGORILER: Kategori[] = [
  { kod: 'bankalar', ad: t('Bankalar'), aciklama: t('Türkiye’nin büyük bankaları. Faiz kararlarına en hızlı tepki veren hisseler.'), ikon: 'business', renk: '#3B82F6', uye: sektor(t('Banka'), t('Finansal Hizmetler')) },
  { kod: 'altin-emtia', ad: t('Altın ve emtia'), aciklama: t('Gram altın, gram gümüş ve petrol. Zor zamanlarda değer saklamak için.'), ikon: 'diamond', renk: '#EAB308', uye: tur('gold', 'silver', 'commodity') },
  { kod: 'doviz', ad: t('Döviz'), aciklama: t('Dolar ve euro. TL değer kaybettiğinde yükselir.'), ikon: 'cash', renk: '#22C55E', uye: tur('fx') },
  { kod: 'kripto', ad: t('Kripto'), aciklama: t('Bitcoin ve Ethereum. Çok hızlı inip çıkar, risklidir.'), ikon: 'logo-bitcoin', renk: '#F7931A', uye: tur('crypto') },
  { kod: 'enerji', ad: t('Enerji'), aciklama: t('Elektrik, doğalgaz ve akaryakıt şirketleri.'), ikon: 'flash', renk: '#F59E0B', uye: sektor(t('Enerji')) },
  { kod: 'holdingler', ad: t('Holdingler'), aciklama: t('Birçok sektörde şirketi olan büyük gruplar.'), ikon: 'albums', renk: '#8B5CF6', uye: sektor(t('Holding')) },
  { kod: 'sanayi', ad: t('Sanayi'), aciklama: t('Demir-çelik, maden, kimya, cam ve çimento üreticileri.'), ikon: 'construct', renk: '#EF4444', uye: sektor(t('Metal'), t('Madencilik'), t('Kimya'), t('Çimento'), t('Cam')) },
  { kod: 'ulasim', ad: t('Otomotiv ve ulaşım'), aciklama: t('Otomobil ve traktör üreticileri, havayolları, havalimanları.'), ikon: 'airplane', renk: '#06B6D4', uye: sektor(t('Otomotiv'), t('Ulaştırma')) },
  { kod: 'tuketim', ad: t('Tüketim'), aciklama: t('Market zincirleri, gıda, içecek, giyim ve ev aletleri.'), ikon: 'cube', renk: '#10B981', uye: sektor(t('Perakende'), t('Gıda ve İçecek'), t('Dayanıklı Tüketim'), t('Tekstil ve Hazır Giyim')) },
  { kod: 'teknoloji', ad: t('Teknoloji ve savunma'), aciklama: t('Savunma sanayi, telekom ve elektrik ekipmanı şirketleri.'), ikon: 'hardware-chip', renk: '#6366F1', uye: sektor(t('Savunma'), t('Telekomünikasyon'), t('Elektrik Ekipmanları')) },
  { kod: 'diger', ad: t('Sağlık ve gayrimenkul'), aciklama: t('Hastane, ilaç, inşaat ve gayrimenkul şirketleri.'), ikon: 'home', renk: '#EC4899', uye: sektor(t('Sağlık'), t('Gayrimenkul'), t('İnşaat')) },
  { kod: 'endeksler', ad: t('Endeksler'), aciklama: t('Borsanın genel gidişi: BIST 100, BIST 30 ve ABD’nin S&P 500’ü.'), ikon: 'stats-chart', renk: '#818CF8', uye: tur('index') },
];

export const kategoriBul = (kod: string) => KATEGORILER.find((k) => k.kod === kod);

// Kategorinin ortalama değişimi (fiyatı olan üyeler)
export function ortalama(uyeler: Fiyat[], al: (f: Fiyat) => number | null): number | null {
  const v = uyeler.map(al).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
