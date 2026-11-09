import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { RejectSheet, StatusBanner } from '@/components/reject-sheet';
import {
  type Confidence,
  mockBenefitHorizon,
  mockCorrelations,
  mockCostRates,
  mockExpectedBenefitTL,
  mockPortfolio,
  mockRecommendation,
  mockTransactions,
} from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { calcCost, calcTrades } from '@/utils/cost';
import { formatTL, splitMoney } from '@/utils/format';
import { recommendationHeadline } from '@/utils/recommendation';

// FR-054: güven → hap renkleri [yazı, zemin]
const CONFIDENCE_COLORS: Record<Confidence, [string, string]> = {
  Yüksek: [colors.positive.text, colors.positive.background],
  Orta: [colors.warning.text, colors.warning.background],
  Düşük: [colors.negative.text, colors.negative.background],
};

// FR-068 + NFR-053: teknik ajan adı → kullanıcı dili. Renkler grafik paletinden (durum renkleri değil).
const AGENTS: Record<string, { label: string; hint: string; color: string }> = {
  Trend: { label: 'Piyasanın yönü', hint: 'Fiyatların son dönemdeki hareketi', color: colors.chart[0] },
  Makro: { label: 'Ekonominin etkisi', hint: 'Enflasyon, faiz ve döviz', color: colors.chart[1] },
  Haber: { label: 'Haberlerin etkisi', hint: 'Son haberlerin olumlu ya da olumsuz tonu', color: colors.chart[2] },
  Risk: { label: 'Risk durumu', hint: 'Fiyatların ne kadar dalgalandığı', color: colors.chart[3] },
};

// FR-043 + NFR-053: korelasyon sayısı → sade cümle
const describeCorrelation = (v: number) =>
  v >= 0.5
    ? 'Son bir yılda çoğu zaman benzer yönde hareket etmiş.'
    : v >= 0.2
      ? 'Zaman zaman benzer yönde hareket etmiş.'
      : v > -0.2
        ? 'Birbirinden büyük ölçüde bağımsız hareket etmiş.'
        : 'Çoğu zaman ters yönde hareket etmiş.';

const MAX_WEIGHT = 40; // FR-053

export default function RecommendationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = mockRecommendation; // ileride: id ile backend'den

  // FR-053
  const total = r.weights.reduce((s, w) => s + w.to, 0);
  const maxWeight = Math.max(...r.weights.map((w) => w.to));
  const changed = r.weights.filter((w) => w.to !== w.from);
  const unchanged = r.weights.filter((w) => w.to === w.from);

  // FR-060
  const cost = calcCost(calcTrades(r.weights, mockPortfolio.totalValue), mockCostRates);
  const net = mockExpectedBenefitTL - cost.total;
  const netMoney = splitMoney(Math.abs(net));

  const [showDetails, setShowDetails] = useState(false);
  // FR-131: bu önerinin durumu (işlem geçmişindeki kayıt)
  const tx = mockTransactions.find((t) => t.id === (id ?? r.id));
  const [, refresh] = useState(0);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [justRejected, setJustRejected] = useState(false);
  const pending = !tx || tx.status === 'Bekliyor';

  // FR-130: reddet → durum "Reddedildi" + sebep. Gerçekte backend'e yazılır.
  function reject(reason: string | null) {
    if (tx) {
      tx.status = 'Reddedildi';
      tx.reason = reason ?? undefined;
      tx.cost = 0;
    }
    setRejectOpen(false);
    setJustRejected(true);
    refresh((n) => n + 1);
  }
  const [confText, confBg] = CONFIDENCE_COLORS[r.confidence];

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── ÜST SATIR: geri + güven ─────────────── */}
          <View style={styles.topBar}>
            <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel="Geri">
              <Ionicons name="arrow-back" size={20} color={colors.text.primary} />
            </Pressable>
            <View style={[styles.pillTag, { backgroundColor: confBg }]}>
              <Text style={[styles.pillTagText, { color: confText }]}>Güven: {r.confidence}</Text>
            </View>
          </View>

          {/* ── BÜYÜK CÜMLE + NEDEN (FR-057) ─────────── */}
          <Text style={styles.overline}>ÖNERİ · {r.date}</Text>
          <Text style={styles.headline}>{recommendationHeadline(r)}</Text>
          <Text style={styles.lead}>{r.explanation}</Text>
          {r.confidence === 'Düşük' && <Notice variant="warning" message="Model bu öneride kararsız." />}

          {/* ── TAHMİNİ KAZANÇ (FR-060) ───────────────── */}
          <View style={styles.hero}>
            <Text style={styles.label}>
              {mockBenefitHorizon} içinde tahmini kazanç · masraflar sonrası
            </Text>
            <View style={styles.valueRow}>
              <Text style={[styles.bigNumber, net < 0 && { color: colors.negative.text }]}>
                {net < 0 ? '−' : ''}
                {netMoney.main}
              </Text>
              <Text style={styles.cents}>{netMoney.cents}</Text>
            </View>
            <View style={styles.row}>
              <View style={styles.outlinePill}>
                <Text style={styles.outlinePillText}>Kazanç {formatTL(mockExpectedBenefitTL)}</Text>
              </View>
              <View style={styles.outlinePill}>
                <Text style={styles.outlinePillText}>Masraf −{formatTL(cost.total)}</Text>
              </View>
            </View>
            {net < 0 && <Notice variant="warning" message="Değişiklik yapmak maliyetli olabilir." />}
            <Text style={styles.caption}>Bu bir tahmindir, garanti değildir. Zarar da edebilirsin.</Text>
          </View>

          {/* ── DEĞİŞENLER: yana kayan kartlar (FR-056) ─ */}
          <Text style={styles.sectionTitle}>Değişenler</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
            {changed.map((w) => {
              const up = w.to > w.from;
              const diff = w.to - w.from;
              return (
                <View key={w.asset} style={styles.card}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {w.asset}
                  </Text>
                  <View style={[styles.tag, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                    <Text style={[styles.tagText, { color: up ? colors.positive.text : colors.negative.text }]}>
                      {up ? '↑' : '↓'} {up ? '+' : '−'}
                      {Math.abs(diff)} puan
                    </Text>
                  </View>
                  <Text style={styles.cardBig}>%{w.to}</Text>
                  <Text style={styles.caption}>dün %{w.from}</Text>
                </View>
              );
            })}
          </ScrollView>

          {/* Değişmeyenler: tek satırlık çipler */}
          <View style={styles.glass}>
            <Text style={styles.label}>Değişmeyenler</Text>
            <View style={styles.chips}>
              {unchanged.map((w) => (
                <View key={w.asset} style={styles.chip}>
                  <Text style={styles.chipText}>
                    {w.asset} %{w.to}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* ── NEDEN BU ÖNERİ? (FR-068) ──────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Öneriyi ne etkiledi?</Text>
            {/* Tek parça, bölümlü çubuk */}
            <View style={styles.stackBar}>
              {r.contributions.map((c) => (
                <View key={c.agent} style={{ flex: c.pct, backgroundColor: AGENTS[c.agent].color }} />
              ))}
            </View>
            {r.contributions.map((c) => {
              const a = AGENTS[c.agent];
              return (
                <View key={c.agent} style={styles.legendRow}>
                  <View style={[styles.dot, { backgroundColor: a.color }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{a.label}</Text>
                    <Text style={styles.caption}>{a.hint}</Text>
                  </View>
                  <Text style={styles.bodyMedium}>%{c.pct}</Text>
                </View>
              );
            })}
          </View>

          {/* ── YATIRIMLAR BİRBİRİNİ NASIL ETKİLİYOR? (FR-043) ── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Yatırımların birbirini nasıl etkiliyor?</Text>
            <Text style={styles.caption}>
              Farklı yönde hareket eden yatırımlara sahip olmak riskini dağıtır.
            </Text>
            {mockCorrelations.map((c) => (
              <View key={c.a + c.b} style={styles.pair}>
                <Text style={styles.bodyMedium}>
                  {c.a} · {c.b}
                </Text>
                <Text style={styles.body}>{describeCorrelation(c.value)}</Text>
              </View>
            ))}
          </View>

          {/* ── DETAYLAR (iki seviyeli anlatım) ───────── */}
          <Pressable style={styles.ghostPill} onPress={() => setShowDetails(!showDetails)}>
            <Text style={styles.ghostPillText}>DETAYLARI İNCELE</Text>
            <Ionicons name={showDetails ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.primary} />
          </Pressable>

          {showDetails && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Teknik bilgiler</Text>
              <Text style={styles.caption}>
                Model {r.modelVersion} · Öneri #{id} · Ağırlık toplamı %{total} · En yüksek %{maxWeight} (sınır %{MAX_WEIGHT})
              </Text>
              <Text style={styles.caption}>
                Ajan katkıları: {r.contributions.map((c) => `${c.agent} %${c.pct}`).join(' · ')}
              </Text>
              <Text style={styles.caption}>
                Masraf: komisyon {formatTL(cost.commission)} + kayma {formatTL(cost.slippage)}
              </Text>

              {/* FR-058: attention ısı haritası */}
              <Text style={[styles.cardHeading, { marginTop: spacing.sm }]}>Model hangi yatırımlara baktı?</Text>
              <Text style={styles.caption}>
                Satırdaki yatırıma karar verirken sütundakilere ne kadar dikkat etti (attention). Koyu = çok dikkat.
              </Text>
              <View style={styles.heatRow}>
                <View style={styles.heatLabel} />
                {r.attention.labels.map((l) => (
                  <Text key={l} style={[styles.heatHead, styles.heatCell]} numberOfLines={1}>
                    {l}
                  </Text>
                ))}
              </View>
              {r.attention.matrix.map((row, i) => (
                <View key={r.attention.labels[i]} style={styles.heatRow}>
                  <Text style={[styles.caption, styles.heatLabel]} numberOfLines={1}>
                    {r.attention.labels[i]}
                  </Text>
                  {row.map((v, j) => (
                    <View
                      key={j}
                      style={[styles.heatCell, styles.heatBox, { backgroundColor: colors.accent.default, opacity: 0.1 + v * 1.6 }]}
                    />
                  ))}
                </View>
              ))}
            </View>
          )}

          {/* ── BUTONLAR (FR-033, UC-53, FR-130) ─────── */}
          {pending ? (
            <>
              <Pressable
                style={styles.primaryPill}
                onPress={() => router.push({ pathname: '/onay/[id]', params: { id: r.id } })}
              >
                <Text style={styles.primaryPillText}>ÖNERİYİ UYGULA</Text>
              </Pressable>
              <Pressable
                style={styles.ghostPill}
                onPress={() => router.push({ pathname: '/duzenle/[id]', params: { id: r.id } })}
              >
                <Text style={styles.ghostPillText}>DÜZENLEYEREK UYGULA</Text>
                <Ionicons name="options-outline" size={18} color={colors.text.primary} />
              </Pressable>
              <Pressable style={styles.rejectBtn} onPress={() => setRejectOpen(true)}>
                <Ionicons name="close-circle-outline" size={18} color={colors.negative.text} />
                <Text style={styles.rejectText}>Bu öneriyi reddet</Text>
              </Pressable>
            </>
          ) : (
            tx && (
              <>
                <StatusBanner tx={tx} justNow={justRejected} />
                <Pressable style={styles.ghostPill} onPress={() => router.push('/islemler')}>
                  <Text style={styles.ghostPillText}>İŞLEM GEÇMİŞİNE GİT</Text>
                  <Ionicons name="arrow-forward" size={18} color={colors.text.primary} />
                </Pressable>
              </>
            )
          )}

          <Text style={styles.footer}>Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
      <RejectSheet visible={rejectOpen} onClose={() => setRejectOpen(false)} onReject={reject} />
    </View>
  );
}

const GLASS = 'rgba(255,255,255,0.75)'; // yarı saydam beyaz kart
const EDGE = 'rgba(30,41,59,0.06)'; // beyaz zeminde kaybolmasın diye ince çerçeve

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTag: { borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 6 },
  pillTagText: { ...typography.caption, fontWeight: '700' },

  overline: { ...typography.caption, letterSpacing: 0.8, color: colors.text.secondary, marginTop: spacing.sm },
  headline: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary },
  lead: { ...typography.body, color: colors.text.secondary },

  hero: { gap: spacing.sm, marginTop: spacing.sm },
  label: { ...typography.caption, color: colors.text.secondary },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },
  outlinePill: {
    borderWidth: 1,
    borderColor: colors.text.secondary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  outlinePillText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  sectionTitle: { ...typography.h2, color: colors.text.primary, marginTop: spacing.sm },
  cards: { gap: spacing.sm, paddingRight: spacing.lg },
  card: { width: 150, backgroundColor: GLASS, borderWidth: 1, borderColor: EDGE, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardTitle: { ...typography.bodyMedium, color: colors.text.primary },
  tag: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { ...typography.caption, fontWeight: '600' },
  cardBig: { fontSize: 32, lineHeight: 38, fontWeight: '300', color: colors.text.primary },

  glass: { backgroundColor: GLASS, borderWidth: 1, borderColor: EDGE, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { backgroundColor: colors.background.card, borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
  chipText: { ...typography.caption, color: colors.text.primary },

  stackBar: { flexDirection: 'row', height: 14, borderRadius: radius.full, overflow: 'hidden', gap: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },

  pair: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.md, gap: 2 },

  heatRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heatLabel: { width: 64 },
  heatCell: { flex: 1 },
  heatHead: { ...typography.caption, fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
  heatBox: { aspectRatio: 1, borderRadius: 4 },

  primaryPill: {
    backgroundColor: colors.primary.pressed,
    borderRadius: radius.full,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  primaryPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.inverse },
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
  rejectBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: spacing.sm + 2 },
  rejectText: { ...typography.bodyMedium, color: colors.negative.text },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
