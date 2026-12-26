// Hedef oluştur / düzenle penceresi — Hedeflerim ve hedef detayı ortak kullanır (FR-019, FR-020).
// Tasarım Ana Sayfa'daki + menüsüyle aynı: arka plan bulanıklaşır, cam panel alttan yaylanarak gelir, bölümler sırayla belirir,
// altta yuvarlak kapat düğmesi. Renkler Hedeflerim'in: turuncu + sarı.
import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari, UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import Animated, { FadeInDown, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { type Portfoy, portfoyApi } from '@/api/portfoy';
import { H, SARI } from '@/components/hedef-renk';
import { PressScale } from '@/components/motion';
import { Notice } from '@/components/notice';
import { EXPECTED_INFLATION, type Goal, type GoalIcon, TODAY_YM, type YM } from '@/data/mock';
import { colors, karanlik, radius, spacing } from '@/theme';

const CAM = karanlik ? 'rgba(20,20,24,0.84)' : 'rgba(255,255,255,0.9)';
const CIZGI = karanlik ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
const IC = karanlik ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)';
// Bölümler sırayla, aşağıdan yaylanarak belirir
const gir = (i: number) => FadeInDown.delay(60 + i * 45).springify().damping(17).reduceMotion(ReduceMotion.System);
import { formatTL0 } from '@/utils/format';
import { goalStats, monthsBetween, ymText } from '@/utils/goals';

export const ICONS: { key: GoalIcon; label: string; color: string }[] = [
  { key: 'home', label: 'Ev', color: colors.chart[0] },
  { key: 'car', label: tx('Araba'), color: colors.chart[1] },
  { key: 'school', label: tx('Eğitim'), color: colors.chart[2] },
  { key: 'airplane', label: tx('Tatil'), color: '#0EA5E9' },
  { key: 'shield-checkmark', label: tx('Acil durum'), color: colors.chart[3] },
  { key: 'star', label: tx('Diğer'), color: '#DB2777' },
];
export const iconColor = (k: GoalIcon) => ICONS.find((i) => i.key === k)?.color ?? colors.accent.default;
const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
const grouped = (n: number) => (n ? new Intl.NumberFormat(YEREL).format(n) : '');
export const addMonths = (d: YM, k: number): YM => {
  const t = d.y * 12 + (d.m - 1) + k;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};


// ── Hedef oluştur / düzenle (FR-019) ───────────────────────────────────
export function GoalSheet({ goal, onClose, onSave, onDelete }: { goal: Goal | null; onClose: () => void; onSave: (g: Goal) => Promise<void>; onDelete: (id: string) => Promise<void> }) {
  const [d, setD] = useState<Goal | null>(goal); // taslak
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [portfoyler, setPortfoyler] = useState<Portfoy[]>([]);
  useEffect(() => {
    if (goal) portfoyApi.listele().then(setPortfoyler, () => setPortfoyler([]));
  }, [goal?.id]);
  // Açılış: panel alttan yaylanır, zemin bulanıklaşır. Kapanış: panel aşağı iner, zemin solar, sonra kapanır.
  const kenar = useSafeAreaInsets();
  const altBosluk = kenar.bottom;
  // Panel ekranın üstünden taşmasın: üst çentik + kapat düğmesi (56) + aralıklar düşülür
  const enFazla = Dimensions.get('window').height - kenar.top - kenar.bottom - 56 - spacing.md * 3 - 12;
  const azHareket = useReducedMotion();
  const EKRAN = Dimensions.get('window').height;
  const y = useSharedValue(EKRAN);
  const zemin = useSharedValue(0);
  useEffect(() => {
    if (!goal) return;
    y.value = azHareket ? 0 : EKRAN;
    zemin.value = 0;
    y.value = azHareket ? 0 : withSpring(0, { damping: 20, stiffness: 190, mass: 0.9 });
    zemin.value = withTiming(1, { duration: 220 });
  }, [goal?.id, !!goal]);
  const panelStil = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const zeminStil = useAnimatedStyle(() => ({ opacity: zemin.value }));
  const kapat = () => {
    if (azHareket) return onClose();
    y.value = withTiming(EKRAN, { duration: 240 });
    zemin.value = withTiming(0, { duration: 240 });
    setTimeout(onClose, 250);
  };
  const calis = async (fn: () => Promise<void>) => {
    setBusy(true);
    setHata(null);
    try {
      await fn();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };
  if (!goal || !d) return null;
  const set = (p: Partial<Goal>) => setD({ ...d, ...p });
  const s = goalStats({ ...d, created: goal.id ? goal.created : TODAY_YM });
  const valid = d.name.trim().length > 0 && d.target > 0 && monthsBetween(TODAY_YM, d.due) >= 1;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={kapat}>
      <Animated.View style={[StyleSheet.absoluteFill, zeminStil]}>
        <BlurView intensity={karanlik ? 80 : 60} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: karanlik ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.2)' }]} onPress={kapat} />
      </Animated.View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.alan} pointerEvents="box-none">
      <Animated.View style={[styles.alanIc, { paddingBottom: altBosluk + spacing.md }, panelStil]} pointerEvents="box-none">
      <View style={[styles.sheet, { maxHeight: enFazla }]}>
        <BlurView intensity={karanlik ? 70 : 50} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: CAM }]} />
        <ScrollView contentContainerStyle={{ gap: spacing.sm, padding: spacing.md }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Animated.View entering={gir(0)} style={styles.ust}>
            <View style={styles.ustSimge}>
              <Ikon name={goal.id ? 'create-outline' : 'target'} size={20} color={H.turuncu} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardHeading}>{goal.id ? tx('Hedefi düzenle') : tx('Yeni hedef')}</Text>
              <Text style={styles.small}>{goal.id ? goal.name : tx('Ne için biriktiriyorsun?')}</Text>
            </View>
          </Animated.View>

          <Animated.View entering={gir(1)} style={{ gap: spacing.sm }}>
          <Text style={styles.label}>{tx('Kategori')}</Text>
          <View style={styles.iconRow}>
            {ICONS.map((i) => (
              <Pressable key={i.key} style={[styles.iconChip, d.icon === i.key && styles.iconChipSecili]} onPress={() => set({ icon: i.key })}>
                <View style={[styles.iconDaire, d.icon === i.key && { backgroundColor: H.turuncu }]}>
                  <Ikon name={i.key} size={18} color={d.icon === i.key ? H.siyahUstu : H.yazi} />
                </View>
                <Text style={styles.iconLabel}>{i.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={styles.input} value={d.name} onChangeText={(t) => set({ name: t })} placeholder={tx('Hedef adı')} placeholderTextColor={H.ikinci} maxLength={28} />
          </Animated.View>

          {/* Birikim nereden gelsin? Kendin eklersin ya da bir portföyün değeri sayılır (v1.10) */}
          {portfoyler.length > 0 && (
            <Animated.View entering={gir(2)} style={{ gap: spacing.sm }}>
              <Text style={styles.label}>{tx('Birikim kaynağı')}</Text>
              <View style={styles.iconRow}>
                {[null, ...portfoyler].map((p) => {
                  const secili = (d.portfolio?.id ?? null) === (p?.id ?? null);
                  return (
                    <Pressable
                      key={p?.id ?? 'kendim'}
                      style={[styles.kaynak, secili && styles.kaynakSecili]}
                      onPress={() => set({ portfolio: p ? { id: p.id, name: p.ad } : null })}
                    >
                      <Ikon name={p ? 'briefcase-outline' : 'hand-left-outline'} size={16} color={secili ? H.siyahUstu : H.yazi} />
                      <Text style={[styles.kaynakText, secili && { color: H.siyahUstu }]} numberOfLines={1}>
                        {p ? p.ad : tx('Manuel')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {d.portfolio && <Text style={styles.small}>{tx('Birikim, portföyün güncel değeri olarak hesaplanır.')}</Text>}
            </Animated.View>
          )}

          <Animated.View entering={gir(3)} style={{ gap: spacing.sm }}>
          <View style={styles.twoCol}>
            <Money label={tx('Hedef tutar')} value={d.target} onChange={(v) => set({ target: v })} />
            {!d.portfolio && <Money label={tx('Mevcut birikim')} value={d.saved} onChange={(v) => set({ saved: v })} />}
          </View>

          <Text style={styles.label}>{tx('Son tarih')}</Text>
          <View style={styles.dateRow}>
            <Pressable style={styles.stepBtn} onPress={() => monthsBetween(TODAY_YM, addMonths(d.due, -1)) >= 1 && set({ due: addMonths(d.due, -1) })}>
              <Ikon name="remove" size={18} color={H.yazi} />
            </Pressable>
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={styles.dateText}>{ymText(d.due)}</Text>
              <Text style={styles.small}>{monthsBetween(TODAY_YM, d.due)} ay sonra</Text>
            </View>
            <Pressable style={styles.stepBtn} onPress={() => set({ due: addMonths(d.due, 1) })}>
              <Ikon name="add" size={18} color={H.yazi} />
            </Pressable>
          </View>
          </Animated.View>

          {/* Canlı hesap (FR-020) */}
          {valid && (
            <Animated.View entering={gir(4)} style={styles.calc}>
              <View style={styles.calcRow}>
                <Text style={styles.body}>{tx('Aylık gereken')}</Text>
                <Text style={styles.calcVal}>{formatTL0(s.monthly)}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={styles.body}>{tx('Enflasyonla tutar')}</Text>
                <Text style={styles.calcVal}>{formatTL0(s.futureCost)}</Text>
              </View>
              <Text style={styles.small}>{tx('Yıllık %{a} enflasyon varsayımıyla.', { a: Math.round(EXPECTED_INFLATION * 100) })}</Text>
            </Animated.View>
          )}

          {hata && <Notice variant="danger" message={hata} />}
          <Animated.View entering={gir(5)}>
          <PressScale style={[styles.saveBtn, (!valid || busy) && { opacity: 0.4 }]} disabled={!valid || busy} onPress={() => calis(() => onSave(d))}>
            {busy ? <ActivityIndicator color={H.siyahUstu} /> : <Ikon name="checkmark" size={18} color={H.siyahUstu} />}
            <Text style={styles.saveText}>{goal.id ? tx('Kaydet') : tx('Hedef oluştur')}</Text>
          </PressScale>
          </Animated.View>
          {!!goal.id && (
            <Pressable
              style={styles.delBtn}
              disabled={busy}
              onPress={() =>
                Uyari.alert('Hedef silinsin mi?', tx('{a} kalıcı olarak silinir.', { a: goal.name }), [
                  { text: tx('Vazgeç'), style: 'cancel' },
                  { text: tx('Sil'), style: 'destructive', onPress: () => calis(() => onDelete(goal.id)) },
                ])
              }
            >
              <Ikon name="trash-outline" size={16} color={H.kirmizi} />
              <Text style={styles.delText}>{tx('Hedefi sil')}</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>

      <PressScale style={styles.kapat} onPress={kapat} accessibilityLabel={tx('Kapat')}>
        <BlurView intensity={70} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Ikon name="close" size={22} color={colors.text.primary} />
      </PressScale>
      </Animated.View>
      </KeyboardAvoidingView>
      <UyariAlani />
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
          placeholderTextColor={H.ikinci}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  alan: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' },
  alanIc: { alignItems: 'center', paddingHorizontal: spacing.sm + 2, gap: spacing.md },
  sheet: { alignSelf: 'stretch', borderRadius: 30, borderWidth: 1, borderColor: CIZGI, overflow: 'hidden' },
  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ustSimge: { width: 42, height: 42, borderRadius: 21, backgroundColor: H.turuncuAcik, alignItems: 'center', justifyContent: 'center' },
  kapat: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: CIZGI, alignItems: 'center', justifyContent: 'center', backgroundColor: CAM },

  kaynak: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: IC, borderWidth: 1, borderColor: CIZGI, borderRadius: radius.full, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%' },
  kaynakSecili: { backgroundColor: H.siyah, borderColor: H.siyah },
  kaynakText: { fontSize: 13, fontWeight: '600', color: H.yazi, flexShrink: 1 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: H.ikinci, marginTop: 6, marginLeft: 2 },
  cardHeading: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: H.yazi, letterSpacing: -0.3 },
  iconRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  iconChip: { width: '31%', flexGrow: 1, alignItems: 'center', gap: 6, backgroundColor: IC, borderWidth: 1, borderColor: CIZGI, borderRadius: 18, paddingVertical: 10 },
  iconChipSecili: { borderColor: H.turuncu, backgroundColor: H.turuncuAcik },
  iconDaire: { width: 36, height: 36, borderRadius: 18, backgroundColor: IC, alignItems: 'center', justifyContent: 'center' },
  iconLabel: { fontSize: 12, fontWeight: '600', color: H.yazi },
  input: { backgroundColor: IC, borderWidth: 1, borderColor: CIZGI, borderRadius: 16, paddingHorizontal: spacing.md, paddingVertical: 14, fontSize: 16, color: H.yazi, outlineWidth: 0 },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  moneyBox: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: IC, borderWidth: 1, borderColor: CIZGI, borderRadius: 16, paddingHorizontal: spacing.md },
  prefix: { fontSize: 16, color: H.ikinci },
  moneyInput: { flex: 1, width: 40, fontSize: 18, fontWeight: '600', color: H.yazi, paddingVertical: 12, outlineWidth: 0 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: IC, borderWidth: 1, borderColor: CIZGI, borderRadius: 18, padding: spacing.sm },
  stepBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: H.turuncuAcik, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontSize: 20, fontWeight: '700', color: H.yazi },
  calc: { backgroundColor: 'rgba(250,204,21,0.07)', borderWidth: 1, borderColor: 'rgba(250,204,21,0.22)', borderRadius: 18, padding: spacing.md, gap: 8 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  calcVal: { fontSize: 16, fontWeight: '800', color: SARI },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: H.siyah, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.sm, shadowColor: H.siyah, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  saveText: { color: H.siyahUstu, fontWeight: '800', fontSize: 15 },
  delBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: spacing.sm },
  delText: { fontWeight: '700', color: H.kirmizi },
  body: { fontSize: 14, color: H.ikinci },
  small: { fontSize: 12, color: H.ikinci },
});
