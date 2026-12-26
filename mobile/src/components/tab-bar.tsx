import { BlurView } from 'expo-blur';
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Ikon, type IkonAdi } from '@/components/ikon';
import { colors, karanlik, spacing } from '@/theme';

type TabBarProps = MaterialTopTabBarProps;

// Her sekmenin simgesi (seçiliyken dolu) ve rengi: o sekmenin sayfasında kullanılan renk.
export const TAB_ICONS: Record<string, { on: IkonAdi; off: IkonAdi; renk: string; renkAcik: string }> = {
  index: { on: 'home', off: 'home-outline', renk: karanlik ? '#818CF8' : '#4F46E5', renkAcik: '#C7D2FE' },
  portfoy: { on: 'briefcase', off: 'briefcase-outline', renk: karanlik ? '#34D399' : '#059669', renkAcik: '#A7F3D0' },
  ai: { on: 'sparkles', off: 'sparkles-outline', renk: karanlik ? '#C084FC' : '#9333EA', renkAcik: '#E9D5FF' },
  simulator: { on: 'flask', off: 'flask-outline', renk: karanlik ? '#C6F432' : '#5F8A00', renkAcik: '#ECFCCB' },
  piyasa: { on: 'chart-line', off: 'chart-line-outline', renk: karanlik ? '#38BDF8' : '#0284C7', renkAcik: '#BAE6FD' },
};

// Çubuk sayfanın üstünde durduğu için sekme sayfalarının sonuna bu kadar boşluk konur (son içerik çubuğun altında kalmasın)
const CUBUK = 64; // 50 simge alanı + 12 iç boşluk + 2 kenar
export function useTabBosluk() {
  const insets = useSafeAreaInsets();
  return CUBUK + Math.max(insets.bottom, spacing.sm) + spacing.lg;
}

const hex = (h: string, o: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${o})`;
};

// Sistem tasarımı: sayfanın üstünde havada duran şeffaf, bulanık cam çubuk (çevresinde zemin yok, arkadan sayfa görünür), ince kenar. Seçili sekmenin arkasında
// o sekmenin renginde yumuşak bir hap var; sayfalar parmakla kaydırılırken hap da parmakla birlikte kayar ve rengi geçiş yapar.
export function FloatingTabBar(props: TabBarProps) {
  const { state, descriptors, emitter, navigateToTab, insets } = props;
  const position = (props as unknown as { position: Animated.AnimatedInterpolation<number> }).position;
  const [en, setEn] = useState(0);
  const n = state.routes.length;
  const w = (en - 12) / n; // iç boşluk (padding 6) düşülür
  const giris = state.routes.map((_, i) => i);
  const renkler = state.routes.map((r) => TAB_ICONS[r.name]?.renk ?? colors.text.primary);

  const kay = position?.interpolate({ inputRange: giris, outputRange: giris.map((i) => i * w), extrapolate: 'clamp' });
  const hapZemin = position?.interpolate({ inputRange: giris, outputRange: renkler.map((r) => hex(r, 0.16)), extrapolate: 'clamp' });
  const hapKenar = position?.interpolate({ inputRange: giris, outputRange: renkler.map((r) => hex(r, 0.35)), extrapolate: 'clamp' });

  return (
    <View style={[st.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      <View style={st.bar}>
        <BlurView intensity={karanlik ? 75 : 65} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={st.ic} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
          {en > 0 && kay && (
            <Animated.View
              pointerEvents="none"
              style={[st.hap, { width: w, transform: [{ translateX: kay }] }]}
            >
              <Animated.View style={[st.hapIc, { backgroundColor: hapZemin, borderColor: hapKenar }]} />
            </Animated.View>
          )}
          {state.routes.map((route, i) => {
            const focused = state.index === i;
            const title = descriptors[route.key].options.title ?? route.name;
            const t = TAB_ICONS[route.name];
            // bu sekmeye ne kadar yakınız (0…1): sayfa kaydırılırken anlık değişir
            const aktif = position?.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
            const onPress = () => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            };
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                style={st.item}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={title}
              >
                {/* Simgeler de kaydırmayla birlikte geçiş yapar: gri çizgi simge söner, renkli dolu simge belirir ve hafif büyür */}
                <Animated.View style={{ opacity: aktif ? Animated.subtract(1, aktif) : focused ? 0 : 1 }}>
                  <Ikon name={t?.off ?? 'ellipse'} size={24} color={colors.text.secondary} />
                </Animated.View>
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    st.ortala,
                    {
                      opacity: aktif ?? (focused ? 1 : 0),
                      transform: [{ scale: aktif ? aktif.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.08] }) : 1 }],
                    },
                  ]}
                >
                  <Ikon name={t?.on ?? 'ellipse'} size={24} weight="fill" color={t?.renk ?? colors.text.primary} />
                </Animated.View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  // absolute: çubuk sayfaların üstünde durur, arkasında zemin yok
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg, backgroundColor: 'transparent' },
  bar: {
    borderRadius: 28,
    overflow: 'hidden',
    // iOS'ta bulanıklık arkada; Android'de bulanıklık yoksa da yarı saydam kalır
    backgroundColor: karanlik ? (Platform.OS === 'android' ? 'rgba(18,18,22,0.8)' : 'rgba(18,18,22,0.45)') : 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)',
    shadowColor: '#000',
    shadowOpacity: karanlik ? 0.35 : 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  ic: { flexDirection: 'row', padding: 6 },
  hap: { position: 'absolute', top: 6, bottom: 6, left: 6, paddingHorizontal: 3 },
  hapIc: { flex: 1, borderRadius: 22, borderWidth: 1 },
  item: { flex: 1, height: 50, alignItems: 'center', justifyContent: 'center' },
  ortala: { alignItems: 'center', justifyContent: 'center' },
});
