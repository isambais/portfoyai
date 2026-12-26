// Alt sayfaların ortak kabuğu: tam siyah zemin, üstten ekran renginde ışık, geri butonu ve başlık.
// Kartlar, haplar ve ana buton için ekran rengine göre stiller (diğer sayfalardaki tasarım dili).
import { t } from '@/i18n';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { createContext, useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Ikon } from '@/components/ikon';
import { colors, karanlik, radius, spacing, typography } from '@/theme';

const hex = (h: string, o: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${o})`;
};

export function renkler(koyu: string, acik: string, yaziKoyu: string, aciklik: string) {
  const v = karanlik ? koyu : acik;
  return {
    VURGU: v,
    VURGU_ACIK: karanlik ? aciklik : acik,
    VURGU_YAZI: karanlik ? yaziKoyu : '#FFFFFF',
    HAFIF: (o: number) => hex(v, o),
    KART: karanlik ? '#0C0C0E' : colors.background.card,
    KENAR: karanlik ? hex(v, 0.12) : 'transparent',
    AYRAC: karanlik ? 'rgba(255,255,255,0.05)' : colors.line,
    IC: karanlik ? '#121215' : colors.surface,
    IC_KENAR: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge,
  };
}
export type Renkler = ReturnType<typeof renkler>;

// Grafik gibi parmakla sürüklenen bileşenler, sürüklerken sayfanın kaymasını durdurabilsin
const KaydirmaKilidi = createContext<(kilitli: boolean) => void>(() => {});
export const useKaydirmaKilidi = () => useContext(KaydirmaKilidi);
// RenkliEkran dışındaki sayfalar (sekmeler) kendi ScrollView'larında aynı kilidi kullansın diye
export const KaydirmaKilidiSaglayici = KaydirmaKilidi.Provider;

// isiklar: tek renk yerine birden çok renkli ışık (ör. Risk profilim: mavi, yeşil, sarı, kırmızı) — üst köşelerden ve yanlardan
const ISIK_YERI = [
  { cx: '12%', cy: '0%' },
  { cx: '88%', cy: '2%' },
  { cx: '0%', cy: '55%' },
  { cx: '100%', cy: '60%' },
];
export function RenkliEkran({
  r,
  baslik,
  alt,
  sag,
  children,
  isiklar,
}: {
  r: Renkler;
  baslik: string;
  alt?: string;
  sag?: ReactNode;
  children: ReactNode;
  isiklar?: string[];
}) {
  const pencere = useWindowDimensions().width;
  const [olculen, setEn] = useState(0);
  const en = olculen || pencere; // ölçüm beklenmesin: ışık ilk karede çizilsin (geçişte boş/siyah kare olmasın)
  const [kaydir, setKaydir] = useState(true);
  return (
    <View style={[s.ekran, { backgroundColor: karanlik ? '#000000' : colors.background.screen }]} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={420} style={StyleSheet.absoluteFill} pointerEvents="none">
          {isiklar?.length ? (
            <>
              <Defs>
                {isiklar.slice(0, 4).map((renk, i) => (
                  <RadialGradient key={i} id={`isik${i}`} cx={ISIK_YERI[i].cx} cy={ISIK_YERI[i].cy} rx="60%" ry="45%">
                    <Stop offset="0" stopColor={renk} stopOpacity={karanlik ? 0.26 : 0.12} />
                    <Stop offset="0.6" stopColor={renk} stopOpacity={karanlik ? 0.05 : 0.02} />
                    <Stop offset="1" stopColor={renk} stopOpacity={0} />
                  </RadialGradient>
                ))}
              </Defs>
              {isiklar.slice(0, 4).map((_, i) => (
                <Rect key={i} width={en} height={420} fill={`url(#isik${i})`} />
              ))}
            </>
          ) : (
            <>
              <Defs>
                <RadialGradient id="ekranIsik" cx="75%" cy="5%" rx="85%" ry="85%">
                  <Stop offset="0" stopColor={r.VURGU} stopOpacity={karanlik ? 0.3 : 0.14} />
                  <Stop offset="0.6" stopColor={r.VURGU} stopOpacity={karanlik ? 0.06 : 0.03} />
                  <Stop offset="1" stopColor={r.VURGU} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width={en} height={420} fill="url(#ekranIsik)" />
            </>
          )}
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <KaydirmaKilidi.Provider value={(k) => setKaydir(!k)}>
        <ScrollView contentContainerStyle={s.icerik} keyboardShouldPersistTaps="handled" scrollEnabled={kaydir}>
          <View style={s.ust}>
            <Pressable style={s.geri} onPress={() => router.back()} accessibilityLabel={t('Geri')} hitSlop={6}>
              <Ikon name="chevron-back" size={20} color={colors.text.primary} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={s.baslik}>{baslik}</Text>
              {alt ? <Text style={s.alt}>{alt}</Text> : null}
            </View>
            {sag}
          </View>
          {children}
        </ScrollView>
        </KaydirmaKilidi.Provider>
      </SafeAreaView>
    </View>
  );
}

// Ekran rengine göre ortak stiller
export function stiller(r: Renkler) {
  return StyleSheet.create({
    kart: { backgroundColor: r.KART, borderWidth: 1, borderColor: r.KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
    kartBaslik: { ...typography.h2, color: colors.text.primary },
    ic: { backgroundColor: r.IC, borderWidth: 1, borderColor: r.IC_KENAR, borderRadius: radius.md, padding: spacing.sm + 2, gap: 4 },
    ayrac: { borderTopWidth: 1, borderTopColor: r.AYRAC },
    satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
    chips: { gap: spacing.xs },
    chip: {
      borderWidth: 1,
      borderColor: karanlik ? 'rgba(255,255,255,0.1)' : colors.edge,
      backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface,
      borderRadius: radius.full,
      paddingHorizontal: spacing.md,
      paddingVertical: 7,
    },
    chipOn: { backgroundColor: r.VURGU, borderColor: r.VURGU },
    chipText: { ...typography.caption, fontWeight: '700', color: colors.text.primary },
    chipTextOn: { color: r.VURGU_YAZI },
    segment: { flexDirection: 'row', backgroundColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.surface, borderRadius: radius.full, padding: 3 },
    segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
    segmentOn: { backgroundColor: r.VURGU },
    segmentText: { ...typography.caption, fontWeight: '700', color: colors.text.secondary },
    segmentTextOn: { color: r.VURGU_YAZI },
    girdi: {
      backgroundColor: r.IC,
      borderWidth: 1,
      borderColor: r.HAFIF(0.25),
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 18,
      fontWeight: '600',
      color: colors.text.primary,
    },
    anaBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: r.VURGU,
      borderRadius: radius.full,
      paddingVertical: 14,
      shadowColor: r.VURGU,
      shadowOpacity: karanlik ? 0.55 : 0.22,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    anaBtnText: { fontSize: 15, fontWeight: '800', color: r.VURGU_YAZI },
    pasif: { opacity: 0.45 },
    hap: { alignSelf: 'flex-start', backgroundColor: r.HAFIF(0.12), borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
    hapText: { fontSize: 11, fontWeight: '800', color: r.VURGU_ACIK },
    ikonDaire: { width: 40, height: 40, borderRadius: 20, backgroundColor: r.HAFIF(0.14), alignItems: 'center', justifyContent: 'center' },
    ozet: { backgroundColor: r.HAFIF(0.07), borderWidth: 1, borderColor: r.HAFIF(0.2), borderRadius: radius.md, padding: spacing.sm + 2, gap: 4 },
    bolum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: r.VURGU_ACIK, marginTop: spacing.sm, marginLeft: 4, textTransform: 'uppercase' },
    iptalBtn: { borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
    iptalText: { ...typography.caption, fontWeight: '700', color: colors.negative.text },
    hata: { ...typography.caption, color: colors.negative.text },
    body: { ...typography.body, color: colors.text.primary },
    bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
    caption: { ...typography.caption, color: colors.text.secondary },
  });
}

const s = StyleSheet.create({
  ekran: { flex: 1 },
  icerik: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  geri: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  baslik: { fontSize: 26, lineHeight: 32, fontWeight: '500', color: colors.text.primary },
  alt: { ...typography.caption, color: colors.text.secondary },
});
