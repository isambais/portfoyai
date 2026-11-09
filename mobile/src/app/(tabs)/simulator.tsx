import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useId, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { simulateKeep } from '@/utils/simulate';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type ToolId = 'nerede' | 'masraf' | 'ikiz' | 'stres' | 'backtest' | 'lab';

// Araçlar, kullanıcının aklındaki SORU ile listelenir; araç adı küçük yazıyla altta
const GROUPS: { title: string; color: string; tools: { id: ToolId; q: string; name: string; icon: IconName; expert?: boolean }[] }[] = [
  {
    title: 'Paran için',
    color: colors.chart[2],
    tools: [
      { id: 'nerede', q: 'Param en çok nerede büyürdü?', name: 'Paramı nerede tutsam', icon: 'trending-up' },
      { id: 'masraf', q: 'Kazancımın ne kadarı masrafa gider?', name: 'Masraf hesapla', icon: 'receipt-outline' },
    ],
  },
  {
    title: 'Portföyün için',
    color: colors.chart[3],
    tools: [
      { id: 'ikiz', q: 'Portföyümü değiştirsem ne olurdu?', name: 'Ya şöyle yapsaydım', icon: 'git-branch-outline' },
      { id: 'stres', q: 'Kriz çıksa ne kaybederim?', name: 'Stres testi', icon: 'flash-outline' },
    ],
  },
  {
    title: "AI'yi tanı",
    color: colors.chart[0],
    tools: [
      { id: 'backtest', q: 'AI geçmişte işe yarar mıydı?', name: 'Geçmişte dene', icon: 'time-outline' },
      { id: 'lab', q: 'Model nasıl çalışıyor?', name: 'Ajan laboratuvarı', icon: 'flask-outline', expert: true },
    ],
  },
];

// Son denemeler (gerçekte kullanıcının geçmişinden gelir)
const RECENT: { title: string; tool: string; id: ToolId; icon: IconName }[] = [
  { title: 'Altın ağırlıklı', tool: 'Ya şöyle yapsaydım', id: 'ikiz', icon: 'git-branch-outline' },
  { title: '2018 kur krizi', tool: 'Stres testi', id: 'stres', icon: 'flash-outline' },
  { title: 'Son 3 yıl', tool: 'Geçmişte dene', id: 'backtest', icon: 'time-outline' },
];

const ROUTES = {
  nerede: '/arac/nerede',
  masraf: '/arac/masraf',
  ikiz: '/arac/ikiz',
  stres: '/arac/stres',
  backtest: '/arac/backtest',
  lab: '/arac/lab',
} as const;
const open = (id: ToolId) => router.push(ROUTES[id]);

// Hızlı bakış için hazır örnek: ₺10.000 + ayda ₺1.000, 3 yıl
const PREVIEW = simulateKeep(10000, 1000, 3);

export default function SimulatorScreen() {
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'sh' + useId().replace(/:/g, '');

  const end = PREVIEW.months;
  const ranked = [...PREVIEW.results].sort((a, b) => b.nominal[end] - a.nominal[end]);
  const max = ranked[0].nominal[end];
  const pillow = PREVIEW.results.find((r) => r.key === 'yastik')!;
  const loss = Math.round((1 - pillow.real[end] / PREVIEW.investedReal) * 100);

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── ÜST ───────────────────────────────── */}
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Simülatör</Text>
              <Text style={styles.sub}>Gerçek paranla değil, sanal parayla dene.</Text>
            </View>
            <View style={styles.sandbox}>
              <Ionicons name="shield-checkmark" size={14} color={colors.positive.text} />
              <Text style={styles.sandboxText}>Güvenli alan</Text>
            </View>
          </View>

          {/* ── HIZLI BAKIŞ (Paramı nerede tutsam önizleme) ── */}
          <Pressable style={styles.hero} onPress={() => open('nerede')} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#0F172A" />
                  <Stop offset="1" stopColor="#312E81" />
                </LinearGradient>
              </Defs>
              <Rect width={hero.w} height={hero.h} rx={24} fill={`url(#${gid})`} />
              <Circle cx={hero.w * 0.92} cy={hero.h * 0.05} r={90} fill="#FFFFFF" opacity={0.05} />
            </Svg>

            <Text style={styles.heroOver}>BİLİYOR MUYDUN?</Text>
            <Text style={styles.heroTitle}>
              3 yıl önce ₺10.000 koyup her ay ₺1.000 ekleseydin…
            </Text>

            <View style={{ gap: 7 }}>
              {ranked.map((r) => {
                const v = r.nominal[end];
                const isPillow = r.key === 'yastik';
                return (
                  <View key={r.key} style={styles.heroRow}>
                    <Text style={[styles.heroName, isPillow && { color: '#FCA5A5' }]} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <View style={styles.heroTrack}>
                      <View style={[styles.heroBar, { width: `${(v / max) * 100}%`, backgroundColor: isPillow ? '#F87171' : r.color }]} />
                    </View>
                    <Text style={styles.heroVal}>{formatTL0(v)}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.heroInsight}>
              <Ionicons name="alert-circle" size={16} color="#FCA5A5" />
              <Text style={styles.heroInsightText}>
                Yastık altında para aynı kalır ama alım gücünün <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>%{loss}</Text>'i erir.
              </Text>
            </View>

            <View style={styles.heroCta}>
              <Text style={styles.heroCtaText}>Kendi rakamlarınla dene</Text>
              <Ionicons name="arrow-forward" size={16} color={colors.primary.pressed} />
            </View>
          </Pressable>

          {/* ── NE MERAK EDİYORSUN? ───────────────── */}
          <Text style={styles.section}>Ne merak ediyorsun?</Text>
          {GROUPS.map((g) => (
            <View key={g.title} style={styles.group}>
              <View style={styles.groupHead}>
                <View style={[styles.groupDot, { backgroundColor: g.color }]} />
                <Text style={styles.groupTitle}>{g.title}</Text>
              </View>
              <View style={styles.groupCard}>
                {g.tools.map((t, i) => (
                  <Pressable key={t.id} style={[styles.toolRow, i > 0 && styles.toolBorder]} onPress={() => open(t.id)}>
                    <View style={[styles.toolIcon, { backgroundColor: g.color + '1F' }]}>
                      <Ionicons name={t.icon} size={20} color={g.color} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.toolQ}>{t.q}</Text>
                      <View style={styles.row}>
                        <Text style={styles.toolName}>{t.name}</Text>
                        {t.expert && (
                          <View style={styles.expertPill}>
                            <Text style={styles.expertText}>UZMAN</Text>
                          </View>
                        )}
                      </View>
                    </View>
                    <View style={styles.goBtn}>
                      <Ionicons name="chevron-forward" size={16} color={colors.text.primary} />
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}

          {/* ── SON DENEMELERİN ────────────────────── */}
          <Text style={styles.section}>Son denemelerin</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentRow}>
            {RECENT.map((r) => (
              <Pressable key={r.title} style={styles.recent} onPress={() => open(r.id)}>
                <Ionicons name={r.icon} size={16} color={colors.accent.default} />
                <Text style={styles.recentTitle}>{r.title}</Text>
                <Text style={styles.small}>{r.tool}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.footerRow}>
            <Ionicons name="lock-closed" size={14} color={colors.text.secondary} />
            <Text style={styles.footer}>Burada yaptığın hiçbir şey gerçek portföyünü değiştirmez. Sonuçlar geçmişe dayanır, geleceği garanti etmez.</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  title: { fontSize: 30, fontWeight: '700', color: colors.text.primary },
  sub: { ...typography.caption, color: colors.text.secondary },
  sandbox: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.positive.background, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 6 },
  sandboxText: { fontSize: 12, fontWeight: '700', color: colors.positive.text },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.md, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#FFFFFF', marginTop: -6 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroName: { width: 82, fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  heroTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  heroBar: { height: 8, borderRadius: 4 },
  heroVal: { width: 70, textAlign: 'right', fontSize: 12, fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  heroInsight: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: 'rgba(248,113,113,0.12)', borderRadius: 12, padding: spacing.sm },
  heroInsightText: { flex: 1, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.85)' },
  heroCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 13 },
  heroCtaText: { fontSize: 14, fontWeight: '700', color: colors.primary.pressed },

  section: { ...typography.h2, color: colors.text.primary, marginTop: spacing.xs },
  group: { gap: spacing.xs },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 4 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  groupTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.text.secondary },
  groupCard: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  toolBorder: { borderTopWidth: 1, borderTopColor: colors.edge },
  toolIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toolQ: { ...typography.bodyMedium, color: colors.text.primary },
  toolName: { fontSize: 12, color: colors.text.secondary },
  goBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(30,41,59,0.05)', alignItems: 'center', justifyContent: 'center' },
  expertPill: { backgroundColor: colors.warning.background, borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 1 },
  expertText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: colors.warning.text },

  recentRow: { gap: spacing.xs },
  recent: { width: 150, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.sm + 2, gap: 4 },
  recentTitle: { ...typography.bodyMedium, color: colors.text.primary },

  footerRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: spacing.xs },
  footer: { flex: 1, ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
});
