import Ionicons from '@expo/vector-icons/Ionicons';
import { useId, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { FocusChart } from '@/components/focus-chart';
import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockAnnualInflation, mockSimEndDate } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { simulateKeep } from '@/utils/simulate';

const YEARS = [1, 3, 5] as const;
const MAX_START = 10_000_000;
const MAX_MONTHLY = 1_000_000;
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const END_MONTH = 10; // Kasım (0'dan sayınca)

const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8);
const grouped = (t: string) => (t ? new Intl.NumberFormat('tr-TR').format(Number(t)) : '');
const signedTL = (v: number) => (v >= 0 ? '+' : '−') + formatTL0(Math.abs(v));

// UC-28 · FR-069 / FR-070 / FR-071
export default function WhereToKeepScreen() {
  const [startText, setStartText] = useState('10000');
  const [monthlyText, setMonthlyText] = useState('1000');
  const [years, setYears] = useState<(typeof YEARS)[number]>(3);
  const [real, setReal] = useState(false); // false: TL · true: alım gücüyle (reel)
  const [focus, setFocus] = useState<string | null>(null); // grafikte vurgulanan seçenek
  const [howOpen, setHowOpen] = useState(false);
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'nh' + useId().replace(/:/g, '');

  const start = Number(startText) || 0;
  const monthly = Number(monthlyText) || 0;
  const startTooBig = start > MAX_START;
  const monthlyTooBig = monthly > MAX_MONTHLY;
  const valid = start + monthly > 0 && !startTooBig && !monthlyTooBig;
  const sim = valid ? simulateKeep(start, monthly, years) : null;

  const startYear = mockSimEndDate.year - years;
  const startLabel = `${mockSimEndDate.month} ${startYear}`;
  const xLabel = (i: number) => {
    const m = END_MONTH + i;
    return `${MONTHS[m % 12]} ${startYear + Math.floor(m / 12)}`;
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Paramı nerede tutsam?" />
          <Text style={styles.lead}>Aynı parayı 6 farklı yerde tutsaydın bugün ne kadar olurdu? Rakamları değiştir, sonuç hemen değişsin.</Text>

          {/* ── GİRİŞLER (FR-069) ─────────────────── */}
          <View style={styles.glass}>
            <View style={styles.inputRow}>
              <MoneyInput label="Başta" value={startText} onChange={setStartText} error={startTooBig} />
              <View style={styles.plus}>
                <Ionicons name="add" size={16} color={colors.text.secondary} />
              </View>
              <MoneyInput label="Her ay" value={monthlyText} onChange={setMonthlyText} error={monthlyTooBig} />
            </View>
            {startTooBig && <Text style={styles.error}>Başlangıç en fazla {formatTL0(MAX_START)} olabilir.</Text>}
            {monthlyTooBig && <Text style={styles.error}>Aylık ekleme en fazla {formatTL0(MAX_MONTHLY)} olabilir.</Text>}

            <View style={styles.segment}>
              {YEARS.map((y) => (
                <Pressable key={y} style={[styles.segItem, years === y && styles.segActive]} onPress={() => setYears(y)}>
                  <Text style={[styles.segText, years === y && styles.segTextActive]}>{y} yıl önce</Text>
                </Pressable>
              ))}
            </View>
            {sim && (
              <Text style={styles.small}>
                Toplam yatırdığın: <Text style={styles.smallStrong}>{formatTL0(sim.invested)}</Text>
                {monthly > 0 && ` (${formatTL0(start)} + ${sim.months} × ${formatTL0(monthly)})`}
              </Text>
            )}
          </View>

          {!sim ? (
            <Text style={styles.caption}>Sonucu görmek için bir tutar gir.</Text>
          ) : (
            <Result
              sim={sim}
              real={real}
              setReal={setReal}
              focus={focus}
              setFocus={setFocus}
              startLabel={startLabel}
              years={years}
              xLabel={xLabel}
              hero={hero}
              setHero={setHero}
              gid={gid}
            />
          )}

          {/* ── NASIL HESAPLANDI? ─────────────────── */}
          <Pressable style={styles.howBtn} onPress={() => setHowOpen(!howOpen)}>
            <Ionicons name="calculator-outline" size={16} color={colors.accent.default} />
            <Text style={styles.link}>Nasıl hesaplandı?</Text>
            <Ionicons name={howOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accent.default} />
          </Pressable>
          {howOpen && (
            <View style={styles.glass}>
              <Text style={styles.body}>
                • {startLabel} – {mockSimEndDate.month} {mockSimEndDate.year} arasındaki aylık fiyatlar kullanılır. Her ay o ayın getirisi eklenir, sonra
                aylık eklemen yatırılır.
              </Text>
              <Text style={styles.body}>• Mevduatta stopaj düşülmüş net faiz, altında alış-satış farkı, PortföyAI'de komisyon ve kayma düşülür.</Text>
              <Text style={styles.body}>
                • "Alım gücüyle" görünümünde her değer, dönemdeki fiyat artışına (yıllık ortalama %{Math.round(mockAnnualInflation * 100)} enflasyon)
                bölünür. Yani "{startLabel} fiyatlarıyla bu para ne alırdı?" sorusunun cevabıdır.
              </Text>
            </View>
          )}

          <Notice variant="warning" message="Geçmiş performans geleceği garanti etmez. Bu bir yatırım tavsiyesi değildir." />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// ── TL giriş kutusu ────────────────────────────────────────────────────
function MoneyInput({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error: boolean }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={[styles.amountBox, error && { borderColor: colors.negative.text }]}>
        <Text style={styles.prefix}>₺</Text>
        <TextInput
          style={styles.amountInput}
          value={grouped(value)}
          onChangeText={(t) => onChange(digits(t))}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.text.secondary}
        />
      </View>
    </View>
  );
}

// ── Sonuç: karar kartı + grafik + sıralama ─────────────────────────────
type Sim = ReturnType<typeof simulateKeep>;

function Result({
  sim,
  real,
  setReal,
  focus,
  setFocus,
  startLabel,
  years,
  xLabel,
  hero,
  setHero,
  gid,
}: {
  sim: Sim;
  real: boolean;
  setReal: (v: boolean) => void;
  focus: string | null;
  setFocus: (k: string) => void;
  startLabel: string;
  years: number;
  xLabel: (i: number) => string;
  hero: { w: number; h: number };
  setHero: (v: { w: number; h: number }) => void;
  gid: string;
}) {
  const end = sim.months;
  const vals = (r: Sim['results'][number]) => (real ? r.real : r.nominal);
  const base = real ? sim.investedReal : sim.invested;

  // Yatırdığın toplam, ay ay (grafikteki gri çizgi)
  //   TL:        başlangıç + aylık × ay
  //   alım gücü: başlangıç + Σ aylık ÷ o ayın fiyat endeksi
  const first = sim.results[0].nominal[0];
  const perMonth = (sim.invested - first) / Math.max(1, end);
  const invested: number[] = [first];
  for (let m = 1; m <= end; m++) invested.push(invested[m - 1] + (real ? perMonth / sim.cpi[m] : perMonth));

  const ranked = [...sim.results].sort((a, b) => vals(b)[end] - vals(a)[end]);
  const best = ranked[0];
  const focusKey = focus ?? best.key;
  const max = vals(best)[end];
  const pillow = sim.results.find((r) => r.key === 'yastik')!;
  const pillowLoss = Math.round((1 - pillow.real[end] / sim.investedReal) * 100);

  return (
    <>
      {/* ── KARAR KARTI ───────────────────────── */}
      <View style={styles.hero} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#0F172A" />
              <Stop offset="1" stopColor="#312E81" />
            </LinearGradient>
          </Defs>
          <Rect width={hero.w} height={hero.h} rx={24} fill={`url(#${gid})`} />
          <Circle cx={hero.w * 0.95} cy={0} r={100} fill={best.color} opacity={0.18} />
        </Svg>
        <Text style={styles.heroOver}>{years} YILDA EN ÇOK BÜYÜTEN</Text>
        <View style={styles.row}>
          <View style={[styles.heroBadge, { backgroundColor: best.color }]}>
            <Ionicons name="trophy" size={16} color="#FFFFFF" />
          </View>
          <Text style={styles.heroWinner}>{best.name}</Text>
        </View>
        <Text style={styles.heroBig}>{formatTL0(vals(best)[end])}</Text>
        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <Text style={styles.heroLabel}>Yatırdığın</Text>
            <Text style={styles.heroStatVal}>{formatTL0(base)}</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroStat}>
            <Text style={styles.heroLabel}>Kazancın</Text>
            <Text style={[styles.heroStatVal, { color: '#6EE7B7' }]}>{signedTL(vals(best)[end] - base)}</Text>
          </View>
        </View>
        <View style={styles.heroWarn}>
          <Ionicons name="alert-circle" size={16} color="#FCA5A5" />
          <Text style={styles.heroWarnText}>
            Yastık altında tutsaydın, paran aynı kalırdı ama <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>alım gücünün %{pillowLoss}</Text> kadarı
            erirdi.
          </Text>
        </View>
      </View>

      {/* ── GRAFİK ────────────────────────────── */}
      <View style={styles.glass}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>Yolculuk</Text>
          <View style={styles.miniSeg}>
            <Pressable style={[styles.miniItem, !real && styles.miniActive]} onPress={() => setReal(false)}>
              <Text style={[styles.miniText, !real && styles.miniTextActive]}>TL</Text>
            </Pressable>
            <Pressable style={[styles.miniItem, real && styles.miniActive]} onPress={() => setReal(true)}>
              <Text style={[styles.miniText, real && styles.miniTextActive]}>Alım gücü</Text>
            </Pressable>
          </View>
        </View>
        {real && <Text style={styles.small}>Enflasyon çıkarılmış: değerler {startLabel} fiyatlarıyla.</Text>}

        {/* seçenek çipleri: dokununca grafikte o çizgi öne çıkar */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {sim.results.map((r) => {
            const on = r.key === focusKey;
            return (
              <Pressable key={r.key} style={[styles.chip, on && { backgroundColor: r.color, borderColor: r.color }]} onPress={() => setFocus(r.key)}>
                <View style={[styles.dot, { backgroundColor: on ? '#FFFFFF' : r.color }]} />
                <Text style={[styles.chipText, on && { color: '#FFFFFF' }]}>{r.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <FocusChart
          series={sim.results.map((r) => ({ key: r.key, name: r.name, color: r.color, values: vals(r), dashed: r.dashed }))}
          focus={focusKey}
          reference={{ name: 'Yatırdığın toplam', values: invested }}
          xLabel={xLabel}
          height={230}
        />
      </View>

      {/* ── SIRALAMA ──────────────────────────── */}
      <View style={styles.glass}>
        <Text style={styles.cardHeading}>Sıralama</Text>
        {ranked.map((r, i) => {
          const v = vals(r)[end];
          const diff = v - base;
          const flat = Math.abs(diff) < 1;
          const on = r.key === focusKey;
          return (
            <Pressable key={r.key} style={[styles.rankRow, on && styles.rankOn]} onPress={() => setFocus(r.key)}>
              <View style={[styles.medal, i < 3 && { backgroundColor: ['#F59E0B', '#94A3B8', '#B45309'][i] }]}>
                <Text style={[styles.medalText, i < 3 && { color: '#FFFFFF' }]}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.rowBetween}>
                  <View style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: r.color }]} />
                    <Text style={styles.bodyMedium}>{r.name}</Text>
                  </View>
                  <Text style={styles.rankVal}>{formatTL0(v)}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.bar, { width: `${Math.max(3, (v / max) * 100)}%`, backgroundColor: r.color }]} />
                </View>
                <View style={styles.rowBetween}>
                  <Text style={[styles.small, { flex: 1 }]}>{r.note}</Text>
                  <View
                    style={[
                      styles.diffPill,
                      { backgroundColor: flat ? 'rgba(30,41,59,0.06)' : diff > 0 ? colors.positive.background : colors.negative.background },
                    ]}
                  >
                    <Text style={[styles.diffText, { color: flat ? colors.text.secondary : diff > 0 ? colors.positive.text : colors.negative.text }]}>
                      {flat ? '±₺0' : signedTL(diff)}
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          );
        })}
        <Text style={styles.small}>Yeşil/kırmızı: yatırdığın toplama göre kazanç ya da kayıp. Bir satıra dokun, grafikte öne çıksın.</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  lead: { ...typography.body, color: colors.text.secondary },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },

  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  plus: { width: 24, height: 44, alignItems: 'center', justifyContent: 'center' },
  inputLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: colors.text.secondary },
  amountBox: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.md, paddingHorizontal: spacing.sm },
  prefix: { fontSize: 18, color: colors.text.secondary },
  amountInput: { flex: 1, width: 40, fontSize: 22, fontWeight: '600', color: colors.text.primary, paddingVertical: 8, outlineWidth: 0 },
  error: { ...typography.caption, color: colors.negative.text },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.sm, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroBadge: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  heroWinner: { fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
  heroBig: { fontSize: 40, fontWeight: '300', color: '#FFFFFF', letterSpacing: -1 },
  heroStats: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, padding: spacing.sm },
  heroStat: { flex: 1, gap: 2, paddingHorizontal: 4 },
  heroDivider: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.12)' },
  heroLabel: { fontSize: 11, color: 'rgba(255,255,255,0.55)' },
  heroStatVal: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  heroWarn: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: 'rgba(248,113,113,0.12)', borderRadius: 12, padding: spacing.sm },
  heroWarnText: { flex: 1, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.85)' },

  miniSeg: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  miniItem: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full },
  miniActive: { backgroundColor: colors.primary.pressed },
  miniText: { fontSize: 12, fontWeight: '700', color: colors.text.secondary },
  miniTextActive: { color: colors.text.inverse },

  chipsRow: { gap: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },
  dot: { width: 9, height: 9, borderRadius: 5 },

  rankRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', borderRadius: radius.md, padding: 6, marginHorizontal: -6 },
  rankOn: { backgroundColor: 'rgba(79,70,229,0.06)' },
  medal: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  medalText: { fontSize: 12, fontWeight: '800', color: colors.text.secondary },
  rankVal: { fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  diffPill: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  diffText: { fontSize: 11, fontWeight: '700' },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
