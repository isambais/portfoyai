import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useId, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockPortfolio } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { FACTORS, runStress, SCENARIOS, type Shock, ZERO } from '@/utils/stress';
import { labelOf } from '@/utils/whatif';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const signed = (v: number, digits = 0) => {
  const s = Math.abs(v).toFixed(digits).replace('.', ',');
  return (v > 0 ? '+%' : v < 0 ? '−%' : '%') + s;
};
const signedTL = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + formatTL0(Math.abs(v));
const factorText = (v: number, unit: '%' | 'puan') => (unit === '%' ? signed(v) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} puan`);

// Kazançlar kayıpları ne kadar karşıladı? (Türkçe ek sorunu olmasın diye yüzde parantezde)
const coverText = (r: number) => {
  const p = `(%${Math.round(Math.min(r, 1) * 100)})`;
  return r >= 1 ? 'tamamen' : r >= 0.7 ? `büyük ölçüde ${p}` : r >= 0.3 ? `kısmen ${p}` : `çok az ${p}`;
};

// Etkinin ağırlığına göre etiket ve renk
function severity(pct: number) {
  if (pct >= 0) return { label: 'Portföyün bu durumdan kazançlı çıkar', icon: 'shield-checkmark' as const, tone: '#34D399' };
  if (pct > -3) return { label: 'Hafif etkilenir', icon: 'shield-checkmark' as const, tone: '#34D399' };
  if (pct > -10) return { label: 'Orta derecede etkilenir', icon: 'shield-half' as const, tone: '#FBBF24' };
  return { label: 'Ağır etkilenir', icon: 'warning' as const, tone: '#F87171' };
}

// UC-31 · FR-079 / FR-080
export default function StressScreen() {
  // Değerler HER ZAMAN kullanıcının elinde: hazır senaryo sadece başlangıç noktası
  const [shock, setShock] = useState<Shock>(SCENARIOS[0].shock);
  const [baseId, setBaseId] = useState<string | null>(SCENARIOS[0].id); // hangi hazır senaryodan başlandı
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'st' + useId().replace(/:/g, '');

  const base = SCENARIOS.find((s) => s.id === baseId);
  const edited = !base || FACTORS.some((f) => base.shock[f.key] !== shock[f.key]); // hazır değerler değişti mi?
  const scenario = edited ? undefined : base;
  const pick = (id: string) => {
    const sc = SCENARIOS.find((s) => s.id === id)!;
    setBaseId(id);
    setShock(sc.shock);
  };
  const setFactor = (key: keyof Shock, v: number) => {
    const f = FACTORS.find((x) => x.key === key)!;
    setShock({ ...shock, [key]: Math.max(f.min, Math.min(f.max, v)) });
  };
  const total = mockPortfolio.totalValue;
  const res = runStress(mockPortfolio.holdings, total, shock);
  const sev = severity(res.totalPct);

  // Büyükten küçüğe (etkinin büyüklüğüne göre)
  const sorted = [...res.impacts].sort((a, b) => Math.abs(b.tl) - Math.abs(a.tl));
  const maxAbs = Math.max(1, ...res.impacts.map((i) => Math.abs(i.tl)));
  const worst = [...res.impacts].sort((a, b) => a.tl - b.tl)[0];
  const best = [...res.impacts].sort((a, b) => b.tl - a.tl)[0];
  // Kayıplar ve kazançlar ayrı ayrı: biri diğerini ne kadar dengeledi?
  const losses = res.impacts.filter((i) => i.tl < 0).reduce((s, i) => s + i.tl, 0);
  const gains = res.impacts.filter((i) => i.tl > 0).reduce((s, i) => s + i.tl, 0);



  const small = SCENARIOS.slice(0, 4);
  const big = SCENARIOS.slice(4);

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Stres testi" />
          <Text style={styles.lead}>Piyasada sert bir şey olursa portföyün ne olur? Bir senaryo seç, etkisini hemen gör.</Text>

          <View style={styles.pfPill}>
            <Ionicons name="briefcase-outline" size={14} color={colors.text.primary} />
            <Text style={styles.pfText}>
              {mockPortfolio.name} · {formatTL0(total)}
            </Text>
          </View>

          {/* ── SENARYOLAR (FR-079) ──────────────────── */}
          <Text style={styles.label}>NE OLURSA?</Text>
          <View style={styles.grid}>
            {small.map((s) => (
              <ScenarioCard key={s.id} s={s} active={!edited && baseId === s.id} onPress={() => pick(s.id)} half />
            ))}
          </View>
          {big.map((s) => (
            <ScenarioCard key={s.id} s={s} active={!edited && baseId === s.id} onPress={() => pick(s.id)} badge="GEÇMİŞTE OLDU" />
          ))}

          {/* ── DEĞERLER: her zaman düzenlenebilir ───── */}
          <View style={[styles.glass, edited && styles.cardActive]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeading}>Değerleri sen belirle</Text>
                <Text style={styles.small}>
                  {!edited
                    ? 'Hazır senaryonun değerleri. İstediğini değiştir ya da yaz.'
                    : base
                      ? `"${base.title}" senaryosundan başlayıp değiştirdin.`
                      : 'Tamamen kendi senaryon.'}
                </Text>
              </View>
              {(edited || FACTORS.some((f) => shock[f.key] !== 0)) && (
                <Pressable
                  onPress={() => {
                    setShock(ZERO);
                    setBaseId(null);
                  }}
                  hitSlop={8}
                  style={styles.row}
                >
                  <Ionicons name="refresh" size={14} color={colors.accent.default} />
                  <Text style={styles.link}>Sıfırla</Text>
                </Pressable>
              )}
            </View>
            {FACTORS.map((f) => (
              <View key={f.key} style={styles.factorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.body}>{f.label}</Text>
                  <Text style={styles.small}>
                    {factorText(f.min, f.unit)} ile {factorText(f.max, f.unit)} arası
                  </Text>
                </View>
                <View style={styles.stepper}>
                  <Pressable style={styles.stepBtn} onPress={() => setFactor(f.key, shock[f.key] - f.step)} hitSlop={6}>
                    <Ionicons name="remove" size={16} color={colors.text.primary} />
                  </Pressable>
                  <FactorInput value={shock[f.key]} unit={f.unit} onCommit={(v) => setFactor(f.key, v)} />
                  <Pressable style={styles.stepBtn} onPress={() => setFactor(f.key, shock[f.key] + f.step)} hitSlop={6}>
                    <Ionicons name="add" size={16} color={colors.text.primary} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          {/* ── SONUÇ ─────────────────────────────────── */}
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
            <Text style={styles.heroOver}>{(scenario?.title ?? 'SENİN SENARYON').toLocaleUpperCase('tr-TR')}</Text>
            <View style={styles.row}>
              <View style={[styles.sevIcon, { backgroundColor: sev.tone + '33' }]}>
                <Ionicons name={sev.icon} size={20} color={sev.tone} />
              </View>
              <Text style={styles.sevText}>{sev.label}</Text>
            </View>
            <View style={styles.heroMoney}>
              <View>
                <Text style={styles.heroLabel}>Şimdi</Text>
                <Text style={styles.heroStart}>{formatTL0(total)}</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color="rgba(255,255,255,0.5)" />
              <View style={{ flex: 1 }}>
                <Text style={styles.heroLabel}>Bu olursa</Text>
                <Text style={styles.heroEnd}>{formatTL0(res.after)}</Text>
              </View>
            </View>
            <View style={styles.row}>
              <View style={[styles.heroChip, { backgroundColor: res.totalTl >= 0 ? '#34D39926' : '#F8717126' }]}>
                <Text style={[styles.heroChipText, { color: res.totalTl >= 0 ? '#6EE7B7' : '#FCA5A5' }]}>
                  {signedTL(res.totalTl)} · {signed(res.totalPct, 1)}
                </Text>
              </View>
            </View>
            {losses < 0 && gains > 0 && (
              <Text style={styles.heroNote}>
                Kayıplar {signedTL(losses)}, kazançlar {signedTL(gains)}. Değer kazananlar kayıpları {coverText(gains / -losses)} dengeledi.
              </Text>
            )}
          </View>

          {/* En çok etkilenen / en çok koruyan */}
          <View style={styles.tileRow}>
            <View style={styles.tile}>
              <Ionicons name="arrow-down-circle" size={18} color={colors.negative.icon} />
              <Text style={styles.small}>En çok zarar gören</Text>
              <Text style={styles.tileName}>{worst.tl < 0 ? labelOf(worst.key) : '—'}</Text>
              {worst.tl < 0 && <Text style={[styles.tileVal, { color: colors.negative.text }]}>{signedTL(worst.tl)}</Text>}
            </View>
            <View style={styles.tile}>
              <Ionicons name="shield-checkmark" size={18} color={colors.positive.text} />
              <Text style={styles.small}>Seni en çok koruyan</Text>
              <Text style={styles.tileName}>{best.tl > 0 ? labelOf(best.key) : 'Yok'}</Text>
              {best.tl > 0 ? (
                <Text style={[styles.tileVal, { color: colors.positive.text }]}>{signedTL(best.tl)}</Text>
              ) : (
                <Text style={styles.small}>Bu senaryoda değer kazanan yok</Text>
              )}
            </View>
          </View>

          {/* ── VARLIK BAZINDA ETKİ (FR-080) ────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Her yatırımın ne olur?</Text>
            <Text style={styles.small}>Bir satıra dokun: etkinin nereden geldiğini gör.</Text>
            {sorted.map((i) => {
              const neg = i.tl < 0;
              const w = (Math.abs(i.tl) / maxAbs) * 50; // yarım genişlik = en büyük etki
              const open = openRow === i.key;
              return (
                <Pressable key={i.key} style={styles.impactRow} onPress={() => setOpenRow(open ? null : i.key)}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{labelOf(i.key)}</Text>
                      <Text style={styles.small}>{formatTL0(i.value)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.bodyMedium, { color: i.tl === 0 ? colors.text.secondary : neg ? colors.negative.text : colors.positive.text }]}>
                        {i.tl === 0 ? 'Değişmez' : signedTL(i.tl)}
                      </Text>
                      {i.tl !== 0 && <Text style={styles.small}>{signed(i.pct, 1)}</Text>}
                    </View>
                  </View>
                  {/* Ortadan iki yana çubuk: sol = kayıp, sağ = kazanç */}
                  <View style={styles.divTrack}>
                    <View style={styles.divMid} />
                    {i.tl !== 0 && (
                      <View
                        style={[
                          styles.divBar,
                          neg ? { right: '50%', width: `${w}%`, backgroundColor: colors.negative.icon } : { left: '50%', width: `${w}%`, backgroundColor: colors.positive.text },
                        ]}
                      />
                    )}
                  </View>
                  {open && (
                    <View style={styles.parts}>
                      {FACTORS.filter((f) => i.parts[f.key] !== 0).map((f) => (
                        <View key={f.key} style={styles.rowBetween}>
                          <Text style={styles.small}>
                            {f.label} {factorText(shock[f.key], f.unit)} etkisi
                          </Text>
                          <Text style={styles.smallStrong}>{signed(i.parts[f.key], 1)}</Text>
                        </View>
                      ))}
                      {FACTORS.every((f) => i.parts[f.key] === 0) && (
                        <Text style={styles.small}>Bu senaryodaki şoklar bu yatırımı doğrudan etkilemiyor.</Text>
                      )}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          {/* ── YÖNTEM (FR-080) ─────────────────────── */}
          <Pressable style={styles.howBtn} onPress={() => setHowOpen(!howOpen)}>
            <Ionicons name="calculator-outline" size={16} color={colors.accent.default} />
            <Text style={styles.link}>Nasıl hesaplandı?</Text>
            <Ionicons name={howOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accent.default} />
          </Pressable>
          {howOpen && (
            <View style={styles.glass}>
              <Text style={styles.body}>
                Her yatırımın her şoka karşı bir <Text style={styles.bold}>duyarlılığı</Text> var. Bunu geçmiş yıllarda birlikte nasıl
                hareket ettiklerine bakarak buluyoruz.
              </Text>
              <View style={styles.formula}>
                <Text style={styles.formulaText}>değişim = duyarlılık × şok</Text>
              </View>
              <Text style={styles.body}>
                Örnek: THY'nin borsa duyarlılığı <Text style={styles.bold}>1,2</Text>. Borsa %25 düşerse THY yaklaşık 1,2 × (−25) ={' '}
                <Text style={styles.bold}>−%30</Text> düşer. Birden fazla şok varsa etkiler toplanır.
              </Text>
              <Text style={styles.small}>
                Gram altın hem dolara hem altın fiyatına bağlı olduğu için dolar artınca o da artar. Mevduat TL olarak sabit kalır.
              </Text>
            </View>
          )}

          {/* Korunma yolu → Ya şöyle yapsaydım? */}
          <Pressable style={[styles.glass, styles.ctaRow]} onPress={() => router.push('/arac/ikiz')}>
            <View style={styles.scIcon}>
              <Ionicons name="git-branch-outline" size={18} color={colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>Kendini nasıl korursun?</Text>
              <Text style={styles.small}>"Ya şöyle yapsaydım?" ile farklı bir dağılım dene</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
          </Pressable>

          <Notice
            variant="warning"
            message="Bu bir tahmindir. Gerçek bir krizde yatırımlar birbirini de etkiler, sonuç farklı olabilir. Yatırım tavsiyesi değildir."
          />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// ── Elle yazılabilen değer kutusu ──────────────────────────────────────
// Yazarken "−" ya da boş gibi yarım değerler olabilir → kendi yazısını tutar,
// geçerli bir sayı olunca hemen dışarı bildirir.
function FactorInput({ value, unit, onCommit }: { value: number; unit: '%' | 'puan'; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]); // dışarıdan değişince (−/+ ya da senaryo) güncelle

  const color = value > 0 ? colors.accent.default : value < 0 ? colors.negative.text : colors.text.primary;
  return (
    <View style={styles.valueBox}>
      <TextInput
        style={[styles.valueInput, { color }]}
        value={text}
        onChangeText={(t) => {
          const clean = t.replace(/[^0-9-]/g, '').replace(/(?!^)-/g, '').slice(0, 4); // sadece rakam, eksi başta
          setText(clean);
          const n = parseInt(clean, 10);
          if (!Number.isNaN(n)) onCommit(n);
        }}
        onBlur={() => setText(String(value))}
        keyboardType="numbers-and-punctuation"
        selectTextOnFocus
      />
      <Text style={[styles.valueUnit, { color }]}>{unit === '%' ? '%' : 'pn'}</Text>
    </View>
  );
}

// ── Senaryo kartı ──────────────────────────────────────────────────────
function ScenarioCard({
  s,
  active,
  onPress,
  half,
  badge,
}: {
  s: (typeof SCENARIOS)[number];
  active: boolean;
  onPress: () => void;
  half?: boolean;
  badge?: string;
}) {
  return (
    <Pressable style={[styles.card, half && styles.half, active && styles.cardActive]} onPress={onPress}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={[styles.scIcon, active && styles.scIconActive]}>
          <Ionicons name={s.icon as IconName} size={18} color={active ? colors.text.inverse : colors.accent.default} />
        </View>
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : (
          <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={18} color={colors.accent.default} />
        )}
      </View>
      <Text style={styles.scTitle}>{s.title}</Text>
      <Text style={styles.small}>{s.story}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  lead: { ...typography.body, color: colors.text.secondary },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginBottom: -4 },
  pfPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pfText: { fontSize: 13, fontWeight: '600', color: colors.text.primary },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: {
    backgroundColor: colors.glass,
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
  },
  half: { width: '48%', flexGrow: 1 },
  cardActive: { borderColor: colors.accent.default, backgroundColor: '#FFFFFF' },
  scIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  scIconActive: { backgroundColor: colors.accent.default },
  scTitle: { ...typography.bodyMedium, color: colors.text.primary },
  badge: { backgroundColor: colors.warning.background, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6, color: colors.warning.text },

  factorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  valueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 78,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.md,
    paddingHorizontal: 6,
  },
  valueInput: { width: 40, textAlign: 'right', fontSize: 15, fontWeight: '700', paddingVertical: 6, outlineWidth: 0 },
  valueUnit: { fontSize: 13, fontWeight: '700', marginLeft: 2 },
  stepVal: { minWidth: 72, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },

  hero: { borderRadius: 20, padding: spacing.md + 2, gap: spacing.md, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  sevIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sevText: { flex: 1, fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
  heroMoney: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, padding: spacing.sm + 2 },
  heroLabel: { fontSize: 11, color: 'rgba(255,255,255,0.55)' },
  heroStart: { fontSize: 16, fontWeight: '500', color: 'rgba(255,255,255,0.8)' },
  heroEnd: { fontSize: 24, fontWeight: '700', color: '#FFFFFF' },
  heroChip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  heroNote: { fontSize: 13, lineHeight: 19, color: 'rgba(255,255,255,0.75)' },
  heroChipText: { fontSize: 14, fontWeight: '800' },

  tileRow: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.sm + 2, gap: 2 },
  tileName: { fontSize: 16, fontWeight: '700', color: colors.text.primary, marginTop: 2 },
  tileVal: { fontSize: 13, fontWeight: '700' },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  impactRow: { gap: 6, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  divTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(30,41,59,0.05)' },
  divMid: { position: 'absolute', left: '50%', top: -2, width: 1, height: 12, backgroundColor: 'rgba(30,41,59,0.25)' },
  divBar: { position: 'absolute', top: 0, height: 8, borderRadius: 4 },
  parts: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.sm, gap: 4 },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },
  formula: { backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center' },
  formulaText: { fontSize: 15, fontWeight: '700', color: colors.accent.default },
  ctaRow: { flexDirection: 'row', alignItems: 'center' },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  bold: { fontWeight: '700' },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
