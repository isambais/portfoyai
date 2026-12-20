import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useId, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { type Gosterge, piyasaApi } from '@/api/piyasa';
import { GradientBg } from '@/components/gradient-bg';
import { Sparkline } from '@/components/sparkline';
import { mockAssetInfo, mockCalendar, mockDataSources, mockMarket, mockNews, type MarketGroup } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

const FILTERS: ('Favoriler' | 'Tümü' | MarketGroup)[] = ['Favoriler', 'Tümü', 'Hisse', 'Emtia', 'Döviz'];
const favStore = new Set(['Gram altın', 'THYAO', 'USD']); // ekranlar arası hatırlansın

const num = (v: number, d = 2) => v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const priceText = (p: number, unit: string) => (unit === '₺' ? `₺${num(p)}` : `${num(p, 1)} ${unit}`);
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}%${num(Math.abs(v), 1)}`;

// Haber puanı → kelime ve renk
function sentiment(score: number) {
  if (score >= 0.15) return { label: 'Olumlu', color: colors.positive.text, bg: colors.positive.background };
  if (score <= -0.15) return { label: 'Olumsuz', color: colors.negative.text, bg: colors.negative.background };
  return { label: 'Nötr', color: colors.text.secondary, bg: 'rgba(30,41,59,0.06)' };
}
// Genel hava: haber puanlarının ortalaması
function mood(avg: number) {
  if (avg >= 0.25) return 'İyimser';
  if (avg >= 0.05) return 'Temkinli iyimser';
  if (avg > -0.05) return 'Kararsız';
  if (avg > -0.25) return 'Temkinli';
  return 'Kötümser';
}
const nameOf = (key: string) => mockMarket.find((m) => m.key === key)?.name ?? key;

export default function MarketScreen() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Favoriler');
  const [favs, setFavs] = useState<Set<string>>(new Set(favStore));
  const [openNews, setOpenNews] = useState<string | null>(null);
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const [makro, setMakro] = useState<Gosterge[] | null>(null); // gerçek makro göstergeler (TÜİK, TCMB)
  useFocusEffect(
    useCallback(() => {
      piyasaApi.ozet().then((o) => setMakro(o.makro), () => setMakro(null));
    }, []),
  );
  const gid = 'pm' + useId().replace(/:/g, '');

  const toggleFav = (k: string) => {
    favStore.has(k) ? favStore.delete(k) : favStore.add(k);
    setFavs(new Set(favStore));
  };

  const list = mockMarket.filter((m) =>
    filter === 'Favoriler' ? favs.has(m.key) : filter === 'Tümü' ? true : m.group === filter,
  );

  const avg = mockNews.reduce((s, n) => s + n.score, 0) / mockNews.length;
  const headline = ['XU100', 'Gram altın', 'USD'].map((k) => mockMarket.find((m) => m.key === k)!);
  const stale = mockDataSources.some((d) => d.status === 'stale');
  const pricesUpdated = mockDataSources[0].updated;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── ÜST ─────────────────────────────────── */}
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.date}>8 Kasım 2026, Pazar</Text>
              <Text style={styles.title}>Piyasa</Text>
            </View>
            {/* UC-36: veri güncelliği her zaman görünür */}
            <Pressable style={styles.livePill} onPress={() => router.push('/veri')}>
              <View style={[styles.liveDot, stale && { backgroundColor: colors.warning.text }]} />
              <Text style={styles.liveText}>{pricesUpdated}</Text>
              <Ionicons name="chevron-forward" size={12} color={colors.text.secondary} />
            </Pressable>
          </View>

          {/* ── PİYASA HAVASI ───────────────────────── */}
          <View style={styles.hero} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#0F172A" />
                  <Stop offset="1" stopColor="#312E81" />
                </LinearGradient>
              </Defs>
              <Rect width={hero.w} height={hero.h} rx={20} fill={`url(#${gid})`} />
            </Svg>
            <Text style={styles.heroOver}>BUGÜN PİYASA HAVASI</Text>
            <Text style={styles.heroMood}>{mood(avg)}</Text>
            {/* −1 … +1 göstergesi */}
            <View>
              <View style={styles.gauge}>
                <View style={[styles.gaugeMark, { left: `${((avg + 1) / 2) * 100}%` }]} />
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.heroSmall}>Olumsuz</Text>
                <Text style={styles.heroSmall}>Son 24 saatte {mockNews.length} haber</Text>
                <Text style={styles.heroSmall}>Olumlu</Text>
              </View>
            </View>
            <View style={styles.heroTiles}>
              {headline.map((m) => (
                <View key={m.key} style={styles.heroTile}>
                  <Text style={styles.heroSmall}>{m.name}</Text>
                  <Text style={styles.heroPrice}>{m.unit === '₺' ? `₺${num(m.price)}` : num(m.price, 0)}</Text>
                  <Text style={[styles.heroChange, { color: m.changePct >= 0 ? '#6EE7B7' : '#FCA5A5' }]}>{signed(m.changePct)}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* ── FİYATLAR ────────────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Fiyatlar</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {FILTERS.map((f) => (
                <Pressable key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
                  {f === 'Favoriler' && <Ionicons name="star" size={12} color={filter === f ? '#FDE68A' : colors.warning.text} />}
                  <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {list.length === 0 && <Text style={styles.small}>Henüz favorin yok. Bir varlığın yanındaki ☆ işaretine dokun.</Text>}
            {list.map((m) => {
              const up = m.changePct >= 0;
              const canOpen = m.key in mockAssetInfo;
              return (
                <Pressable
                  key={m.key}
                  style={styles.priceRow}
                  onPress={() => canOpen && router.push({ pathname: '/varlik/[name]', params: { name: m.key } })}
                >
                  <Pressable onPress={() => toggleFav(m.key)} hitSlop={10}>
                    <Ionicons name={favs.has(m.key) ? 'star' : 'star-outline'} size={18} color={favs.has(m.key) ? colors.warning.text : colors.text.secondary} />
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{m.name}</Text>
                    <Text style={styles.small}>{m.group}</Text>
                  </View>
                  <Sparkline values={m.spark} color={up ? colors.positive.text : colors.negative.icon} />
                  <View style={{ alignItems: 'flex-end', minWidth: 84 }}>
                    <Text style={styles.price}>{priceText(m.price, m.unit)}</Text>
                    <View style={[styles.changePill, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                      <Text style={[styles.changeText, { color: up ? colors.positive.text : colors.negative.text }]}>{signed(m.changePct)}</Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
            <Text style={styles.small}>Çizgiler son 30 günü gösterir.</Text>
          </View>

          {/* ── HABERLER (BERTurk) ──────────────────── */}
          <View style={styles.glass}>
            <View style={styles.row}>
              <Ionicons name="newspaper" size={18} color={colors.accent.default} />
              <Text style={styles.cardHeading}>Haberler ne diyor?</Text>
            </View>
            <Text style={styles.small}>Yapay zekâ (BERTurk) her haberi okuyup olumlu ya da olumsuz diye puanlar. Haber ajanı bu puanları kullanır.</Text>
            {mockNews.map((n) => {
              const s = sentiment(n.score);
              const open = openNews === n.id;
              return (
                <Pressable key={n.id} style={styles.newsRow} onPress={() => setOpenNews(open ? null : n.id)}>
                  <View style={styles.rowBetween}>
                    <View style={[styles.sentPill, { backgroundColor: s.bg }]}>
                      <Text style={[styles.sentText, { color: s.color }]}>
                        {s.label} {n.score > 0 ? '+' : n.score < 0 ? '−' : ''}
                        {num(Math.abs(n.score), 2)}
                      </Text>
                    </View>
                    <Text style={styles.small}>
                      {n.source} · {n.time}
                    </Text>
                  </View>
                  <Text style={styles.newsTitle}>{n.title}</Text>
                  <View style={styles.tags}>
                    {n.assets.map((a) => (
                      <View key={a} style={styles.tag}>
                        <Text style={styles.tagText}>{nameOf(a)}</Text>
                      </View>
                    ))}
                  </View>
                  {open && (
                    <View style={styles.newsMore}>
                      <Text style={styles.body}>{n.summary}</Text>
                      <View style={styles.row}>
                        <Ionicons name="sparkles" size={14} color={colors.accent.default} />
                        <Text style={[styles.small, { flex: 1, color: colors.accent.default }]}>
                          Haber ajanı bunu {n.assets.map(nameOf).join(' ve ')} için {s.label.toLocaleLowerCase('tr-TR')} bir sinyal olarak kullandı.
                        </Text>
                      </View>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          {/* ── EKONOMİK TAKVİM (UC-35) ─────────────── */}
          <View style={styles.glass}>
            <View style={styles.row}>
              <Ionicons name="calendar" size={18} color={colors.accent.default} />
              <Text style={styles.cardHeading}>Bu hafta neler var?</Text>
            </View>
            <Text style={styles.small}>Piyasayı oynatabilecek açıklamalar. ● sayısı önem derecesi.</Text>
            {mockCalendar.map((c) => (
              <View key={c.title} style={styles.calRow}>
                <View style={styles.calWhen}>
                  <Text style={styles.calDay}>{c.day}</Text>
                  <Text style={styles.small}>{c.time}</Text>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.row}>
                    <Text style={styles.bodyMedium}>
                      {c.flag} {c.title}
                    </Text>
                  </View>
                  <View style={styles.row}>
                    {[1, 2, 3].map((i) => (
                      <View key={i} style={[styles.impDot, i <= c.importance && styles.impOn]} />
                    ))}
                    <Text style={[styles.small, { marginLeft: 6 }]}>
                      Önceki {c.prev} · Beklenti {c.expected}
                    </Text>
                  </View>
                </View>
                {c.actual ? (
                  <View style={styles.actualPill}>
                    <Text style={styles.small}>Açıklanan</Text>
                    <Text style={styles.actualText}>{c.actual}</Text>
                  </View>
                ) : (
                  <Text style={styles.small}>bekleniyor</Text>
                )}
              </View>
            ))}
          </View>

          {/* ── MAKRO GÖSTERGELER ───────────────────── */}
          <View style={styles.macroRow}>
            {(makro ?? []).map((m) => (
              <View key={m.ad} style={styles.macroTile}>
                <Ionicons
                  name={m.yon === 'up' ? 'trending-up' : m.yon === 'down' ? 'trending-down' : 'remove'}
                  size={16}
                  color={colors.accent.default}
                />
                <Text style={styles.macroVal}>
                  {m.deger == null
                    ? '—'
                    : m.birim === '₺'
                      ? `₺${m.deger.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`
                      : `%${m.deger.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`}
                </Text>
                <Text style={styles.macroLabel}>{m.ad}</Text>
                <Text style={styles.small}>{m.not_}</Text>
              </View>
            ))}
          </View>

          <Pressable style={styles.sourcesLink} onPress={() => router.push('/veri')}>
            <Ionicons name="server-outline" size={14} color={colors.accent.default} />
            <Text style={styles.link}>Veriler nereden geliyor, ne zaman güncellendi?</Text>
          </Pressable>
          <Text style={styles.footer}>Fiyatlar gecikmeli olabilir. Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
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

  date: { ...typography.caption, color: colors.text.secondary },
  title: { fontSize: 30, fontWeight: '700', color: colors.text.primary },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
  liveText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },

  hero: { borderRadius: 20, padding: spacing.md + 2, gap: spacing.sm, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroMood: { fontSize: 26, fontWeight: '700', color: '#FFFFFF' },
  gauge: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 6 },
  gaugeMark: { position: 'absolute', top: -4, width: 16, height: 16, marginLeft: -8, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: '#818CF8' },
  heroSmall: { fontSize: 11, color: 'rgba(255,255,255,0.6)' },
  heroTiles: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  heroTile: { flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, padding: spacing.sm, gap: 2 },
  heroPrice: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  heroChange: { fontSize: 12, fontWeight: '700' },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  chipsRow: { gap: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  chipTextActive: { color: colors.text.inverse },

  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  price: { fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  changePill: { borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 2, marginTop: 2 },
  changeText: { fontSize: 11, fontWeight: '700' },

  newsRow: { gap: 6, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  sentPill: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  sentText: { fontSize: 11, fontWeight: '700' },
  newsTitle: { ...typography.bodyMedium, color: colors.text.primary },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { backgroundColor: colors.accent.light, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600', color: colors.accent.default },
  newsMore: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.sm, gap: 6 },

  calRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  calWhen: { width: 66 },
  calDay: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
  impDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.12)' },
  impOn: { backgroundColor: colors.warning.text },
  actualPill: { alignItems: 'flex-end' },
  actualText: { fontSize: 14, fontWeight: '800', color: colors.accent.default },

  macroRow: { flexDirection: 'row', gap: spacing.xs },
  macroTile: { flex: 1, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.sm + 2, gap: 2 },
  macroVal: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginTop: 4 },
  macroLabel: { fontSize: 12, fontWeight: '600', color: colors.text.primary },

  sourcesLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
