// Ana sayfadaki + menüsü: arka plan buzlu cam gibi bulanıklaşır, panel alttan yaylanarak gelir,
// satırlar sırayla belirir. Simgeler sade (tek renk, ince çizgi) — gerçek banka uygulamalarındaki gibi.
import { t } from '@/i18n';
import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import Animated, {
  FadeIn,
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Ikon, type IkonAdi } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { colors, karanlik, spacing, typography } from '@/theme';

export type MenuOgesi = { key: string; ad: string; alt: string; ikon?: IkonAdi; sembol?: string; sag?: string; secili?: boolean; onPress: () => void };
export type MenuGrubu = { ad?: string; ogeler: MenuOgesi[] };

const CAM = karanlik ? 'rgba(20,20,24,0.84)' : 'rgba(255,255,255,0.88)';
const CIZGI = karanlik ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
const DAIRE = karanlik ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';

export function HizliMenu({
  acik,
  kapat,
  baslik,
  alt,
  gruplar,
  geri,
  sayfa,
}: {
  acik: boolean;
  kapat: () => void;
  baslik: string;
  alt?: string;
  gruplar: MenuGrubu[];
  geri?: () => void;
  sayfa: string; // sayfa değişince satırlar yeniden sırayla belirir
}) {
  const alt_ = useSafeAreaInsets().bottom;
  const azHareket = useReducedMotion();
  // Panel ekranın altına sabitlenir (absolute); yukarıda belirip aşağı kaymaz. Açılış/kapanış kendi animasyonumuz.
  const H = Dimensions.get('window').height;
  const y = useSharedValue(H);
  const zemin = useSharedValue(0);
  useEffect(() => {
    if (!acik) return;
    y.value = azHareket ? 0 : H;
    zemin.value = 0;
    y.value = azHareket ? 0 : withSpring(0, { damping: 20, stiffness: 190, mass: 0.9 });
    zemin.value = withTiming(1, { duration: 220 });
  }, [acik]);
  const panelStil = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const zeminStil = useAnimatedStyle(() => ({ opacity: zemin.value }));
  // Kapanırken önce aşağı kayar, sonra gerçekten kapanır
  const kapatYumusak = () => {
    if (azHareket) return kapat();
    // Panel ve kapat düğmesi birlikte, ekranın tamamen dışına iner; zemin aynı anda solar. Animasyon bitince kapanır.
    y.value = withTiming(H, { duration: 240 });
    zemin.value = withTiming(0, { duration: 240 });
    setTimeout(kapat, 250);
  };
  let sira = 0;
  return (
    <Modal visible={acik} transparent animationType="none" statusBarTranslucent onRequestClose={geri ?? kapatYumusak}>
      <Animated.View style={[StyleSheet.absoluteFill, zeminStil]}>
        <BlurView intensity={karanlik ? 80 : 60} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: karanlik ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.2)' }]} onPress={kapatYumusak} />
      </Animated.View>

      <Animated.View style={[s.alan, { paddingBottom: alt_ + spacing.md }, panelStil]} pointerEvents="box-none">
        <View style={s.panel}>
          <BlurView intensity={karanlik ? 70 : 50} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: CAM }]} />

          <Animated.View key={'b' + sayfa} entering={FadeIn.duration(220)} style={s.ust}>
            {geri && (
              <Pressable style={s.kucukDaire} onPress={geri} hitSlop={8} accessibilityLabel={t('Geri')}>
                <Ikon name="chevron-back" size={18} color={colors.text.primary} />
              </Pressable>
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.baslik}>{baslik}</Text>
              {alt ? <Text style={s.alt}>{alt}</Text> : null}
            </View>
          </Animated.View>

          {gruplar.map((g, gi) => (
            <View key={sayfa + gi} style={{ gap: 4 }}>
              {g.ad ? (
                <Animated.Text entering={FadeIn.delay(60 + gi * 80).duration(240)} style={s.grup}>
                  {g.ad}
                </Animated.Text>
              ) : null}
              {g.ogeler.map((o) => {
                const i = sira++;
                return (
                  <Animated.View
                    key={sayfa + o.key}
                    entering={FadeInDown.delay(70 + i * 38)
                      .springify()
                      .damping(17)
                      .reduceMotion(ReduceMotion.System)}
                  >
                    <PressScale style={[s.satir, o.secili && s.satirSecili]} scaleTo={0.97} onPress={o.onPress}>
                      <View style={s.daire}>
                        {o.sembol ? (
                          // Uzun etiketler ("Reel TL") iki satıra bölünür ve küçülür; dairenin ortasında kalır
                          <Text style={[s.sembol, o.sembol.length > 3 && s.sembolUzun]} numberOfLines={2}>
                            {o.sembol.length > 3 ? o.sembol.replace(' ', '\n') : o.sembol}
                          </Text>
                        ) : (
                          <Ikon name={o.ikon ?? 'chevron-forward'} size={20} color={colors.text.primary} />
                        )}
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={[s.ad, o.secili && { fontWeight: '700' }]}>{o.ad}</Text>
                        <Text style={s.altYazi} numberOfLines={1}>
                          {o.alt}
                        </Text>
                      </View>
                      {o.secili ? (
                        <Ikon name="checkmark" size={18} color={colors.text.primary} />
                      ) : o.sag ? (
                        <Text style={s.sag}>{o.sag}</Text>
                      ) : (
                        <Ikon name="chevron-forward" size={16} color={colors.text.secondary} />
                      )}
                    </PressScale>
                  </Animated.View>
                );
              })}
            </View>
          ))}
        </View>

        <PressScale style={s.kapat} onPress={kapatYumusak} accessibilityLabel={t('Kapat')}>
          <BlurView intensity={70} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <Ikon name="close" size={22} color={colors.text.primary} />
        </PressScale>
      </Animated.View>
      <UyariAlani />
      </Modal>
  );
}

// Menü kapalıyken bu bileşen hiçbir şey çizmez; ReactNode dönüş tipi için
export type _Bos = ReactNode;

const s = StyleSheet.create({
  alan: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: spacing.sm + 2, gap: spacing.md },
  panel: {
    alignSelf: 'stretch',
    borderRadius: 30,
    borderWidth: 1,
    borderColor: CIZGI,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  baslik: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: colors.text.primary, letterSpacing: -0.3 },
  alt: { ...typography.caption, color: colors.text.secondary },
  grup: { fontSize: 12, fontWeight: '600', color: colors.text.secondary, marginLeft: spacing.sm + 2, marginTop: 2 },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.sm + 2, paddingVertical: 10, borderRadius: 18 },
  satirSecili: { backgroundColor: DAIRE },
  daire: { width: 42, height: 42, borderRadius: 21, backgroundColor: DAIRE, alignItems: 'center', justifyContent: 'center' },
  sembol: { fontSize: 14, lineHeight: 17, fontWeight: '700', color: colors.text.primary, textAlign: 'center', includeFontPadding: false },
  sembolUzun: { fontSize: 10, lineHeight: 11, fontWeight: '800', letterSpacing: -0.2 },
  ad: { fontSize: 15, fontWeight: '500', color: colors.text.primary },
  altYazi: { fontSize: 12, color: colors.text.secondary },
  sag: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  kucukDaire: { width: 34, height: 34, borderRadius: 17, backgroundColor: DAIRE, alignItems: 'center', justifyContent: 'center' },
  kapat: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: CIZGI,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CAM,
  },
});
