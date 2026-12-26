import { t } from '@/i18n';
import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '@/theme';

// UC-17 risk analizi + UC-18 portföy sağlık kontrolü: portföy hakkında sade dilde bulgular.
export default function InsightsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.h2}>{t('İçgörüler')}</Text>
      <Text style={styles.caption}>{t('Bu ekran yakında tasarlanacak.')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.md, gap: spacing.sm, backgroundColor: colors.background.screen },
  h2: { ...typography.h2, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
