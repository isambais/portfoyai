import { type ReactNode, useEffect, useId } from 'react';
import { Pressable, type PressableProps, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors, sections, type SectionKey } from '@/theme';

// Uygulamanın ortak hareket parçaları. Hepsi telefonun "hareketi azalt" ayarına uyar.

// ── Appear: içerik ekrana aşağıdan yumuşakça yükselerek gelir ─────────
// index verilirse sırayla gelir (her biri 60 ms sonra): listeler ve kartlar için.
export function Appear({ children, index = 0, style }: { children: ReactNode; index?: number; style?: ViewStyle }) {
  return (
    <Animated.View
      style={style}
      entering={FadeInDown.delay(Math.min(index, 10) * 60)
        .springify()
        .damping(16)
        .reduceMotion(ReduceMotion.System)}
    >
      {children}
    </Animated.View>
  );
}

// ── PressScale: basınca küçülüp yaylanarak geri gelir ─────────────────
// Stil doğrudan basılabilir kutuya gider: genişlik/konum (yüzde, absolute) doğru çalışır.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PressScale({ children, style, scaleTo = 0.95, ...rest }: Omit<PressableProps, 'style'> & { children: ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number }) {
  const scale = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      style={[style, a]}
      onPressIn={(e) => {
        scale.value = withSpring(scaleTo, { damping: 15, stiffness: 400 });
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 9, stiffness: 260 });
        rest.onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}

// ── GradientFill: bulunduğu kutuyu soldan sağa renk geçişiyle doldurur ─
export function GradientFill({ from, to, radius = 0 }: { from: string; to: string; radius?: number }) {
  const id = 'g' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.4">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" rx={radius} ry={radius} fill={`url(#${id})`} />
    </Svg>
  );
}

// ── Shine: butonun üstünden ara ara geçen ışık şeridi ────────────────
export function Shine({ width = 320 }: { width?: number }) {
  const reduce = useReducedMotion();
  const x = useSharedValue(-90);
  useEffect(() => {
    if (reduce) return;
    x.value = withDelay(
      900,
      withRepeat(withSequence(withTiming(width + 90, { duration: 1300, easing: Easing.inOut(Easing.quad) }), withTiming(width + 90, { duration: 1700 }), withTiming(-90, { duration: 0 })), -1),
    );
  }, [reduce, width, x]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { skewX: '-20deg' }] }));
  if (reduce) return null;
  return <Animated.View pointerEvents="none" style={[st.shine, a]} />;
}

// ── Pulse: "yeni bir şey var" noktası, halka şeklinde atar ────────────
export function Pulse({ color, size = 8 }: { color: string; size?: number }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (!reduce) p.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1);
  }, [p, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ scale: 1 + p.value * 1.6 }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

// ── Breathe: ana butonun gölgesi yavaşça büyüyüp küçülür ──────────────
export function useBreathe(active = true) {
  const reduce = useReducedMotion();
  const b = useSharedValue(0);
  useEffect(() => {
    if (active && !reduce) b.value = withDelay(1200, withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true));
    else b.value = 0;
  }, [active, b, reduce]);
  return useAnimatedStyle(() => ({ shadowOpacity: 0.35 + b.value * 0.25, shadowRadius: 14 + b.value * 8 }));
}

// ── GradientButton: renk geçişli · basınca yaylanan · parlayan gölgeli ──
type Variant = 'gradient' | 'white' | 'soft' | 'off';
export function GradientButton({
  label,
  onPress,
  disabled,
  icon,
  section = 'home',
  variant = 'gradient',
  small,
  breathe,
  iconRight,
  style,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  icon?: ReactNode;
  section?: SectionKey;
  variant?: Variant;
  small?: boolean;
  breathe?: boolean; // ekranın asıl butonu: gölgesi nefes alır
  iconRight?: boolean; // simge yazının sağında (ör. "Devam et →")
  style?: ViewStyle;
}) {
  const c = sections[section];
  const v: Variant = disabled ? 'off' : variant;
  const glow = useBreathe(!!breathe && v === 'gradient');
  const h = small ? 44 : 56;
  return (
    <PressScale onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={style}>
      <Animated.View
        style={[
          st.btn,
          { height: h, borderRadius: h / 2 },
          v === 'gradient' && { shadowColor: c.a, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
          v === 'white' && st.white,
          v === 'soft' && { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: c.light },
          v === 'off' && { backgroundColor: colors.lineStrong },
          v === 'gradient' && glow,
        ]}
      >
        {v === 'gradient' && (
          <View style={[StyleSheet.absoluteFill, { borderRadius: h / 2, overflow: 'hidden' }]}>
            <GradientFill from={c.a} to={c.a2} />
            <Shine />
          </View>
        )}
        {!iconRight && icon}
        <Animated.Text style={[st.label, small && { fontSize: 14 }, { color: v === 'gradient' || v === 'off' ? '#FFFFFF' : v === 'soft' ? c.a : '#0F172A' }]}>{label}</Animated.Text>
        {iconRight && icon}
      </Animated.View>
    </PressScale>
  );
}

const st = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  white: { backgroundColor: colors.surface, shadowColor: '#0F172A', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  label: { fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  shine: { position: 'absolute', top: 0, bottom: 0, width: 60, backgroundColor: 'rgba(255,255,255,0.28)' },
});
