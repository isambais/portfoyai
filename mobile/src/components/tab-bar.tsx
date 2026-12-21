import Ionicons from '@expo/vector-icons/Ionicons';
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { GradientFill } from '@/components/motion';
import { colors, radius, sections, type SectionKey, spacing, typography } from '@/theme';

// Seçili sekmenin rengi: her bölüm kendi renginde parlar
const TAB_SECTION: Record<string, SectionKey> = { index: 'home', portfoy: 'home', ai: 'ai', simulator: 'sim', piyasa: 'market' };

type IconName = ComponentProps<typeof Ionicons>['name'];
// Kaydırmalı sekmelerin (TopTabs) tabBar'a verdiği bilgiler: hangi sekme seçili, nasıl geçilir...
type TabBarProps = MaterialTopTabBarProps;

// Her sekmenin simgesi: seçiliyken dolu, değilken çizgi
export const TAB_ICONS: Record<string, { on: IconName; off: IconName }> = {
  index: { on: 'home', off: 'home-outline' },
  portfoy: { on: 'briefcase', off: 'briefcase-outline' },
  simulator: { on: 'flask', off: 'flask-outline' },
  piyasa: { on: 'stats-chart', off: 'stats-chart-outline' },
  ai: { on: 'sparkles', off: 'sparkles-outline' },
};

// Havada duran hap şeklinde alt menü. Seçili sekme koyu hap (simge + yazı), diğerleri sadece simge.
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      <View style={styles.bar}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          const icon = TAB_ICONS[route.name];

          const onPress = () => {
            // Önce "sekmeye basıldı" olayını yay; bir ekran bunu engellemediyse geç
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable key={route.key} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={title}>
            <Animated.View
              layout={LinearTransition.springify().damping(14)}
              style={[styles.item, focused && styles.itemActive, focused && { shadowColor: sections[TAB_SECTION[route.name] ?? 'home'].a }]}
            >
              {focused && (
                <Animated.View entering={ZoomIn.springify().damping(12)} style={[StyleSheet.absoluteFill, { borderRadius: radius.full, overflow: 'hidden' }]}>
                  <GradientFill from={sections[TAB_SECTION[route.name] ?? 'home'].a} to={sections[TAB_SECTION[route.name] ?? 'home'].a2} />
                </Animated.View>
              )}
              <Ionicons
                name={focused ? icon?.on : icon?.off}
                size={20}
                color={focused ? colors.text.inverse : colors.text.secondary}
              />
              {focused && (
                <Animated.Text entering={FadeIn.delay(80)} style={styles.label} numberOfLines={1}>
                  {title}
                </Animated.Text>
              )}
            </Animated.View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, backgroundColor: colors.background.screen },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(30,41,59,0.06)',
    // hafif gölge: havada duruyormuş gibi
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  item: {
    height: 46,
    minWidth: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: spacing.sm + 4,
  },
  // Seçili hap: renk geçişli dolgu (GradientFill) + kendi renginde parlayan gölge
  itemActive: { paddingHorizontal: spacing.md, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  label: { ...typography.caption, fontWeight: '700', color: colors.text.inverse },
});
