import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useId, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { type ModelIzleme, sistemApi } from '@/api/sistem';
import { GradientBg } from '@/components/gradient-bg';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { mockAgents, mockRecommendation, mockSeedWeights } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct } from '@/utils/format';
import { assetName, biggestChange, recommendationHeadline } from '@/utils/recommendation';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Teknik ajan adı → kullanıcı dili (Öneri detayıyla aynı)
const AGENTS: Record<string, { label: string; color: string; icon: IconName }> = {
  Trend: { label: 'Piyasanın yönü', color: colors.chart[0], icon: 'trending-up' },
  Makro: { label: 'Ekonomi', color: colors.chart[1], icon: 'globe-outline' },
  Haber: { label: 'Haberler', color: colors.chart[2], icon: 'newspaper-outline' },
  Risk: { label: 'Risk', color: colors.chart[3], icon: 'shield-checkmark-outline' },
};

const CONF = {
  Yüksek: { color: '#6EE7B7', level: 3, text: 'AI bu öneriden emin' },
  Orta: { color: '#FDE68A', level: 2, text: 'AI kısmen emin' },
  Düşük: { color: '#FCA5A5', level: 1, text: 'AI kararsız, acele etme' },
} as const;

// FR-132: hazır sorular (asistan ekranında cevaplanır)
const QUESTIONS = ['Neden altın?', 'Bu öneri riskli mi?', 'Uygulamazsam ne olur?', 'Masrafı ne kadar?'];

export default function AiScreen() {
  const r = mockRecommendation;
  const { secili } = usePortfoyler();
  const [iz, setIz] = useState<ModelIzleme | null>(null); // İP8: canlı (2026) model performansı
  useFocusEffect(
    useCallback(() => {
      sistemApi.modelIzleme().then(setIz, () => setIz(null));
    }, []),
  );
  const canli = iz?.durum === 'ok' ? iz : null;
  const ms = canli ? Object.entries(canli.modeller).find(([ad]) => ad.startsWith('Markowitz'))?.[1] : undefined;
  const esit = canli ? Object.entries(canli.modeller).find(([ad]) => ad.startsWith('1/N'))?.[1] : undefined;
  const xu = canli ? Object.entries(canli.modeller).find(([ad]) => ad.startsWith('XU100'))?.[1] : undefined;
  const conf = CONF[r.confidence];
  const top = biggestChange(r);
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'ai' + useId().replace(/:/g, '');

  // FR-054: 5 modelin aynı varlık için önerdiği ağırlıklar ne kadar yakın?
  const lo = Math.min(...mockSeedWeights);
  const hi = Math.max(...mockSeedWeights);
  const spread = hi - lo; // küçükse modeller uyuşuyor
  const agree = spread <= 3 ? 'Beşi de neredeyse aynı şeyi söylüyor' : spread <= 6 ? 'Modeller büyük ölçüde uyuşuyor' : 'Modeller farklı düşünüyor';

  const lead = [...mockAgents].sort((a, b) => b.pct - a.pct)[0];

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── ÜST ───────────────────────────────── */}
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>AI</Text>
              <Text style={styles.sub}>Her iş günü piyasayı senin için inceler.</Text>
            </View>
            <Pressable style={styles.chatBtn} onPress={() => router.push('/asistan')} accessibilityLabel="AI'ye sor">
              <Ionicons name="chatbubble-ellipses" size={20} color={colors.text.inverse} />
            </Pressable>
          </View>

          {/* ── 1) BUGÜNÜN ÖNERİSİ ─────────────────── */}
          <View style={styles.hero} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#0F172A" />
                  <Stop offset="1" stopColor="#312E81" />
                </LinearGradient>
              </Defs>
              <Rect width={hero.w} height={hero.h} rx={24} fill={`url(#${gid})`} />
              <Circle cx={hero.w * 0.95} cy={0} r={110} fill="#818CF8" opacity={0.12} />
            </Svg>

            <View style={styles.rowBetween}>
              <Text style={styles.heroOver}>BUGÜNÜN ÖNERİSİ · {r.date}</Text>
              <View style={styles.confPill}>
                {[1, 2, 3].map((i) => (
                  <View key={i} style={[styles.confBar, { height: 5 + i * 3, backgroundColor: i <= conf.level ? conf.color : 'rgba(255,255,255,0.2)' }]} />
                ))}
                <Text style={[styles.confText, { color: conf.color }]}>{r.confidence}</Text>
              </View>
            </View>

            <Text style={styles.heroTitle}>{recommendationHeadline(r)}</Text>
            <Text style={styles.heroLead}>{r.explanation}</Text>

            {/* Değişenler: önce → sonra */}
            <View style={styles.changes}>
              {r.changes.map((c) => {
                const up = c.to > c.from;
                return (
                  <View key={c.asset} style={styles.changeRow}>
                    <Text style={styles.changeName} numberOfLines={1}>
                      {assetName(c.asset)}
                    </Text>
                    <Text style={styles.changeFrom}>%{c.from}</Text>
                    <Ionicons name="arrow-forward" size={12} color="rgba(255,255,255,0.4)" />
                    <Text style={styles.changeTo}>%{c.to}</Text>
                    <View style={[styles.deltaPill, { backgroundColor: up ? 'rgba(52,211,153,0.18)' : 'rgba(248,113,113,0.18)' }]}>
                      <Ionicons name={up ? 'arrow-up' : 'arrow-down'} size={11} color={up ? '#6EE7B7' : '#FCA5A5'} />
                      <Text style={[styles.deltaText, { color: up ? '#6EE7B7' : '#FCA5A5' }]}>{Math.abs(c.to - c.from)} puan</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            <Pressable style={styles.heroCta} onPress={() => secili && router.push({ pathname: '/oneri/[id]', params: { id: secili.id } })}>
              <Text style={styles.heroCtaText}>Öneriyi incele</Text>
              <Ionicons name="arrow-forward" size={16} color={colors.primary.pressed} />
            </Pressable>
          </View>

          {/* ── 2) NASIL KARAR VERDİ? (FR-068) ─────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Bu karara nasıl vardı?</Text>
            <Text style={styles.caption}>Dört uzman farklı bilgilere bakıyor. En çok "{AGENTS[lead.key].label}" etkiledi.</Text>
            {/* Payların tek çubukta gösterimi */}
            <View style={styles.stack}>
              {mockAgents.map((a) => (
                <View key={a.key} style={{ flex: a.pct, backgroundColor: AGENTS[a.key].color }} />
              ))}
            </View>
            <View style={styles.agentGrid}>
              {mockAgents.map((a) => {
                const l = AGENTS[a.key];
                return (
                  <View key={a.key} style={styles.agentCard}>
                    <View style={styles.rowBetween}>
                      <View style={[styles.agentIcon, { backgroundColor: l.color + '1F' }]}>
                        <Ionicons name={l.icon} size={16} color={l.color} />
                      </View>
                      <Text style={[styles.agentPct, { color: l.color }]}>%{a.pct}</Text>
                    </View>
                    <Text style={styles.agentLabel}>{l.label}</Text>
                    <Text style={styles.agentView} numberOfLines={3}>
                      {a.view}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* ── 3) NE KADAR EMİN? (FR-054) ─────────── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Ne kadar emin?</Text>
              <View style={[styles.confTag, { backgroundColor: r.confidence === 'Yüksek' ? colors.positive.background : r.confidence === 'Orta' ? colors.warning.background : colors.negative.background }]}>
                <Text style={[styles.confTagText, { color: r.confidence === 'Yüksek' ? colors.positive.text : r.confidence === 'Orta' ? colors.warning.text : colors.negative.text }]}>
                  {conf.text}
                </Text>
              </View>
            </View>
            <Text style={styles.caption}>
              Model 5 kez ayrı ayrı eğitildi. Beşine de "{assetName(top.asset)} ne kadar olsun?" diye sorduk:
            </Text>
            {/* 5 nokta aynı ölçekte: birbirine yakınsa güven yüksek */}
            <View style={styles.dotScale}>
              <View style={styles.dotLine} />
              <View style={[styles.dotBand, { left: `${(lo / 40) * 100}%`, width: `${Math.max(2, ((hi - lo) / 40) * 100)}%` }]} />
              {mockSeedWeights.map((w, i) => (
                <View key={i} style={[styles.seedDot, { left: `${(w / 40) * 100}%` }]} />
              ))}
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.small}>%0</Text>
              <Text style={styles.small}>%20</Text>
              <Text style={styles.small}>%40</Text>
            </View>
            <Text style={styles.body}>
              {agree}: <Text style={styles.bold}>%{lo} – %{hi}</Text>
            </Text>
          </View>

          {/* ── 4) KARNESİ (FR-062) ────────────────── */}
          <Pressable style={styles.glass} onPress={() => router.push('/veri')}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Canlıda ne yaptı?</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
            </View>
            {canli && ms && esit ? (
              <>
                <Text style={styles.caption}>
                  {new Date(canli.baslangic).toLocaleDateString('tr-TR')}'den beri ({canli.gun} işlem günü), modelin hiç görmediği veride.
                </Text>
                <View style={styles.stats}>
                  <Stat value={`${ms.TL.getiri >= 0 ? '+' : '−'}${formatPct(Math.abs(ms.TL.getiri * 100))}`} label="model (TL)" icon="trending-up" />
                  <Stat value={`${esit.TL.getiri >= 0 ? '+' : '−'}${formatPct(Math.abs(esit.TL.getiri * 100))}`} label="eşit dağıtım" icon="git-compare-outline" />
                  {xu && <Stat value={`${xu.TL.getiri >= 0 ? '+' : '−'}${formatPct(Math.abs(xu.TL.getiri * 100))}`} label="BIST 100" icon="podium-outline" />}
                </View>
              </>
            ) : (
              <Text style={styles.caption}>Canlı performans ilk günlük güncellemeden sonra burada görünür.</Text>
            )}
          </Pressable>

          {/* ── 5) AI'YE SOR (UC-26, FR-132) ───────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Aklına takılan bir şey mi var?</Text>
            <Pressable style={styles.askBox} onPress={() => router.push('/asistan')}>
              <Ionicons name="sparkles" size={18} color={colors.accent.default} />
              <Text style={styles.askPlaceholder}>AI'ye bir şey sor…</Text>
              <View style={styles.askSend}>
                <Ionicons name="arrow-up" size={16} color={colors.text.inverse} />
              </View>
            </Pressable>
            <View style={styles.chips}>
              {QUESTIONS.map((q) => (
                <Pressable key={q} style={styles.chip} onPress={() => router.push({ pathname: '/asistan', params: { q } })}>
                  <Text style={styles.chipText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* UC-36: veri güncelliği */}
          <Pressable style={styles.dataLink} onPress={() => router.push('/veri')}>
            <Ionicons name="server-outline" size={14} color={colors.accent.default} />
            <Text style={styles.dataLinkText}>Veri kaynakları, günlük güncelleme ve modelin canlı performansı</Text>
          </Pressable>
          <Text style={styles.footer}>AI önerileri tahmindir, garanti değildir. Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Stat({ value, label, icon }: { value: string; label: string; icon: IconName }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={colors.accent.default} />
      <Text style={styles.statNum}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  title: { fontSize: 30, fontWeight: '700', color: colors.text.primary },
  sub: { ...typography.caption, color: colors.text.secondary },
  chatBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary.pressed, alignItems: 'center', justifyContent: 'center' },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.md, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  confPill: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  confBar: { width: 4, borderRadius: 2 },
  confText: { fontSize: 11, fontWeight: '800', marginLeft: 5 },
  heroTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#FFFFFF', marginTop: -4 },
  heroLead: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.75)', marginTop: -6 },
  changes: { backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 16, padding: spacing.sm + 2, gap: 10 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  changeName: { flex: 1, fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  changeFrom: { fontSize: 13, color: 'rgba(255,255,255,0.5)', textDecorationLine: 'line-through' },
  changeTo: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', minWidth: 34 },
  deltaPill: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, minWidth: 66, justifyContent: 'center' },
  deltaText: { fontSize: 11, fontWeight: '700' },
  heroCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 14 },
  heroCtaText: { fontSize: 15, fontWeight: '700', color: colors.primary.pressed },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },

  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  agentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  agentCard: { width: '48%', flexGrow: 1, backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: spacing.sm, gap: 4 },
  agentIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  agentPct: { fontSize: 16, fontWeight: '800' },
  agentLabel: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
  agentView: { fontSize: 12, lineHeight: 16, color: colors.text.secondary },

  confTag: { borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 4 },
  confTagText: { fontSize: 11, fontWeight: '700' },
  dotScale: { height: 26, justifyContent: 'center', marginTop: spacing.xs },
  dotLine: { height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.08)' },
  dotBand: { position: 'absolute', height: 14, borderRadius: 7, backgroundColor: 'rgba(79,70,229,0.15)' },
  seedDot: { position: 'absolute', width: 14, height: 14, marginLeft: -7, borderRadius: 7, backgroundColor: colors.accent.default, borderWidth: 2, borderColor: '#FFFFFF' },

  stats: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  statNum: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginTop: 2 },
  statLabel: { fontSize: 11, color: colors.text.secondary },

  askBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.edge, borderRadius: radius.full, paddingLeft: spacing.md, paddingRight: 5, paddingVertical: 5 },
  askPlaceholder: { flex: 1, fontSize: 14, color: colors.text.secondary },
  askSend: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary.pressed, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  dataLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  dataLinkText: { ...typography.caption, fontWeight: '600', color: colors.accent.default, flexShrink: 1 },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },

  body: { ...typography.body, color: colors.text.primary },
  bold: { fontWeight: '700' },
  small: { fontSize: 11, color: colors.text.secondary },
});
