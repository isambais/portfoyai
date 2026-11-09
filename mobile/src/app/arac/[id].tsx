import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { colors, spacing, typography } from '@/theme';

// Simülatör araçları: backtest, ikiz, stres, lab, masraf. Her biri sırayla tasarlanacak.
const TITLES: Record<string, string> = {
  backtest: 'Backtest',
  ikiz: 'Ya şöyle yapsaydım?',
  stres: 'Stres testi',
  lab: 'Ajan laboratuvarı',
  masraf: 'Masraf hesapla',
};

export default function ToolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1, padding: spacing.lg, gap: spacing.md }} edges={['top']}>
        <ScreenHeader title={TITLES[id] ?? 'Araç'} />
        <Text style={styles.caption}>Bu araç yakında tasarlanacak.</Text>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  caption: { ...typography.caption, color: colors.text.secondary },
});
