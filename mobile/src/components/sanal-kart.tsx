import { t } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { KartAgi, KartRengi, KartTasarimi } from '@/api/kart';
import { colors } from '@/theme';
import { formatTL0 } from '@/utils/format';

import { KART_AGI_GORSELI } from '../../assets/kart-aglari';

// PortföyAI sanal kartı: kendi tasarımımız (banka / ödeme ağı logosu yok). Düz renk + seçilen desen.
export const KART_RENK: Record<KartRengi, string> = {
  black: '#18181B',
  gray: '#6B7280',
  rose: '#BE4B6E',
  almond: '#A0825A',
  teal: '#0F766E',
  indigo: '#4F46E5',
  green: '#047857',
  orange: '#C2410C',
  pink: '#BE185D',
  sky: '#0369A1',
  slate: '#334155',
};
// Kart oluştururken sunulan renkler (sırasıyla) ve Türkçe adları
export const KART_RENKLERI: KartRengi[] = ['black', 'gray', 'rose', 'almond', 'teal', 'indigo'];
export const RENK_ADI: Record<KartRengi, string> = {
  black: t('SİYAH'), gray: t('GRİ'), rose: t('GÜL'), almond: 'BADEM', teal: 'TURKUAZ', indigo: t('İNDİGO'),
  green: t('YEŞİL'), orange: 'TURUNCU', pink: 'PEMBE', sky: t('MAVİ'), slate: 'ARDUVAZ',
};
export const TASARIMLAR: { key: KartTasarimi; ad: string; aciklama: string }[] = [
  { key: 'klasik', ad: t('Klasik'), aciklama: t('Sade ve zamansız. Adı, son 4 hanesi ve yüklediğin toplam bir bakışta.') },
  { key: 'cizgili', ad: t('Çizgili'), aciklama: t('İnce çapraz çizgiler. Birikim gibi ciddi cepler için.') },
  { key: 'dalga', ad: t('Dalga'), aciklama: t('Yumuşak dalgalar. Tatil, hobi gibi keyifli cepler için.') },
  { key: 'minimal', ad: t('Minimal'), aciklama: t('Büyük halkalı en sade görünüm. Harçlık kartına çok yakışır.') },
  { key: 'sanal', ad: t('Sanal'), aciklama: t('Yalnız uygulamada yaşayan kart. Kenarında büyük SANAL yazısıyla hemen ayırt edilir.') },
];

// Kart tipi: kartın sağ üst köşesinde düz yazıyla gösterilir (marka logosu çizilmez)
export const AGLAR: { key: KartAgi; ad: string }[] = [
  { key: 'troy', ad: 'Troy' },
  { key: 'visa', ad: 'Visa' },
  { key: 'mastercard', ad: 'Mastercard' },
];
const AG_YAZI: Record<KartAgi, { metin: string; italik?: boolean; kalin: '700' | '800' }> = {
  visa: { metin: 'VISA', italik: true, kalin: '800' },
  mastercard: { metin: 'mastercard', kalin: '700' },
  troy: { metin: 'troy', kalin: '800' },
};
// Ağ görsellerinin kartta görünen yüksekliği (210 px genişlikteki kart için) ve en/boy oranı (kırpılmış görsellere göre)
const AG_BOYUT: Record<KartAgi, { h: number; oran: number }> = {
  visa: { h: 20, oran: 301 / 97 },
  mastercard: { h: 32, oran: 360 / 280 },
  troy: { h: 24, oran: 300 / 138 },
};
export const agAdi = (a: KartAgi) => AGLAR.find((x) => x.key === a)?.ad ?? a;

// Kartın oranı gerçek kartlar gibi 85.6 × 54 mm
export const KART_ORAN = 54 / 85.6;

function Desen({ tasarim, w, h }: { tasarim: KartTasarimi; w: number; h: number }) {
  if (tasarim === 'klasik') return null;
  if (tasarim === 'sanal')
    // Kartın sol kenarında dikey, büyük ve soluk SANAL yazısı
    return (
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]} pointerEvents="none">
        <Text
          style={{
            position: 'absolute',
            left: -w * 0.33,
            width: w * 0.9,
            textAlign: 'center',
            fontSize: h * 0.42,
            fontWeight: '900',
            letterSpacing: 2,
            color: 'rgba(255,255,255,0.16)',
            transform: [{ rotate: '-90deg' }],
          }}
          numberOfLines={1}
        >
          sanal
        </Text>
      </View>
    );
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      {tasarim === 'cizgili' &&
        Array.from({ length: 14 }, (_, i) => (
          <Line key={i} x1={-h + i * (w / 9)} y1={h} x2={i * (w / 9)} y2={0} stroke="rgba(255,255,255,0.09)" strokeWidth={w / 60} />
        ))}
      {tasarim === 'dalga' &&
        [0.45, 0.62, 0.79].map((y, i) => (
          <Path
            key={i}
            d={`M0 ${h * y} C ${w * 0.25} ${h * (y - 0.18)}, ${w * 0.5} ${h * (y + 0.18)}, ${w} ${h * (y - 0.05)}`}
            stroke="rgba(255,255,255,0.13)"
            strokeWidth={w / 70}
            fill="none"
          />
        ))}
      {tasarim === 'minimal' && (
        <>
          <Circle cx={w * 0.86} cy={h * 0.2} r={h * 0.62} stroke="rgba(255,255,255,0.12)" strokeWidth={w / 90} fill="none" />
          <Circle cx={w * 0.86} cy={h * 0.2} r={h * 0.38} stroke="rgba(255,255,255,0.08)" strokeWidth={w / 90} fill="none" />
        </>
      )}
    </Svg>
  );
}

type GorunumProps = { ad: string; renk: KartRengi; tasarim?: KartTasarimi; ag?: KartAgi; son4: string; yuklenen?: number; genislik?: number; kapali?: boolean; sade?: boolean };

// genislik verilirse kart o genişlikte çizilir (yükseklik orandan); yazılar boyutla ölçeklenir
export function KartGorunum({ ad, renk, tasarim = 'klasik', ag, son4, yuklenen, genislik = 210, kapali, sade }: GorunumProps) {
  const w = genislik;
  const h = Math.round(w * KART_ORAN);
  const k = w / 210; // ölçek
  return (
    <View style={[styles.kart, { width: w, height: h, borderRadius: 16 * k, padding: 13 * k, backgroundColor: KART_RENK[renk] }, kapali && { opacity: 0.55 }]}>
      <Desen tasarim={tasarim} w={w} h={h} />
      <View style={styles.ust}>
        <Text style={[styles.marka, { fontSize: 11 * k }]}>PortföyAI</Text>
        {ag && KART_AGI_GORSELI[ag] ? (
          <Image
            source={KART_AGI_GORSELI[ag]}
            style={{ height: AG_BOYUT[ag].h * k, width: AG_BOYUT[ag].h * AG_BOYUT[ag].oran * k }}
            resizeMode="contain"
            accessibilityLabel={agAdi(ag)}
          />
        ) : ag && (
          <Text style={[styles.ag, { fontSize: (ag === 'mastercard' ? 11 : 14) * k, fontWeight: AG_YAZI[ag].kalin, fontStyle: AG_YAZI[ag].italik ? 'italic' : 'normal' }]}>
            {AG_YAZI[ag].metin}
          </Text>
        )}
      </View>
      <View style={styles.cipSatir}>
        <View style={[styles.cip, { width: 26 * k, height: 19 * k, borderRadius: 4 * k }]} />
        {!sade && <Ikon name="wifi" size={14 * k} color="rgba(255,255,255,0.7)" style={{ transform: [{ rotate: '90deg' }] }} />}
      </View>
      {!sade && (
        <View>
          <Text style={[styles.ad, { fontSize: 14 * k }]} numberOfLines={1}>
            {ad || 'Kart adı'}
          </Text>
          <View style={styles.alt}>
            <Text style={[styles.no, { fontSize: 12 * k }]}>•••• {son4}</Text>
            {kapali ? (
              <Text style={[styles.durum, { fontSize: 10 * k }]}>KAPALI</Text>
            ) : yuklenen !== undefined ? (
              <Text style={[styles.yuklenen, { fontSize: 15 * k }]}>{formatTL0(yuklenen)}</Text>
            ) : (
              <Text style={[styles.durum, { fontSize: 10 * k }]}>SANAL</Text>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

// Kartlarım şeridindeki "+ Kart ekle"
export function KartEkle({ onPress, genislik = 210 }: { onPress: () => void; genislik?: number }) {
  return (
    <Pressable style={[styles.ekle, { height: Math.round(genislik * KART_ORAN) }]} onPress={onPress} accessibilityLabel={t('Kart ekle')}>
      <View style={styles.arti}>
        <Ikon name="add" size={22} color={colors.accent.default} />
      </View>
      <Text style={styles.ekleText}>{t('Kart ekle')}</Text>
    </Pressable>
  );
}

// Kartın "son kullanma" gösterimi: oluşturulduğu aydan 3 yıl sonrası (yalnız görünüm; sanal kart)
export const skt = (olusturma: string) => {
  const d = new Date(olusturma);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String((d.getFullYear() + 3) % 100).padStart(2, '0')}`;
};

const styles = StyleSheet.create({
  kart: { overflow: 'hidden', justifyContent: 'space-between' },
  ust: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  marka: { fontWeight: '800', letterSpacing: 0.4, color: 'rgba(255,255,255,0.9)' },
  cip: { backgroundColor: 'rgba(255,255,255,0.28)' },
  cipSatir: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ag: { color: '#FFFFFF', letterSpacing: 0.3 },
  ad: { fontWeight: '700', color: '#FFFFFF', marginBottom: 2 },
  alt: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  no: { fontWeight: '600', letterSpacing: 1, color: 'rgba(255,255,255,0.85)' },
  yuklenen: { fontWeight: '700', color: '#FFFFFF' },
  durum: { fontWeight: '800', letterSpacing: 0.6, color: 'rgba(255,255,255,0.75)' },
  ekle: { width: 130, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(79,70,229,0.35)', alignItems: 'center', justifyContent: 'center', gap: 8 },
  arti: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  ekleText: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
});
