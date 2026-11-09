import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockReportCard, mockTransactions } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL } from '@/utils/format';

// FR-131: her durumun rengi [yazı, zemin]
const STATUS_COLORS: Record<string, [string, string]> = {
  Bekliyor: [colors.accent.default, colors.accent.light],
  Uygulandı: [colors.positive.text, colors.positive.background],
  Düzenlendi: [colors.warning.text, colors.warning.background],
  Reddedildi: [colors.negative.text, colors.negative.background],
  'Süresi doldu': [colors.text.secondary, 'rgba(30,41,59,0.08)'],
  'Para ekleme': [colors.text.primary, colors.background.card],
};
const FILTERS = ['Tümü', 'Bekliyor', 'Uygulandı', 'Düzenlendi', 'Reddedildi', 'Süresi doldu', 'Para ekleme'];

// FR-036 işlem geçmişi + FR-137 karar karnesi (UC-25, UC-58)
export default function TransactionsScreen() {
  const [filter, setFilter] = useState('Tümü');
  const k = mockReportCard;
  const list = mockTransactions.filter((t) => filter === 'Tümü' || t.status === filter);

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="İşlem geçmişi" />

          {/* ── Karar karnesi (FR-137) ─────────────── */}
          <View style={styles.glass}>
            <Text style={styles.overline}>BU AYIN KARNESİ</Text>
            <Text style={styles.headline}>
              Modeli dinlemek bu ay sana {formatTL(k.modelVsYouTL)} kazandırdı.
            </Text>
            <View style={styles.statRow}>
              {[
                { n: k.applied, label: 'uyguladın', avg: k.appliedAvg, color: colors.positive.text },
                { n: k.edited, label: 'düzenledin', avg: k.editedAvg, color: colors.warning.text },
                { n: k.rejected, label: 'reddettin', avg: k.rejectedAvg, color: colors.negative.text, note: 'uygulasaydın' },
              ].map((x) => (
                <View key={x.label} style={styles.stat}>
                  <Text style={[styles.statNum, { color: x.color }]}>{x.n}</Text>
                  <Text style={styles.caption}>{x.label}</Text>
                  <Text style={styles.statAvg}>
                    {x.note ? `${x.note} ` : 'ort. '}+{formatPct(x.avg)}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* ── Süzgeç ───────────────────────────── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]}>
                <Text style={[styles.chipText, filter === f && { color: colors.text.inverse }]}>{f}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* ── Liste (FR-036) ────────────────────── */}
          <View style={styles.glass}>
            {list.length === 0 && <Text style={styles.caption}>Bu türde işlem yok.</Text>}
            {list.map((t, i) => {
              const [fg, bg] = STATUS_COLORS[t.status];
              const isRec = t.status !== 'Para ekleme';
              return (
                <Pressable
                  key={t.id}
                  style={[styles.item, i < list.length - 1 && styles.itemBorder]}
                  disabled={!isRec}
                  onPress={() => router.push({ pathname: '/oneri/[id]', params: { id: t.id } })}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.caption}>{t.date}</Text>
                    <View style={[styles.tag, { backgroundColor: bg }]}>
                      <Text style={[styles.tagText, { color: fg }]}>{t.status}</Text>
                    </View>
                  </View>
                  <Text style={styles.bodyMedium}>
                    {t.amount ? `${t.title} · ${formatTL(t.amount)}` : t.title}
                  </Text>
                  {/* FR-130 sebep + FR-062 "uygulasaydın" sonucu */}
                  {(t.reason || t.ifAppliedTL != null) && (
                    <View style={styles.extraRow}>
                      {t.reason && (
                        <View style={styles.reasonTag}>
                          <Text style={styles.reasonText}>{t.reason}</Text>
                        </View>
                      )}
                      {t.ifAppliedTL != null && (
                        <Text style={styles.caption}>
                          Uygulasaydın:{' '}
                          <Text style={{ fontWeight: '700', color: t.ifAppliedTL >= 0 ? colors.positive.text : colors.negative.text }}>
                            {t.ifAppliedTL >= 0 ? '+' : '−'}
                            {formatTL(Math.abs(t.ifAppliedTL))}
                          </Text>
                        </Text>
                      )}
                    </View>
                  )}
                  <View style={styles.rowBetween}>
                    <Text style={styles.caption}>
                      Masraf {formatTL(t.cost)} · Portföy {formatTL(t.value)}
                    </Text>
                    {isRec && <Ionicons name="chevron-forward" size={16} color={colors.text.secondary} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  extraRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  reasonTag: { borderWidth: 1, borderColor: colors.negative.background, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  reasonText: { fontSize: 12, color: colors.negative.text, fontWeight: '600' },
  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  overline: { ...typography.caption, letterSpacing: 0.8, color: colors.text.secondary },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '500', color: colors.text.primary },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  statNum: { fontSize: 28, lineHeight: 32, fontWeight: '300' },
  statAvg: { ...typography.caption, fontSize: 11, color: colors.text.secondary },

  chips: { gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  item: { paddingVertical: spacing.sm, gap: 4 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: colors.background.card },
  tag: { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { ...typography.caption, fontWeight: '700' },

  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
