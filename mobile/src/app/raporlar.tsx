import Ionicons from '@expo/vector-icons/Ionicons';
import { useId, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockMonthlyReports } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';

type Report = (typeof mockMonthlyReports)[number];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}%${Math.abs(v).toFixed(1).replace('.', ',')}`;
const tl = (v: number) => (v >= 0 ? '+' : '−') + formatTL0(Math.abs(v));

const RANGES = ['Bu ay', 'Son 3 ay', 'Tümü'] as const;
const EXPORTS: { key: string; label: string; sub: string; icon: IconName; fr: string }[] = [
  { key: 'pdf', label: 'Portföy raporu', sub: 'PDF · özet, grafik ve metrikler', icon: 'document-text-outline', fr: 'FR-052' },
  { key: 'xlsx', label: 'İşlem geçmişi', sub: 'Excel · tüm alım-satımlar', icon: 'grid-outline', fr: 'FR-051' },
  { key: 'csv', label: 'İşlem geçmişi', sub: 'CSV · başka programlarda açmak için', icon: 'code-download-outline', fr: 'FR-051' },
];

// FR-051 / FR-052 / FR-117
export default function ReportsScreen() {
  const latest = mockMonthlyReports[0];
  const [preview, setPreview] = useState<Report | null>(null);
  const [weekly, setWeekly] = useState(true);
  const [range, setRange] = useState<(typeof RANGES)[number]>('Bu ay');
  const [exportState, setExportState] = useState<Record<string, 'idle' | 'busy' | 'done'>>({});
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'rp' + useId().replace(/:/g, '');

  // Dışa aktarma: "hazırlanıyor" → "indirildi" (gerçekte dosya backend'de üretilir)
  const doExport = (k: string) => {
    setExportState((s) => ({ ...s, [k]: 'busy' }));
    setTimeout(() => setExportState((s) => ({ ...s, [k]: 'done' })), 1200);
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Raporlarım" />
          <Text style={styles.lead}>Her ayın özeti, geçmiş raporların ve verilerini dışa aktarma.</Text>

          {/* ── BU AYIN RAPORU ───────────────────── */}
          <View style={styles.hero} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#0F172A" />
                  <Stop offset="1" stopColor="#312E81" />
                </LinearGradient>
              </Defs>
              <Rect width={hero.w} height={hero.h} rx={24} fill={`url(#${gid})`} />
            </Svg>
            <View style={styles.rowBetween}>
              <Text style={styles.heroOver}>{latest.month.toLocaleUpperCase('tr-TR')} RAPORU</Text>
              <View style={styles.newPill}>
                <Text style={styles.newText}>YENİ</Text>
              </View>
            </View>
            <Text style={styles.heroBig}>{pct(latest.ret)}</Text>
            <Text style={styles.heroSub}>Portföyün bu ay {tl(latest.retTL)} değişti.</Text>

            {/* Kıyas: BIST ve enflasyon */}
            <View style={styles.cmpRow}>
              <Compare label="BIST 100" v={latest.bist} mine={latest.ret} />
              <Compare label="Enflasyon" v={latest.infl} mine={latest.ret} />
            </View>

            {/* AI kararları */}
            <View style={styles.decRow}>
              <Dec n={latest.applied} label="uygulandı" color="#6EE7B7" />
              <Dec n={latest.edited} label="düzenlendi" color="#FDE68A" />
              <Dec n={latest.rejected} label="reddedildi" color="#FCA5A5" />
            </View>

            <View style={styles.heroBtns}>
              <Pressable style={styles.heroPrimary} onPress={() => setPreview(latest)}>
                <Ionicons name="eye-outline" size={16} color={colors.primary.pressed} />
                <Text style={styles.heroPrimaryText}>Raporu aç</Text>
              </Pressable>
              <Pressable style={styles.heroGhost} onPress={() => doExport('pdf')}>
                <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                <Text style={styles.heroGhostText}>Paylaş</Text>
              </Pressable>
            </View>
          </View>

          {/* ── GEÇMİŞ RAPORLAR ───────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Geçmiş raporlar</Text>
            {mockMonthlyReports.slice(1).map((r) => (
              <Pressable key={r.id} style={styles.histRow} onPress={() => setPreview(r)}>
                <View style={styles.fileIcon}>
                  <Ionicons name="document-text" size={18} color={colors.accent.default} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bodyMedium}>{r.month}</Text>
                  <Text style={styles.small}>
                    {r.applied + r.edited + r.rejected} AI kararı · BIST {pct(r.bist)}
                  </Text>
                </View>
                <View style={[styles.retPill, { backgroundColor: r.ret >= 0 ? colors.positive.background : colors.negative.background }]}>
                  <Text style={[styles.retText, { color: r.ret >= 0 ? colors.positive.text : colors.negative.text }]}>{pct(r.ret)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.text.secondary} />
              </Pressable>
            ))}
          </View>

          {/* ── DIŞA AKTAR (FR-051 / FR-052) ───────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Dışa aktar</Text>
            <View style={styles.segment}>
              {RANGES.map((r) => (
                <Pressable key={r} style={[styles.segItem, range === r && styles.segActive]} onPress={() => setRange(r)}>
                  <Text style={[styles.segText, range === r && styles.segTextActive]}>{r}</Text>
                </Pressable>
              ))}
            </View>
            {EXPORTS.map((e) => {
              const st = exportState[e.key] ?? 'idle';
              return (
                <Pressable key={e.key} style={styles.expRow} onPress={() => st === 'idle' && doExport(e.key)}>
                  <View style={styles.fileIcon}>
                    <Ionicons name={e.icon} size={18} color={colors.accent.default} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{e.label}</Text>
                    <Text style={styles.small}>{e.sub}</Text>
                  </View>
                  <View style={[styles.expBtn, st === 'done' && { backgroundColor: colors.positive.background }]}>
                    <Ionicons
                      name={st === 'done' ? 'checkmark' : st === 'busy' ? 'hourglass-outline' : 'download-outline'}
                      size={16}
                      color={st === 'done' ? colors.positive.text : colors.text.primary}
                    />
                    <Text style={[styles.expText, st === 'done' && { color: colors.positive.text }]}>
                      {st === 'done' ? 'İndirildi' : st === 'busy' ? 'Hazırlanıyor' : 'İndir'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            <Text style={styles.small}>Dosyalar seçtiğin dönem ({range.toLocaleLowerCase('tr-TR')}) için hazırlanır.</Text>
          </View>

          {/* ── HAFTALIK E-POSTA (FR-117) ─────────── */}
          <View style={[styles.glass, styles.mailRow]}>
            <View style={styles.fileIcon}>
              <Ionicons name="mail-outline" size={18} color={colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>Haftalık e-posta raporu</Text>
              <Text style={styles.small}>Her pazartesi 09:00 · performans, risk değişimi ve haftanın takvimi</Text>
            </View>
            <Switch value={weekly} onValueChange={setWeekly} trackColor={{ true: colors.accent.default }} />
          </View>
        </ScrollView>
      </SafeAreaView>

      <PreviewSheet report={preview} onClose={() => setPreview(null)} onDownload={() => doExport('pdf')} />
    </View>
  );
}

// ── Küçük parçalar ─────────────────────────────────────────────────────
function Compare({ label, v, mine }: { label: string; v: number; mine: number }) {
  const ahead = mine >= v;
  return (
    <View style={styles.cmp}>
      <Text style={styles.cmpLabel}>{label}</Text>
      <Text style={styles.cmpVal}>{pct(v)}</Text>
      <Text style={[styles.cmpNote, { color: ahead ? '#6EE7B7' : '#FCA5A5' }]}>
        {ahead ? 'geçtin' : 'geride kaldın'} · {pct(mine - v).replace('%', '')} puan
      </Text>
    </View>
  );
}
function Dec({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={styles.dec}>
      <Text style={[styles.decN, { color }]}>{n}</Text>
      <Text style={styles.decLabel}>{label}</Text>
    </View>
  );
}

// ── PDF önizleme (FR-052: özet, grafik, metrik tablosu) ────────────────
function PreviewSheet({ report, onClose, onDownload }: { report: Report | null; onClose: () => void; onDownload: () => void }) {
  if (!report) return null;
  const bars = [
    { label: 'Portföyün', v: report.ret, color: colors.chart[0] },
    { label: 'BIST 100', v: report.bist, color: colors.chart[1] },
    { label: 'Enflasyon', v: report.infl, color: '#94A3B8' },
  ];
  const max = Math.max(...bars.map((b) => Math.abs(b.v)), 1);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        {/* "Kâğıt" görünümlü sayfa */}
        <View style={styles.paper}>
          <View style={styles.rowBetween}>
            <Text style={styles.paperBrand}>PortföyAI</Text>
            <Text style={styles.small}>Aylık rapor</Text>
          </View>
          <Text style={styles.paperTitle}>{report.month}</Text>
          <View style={styles.paperLine} />

          <Text style={styles.paperH}>Özet</Text>
          <Text style={styles.body}>
            Portföyün {pct(report.ret)} ({tl(report.retTL)}) değişti. AI {report.applied + report.edited + report.rejected} öneri yaptı;{' '}
            {report.applied} tanesini uyguladın, {report.edited} tanesini düzenledin, {report.rejected} tanesini reddettin.
          </Text>

          <Text style={styles.paperH}>Karşılaştırma</Text>
          {bars.map((b) => (
            <View key={b.label} style={styles.barRow}>
              <Text style={styles.barLabel}>{b.label}</Text>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${(Math.abs(b.v) / max) * 100}%`, backgroundColor: b.v < 0 ? colors.negative.icon : b.color }]} />
              </View>
              <Text style={styles.barVal}>{pct(b.v)}</Text>
            </View>
          ))}

          <Text style={styles.paperH}>Öne çıkanlar</Text>
          <View style={styles.kv}>
            <Text style={styles.small}>En iyi</Text>
            <Text style={[styles.smallStrong, { color: colors.positive.text }]}>{report.best}</Text>
          </View>
          <View style={styles.kv}>
            <Text style={styles.small}>En kötü</Text>
            <Text style={[styles.smallStrong, { color: colors.negative.text }]}>{report.worst}</Text>
          </View>
          <Text style={styles.paperFoot}>Bu rapor bir simülasyondur; yatırım tavsiyesi değildir.</Text>
        </View>

        <Pressable
          style={styles.dlBtn}
          onPress={() => {
            onDownload();
            onClose();
          }}
        >
          <Ionicons name="download-outline" size={16} color={colors.text.inverse} />
          <Text style={styles.dlText}>PDF OLARAK İNDİR</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lead: { ...typography.body, color: colors.text.secondary },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.sm, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  newPill: { backgroundColor: '#34D399', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  newText: { fontSize: 10, fontWeight: '800', color: '#064E3B' },
  heroBig: { fontSize: 44, fontWeight: '300', color: '#FFFFFF', letterSpacing: -1 },
  heroSub: { fontSize: 14, color: 'rgba(255,255,255,0.8)', marginTop: -4 },
  cmpRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  cmp: { flex: 1, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, padding: spacing.sm, gap: 2 },
  cmpLabel: { fontSize: 11, color: 'rgba(255,255,255,0.55)' },
  cmpVal: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  cmpNote: { fontSize: 11, fontWeight: '600' },
  decRow: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, paddingVertical: spacing.sm },
  dec: { flex: 1, alignItems: 'center' },
  decN: { fontSize: 22, fontWeight: '700' },
  decLabel: { fontSize: 11, color: 'rgba(255,255,255,0.6)' },
  heroBtns: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  heroPrimary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 13 },
  heroPrimaryText: { fontSize: 14, fontWeight: '700', color: colors.primary.pressed },
  heroGhost: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', borderRadius: radius.full, paddingHorizontal: spacing.md },
  heroGhostText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  fileIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  retPill: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  retText: { fontSize: 12, fontWeight: '700' },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },
  expRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  expBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 6 },
  expText: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
  mailRow: { flexDirection: 'row', alignItems: 'center' },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: '#E2E8F0', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.2)' },
  paper: { backgroundColor: '#FFFFFF', borderRadius: 8, padding: spacing.lg, gap: 8, shadowColor: '#0F172A', shadowOpacity: 0.1, shadowRadius: 10, elevation: 4 },
  paperBrand: { fontSize: 13, fontWeight: '800', color: colors.accent.default },
  paperTitle: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  paperLine: { height: 2, backgroundColor: colors.accent.default, width: 40, borderRadius: 1 },
  paperH: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: colors.text.secondary, marginTop: 6 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  barLabel: { width: 72, fontSize: 12, color: colors.text.primary },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
  barVal: { width: 48, textAlign: 'right', fontSize: 12, fontWeight: '700', color: colors.text.primary },
  kv: { flexDirection: 'row', justifyContent: 'space-between' },
  paperFoot: { fontSize: 10, color: colors.text.secondary, marginTop: 8 },
  dlBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 15 },
  dlText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
