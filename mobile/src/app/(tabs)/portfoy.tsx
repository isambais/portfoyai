import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Donut } from '@/components/donut';
import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import {
  mockAssetSeries,
  mockAutoDeposit,
  mockComparison,
  mockDataStatus,
  mockPerformance,
  mockPortfolio,
  mockPortfolios,
  mockRealHoldings,
  mockRiskMetrics,
  mockTotalDeposited,
  PERIODS,
} from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

// Renk YATIRIM TÜRÜNE bağlı, sıraya değil
const ASSET_CLASS_COLORS: Record<string, string> = {
  'Hisse (BIST)': colors.chart[0],
  'Mevduat / Fon': colors.chart[1],
  Altın: colors.chart[2],
  Döviz: colors.chart[3],
};

const MAX_WEIGHT = 40; // FR-045: tek yatırım sınırı

// FR-049: karşılaştırılabilecek yatırımlar
const COMPARE_ASSETS = ['Gram altın', 'USD', 'THYAO', 'GARAN', 'ASELS', 'BIMAS'];

// FR-051 / FR-052: rapor türleri
const REPORTS = [
  { key: 'csv', label: 'İşlem geçmişi (CSV)', icon: 'document-outline' as const },
  { key: 'xlsx', label: 'İşlem geçmişi (Excel)', icon: 'grid-outline' as const },
  { key: 'pdf', label: 'Portföy raporu (PDF)', icon: 'document-text-outline' as const },
];

// FR-043 + FR-044: risk ölçüleri ve sade açıklamaları
const RISK_ROWS = (m: typeof mockRiskMetrics) => [
  {
    key: 'vol',
    label: 'Oynaklık',
    value: formatPct(m.volatility),
    info: 'Portföyünün değerinin bir yılda ne kadar inip çıktığını gösterir. Yüksekse daha dalgalı demektir.',
  },
  {
    key: 'mdd',
    label: 'En büyük düşüş',
    value: '−' + formatPct(Math.abs(m.maxDrawdown)),
    info: 'Son bir yılda en yüksek noktadan yaşanan en büyük kayıp. Kötü bir dönemde ne kadar düşebileceğine dair fikir verir.',
  },
  {
    key: 'sharpe',
    label: 'Sharpe',
    value: m.sharpe.toLocaleString('tr-TR'),
    info: 'Aldığın her birim riske karşılık ne kadar getiri elde ettiğini ölçer. Faize göre hesaplanır; 1\'in üstü iyidir.',
  },
  {
    key: 'sortino',
    label: 'Sortino',
    value: m.sortino.toLocaleString('tr-TR'),
    info: 'Sharpe gibidir ama sadece aşağı yönlü dalgalanmayı risk sayar. Yükselişler "risk" sayılmaz.',
  },
  {
    key: 'var',
    label: 'Riskteki değer (%95)',
    value: formatTL(m.var95),
    info: '100 günün 95\'inde bir günlük kaybın bu tutarı aşmaması beklenir. Kötü bir gün için kaba bir sınırdır.',
  },
];

export default function PortfoyScreen() {
  const p = mockPortfolio;

  const [portfolioId, setPortfolioId] = useState(mockPortfolios[0].id); // FR-030
  const [sheet, setSheet] = useState<null | 'portfolio' | 'report'>(null); // hangi alt sayfa açık
  const [compareA, setCompareA] = useState('Gram altın'); // FR-049
  const [compareB, setCompareB] = useState('USD');

  const pf = mockPortfolios.find((x) => x.id === portfolioId)!;
  const isReal = pf.type === 'Gerçek'; // FR-038: gerçek portföyde kâr/zarar listesi
  const isUp = pf.dailyChange >= 0;
  const total = splitMoney(pf.totalValue);

  // Toplam kazanç: şimdiki değer − eklenen para
  const gain = p.totalValue - mockTotalDeposited;
  const gainPct = (gain / mockTotalDeposited) * 100;

  const [period, setPeriod] = useState<(typeof PERIODS)[number]['key']>('3A'); // FR-040
  const [selectedType, setSelectedType] = useState<string | null>(null); // donut seçimi
  const [openInfo, setOpenInfo] = useState<string | null>(null); // hangi ⓘ açık

  const days = PERIODS.find((x) => x.key === period)!.days;
  const perf = mockPerformance(days);
  const youVsAi = mockComparison[1].ret - mockComparison[0].ret; // AI − sen

  const typeHoldings = p.holdings.filter((h) => h.type === selectedType);
  const typePct = typeHoldings.reduce((s, h) => s + h.pct, 0);

  // FR-045: yoğunlaşma
  const biggest = [...p.holdings].sort((a, b) => b.pct - a.pct)[0];
  const concentrated = biggest.pct > MAX_WEIGHT;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── 1) ÜST SATIR ─────────────────────────── */}
          <View style={styles.topBar}>
            <Text style={styles.title}>Portföy</Text>
            <View style={styles.row}>
              <Pressable style={styles.circleBtn} accessibilityLabel="İşlem geçmişi" onPress={() => router.push('/islemler')}>
                <Ionicons name="time-outline" size={20} color={colors.text.primary} />
              </Pressable>
              <Pressable style={styles.circleBtn} accessibilityLabel="Rapor indir" onPress={() => setSheet('report')}>
                <Ionicons name="download-outline" size={20} color={colors.text.primary} />
              </Pressable>
            </View>
          </View>

          {/* ── 2) DEĞER ─────────────────────────────── */}
          <View style={styles.row}>
            <Pressable style={styles.pfPill} onPress={() => setSheet('portfolio')}>
              <Text style={styles.pfPillText}>{pf.name} ▾</Text>
            </Pressable>
            <Text style={[styles.typeTag, { color: isReal ? colors.warning.text : colors.accent.default }]}>{pf.type}</Text>
          </View>
          <View style={styles.valueRow}>
            <Text style={styles.bigNumber}>{total.main}</Text>
            <Text style={styles.cents}>{total.cents}</Text>
          </View>
          <View style={styles.row}>
            <View style={styles.outlinePill}>
              <Text style={[styles.outlinePillText, { color: isUp ? colors.positive.text : colors.negative.text }]}>
                {isUp ? '+' : '−'}
                {formatTL(Math.abs(pf.dailyChange))} bugün
              </Text>
            </View>
            <View style={styles.outlinePill}>
              <Text style={styles.outlinePillText}>
                Enflasyona karşı {p.realReturnPct >= 0 ? '▲' : '▼'} {formatPct(Math.abs(p.realReturnPct))}
              </Text>
            </View>
          </View>

          {/* Toplam kazanç: eklediğin para → şimdiki değer */}
          {!isReal && (
            <Text style={styles.gainLine}>
              Yatırdığın {formatTL(mockTotalDeposited)} → şimdi {formatTL(p.totalValue)} ·{' '}
              <Text style={{ color: gain >= 0 ? colors.positive.text : colors.negative.text, fontWeight: '700' }}>
                {gain >= 0 ? '+' : '−'}
                {formatTL(Math.abs(gain))} ({formatPct(Math.abs(Number(gainPct.toFixed(1))))})
              </Text>
            </Text>
          )}

          {/* FR-032: otomatik para ekleme planı */}
          {!isReal && mockAutoDeposit.active && (
            <View style={[styles.glass, styles.rowCard]}>
              <View style={styles.iconCircle}>
                <Ionicons name="repeat" size={18} color={colors.accent.default} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.bodyMedium}>
                  Her ayın {mockAutoDeposit.day}'inde {formatTL(mockAutoDeposit.amount)} ekleniyor
                </Text>
                <Text style={styles.caption}>Sonraki: {mockAutoDeposit.next}</Text>
              </View>
              <Text style={styles.link}>Düzenle</Text>
            </View>
          )}

          {/* FR-038: gerçek varlıklar, kâr/zarar */}
          {isReal && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Gerçek varlıkların</Text>
              <Text style={styles.caption}>Güncel fiyatla değeri ve aldığın fiyata göre kâr/zararın.</Text>
              {mockRealHoldings.map((h) => {
                const now = h.qty * h.price;
                const pl = (h.price - h.buyPrice) * h.qty;
                const plPct = ((h.price - h.buyPrice) / h.buyPrice) * 100;
                const up = pl >= 0;
                return (
                  <View key={h.asset} style={styles.holding}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{h.asset}</Text>
                      <Text style={styles.caption}>
                        {h.qty.toLocaleString('tr-TR')} {h.unit} · alış {formatTL(h.buyPrice)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.bodyMedium}>{formatTL(now)}</Text>
                      <Text style={[styles.caption, { color: up ? colors.positive.text : colors.negative.text, fontWeight: '700' }]}>
                        {up ? '+' : '−'}
                        {formatTL(Math.abs(pl))} ({formatPct(Math.abs(Number(plPct.toFixed(1))))})
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* ── 3) PERFORMANS GRAFİĞİ (FR-040, FR-042) ── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Nasıl gidiyor?</Text>
            </View>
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
            <LineChart
              series={[
                { name: 'Portföyün', values: perf.portfolio, color: colors.chart[0] },
                { name: 'BIST 100', values: perf.xu100, color: colors.chart[1] },
                { name: 'Enflasyon', values: perf.inflation, color: colors.text.secondary, dashed: true },
              ]}
            />
          </View>

          {/* ── 4) PARAN NEREDE? ──────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Paran nerede?</Text>
            <Donut
              data={p.allocation.map((x) => ({ ...x, color: ASSET_CLASS_COLORS[x.label] ?? colors.text.secondary }))}
              selected={selectedType}
              onSelect={setSelectedType}
            />
            {selectedType ? (
              <View style={styles.inner}>
                <View style={styles.rowBetween}>
                  <Text style={styles.bodyMedium}>{selectedType}</Text>
                  <Text style={styles.bodyMedium}>{formatTL((typePct / 100) * p.totalValue)}</Text>
                </View>
                {typeHoldings.map((h) => (
                  <View key={h.asset} style={styles.rowBetween}>
                    <Text style={styles.body}>{h.asset}</Text>
                    <Text style={styles.body}>
                      %{h.pct} · {formatTL((h.pct / 100) * p.totalValue)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.caption}>Ayrıntı için bir dilime ya da satıra dokun.</Text>
            )}
          </View>

          {/* ── 5) RİSK (FR-043, FR-044, FR-045) ───────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Riskin</Text>
            {/* FR-045 yoğunlaşma */}
            <View style={[styles.statusPill, { backgroundColor: concentrated ? colors.warning.background : colors.positive.background }]}>
              <Ionicons
                name={concentrated ? 'warning-outline' : 'checkmark-circle-outline'}
                size={16}
                color={concentrated ? colors.warning.text : colors.positive.text}
              />
              <Text style={[styles.statusText, { color: concentrated ? colors.warning.text : colors.positive.text }]}>
                {concentrated
                  ? `${biggest.asset} %${biggest.pct} ile çok ağır (sınır %${MAX_WEIGHT})`
                  : `Yoğunlaşma yok · en büyük pay %${biggest.pct} (sınır %${MAX_WEIGHT})`}
              </Text>
            </View>

            {RISK_ROWS(mockRiskMetrics).map((m) => (
              <View key={m.key} style={styles.metric}>
                <View style={styles.rowBetween}>
                  <Pressable style={styles.row} onPress={() => setOpenInfo(openInfo === m.key ? null : m.key)} hitSlop={6}>
                    <Text style={styles.body}>{m.label}</Text>
                    <Ionicons name="information-circle-outline" size={16} color={colors.text.secondary} />
                  </Pressable>
                  <Text style={styles.metricValue}>{m.value}</Text>
                </View>
                {openInfo === m.key && <Text style={styles.info}>{m.info}</Text>}
              </View>
            ))}
          </View>

          {/* ── FR-047: MODELİ DİNLESEYDİN? ─────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Modeli dinleseydin?</Text>
            <Text style={styles.body}>
              Son bir yılda AI portföyü senden{' '}
              <Text style={{ fontWeight: '700', color: youVsAi >= 0 ? colors.positive.text : colors.text.primary }}>
                {formatPct(Math.abs(Number(youVsAi.toFixed(1))))} {youVsAi >= 0 ? 'daha fazla' : 'daha az'}
              </Text>{' '}
              kazandırdı.
            </Text>
            <View style={styles.tableRow}>
              <Text style={[styles.th, { flex: 1 }]} />
              <Text style={styles.th}>Getiri</Text>
              <Text style={styles.th}>En büyük düşüş</Text>
              <Text style={styles.th}>Sharpe</Text>
            </View>
            {mockComparison.map((c, i) => (
              <View key={c.name} style={[styles.tableRow, i === 0 && styles.tableRowYou]}>
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.td}>{formatPct(c.ret)}</Text>
                <Text style={styles.td}>−{formatPct(Math.abs(c.mdd))}</Text>
                <Text style={styles.td}>{c.sharpe.toLocaleString('tr-TR')}</Text>
              </View>
            ))}
            <Text style={styles.caption}>Geçmiş sonuçlar geleceği garanti etmez.</Text>
          </View>

          {/* ── FR-049: İKİ YATIRIMI KARŞILAŞTIR ──────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>{compareA} mı, {compareB} mı?</Text>
            <Text style={styles.caption}>İki yatırım seç; ikisi de 100'den başlar ({PERIODS.find((x) => x.key === period)!.label}).</Text>
            {[
              { value: compareA, set: setCompareA, other: compareB, color: colors.chart[0] },
              { value: compareB, set: setCompareB, other: compareA, color: colors.chart[1] },
            ].map((row, ri) => (
              <ScrollView key={ri} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {COMPARE_ASSETS.filter((a) => a !== row.other).map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => row.set(a)}
                    style={[styles.chip, row.value === a && { backgroundColor: row.color, borderColor: row.color }]}
                  >
                    <Text style={[styles.chipText, row.value === a && { color: colors.text.inverse }]}>{a}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ))}
            <LineChart
              height={140}
              series={[
                { name: compareA, values: mockAssetSeries(compareA, days), color: colors.chart[0] },
                { name: compareB, values: mockAssetSeries(compareB, days), color: colors.chart[1] },
              ]}
            />
          </View>

          {/* ── 6) TÜM YATIRIMLAR ─────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Tüm yatırımların</Text>
            {[...p.holdings]
              .sort((a, b) => b.pct - a.pct)
              .map((h) => (
                <Pressable
                  key={h.asset}
                  style={styles.holding}
                  onPress={() => router.push({ pathname: '/varlik/[name]', params: { name: h.asset } })}
                >
                  <View style={[styles.dot, { backgroundColor: ASSET_CLASS_COLORS[h.type] }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium} numberOfLines={1}>
                      {h.asset}
                    </Text>
                    <Text style={styles.caption}>{h.type}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.bodyMedium}>{formatTL((h.pct / 100) * p.totalValue)}</Text>
                    <Text style={styles.caption}>%{h.pct}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.text.secondary} />
                </Pressable>
              ))}
          </View>

          <Pressable style={styles.ghostPill} onPress={() => router.navigate('/icgoruler')}>
            <Ionicons name="bulb-outline" size={18} color={colors.text.primary} />
            <Text style={styles.ghostPillText}>İÇGÖRÜLERİ GÖR</Text>
          </Pressable>

          {/* ── 7) ALT BİLGİ: FR-091, FR-094 ─────────── */}
          <Text style={styles.footer}>
            Gün sonu fiyatlarıdır, anlık değildir.{'\n'}
            Son güncelleme: {mockDataStatus.updatedAt} · Kaynak: {mockDataStatus.source}
          </Text>
        </ScrollView>
      </SafeAreaView>

      {/* Alt sayfa: portföy seçici (FR-030) ya da rapor (FR-051, FR-052) */}
      <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.overlay} onPress={() => setSheet(null)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          {sheet === 'portfolio' ? (
            <>
              <Text style={styles.cardHeading}>Portföylerin</Text>
              {mockPortfolios.map((x) => (
                <Pressable
                  key={x.id}
                  style={styles.sheetRow}
                  onPress={() => {
                    setPortfolioId(x.id);
                    setSheet(null);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{x.name}</Text>
                    <Text style={styles.caption}>
                      {x.type} · {formatTL(x.totalValue)}
                    </Text>
                  </View>
                  {x.id === portfolioId && <Ionicons name="checkmark-circle" size={22} color={colors.accent.default} />}
                </Pressable>
              ))}
            </>
          ) : (
            <>
              <Text style={styles.cardHeading}>Rapor indir</Text>
              {REPORTS.map((r) => (
                <Pressable key={r.key} style={styles.sheetRow} onPress={() => setSheet(null)}>
                  <View style={styles.iconCircle}>
                    <Ionicons name={r.icon} size={18} color={colors.accent.default} />
                  </View>
                  <Text style={[styles.bodyMedium, { flex: 1 }]}>{r.label}</Text>
                  <Ionicons name="download-outline" size={18} color={colors.text.secondary} />
                </Pressable>
              ))}
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  pfPill: { backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.sm + 4, paddingVertical: 4 },
  pfPillText: { ...typography.caption, fontWeight: '700', color: colors.text.primary },
  typeTag: { ...typography.caption, fontWeight: '700' },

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

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  inner: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.h2, color: colors.text.primary },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.08)', borderRadius: radius.full, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.full },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segmentTextActive: { color: colors.text.primary },

  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
  },
  statusText: { ...typography.caption, fontWeight: '600', flexShrink: 1 },
  metric: { paddingVertical: spacing.xs, gap: 4 },
  metricValue: { ...typography.bodyMedium, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  info: { ...typography.caption, color: colors.text.secondary, backgroundColor: colors.background.card, borderRadius: radius.sm, padding: spacing.sm },

  holding: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  dot: { width: 10, height: 10, borderRadius: radius.full },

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

  gainLine: { ...typography.caption, color: colors.text.secondary },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.accent.light,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  tableRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 6, paddingHorizontal: spacing.xs },
  tableRowYou: { backgroundColor: colors.accent.light, borderRadius: radius.sm },
  th: { ...typography.caption, fontSize: 11, color: colors.text.secondary, width: 62, textAlign: 'right' },
  td: { ...typography.caption, fontWeight: '600', color: colors.text.primary, width: 62, textAlign: 'right', fontVariant: ['tabular-nums'] },

  chips: { gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
  },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.background.card },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.card,
  },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
