import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { type Alarm, type AlarmKind, MAX_ALARMS, mockAlarms, mockMarket, mockNotifSettings } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const KIND: Record<AlarmKind, { label: string; icon: IconName; color: string }> = {
  price: { label: 'Fiyat', icon: 'pricetag-outline', color: colors.chart[0] },
  portfolio: { label: 'Portföy', icon: 'briefcase-outline', color: colors.chart[3] },
  real: { label: 'Reel getiri', icon: 'trending-down-outline', color: colors.chart[1] },
};
const ALARM_ASSETS = ['Gram altın', 'USD', 'EUR', 'XU100', 'THYAO', 'ASELS', 'GARAN'];
const nameOf = (k?: string) => mockMarket.find((m) => m.key === k)?.name ?? k ?? '';
const num = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

// Alarmı tek bir sade cümleyle anlat: "Gram altın %3 düşerse"
export function alarmSentence(a: Alarm) {
  if (a.kind === 'real') return 'Reel getirim eksiye düşerse';
  if (a.kind === 'portfolio') return `Portföyüm %${num(a.value)} kaybederse`;
  const verb = a.dir === 'down' ? 'düşerse' : 'yükselirse';
  if (a.mode === 'pct') return `${nameOf(a.asset)} %${num(a.value)} ${verb}`;
  return `${nameOf(a.asset)} ${a.dir === 'down' ? '₺' + num(a.value) + ' altına' : '₺' + num(a.value) + ' üstüne'} ${a.dir === 'down' ? 'inerse' : 'çıkarsa'}`;
}

// Hazır şablonlar: tek dokunuşla alarm kur
const TEMPLATES: Omit<Alarm, 'id' | 'active'>[] = [
  { kind: 'price', asset: 'USD', dir: 'up', mode: 'pct', value: 2 },
  { kind: 'price', asset: 'XU100', dir: 'down', mode: 'pct', value: 5 },
  { kind: 'portfolio', dir: 'down', mode: 'pct', value: 10 },
];

// UC-37 / UC-38 · FR-096–100
export default function AlarmsScreen() {
  const [alarms, setAlarms] = useState<Alarm[]>(mockAlarms);
  const [editing, setEditing] = useState<Alarm | null>(null); // düzenlenen ya da yeni alarm
  const [notifs, setNotifs] = useState(mockNotifSettings);
  const [quiet, setQuiet] = useState(true);
  const [limitMsg, setLimitMsg] = useState(false);

  const activeCount = alarms.filter((a) => a.active).length;
  const sync = (next: Alarm[]) => {
    mockAlarms.splice(0, mockAlarms.length, ...next); // ekranlar arası hatırlansın
    setAlarms(next);
  };

  const openNew = (tpl?: Omit<Alarm, 'id' | 'active'>) => {
    if (activeCount >= MAX_ALARMS) return setLimitMsg(true); // FR-099
    setEditing({ id: '', active: true, ...(tpl ?? { kind: 'price', asset: 'Gram altın', dir: 'down', mode: 'pct', value: 3 }) });
  };
  const save = (a: Alarm) => {
    sync(a.id ? alarms.map((x) => (x.id === a.id ? a : x)) : [{ ...a, id: String(Date.now()) }, ...alarms]);
    setEditing(null);
  };
  const remove = (id: string) => {
    sync(alarms.filter((x) => x.id !== id));
    setEditing(null);
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Alarmlarım" />
          <Text style={styles.lead}>Önemli bir şey olduğunda sana haber verelim. Uygulamayı sürekli açıp bakmana gerek yok.</Text>

          {/* ── SAYAÇ (FR-099) ─────────────────────── */}
          <View style={styles.counter}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.small}>
                <Text style={styles.counterN}>{activeCount}</Text> / {MAX_ALARMS} aktif alarm
              </Text>
              <View style={styles.track}>
                <View style={[styles.bar, { width: `${(activeCount / MAX_ALARMS) * 100}%` }]} />
              </View>
            </View>
            <Pressable style={styles.newBtn} onPress={() => openNew()}>
              <Ionicons name="add" size={18} color={colors.text.inverse} />
              <Text style={styles.newText}>Yeni alarm</Text>
            </Pressable>
          </View>
          {limitMsg && (
            <View style={styles.limit}>
              <Ionicons name="alert-circle" size={16} color={colors.warning.text} />
              <Text style={[styles.small, { flex: 1, color: colors.warning.text }]}>
                En fazla {MAX_ALARMS} aktif alarm kurabilirsin. Yenisi için birini duraklat ya da sil.
              </Text>
            </View>
          )}

          {/* ── ALARMLAR ──────────────────────────── */}
          {alarms.map((a) => {
            const k = KIND[a.kind];
            const m = mockMarket.find((x) => x.key === a.asset);
            return (
              <Pressable key={a.id} style={[styles.alarm, !a.active && styles.alarmOff]} onPress={() => setEditing(a)}>
                <View style={[styles.kindIcon, { backgroundColor: k.color + '1F' }]}>
                  <Ionicons name={k.icon} size={20} color={k.color} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.alarmTitle}>{alarmSentence(a)}</Text>
                  <Text style={styles.small}>
                    {a.kind === 'price' && m
                      ? `Şu an ${m.unit === '₺' ? '₺' + num(m.price) : num(m.price)} · bugün ${m.changePct >= 0 ? '+' : '−'}%${num(Math.abs(m.changePct))}`
                      : a.kind === 'portfolio'
                        ? 'Bugün +%1,2 · koşul uzakta'
                        : 'Şu an reel getirin +%2,1'}
                  </Text>
                  {a.lastFired && (
                    <View style={styles.fired}>
                      <Ionicons name="notifications" size={11} color={colors.accent.default} />
                      <Text style={styles.firedText}>{a.lastFired} tetiklendi · 24 saat içinde tekrar gelmez</Text>
                    </View>
                  )}
                </View>
                <Switch
                  value={a.active}
                  onValueChange={(v) => {
                    if (v && activeCount >= MAX_ALARMS) return setLimitMsg(true);
                    setLimitMsg(false);
                    sync(alarms.map((x) => (x.id === a.id ? { ...x, active: v } : x)));
                  }}
                  trackColor={{ true: colors.accent.default }}
                />
              </Pressable>
            );
          })}
          {alarms.length === 0 && <Text style={styles.caption}>Henüz alarmın yok.</Text>}

          {/* ── HAZIR FİKİRLER ────────────────────── */}
          <Text style={styles.label}>HIZLI KUR</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {TEMPLATES.map((t) => (
              <Pressable key={alarmSentence({ ...t, id: '', active: true })} style={styles.chip} onPress={() => openNew(t)}>
                <Ionicons name="flash-outline" size={13} color={colors.accent.default} />
                <Text style={styles.chipText}>{alarmSentence({ ...t, id: '', active: true })}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* ── BİLDİRİM AYARLARI (FR-096 / FR-097) ── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Hangi bildirimler gelsin?</Text>
            {notifs.map((n) => (
              <View key={n.key} style={styles.setRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bodyMedium}>{n.label}</Text>
                  <Text style={styles.small}>{n.sub}</Text>
                </View>
                <Switch
                  value={n.on}
                  onValueChange={(v) => setNotifs(notifs.map((x) => (x.key === n.key ? { ...x, on: v } : x)))}
                  trackColor={{ true: colors.accent.default }}
                />
              </View>
            ))}
            <View style={[styles.setRow, styles.quiet]}>
              <Ionicons name="moon" size={18} color={colors.accent.default} />
              <View style={{ flex: 1 }}>
                <Text style={styles.bodyMedium}>Sessiz saatler · 22:00 – 08:00</Text>
                <Text style={styles.small}>Bu saatlerde gelenler sabah 08:00'de topluca iletilir.</Text>
              </View>
              <Switch value={quiet} onValueChange={setQuiet} trackColor={{ true: colors.accent.default }} />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>

      <AlarmSheet key={editing ? editing.id || 'new' : 'none'} alarm={editing} onClose={() => setEditing(null)} onSave={save} onDelete={remove} />
    </View>
  );
}

// ── Alarm oluştur / düzenle (FR-098) ───────────────────────────────────
function AlarmSheet({ alarm, onClose, onSave, onDelete }: { alarm: Alarm | null; onClose: () => void; onSave: (a: Alarm) => void; onDelete: (id: string) => void }) {
  // Taslak: kaydedilene kadar gerçek alarm değişmez. (Bileşen her alarm için "key" ile yeniden kurulur.)
  const [draft, setDraft] = useState<Alarm | null>(alarm);
  if (!alarm || !draft) return null;

  const set = (p: Partial<Alarm>) => setDraft({ ...draft, ...p });
  const m = mockMarket.find((x) => x.key === draft.asset);
  const stepVal = draft.mode === 'level' ? Math.max(0.5, Math.round((m?.price ?? 100) * 0.01)) : 1;

  const pickAsset = (k: string) => {
    const mm = mockMarket.find((x) => x.key === k);
    set({ asset: k, value: draft.mode === 'level' ? Math.round((mm?.price ?? 100) * (draft.dir === 'down' ? 0.95 : 1.05)) : draft.value });
  };
  const pickMode = (mode: 'pct' | 'level') =>
    set({ mode, value: mode === 'level' ? Math.round((m?.price ?? 100) * (draft.dir === 'down' ? 0.95 : 1.05)) : 3 });

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={{ gap: spacing.sm }}>
          <Text style={styles.cardHeading}>{alarm.id ? 'Alarmı düzenle' : 'Yeni alarm'}</Text>

          {/* Tür */}
          <View style={styles.segment}>
            {(Object.keys(KIND) as AlarmKind[]).map((k) => (
              <Pressable key={k} style={[styles.segItem, draft.kind === k && styles.segActive]} onPress={() => set({ kind: k, mode: 'pct', dir: 'down', value: k === 'portfolio' ? 5 : 3 })}>
                <Text style={[styles.segText, draft.kind === k && styles.segTextActive]}>{KIND[k].label}</Text>
              </Pressable>
            ))}
          </View>

          {draft.kind === 'price' && (
            <>
              <Text style={styles.label}>HANGİ YATIRIM?</Text>
              <View style={styles.wrap}>
                {ALARM_ASSETS.map((k) => (
                  <Pressable key={k} style={[styles.chip, draft.asset === k && styles.chipOn]} onPress={() => pickAsset(k)}>
                    <Text style={[styles.chipText, draft.asset === k && { color: colors.text.inverse }]}>{nameOf(k)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.label}>NE OLURSA?</Text>
              <View style={styles.segment}>
                {(['down', 'up'] as const).map((d) => (
                  <Pressable key={d} style={[styles.segItem, draft.dir === d && styles.segActive]} onPress={() => set({ dir: d })}>
                    <Text style={[styles.segText, draft.dir === d && styles.segTextActive]}>{d === 'down' ? '↓ Düşerse' : '↑ Yükselirse'}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.segment}>
                {(['pct', 'level'] as const).map((md) => (
                  <Pressable key={md} style={[styles.segItem, draft.mode === md && styles.segActive]} onPress={() => pickMode(md)}>
                    <Text style={[styles.segText, draft.mode === md && styles.segTextActive]}>{md === 'pct' ? 'Yüzde değişim' : 'Fiyat seviyesi'}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {draft.kind !== 'real' && (
            <View style={styles.valueRow}>
              <Pressable style={styles.stepBtn} onPress={() => set({ value: Math.max(draft.mode === 'pct' ? 1 : stepVal, draft.value - stepVal) })}>
                <Ionicons name="remove" size={18} color={colors.text.primary} />
              </Pressable>
              <Text style={styles.valueText}>{draft.mode === 'pct' ? `%${num(draft.value)}` : `₺${num(draft.value)}`}</Text>
              <Pressable style={styles.stepBtn} onPress={() => set({ value: Math.min(draft.mode === 'pct' ? 50 : 1e7, draft.value + stepVal) })}>
                <Ionicons name="add" size={18} color={colors.text.primary} />
              </Pressable>
            </View>
          )}
          {draft.kind === 'price' && draft.mode === 'level' && m && (
            <Text style={[styles.small, { textAlign: 'center' }]}>Şu anki fiyat: ₺{num(m.price)}</Text>
          )}
          {draft.kind === 'real' && (
            <Text style={styles.body}>Kazancın enflasyonun altına düştüğü anda (reel getiri eksiye geçince) haber veririz.</Text>
          )}

          {/* Önizleme cümlesi */}
          <View style={styles.preview}>
            <Ionicons name="notifications" size={18} color={colors.accent.default} />
            <Text style={styles.previewText}>"{alarmSentence(draft)}" haber ver.</Text>
          </View>
          <Text style={styles.small}>Aynı alarm 24 saat içinde en fazla bir kez gelir.</Text>

          <Pressable style={styles.saveBtn} onPress={() => onSave(draft)}>
            <Text style={styles.saveText}>{alarm.id ? 'KAYDET' : 'ALARMI KUR'}</Text>
          </Pressable>
          {!!alarm.id && (
            <Pressable style={styles.delBtn} onPress={() => onDelete(alarm.id)}>
              <Ionicons name="trash-outline" size={16} color={colors.negative.text} />
              <Text style={styles.delText}>Alarmı sil</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  lead: { ...typography.body, color: colors.text.secondary },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary },

  counter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  counterN: { fontSize: 18, fontWeight: '800', color: colors.text.primary },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.08)', overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent.default },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 10 },
  newText: { color: colors.text.inverse, fontWeight: '700', fontSize: 13 },
  limit: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.warning.background, borderRadius: radius.md, padding: spacing.sm },

  alarm: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md },
  alarmOff: { opacity: 0.55 },
  kindIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  alarmTitle: { ...typography.bodyMedium, color: colors.text.primary },
  fired: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  firedText: { fontSize: 10, fontWeight: '600', color: colors.accent.default },

  chipsRow: { gap: spacing.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  quiet: { backgroundColor: colors.accent.light, borderTopWidth: 0, borderRadius: radius.md, padding: spacing.sm, marginTop: spacing.xs },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { maxHeight: '88%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.15)', marginBottom: spacing.sm },
  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },
  valueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg, marginVertical: spacing.xs },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  valueText: { minWidth: 110, textAlign: 'center', fontSize: 32, fontWeight: '700', color: colors.text.primary },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.md },
  previewText: { flex: 1, ...typography.bodyMedium, color: colors.accent.default },
  saveBtn: { alignItems: 'center', backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  saveText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },
  delBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: spacing.sm },
  delText: { fontWeight: '700', color: colors.negative.text },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
});
