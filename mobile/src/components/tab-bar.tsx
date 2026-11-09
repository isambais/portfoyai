import Ionicons from '@expo/vector-icons/Ionicons';
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme';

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
            <Pressable
              key={route.key}
              onPress={onPress}
              style={[styles.item, focused && styles.itemActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={title}
            >
              <Ionicons
                name={focused ? icon?.on : icon?.off}
                size={20}
                color={focused ? colors.text.inverse : colors.text.secondary}
              />
              {focused && (
                <Text style={styles.label} numberOfLines={1}>
                  {title}
                </Text>
              )}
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
  itemActive: { backgroundColor: colors.primary.pressed, paddingHorizontal: spacing.md },
  label: { ...typography.caption, fontWeight: '700', color: colors.text.inverse },
});
