import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import { ScreenHeader } from '@/components/screen-header';
import { mockAssetInfo, mockAssetSeries, mockPortfolio, PERIODS } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

// Yatırım detay: fiyat grafiği, sendeki payı, AI'nin bu yatırıma verdiği ağırlığın geçmişi
export default function AssetDetailScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const info = mockAssetInfo[name] ?? { price: 0, weightHistory: [] };
  const holding = mockPortfolio.holdings.find((h) => h.asset === name);

  const [period, setPeriod] = useState<(typeof PERIODS)[number]['key']>('3A');
  const [favorite, setFavorite] = useState(false); // FR-048
  const days = PERIODS.find((x) => x.key === period)!.days;
  const series = mockAssetSeries(name, days);
  const change = series[series.length - 1] - 100; // dönem başına göre % değişim
  const price = splitMoney(info.price);
  const maxW = Math.max(...info.weightHistory, 1);

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader
            title={name}
            right={
              <Pressable onPress={() => setFavorite(!favorite)} hitSlop={8} accessibilityLabel="Favorilere ekle">
                <Ionicons name={favorite ? 'star' : 'star-outline'} size={22} color={favorite ? colors.warning.text : colors.text.primary} />
              </Pressable>
            }
          />

          {/* Fiyat */}
          <Text style={styles.label}>Gün sonu fiyatı</Text>
          <View style={styles.valueRow}>
            <Text style={styles.bigNumber}>{price.main}</Text>
            <Text style={styles.cents}>{price.cents}</Text>
          </View>
          <View style={[styles.tag, { backgroundColor: change >= 0 ? colors.positive.background : colors.negative.background }]}>
            <Text style={[styles.tagText, { color: change >= 0 ? colors.positive.text : colors.negative.text }]}>
              {change >= 0 ? '↑' : '↓'} {formatPct(Math.abs(Number(change.toFixed(1))))} ({PERIODS.find((x) => x.key === period)!.label})
            </Text>
          </View>

          {/* Fiyat grafiği */}
          <View style={styles.glass}>
            <View style={styles.segment}>
              {PERIODS.map((x) => (
                <Pressable
                  key={x.key}
                  style={[styles.segmentItem, period === x.key && styles.segmentActive]}
                  onPress={() => setPeriod(x.key)}
                >
                  <Text style={[styles.segmentText, period === x.key && styles.segmentTextActive]}>{x.label}</Text>
                </Pressable>
              ))}
            </View>
            <LineChart series={[{ name, values: series, color: colors.chart[0] }]} height={150} />
          </View>

          {/* Sendeki payı */}
          {holding && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Sende</Text>
              <View style={styles.rowBetween}>
                <Text style={styles.body}>Portföydeki payı</Text>
                <Text style={styles.bodyMedium}>%{holding.pct}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.body}>Değeri</Text>
                <Text style={styles.bodyMedium}>{formatTL((holding.pct / 100) * mockPortfolio.totalValue)}</Text>
              </View>
            </View>
          )}

          {/* AI'nin bu yatırıma verdiği ağırlık (son 8 öneri) */}
          {info.weightHistory.length > 0 && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>AI bu yatırıma ne kadar yer verdi?</Text>
              <Text style={styles.caption}>Son 8 önerideki ağırlığı. En sağdaki bugünkü öneri.</Text>
              <View style={styles.bars}>
                {info.weightHistory.map((w, i) => {
                  const last = i === info.weightHistory.length - 1;
                  return (
                    <View key={i} style={styles.barCol}>
                      <Text style={[styles.barValue, last && { color: colors.text.primary, fontWeight: '700' }]}>%{w}</Text>
                      <View
                        style={[
                          styles.bar,
                          { height: 8 + (w / maxW) * 72, backgroundColor: last ? colors.chart[0] : colors.accent.light },
                        ]}
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* İşlemler */}
          <View style={styles.row}>
            <Pressable style={[styles.ghostPill, { flex: 1 }]}>
              <Ionicons name="repeat-outline" size={18} color={colors.text.primary} />
              <Text style={styles.ghostPillText}>AL / SAT</Text>
            </Pressable>
            <Pressable style={[styles.ghostPill, { flex: 1 }]}>
              <Ionicons name="alarm-outline" size={18} color={colors.text.primary} />
              <Text style={styles.ghostPillText}>ALARM KUR</Text>
            </Pressable>
          </View>

          <Text style={styles.footer}>Gün sonu fiyatlarıdır, anlık değildir. Yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  label: { ...typography.caption, color: colors.text.secondary, marginTop: spacing.sm },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },
  tag: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  tagText: { ...typography.caption, fontWeight: '700' },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.h2, color: colors.text.primary },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.08)', borderRadius: radius.full, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.full },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segmentTextActive: { color: colors.text.primary },

  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 104 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barValue: { fontSize: 10, color: colors.text.secondary },

  ghostPill: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(30,41,59,0.08)',
    borderRadius: radius.full,
    paddingVertical: spacing.md,
  },
  ghostPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
