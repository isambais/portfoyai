import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockPortfolio } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { fillRemainder, IDEAS, labelOf, MAX_WEIGHT, type Row, simulateMix, UNIVERSE, type AssetGroup } from '@/utils/whatif';

// Gerçek portföy: buna HİÇ dokunmuyoruz (FR-077). Ekrandaki her şey bunun kopyası.
const ORIGINAL: Row[] = mockPortfolio.holdings.map((h) => ({ key: h.asset, w: h.pct }));
const originalW = (key: string) => ORIGINAL.find((r) => r.key === key)?.w ?? 0;

const YEARS = [1, 3, 5] as const;
const GROUPS: AssetGroup[] = ['Hisse senetleri', 'Altın ve gümüş', 'Döviz', 'Faiz ve fon'];

const COLOR_NOW = '#94A3B8'; // şu anki portföy: gri, kesikli
const COLOR_TRY = colors.chart[0]; // senin denemen: mor

// FR-078: kayıtlı denemeler. Bileşenin dışında → ekrandan çıkıp girince kaybolmaz (uygulama açıkken)
type Saved = { id: string; name: string; rows: Row[] };
const savedStore: Saved[] = [
  {
    id: 's1',
    name: 'Altın ağırlıklı',
    rows: [
      { key: 'THYAO', w: 8 },
      { key: 'GARAN', w: 8 },
      { key: 'ASELS', w: 7 },
      { key: 'BIMAS', w: 7 },
      { key: 'KCHOL', w: 5 },
      { key: 'Mevduat / Para piyasası', w: 25 },
      { key: 'Gram altın', w: 30 },
      { key: 'USD', w: 10 },
    ],
  },
];

const sameRows = (a: Row[], b: Row[]) =>
  a.length === b.length && a.every((r) => b.find((x) => x.key === r.key)?.w === r.w);

const pct = (v: number) => (v < 0 ? '−%' : '%') + Math.abs(Math.round(v));
const riskWord = (s: number) => (s < 0 ? 'Zayıf' : s < 0.5 ? 'Orta' : s < 1 ? 'İyi' : 'Çok iyi');

// UC-30 · FR-077 / FR-078
export default function WhatIfScreen() {
  const [rows, setRows] = useState<Row[]>(ORIGINAL);
  const [years, setYears] = useState<(typeof YEARS)[number]>(3);
  const [saved, setSaved] = useState<Saved[]>(savedStore);
  const [addOpen, setAddOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');

  // ── kurallar ──
  const total = rows.reduce((s, r) => s + r.w, 0);
  const over = rows.filter((r) => r.w > MAX_WEIGHT);
  const valid = total === 100 && over.length === 0 && rows.length >= 2;
  const changed = !sameRows(rows, ORIGINAL);

  const setW = (key: string, w: number) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, w: Math.max(0, Math.min(100, w)) } : r)));
  const remove = (key: string) => setRows(rows.filter((r) => r.key !== key));
  const add = (key: string) => {
    setRows([...rows, { key, w: 0 }]);
    setAddOpen(false);
  };

  // ── kıyas (sadece kurallar tamamsa) ──
  const now = simulateMix(ORIGINAL, years);
  const trial = valid ? simulateMix(rows, years) : null;
  const end = (v: number[]) => v[v.length - 1];
  const diff = trial ? end(trial.values) - end(now.values) : 0;

  const save = () => {
    const item = { id: String(Date.now()), name: name.trim() || `Deneme ${saved.length + 1}`, rows };
    savedStore.push(item);
    setSaved([...savedStore]);
    setSaveOpen(false);
    setName('');
  };

  const notInMix = UNIVERSE.filter((a) => !rows.some((r) => r.key === a.key));

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Ya şöyle yapsaydım?" />
          <Text style={styles.lead}>Portföyünün bir kopyasıyla oyna, geçmişte nasıl giderdi gör.</Text>

          <View style={styles.copyPill}>
            <Ionicons name="copy-outline" size={14} color={colors.accent.default} />
            <Text style={styles.copyText}>KOPYA · Gerçek portföyün değişmez</Text>
          </View>

          {/* ── KAYITLI DENEMELER (FR-078) ─────────── */}
          <View style={{ gap: spacing.xs }}>
            <Text style={styles.label}>Denemelerin</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              <Pressable style={[styles.chip, !changed && styles.chipActive]} onPress={() => setRows(ORIGINAL)}>
                <Ionicons name="briefcase-outline" size={14} color={!changed ? colors.text.inverse : colors.text.primary} />
                <Text style={[styles.chipText, !changed && styles.chipTextActive]}>Şu anki portföyüm</Text>
              </Pressable>
              {saved.map((s) => {
                const active = sameRows(rows, s.rows);
                return (
                  <Pressable key={s.id} style={[styles.chip, active && styles.chipActive]} onPress={() => setRows(s.rows)}>
                    <Ionicons name="bookmark" size={13} color={active ? colors.text.inverse : colors.accent.default} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* ── DÜZENLE (FR-077) ───────────────────── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Dağılımı değiştir</Text>
              {changed && (
                <Pressable style={styles.row} onPress={() => setRows(ORIGINAL)} hitSlop={8}>
                  <Ionicons name="refresh" size={14} color={colors.accent.default} />
                  <Text style={styles.link}>Baştan al</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.small}>Hızlı fikirler:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {IDEAS.map((idea) => (
                <Pressable key={idea.label} style={[styles.chip, styles.chipIdea]} onPress={() => setRows(idea.apply(rows))}>
                  <Ionicons name="bulb-outline" size={13} color={colors.accent.default} />
                  <Text style={[styles.chipText, { color: colors.accent.default }]}>{idea.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {rows.map((r) => {
              const orig = originalW(r.key);
              const isNew = !ORIGINAL.some((o) => o.key === r.key);
              const moved = r.w !== orig;
              const tooBig = r.w > MAX_WEIGHT;
              return (
                <View key={r.key} style={styles.assetRow}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{labelOf(r.key)}</Text>
                      <Text style={styles.small}>
                        {isNew ? 'yeni eklendi' : `şu an %${orig}`}
                        {moved && !isNew ? ` → %${r.w}` : ''}
                      </Text>
                    </View>
                    <View style={styles.stepper}>
                      <Pressable style={styles.stepBtn} onPress={() => setW(r.key, r.w - 1)} hitSlop={6}>
                        <Ionicons name="remove" size={16} color={colors.text.primary} />
                      </Pressable>
                      <Text style={[styles.stepVal, moved && { color: colors.accent.default }, tooBig && { color: colors.negative.text }]}>
                        %{r.w}
                      </Text>
                      <Pressable style={styles.stepBtn} onPress={() => setW(r.key, r.w + 1)} hitSlop={6}>
                        <Ionicons name="add" size={16} color={colors.text.primary} />
                      </Pressable>
                    </View>
                    <Pressable onPress={() => remove(r.key)} hitSlop={8} style={{ marginLeft: 4 }}>
                      <Ionicons name="close-circle" size={20} color={colors.text.secondary} />
                    </Pressable>
                  </View>
                  {/* çubuk: tam dolu = %40 sınırı. Gri çizgi = şu anki ağırlık */}
                  <View style={styles.track}>
                    <View style={[styles.bar, { width: `${Math.min(100, (r.w / MAX_WEIGHT) * 100)}%`, backgroundColor: tooBig ? colors.negative.icon : COLOR_TRY }]} />
                    {!isNew && <View style={[styles.marker, { left: `${Math.min(100, (orig / MAX_WEIGHT) * 100)}%` }]} />}
                  </View>
                </View>
              );
            })}

            <Pressable style={styles.addBtn} onPress={() => setAddOpen(true)}>
              <Ionicons name="add" size={16} color={colors.accent.default} />
              <Text style={styles.link}>Varlık ekle</Text>
            </Pressable>

            {/* Toplam ve kurallar */}
            <View style={[styles.totalBox, valid ? styles.totalOk : styles.totalBad]}>
              <Ionicons
                name={valid ? 'checkmark-circle' : 'alert-circle'}
                size={18}
                color={valid ? colors.positive.text : colors.warning.text}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.bodyMedium, { color: valid ? colors.positive.text : colors.warning.text }]}>
                  Toplam %{total}
                  {total < 100 ? ` · %${100 - total} boşta` : total > 100 ? ` · %${total - 100} fazla` : ''}
                </Text>
                {over.length > 0 && (
                  <Text style={styles.small}>
                    {over.map((o) => labelOf(o.key)).join(', ')} %{MAX_WEIGHT}'tan fazla olamaz (tek yere çok para riskli).
                  </Text>
                )}
                {rows.length < 2 && <Text style={styles.small}>En az 2 varlık olmalı.</Text>}
              </View>
              {total < 100 && (
                <Pressable style={styles.fixBtn} onPress={() => setRows(fillRemainder(rows))}>
                  <Text style={styles.fixText}>Dağıt</Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* ── KIYAS (FR-078) ─────────────────────── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Geçmişte nasıl giderdi?</Text>
            </View>
            <View style={styles.segment}>
              {YEARS.map((y) => (
                <Pressable key={y} style={[styles.segItem, years === y && styles.segActive]} onPress={() => setYears(y)}>
                  <Text style={[styles.segText, years === y && styles.segTextActive]}>Son {y} yıl</Text>
                </Pressable>
              ))}
            </View>

            {!trial ? (
              <Text style={styles.caption}>Toplamı %100 yap, sonucu hemen görelim.</Text>
            ) : !changed ? (
              <Text style={styles.caption}>Henüz bir şey değiştirmedin. Yukarıdan bir ağırlığı değiştir ya da hızlı fikirlerden birini dene.</Text>
            ) : (
              <>
                {/* Karar */}
                <View style={styles.verdict}>
                  <Ionicons
                    name={Math.abs(diff) < 1 ? 'remove-circle' : diff > 0 ? 'trending-up' : 'trending-down'}
                    size={22}
                    color={Math.abs(diff) < 1 ? colors.text.secondary : diff > 0 ? colors.positive.text : colors.negative.text}
                  />
                  <Text style={styles.verdictText}>
                    {Math.abs(diff) < 1
                      ? 'Neredeyse aynı sonuç.'
                      : diff > 0
                        ? `Denemen ${Math.round(diff)} TL daha iyi giderdi.`
                        : `Şu anki portföyün ${Math.round(-diff)} TL daha iyi.`}
                  </Text>
                </View>

                {/* Yan yana iki kutu */}
                <View style={styles.compareRow}>
                  {[
                    { title: 'Şu anki', color: COLOR_NOW, r: now },
                    { title: 'Denemen', color: COLOR_TRY, r: trial },
                  ].map((c) => (
                    <View key={c.title} style={[styles.compareBox, { borderColor: c.color }]}>
                      <View style={styles.row}>
                        <View style={[styles.dot, { backgroundColor: c.color }]} />
                        <Text style={styles.small}>{c.title}</Text>
                      </View>
                      <Text style={styles.compareVal}>{Math.round(end(c.r.values))} TL</Text>
                      <Text style={styles.small}>100 TL'den</Text>
                      <View style={styles.compareLine}>
                        <Text style={styles.small}>En kötü anı</Text>
                        <Text style={styles.smallStrong}>{pct(c.r.metrics.maxDrawdown)}</Text>
                      </View>
                      <View style={styles.compareLine}>
                        <Text style={styles.small}>Riske göre</Text>
                        <Text style={styles.smallStrong}>{riskWord(c.r.metrics.sharpe)}</Text>
                      </View>
                    </View>
                  ))}
                </View>

                <LineChart
                  series={[
                    { name: 'Şu anki', values: now.values, color: COLOR_NOW, dashed: true },
                    { name: 'Denemen', values: trial.values, color: COLOR_TRY },
                  ]}
                  unit="ay"
                  height={170}
                  format={(v) => `${Math.round(v)} TL`}
                  hint="İkisi de 100 TL ile başlar. Görmek için grafiğe dokun."
                />

                <Pressable style={styles.primaryPill} onPress={() => setSaveOpen(true)}>
                  <Ionicons name="bookmark-outline" size={16} color={colors.text.inverse} />
                  <Text style={styles.primaryPillText}>DENEMEYİ KAYDET</Text>
                </Pressable>
              </>
            )}
          </View>

          <Notice variant="warning" message="Geçmişte iyi gitmesi gelecekte de iyi gideceği anlamına gelmez. Bu bir yatırım tavsiyesi değildir." />
        </ScrollView>
      </SafeAreaView>

      {/* ── VARLIK EKLE ──────────────────────────── */}
      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAddOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.cardHeading}>Varlık ekle</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {GROUPS.map((g) => {
              const items = notInMix.filter((a) => a.group === g);
              if (items.length === 0) return null;
              return (
                <View key={g} style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
                  <Text style={styles.label}>{g}</Text>
                  <View style={styles.chipsWrap}>
                    {items.map((a) => (
                      <Pressable key={a.key} style={styles.chip} onPress={() => add(a.key)}>
                        <Ionicons name="add" size={14} color={colors.accent.default} />
                        <Text style={styles.chipText}>{a.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              );
            })}
            {notInMix.length === 0 && <Text style={styles.caption}>Hepsi zaten eklenmiş.</Text>}
          </ScrollView>
        </View>
      </Modal>

      {/* ── KAYDET ───────────────────────────────── */}
      <Modal visible={saveOpen} transparent animationType="slide" onRequestClose={() => setSaveOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSaveOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.cardHeading}>Denemeyi kaydet</Text>
          <Text style={styles.caption}>Sonra "Denemelerin" listesinden açıp tekrar inceleyebilirsin.</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={`Deneme ${saved.length + 1}`}
            placeholderTextColor={colors.text.secondary}
            maxLength={24}
          />
          <Pressable style={styles.primaryPill} onPress={save}>
            <Text style={styles.primaryPillText}>KAYDET</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  lead: { ...typography.body, color: colors.text.secondary },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent.light,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  copyText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: colors.accent.default },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.text.secondary },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },

  chipsRow: { gap: spacing.xs },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipIdea: { backgroundColor: colors.accent.light, borderColor: colors.accent.light },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  chipTextActive: { color: colors.text.inverse },

  assetRow: { gap: 6, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 40, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.06)' },
  bar: { height: 6, borderRadius: 3 },
  marker: { position: 'absolute', top: -3, width: 2, height: 12, marginLeft: -1, backgroundColor: COLOR_NOW, borderRadius: 1 },

  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent.default,
    borderRadius: radius.full,
    paddingVertical: 10,
  },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  totalBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, padding: spacing.sm },
  totalOk: { backgroundColor: colors.positive.background },
  totalBad: { backgroundColor: colors.warning.background },
  fixBtn: { backgroundColor: colors.warning.text, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  fixText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },

  verdict: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: spacing.sm },
  verdictText: { flex: 1, ...typography.bodyMedium, fontSize: 16, color: colors.text.primary },
  compareRow: { flexDirection: 'row', gap: spacing.xs },
  compareBox: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: radius.md, borderTopWidth: 3, padding: spacing.sm, gap: 2 },
  compareVal: { fontSize: 24, fontWeight: '700', color: colors.text.primary },
  compareLine: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },

  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary.pressed,
    borderRadius: radius.full,
    paddingVertical: 15,
  },
  primaryPillText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.lg,
    gap: spacing.sm,
    paddingBottom: spacing.xl * 1.5,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.15)' },
  input: {
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text.primary,
    outlineWidth: 0,
  },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
