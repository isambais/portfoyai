import { t } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/theme';

// Yeni tasarımdaki alt ekranların üst satırı: yuvarlak geri butonu + başlık + (isteğe bağlı) sağda bir şey
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.bar}>
      <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel={t('Geri')}>
        <Ikon name="arrow-back" size={20} color={colors.text.primary} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '500', color: colors.text.primary },
  right: { minWidth: 40, alignItems: 'flex-end' },
});
