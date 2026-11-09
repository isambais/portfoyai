import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockDataSources, mockModelInfo } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

// UC-36: Veri güncelliği ve kaynağı (Must). NFR-025: günlük veri tamlığı ≥ %98
export default function DataScreen() {
  const stale = mockDataSources.filter((d) => d.status === 'stale');
  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Veri ve model" />
          <Text style={styles.lead}>AI'nin kullandığı veriler nereden geliyor, en son ne zaman güncellendi?</Text>

          {stale.length > 0 && (
            <Notice
              variant="warning"
              message={`${stale.map((s) => s.name).join(', ')} bir süredir güncellenmedi. Öneriler son bilinen değerlerle hesaplanıyor.`}
            />
          )}

          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Veri kaynakları</Text>
            {mockDataSources.map((d) => {
              const ok = d.status === 'ok';
              const full = d.completeness >= 98;
              return (
                <View key={d.name} style={styles.srcRow}>
                  <Ionicons name={ok ? 'checkmark-circle' : 'time'} size={20} color={ok ? colors.positive.text : colors.warning.text} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.bodyMedium}>{d.name}</Text>
                      <Text style={[styles.small, !ok && { color: colors.warning.text, fontWeight: '700' }]}>{d.updated}</Text>
                    </View>
                    <Text style={styles.small}>{d.source}</Text>
                    <View style={styles.track}>
                      <View style={[styles.bar, { width: `${d.completeness}%`, backgroundColor: full ? colors.positive.text : colors.warning.text }]} />
                    </View>
                    <Text style={styles.small}>
                      Eksiksiz veri: %{d.completeness.toString().replace('.', ',')}
                      {!full && ' · hedefin (%98) altında'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Model</Text>
            {[
              ['Sürüm', mockModelInfo.version],
              ['Son eğitim', mockModelInfo.trainedAt],
              ['Gördüğü son veri', mockModelInfo.dataUntil],
              ['Sonraki eğitim', mockModelInfo.nextTraining],
            ].map(([k, v]) => (
              <View key={k} style={styles.kv}>
                <Text style={styles.body}>{k}</Text>
                <Text style={styles.bodyMedium}>{v}</Text>
              </View>
            ))}
            <Text style={styles.small}>
              Model her ay yeni verilerle yeniden eğitilir. Eğitimden sonraki günlerde öneriler, modelin daha önce görmediği verilerle üretilir.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lead: { ...typography.body, color: colors.text.secondary },
  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  srcRow: { flexDirection: 'row', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden', marginTop: 4 },
  bar: { height: 6, borderRadius: 3 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  body: { ...typography.body, color: colors.text.secondary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
