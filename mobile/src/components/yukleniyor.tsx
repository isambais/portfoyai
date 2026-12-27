// Uygulamanın yükleme simgesi: yedi renkli, yuvarlak köşeli kare yan yana; sırayla yavaşça parlıyor (sakin dalga).
// React Native'in ActivityIndicator'ı ile aynı adla ve aynı özelliklerle (size, color, style) kullanılır;
// bütün ekranlar bunu kullanır. Renkler sabittir (beyaz, sarı, amber, pembe, kırmızı, mor, menekşe); color yok sayılır.
import { t as tx } from '@/i18n';
import { useEffect } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const RENKLER = ['#FAFAFA', '#FFCC00', '#F9AE00', '#FF3B66', '#E00034', '#8B30FF', '#6A2BE0'];
const SURE = 700; // bir karenin parlama süresi (ms) — yavaş ve sakin
const ARA = 120; // kareler arası gecikme (ms)

function Kare({ i, boy, azHareket }: { i: number; boy: number; azHareket: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (azHareket) {
      t.value = 0.5;
      return;
    }
    const tur = RENKLER.length * ARA + SURE; // bir dalganın toplam süresi
    t.value = withDelay(
      i * ARA,
      withRepeat(
        withSequence(
          withTiming(1, { duration: SURE / 2, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: SURE / 2, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: tur - SURE }), // diğer kareler zıplarken bekle
        ),
        -1,
      ),
    );
    return () => cancelAnimation(t);
  }, [azHareket]);
  const stil = useAnimatedStyle(() => ({
    // büyüyüp küçülme yok: yalnız hafif parlama ve çok küçük bir yükselme (göz yormasın)
    opacity: 0.35 + t.value * 0.65,
    transform: [{ translateY: -t.value * boy * 0.25 }],
  }));
  return (
    <Animated.View
      style={[
        { width: boy, height: boy, borderRadius: boy * 0.18, backgroundColor: RENKLER[i], shadowColor: RENKLER[i], shadowOpacity: 0.7, shadowRadius: boy * 0.4, shadowOffset: { width: 0, height: 0 } },
        stil,
      ]}
    />
  );
}

export function ActivityIndicator({
  size = 'small',
  style,
  accessibilityLabel = tx('Yükleniyor'),
}: {
  size?: 'small' | 'large' | number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  animating?: boolean;
}) {
  const azHareket = useReducedMotion();
  // small: düğme içinde de sığsın; large: sayfa ortası
  const boy = typeof size === 'number' ? Math.max(3, size / 3) : size === 'large' ? 11 : 6;
  const ara = boy * 0.55;
  return (
    <View
      style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ara, paddingVertical: boy * 0.7, alignSelf: 'center' }, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
    >
      {RENKLER.map((_, i) => (
        <Kare key={i} i={i} boy={boy} azHareket={azHareket} />
      ))}
    </View>
  );
}

export const Yukleniyor = ActivityIndicator;
