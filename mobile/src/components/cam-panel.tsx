// Alttan açılan cam panel — Ana Sayfa'daki + menüsünün tasarımı: arka plan bulanıklaşır, panel alttan yaylanarak gelir,
// altta yuvarlak kapat düğmesi. Panel ekranın üstünden taşmaz (çentik + kapat düğmesi düşülür), içerik içeride kayar.
import { t } from '@/i18n';
import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { colors, karanlik, spacing } from '@/theme';

const CAM = karanlik ? 'rgba(20,20,24,0.84)' : 'rgba(255,255,255,0.9)';
const CIZGI = karanlik ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';

// sabit: panelin boyu içerikle değişmez (arama listesi gibi süzülen içerikte panel zıplamasın)
export function CamPanel({
  acik,
  onKapat,
  onAcildi,
  sabit,
  children,
}: {
  acik: boolean;
  onKapat: () => void;
  onAcildi?: () => void;
  sabit?: boolean;
  children: ReactNode;
}) {
  const kenar = useSafeAreaInsets();
  const azHareket = useReducedMotion();
  const EKRAN = Dimensions.get('window').height;
  // Panel açılınca ekrandaki yeri ölçülür ve oraya kilitlenir (üstten sabit): klavye açılınca da kapanınca da
  // hiç kıpırdamaz. Klavyenin altında kalan kısım panelin içinde kayar (içerideki ScrollView klavyeye göre boşluk bırakır).
  const ustBosluk = kenar.top + spacing.sm;
  const enFazla = Math.max(160, EKRAN - ustBosluk - kenar.bottom - spacing.md - 56 - spacing.md);
  const [kilitUst, setKilitUst] = useState<number | null>(null);
  useEffect(() => {
    if (!acik) setKilitUst(null);
  }, [acik]);
  // sabit panel: boyu ve yeri açılışta bir kez hesaplanır, üstten sabitlenir; klavye açılınca hiç oynamaz
  const sabitBoy = Math.min(EKRAN * 0.7, EKRAN - ustBosluk - kenar.bottom - spacing.md - 56 - spacing.md);
  const sabitUst = EKRAN - kenar.bottom - spacing.md - 56 - spacing.md - sabitBoy;
  const y = useSharedValue(EKRAN);
  const zemin = useSharedValue(0);
  useEffect(() => {
    if (!acik) return;
    onAcildi?.();
    y.value = azHareket ? 0 : EKRAN;
    zemin.value = 0;
    y.value = azHareket ? 0 : withSpring(0, { damping: 20, stiffness: 190, mass: 0.9 });
    zemin.value = withTiming(1, { duration: 220 });
  }, [acik]);
  const panelStil = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const zeminStil = useAnimatedStyle(() => ({ opacity: zemin.value }));
  const kapat = () => {
    if (azHareket) return onKapat();
    y.value = withTiming(EKRAN, { duration: 240 });
    zemin.value = withTiming(0, { duration: 240 });
    setTimeout(onKapat, 250);
  };
  return (
    <Modal visible={acik} transparent animationType="none" statusBarTranslucent onRequestClose={kapat}>
      <Animated.View style={[StyleSheet.absoluteFill, zeminStil]}>
        <BlurView intensity={karanlik ? 80 : 60} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: karanlik ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.2)' }]} onPress={kapat} />
      </Animated.View>
      {sabit ? (
        <Animated.View style={[s.alanIc, { position: 'absolute', left: 0, right: 0, top: sabitUst }, panelStil]} pointerEvents="box-none">
          <View style={[s.panel, { height: sabitBoy }]}>
            <BlurView intensity={karanlik ? 70 : 50} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: CAM }]} />
            {children}
          </View>
          <PressScale style={s.kapat} onPress={kapat} accessibilityLabel={t('Kapat')}>
            <BlurView intensity={70} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Ikon name="close" size={22} color={colors.text.primary} />
          </PressScale>
        </Animated.View>
      ) : (
      <View style={s.alan} pointerEvents="box-none">
        <Animated.View
          style={[
            s.alanIc,
            kilitUst == null ? { position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: kenar.bottom + spacing.md } : { position: 'absolute', left: 0, right: 0, top: kilitUst },
            panelStil,
          ]}
          onLayout={(e) => kilitUst == null && setKilitUst(e.nativeEvent.layout.y)}
          pointerEvents="box-none"
        >
          <View style={[s.panel, { maxHeight: enFazla }]}>
            <BlurView intensity={karanlik ? 70 : 50} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: CAM }]} />
            {children}
          </View>
          <PressScale style={s.kapat} onPress={kapat} accessibilityLabel={t('Kapat')}>
            <BlurView intensity={70} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Ikon name="close" size={22} color={colors.text.primary} />
          </PressScale>
        </Animated.View>
      </View>
      )}
      <UyariAlani />
      </Modal>
  );
}

const s = StyleSheet.create({
  alan: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  alanIc: { alignItems: 'center', paddingHorizontal: spacing.sm + 2, gap: spacing.md },
  panel: { alignSelf: 'stretch', borderRadius: 30, borderWidth: 1, borderColor: CIZGI, overflow: 'hidden', padding: spacing.md, gap: spacing.sm },
  kapat: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: CIZGI, alignItems: 'center', justifyContent: 'center', backgroundColor: CAM },
});
