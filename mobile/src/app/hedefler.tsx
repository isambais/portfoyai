import Ionicons from '@expo/vector-icons/Ionicons';
import { useId, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { EXPECTED_INFLATION, type Goal, type GoalIcon, mockGoals, TODAY_YM, type YM } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { goalStats, monthsBetween, ymText } from '@/utils/goals';

const ICONS: { key: GoalIcon; label: string; color: string }[] = [
  { key: 'home', label: 'Ev', color: colors.chart[0] },
  { key: 'car', label: 'Araba', color: colors.chart[1] },
  { key: 'school', label: 'Eğitim', color: colors.chart[2] },
  { key: 'airplane', label: 'Tatil', color: '#0EA5E9' },
  { key: 'shield-checkmark', label: 'Acil durum', color: colors.chart[3] },
  { key: 'star', label: 'Diğer', color: '#DB2777' },
];
const iconColor = (k: GoalIcon) => ICONS.find((i) => i.key === k)?.color ?? colors.accent.default;
const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
const grouped = (n: number) => (n ? new Intl.NumberFormat('tr-TR').format(n) : '');
const addMonths = (d: YM, k: number): YM => {
  const t = d.y * 12 + (d.m - 1) + k;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};

// UC-08 · FR-019 / FR-020 / FR-021
export default function GoalsScreen() {
  const [goals, setGoals] = useState<Goal[]>(mockGoals);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [hero, setHero] = useState({ w: 0, h: 0 });
  const gid = 'gl' + useId().replace(/:/g, '');

  const sync = (next: Goal[]) => {
    mockGoals.splice(0, mockGoals.length, ...next);
    setGoals(next);
  };
  const stats = goals.map(goalStats);
  const totalSaved = goals.reduce((s, g) => s + g.saved, 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const onTrack = stats.filter((s) => s.onTrack).length;
  const monthlyAll = stats.reduce((s, x) => s + x.monthly, 0);

  const openNew = () =>
    setEditing({ id: '', name: '', icon: 'star', target: 100000, saved: 0, due: addMonths(TODAY_YM, 24), created: TODAY_YM });

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Hedeflerim" />

          {/* ── ÖZET ──────────────────────────────── */}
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
            <Text style={styles.heroOver}>{goals.length} HEDEF · TOPLAM BİRİKİM</Text>
            <Text style={styles.heroBig}>{formatTL0(totalSaved)}</Text>
            <Text style={styles.heroSub}>{formatTL0(totalTarget)} hedefin %{Math.round((totalSaved / Math.max(1, totalTarget)) * 100)} kadarı</Text>
            <View style={styles.heroTrack}>
              <View style={[styles.heroBar, { width: `${Math.min(100, (totalSaved / Math.max(1, totalTarget)) * 100)}%` }]} />
            </View>
            <View style={styles.heroStats}>
              <View style={styles.heroStat}>
                <Text style={[styles.heroN, { color: '#6EE7B7' }]}>{onTrack}</Text>
                <Text style={styles.heroLabel}>yolunda</Text>
              </View>
              <View style={styles.heroDiv} />
              <View style={styles.heroStat}>
                <Text style={[styles.heroN, { color: '#FCA5A5' }]}>{goals.length - onTrack}</Text>
                <Text style={styles.heroLabel}>geride</Text>
              </View>
              <View style={styles.heroDiv} />
              <View style={[styles.heroStat, { flex: 1.6 }]}>
                <Text style={styles.heroN}>{formatTL0(monthlyAll)}</Text>
                <Text style={styles.heroLabel}>ayda biriktirmen gereken</Text>
              </View>
            </View>
          </View>

          {/* ── HEDEFLER ──────────────────────────── */}
          {goals.map((g, i) => {
            const s = stats[i];
            const c = iconColor(g.icon);
            return (
              <Pressable key={g.id} style={styles.card} onPress={() => setEditing(g)}>
                <View style={styles.row}>
                  <View style={[styles.goalIcon, { backgroundColor: c + '1F' }]}>
                    <Ionicons name={g.icon} size={22} color={c} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.goalName}>{g.name}</Text>
                    <Text style={styles.small}>
                      {ymText(g.due)} · {s.left} ay kaldı
                    </Text>
                  </View>
                  <View style={[styles.status, { backgroundColor: s.done ? colors.positive.background : s.onTrack ? colors.positive.background : colors.negative.background }]}>
                    <Ionicons
                      name={s.done ? 'trophy' : s.onTrack ? 'checkmark-circle' : 'alert-circle'}
                      size={12}
                      color={s.onTrack || s.done ? colors.positive.text : colors.negative.text}
                    />
                    <Text style={[styles.statusText, { color: s.onTrack || s.done ? colors.positive.text : colors.negative.text }]}>
                      {s.done ? 'Tamamlandı' : s.onTrack ? 'Yolunda' : 'Geride'}
                    </Text>
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={styles.amount}>
                    {formatTL0(g.saved)} <Text style={styles.amountOf}>/ {formatTL0(g.target)}</Text>
                  </Text>
                  <Text style={[styles.pct, { color: c }]}>%{Math.round(s.progress * 100)}</Text>
                </View>
                {/* İlerleme + "bu zamana kadar olması gereken" çizgisi */}
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${s.progress * 100}%`, backgroundColor: c }]} />
                  {!s.done && <View style={[styles.marker, { left: `${s.expected * 100}%` }]} />}
                </View>

                {!s.done && (
                  <View style={styles.facts}>
                    <View style={styles.fact}>
                      <Ionicons name="calendar-outline" size={14} color={colors.text.secondary} />
                      <Text style={styles.factText}>
                        Ayda <Text style={styles.factStrong}>{formatTL0(s.monthly)}</Text> biriktirmelisin
                      </Text>
                    </View>
                    <View style={styles.fact}>
                      <Ionicons name="trending-up-outline" size={14} color={colors.text.secondary} />
                      <Text style={styles.factText}>
                        Enflasyonla {ymText(g.due)} tarihinde <Text style={styles.factStrong}>{formatTL0(s.futureCost)}</Text> eder
                      </Text>
                    </View>
                  </View>
                )}
              </Pressable>
            );
          })}

          <Pressable style={styles.addBtn} onPress={openNew}>
            <Ionicons name="add" size={18} color={colors.accent.default} />
            <Text style={styles.link}>Yeni hedef ekle</Text>
          </Pressable>

          <Text style={styles.small}>
            Gri çizgi: bu zamana kadar ulaşman gereken seviye. Çubuk çizginin gerisindeyse hedef "geride" sayılır. Gelecek maliyet, yıllık %
            {Math.round(EXPECTED_INFLATION * 100)} beklenen enflasyonla tahmin edilir.
          </Text>
        </ScrollView>
      </SafeAreaView>

      <GoalSheet
        key={editing ? editing.id || 'new' : 'none'}
        goal={editing}
        onClose={() => setEditing(null)}
        onSave={(g) => {
          sync(g.id ? goals.map((x) => (x.id === g.id ? g : x)) : [...goals, { ...g, id: String(Date.now()) }]);
          setEditing(null);
        }}
        onDelete={(id) => {
          sync(goals.filter((x) => x.id !== id));
          setEditing(null);
        }}
      />
    </View>
  );
}

// ── Hedef oluştur / düzenle (FR-019) ───────────────────────────────────
function GoalSheet({ goal, onClose, onSave, onDelete }: { goal: Goal | null; onClose: () => void; onSave: (g: Goal) => void; onDelete: (id: string) => void }) {
  const [d, setD] = useState<Goal | null>(goal); // taslak
  if (!goal || !d) return null;
  const set = (p: Partial<Goal>) => setD({ ...d, ...p });
  const s = goalStats({ ...d, created: goal.id ? goal.created : TODAY_YM });
  const valid = d.name.trim().length > 0 && d.target > 0 && monthsBetween(TODAY_YM, d.due) >= 1;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled">
          <Text style={styles.cardHeading}>{goal.id ? 'Hedefi düzenle' : 'Yeni hedef'}</Text>

          <Text style={styles.label}>NE İÇİN?</Text>
          <View style={styles.iconRow}>
            {ICONS.map((i) => (
              <Pressable key={i.key} style={[styles.iconChip, d.icon === i.key && { backgroundColor: i.color, borderColor: i.color }]} onPress={() => set({ icon: i.key })}>
                <Ionicons name={i.key} size={18} color={d.icon === i.key ? '#FFFFFF' : i.color} />
                <Text style={[styles.iconLabel, d.icon === i.key && { color: '#FFFFFF' }]}>{i.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={styles.input} value={d.name} onChangeText={(t) => set({ name: t })} placeholder="Hedefin adı (ör. Ev peşinatı)" placeholderTextColor={colors.text.secondary} maxLength={28} />

          <View style={styles.twoCol}>
            <Money label="HEDEF TUTAR" value={d.target} onChange={(v) => set({ target: v })} />
            <Money label="ŞU AN BİRİKEN" value={d.saved} onChange={(v) => set({ saved: v })} />
          </View>

          <Text style={styles.label}>NE ZAMANA KADAR?</Text>
          <View style={styles.dateRow}>
            <Pressable style={styles.stepBtn} onPress={() => monthsBetween(TODAY_YM, addMonths(d.due, -1)) >= 1 && set({ due: addMonths(d.due, -1) })}>
              <Ionicons name="remove" size={18} color={colors.text.primary} />
            </Pressable>
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={styles.dateText}>{ymText(d.due)}</Text>
              <Text style={styles.small}>{monthsBetween(TODAY_YM, d.due)} ay sonra</Text>
            </View>
            <Pressable style={styles.stepBtn} onPress={() => set({ due: addMonths(d.due, 1) })}>
              <Ionicons name="add" size={18} color={colors.text.primary} />
            </Pressable>
          </View>

          {/* Canlı hesap (FR-020) */}
          {valid && (
            <View style={styles.calc}>
              <View style={styles.calcRow}>
                <Text style={styles.body}>Ayda biriktirmen gereken</Text>
                <Text style={styles.calcVal}>{formatTL0(s.monthly)}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.body}>{ymText(d.due)} tarihindeki fiyatı</Text>
                <Text style={styles.calcVal}>{formatTL0(s.futureCost)}</Text>
              </View>
              <Text style={styles.small}>Fiyatlar her yıl yaklaşık %{Math.round(EXPECTED_INFLATION * 100)} artarsa. Aylık tutarı da her yıl bu oranda artırmayı unutma.</Text>
            </View>
          )}

          <Pressable style={[styles.saveBtn, !valid && { opacity: 0.4 }]} disabled={!valid} onPress={() => onSave(d)}>
            <Text style={styles.saveText}>{goal.id ? 'KAYDET' : 'HEDEFİ EKLE'}</Text>
          </Pressable>
          {!!goal.id && (
            <Pressable style={styles.delBtn} onPress={() => onDelete(goal.id)}>
              <Ionicons name="trash-outline" size={16} color={colors.negative.text} />
              <Text style={styles.delText}>Hedefi sil</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Money({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.moneyBox}>
        <Text style={styles.prefix}>₺</Text>
        <TextInput
          style={styles.moneyInput}
          value={grouped(value)}
          onChangeText={(t) => onChange(Number(digits(t)) || 0)}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.text.secondary}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.sm, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroBig: { fontSize: 40, fontWeight: '300', color: '#FFFFFF', letterSpacing: -1 },
  heroSub: { fontSize: 13, color: 'rgba(255,255,255,0.75)', marginTop: -4 },
  heroTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  heroBar: { height: 8, borderRadius: 4, backgroundColor: '#818CF8' },
  heroStats: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, paddingVertical: spacing.sm, marginTop: spacing.xs },
  heroStat: { flex: 1, alignItems: 'center', gap: 2 },
  heroDiv: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.12)' },
  heroN: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  heroLabel: { fontSize: 11, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },

  card: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  goalIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  goalName: { ...typography.bodyMedium, fontSize: 16, color: colors.text.primary },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 4 },
  statusText: { fontSize: 11, fontWeight: '700' },
  amount: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  amountOf: { fontSize: 13, fontWeight: '500', color: colors.text.secondary },
  pct: { fontSize: 16, fontWeight: '800' },
  track: { height: 10, borderRadius: 5, backgroundColor: 'rgba(30,41,59,0.07)' },
  fill: { height: 10, borderRadius: 5 },
  marker: { position: 'absolute', top: -4, width: 3, height: 18, marginLeft: -1.5, borderRadius: 2, backgroundColor: '#475569' },
  facts: { gap: 4, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  factText: { fontSize: 13, color: colors.text.secondary, flex: 1 },
  factStrong: { fontWeight: '700', color: colors.text.primary },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accent.default, borderRadius: radius.lg, paddingVertical: spacing.md },
  link: { ...typography.bodyMedium, color: colors.accent.default },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { maxHeight: '90%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.15)', marginBottom: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  iconRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  iconChip: { width: '31%', flexGrow: 1, alignItems: 'center', gap: 3, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.md, paddingVertical: 9 },
  iconLabel: { fontSize: 11, fontWeight: '600', color: colors.text.primary },
  input: { borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text.primary, outlineWidth: 0 },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  moneyBox: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.md, paddingHorizontal: spacing.sm },
  prefix: { fontSize: 16, color: colors.text.secondary },
  moneyInput: { flex: 1, width: 40, fontSize: 18, fontWeight: '600', color: colors.text.primary, paddingVertical: 10, outlineWidth: 0 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  dateText: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  calc: { backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.md, gap: 6 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  calcVal: { fontSize: 16, fontWeight: '800', color: colors.accent.default },
  saveBtn: { alignItems: 'center', backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  saveText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },
  delBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: spacing.sm },
  delText: { fontWeight: '700', color: colors.negative.text },

  body: { ...typography.body, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
