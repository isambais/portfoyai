import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { type AssetType, RATES, RATES_VALID_FROM } from '@/config/rates';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { calcFees, type FeeItem } from '@/utils/fees';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TYPES: { key: AssetType; icon: IconName }[] = [
  { key: 'hisse', icon: 'business-outline' },
  { key: 'altin', icon: 'diamond-outline' },
  { key: 'doviz', icon: 'cash-outline' },
  { key: 'mevduat', icon: 'wallet-outline' },
  { key: 'fon', icon: 'pie-chart-outline' },
  { key: 'tahvil', icon: 'document-text-outline' },
];
const DURATIONS = [
  { months: 3, label: '3 ay' },
  { months: 12, label: '1 yıl' },
  { months: 36, label: '3 yıl' },
];

// Her masraf kaleminin rengi (kalem = varlık; renk ona bağlı, sırası sabit)
const ITEM_COLOR: Record<FeeItem['key'], string> = {
  commission: colors.chart[0],
  spread: colors.chart[3],
  fundFee: colors.chart[2],
  stopaj: colors.chart[1],
};
const NET_COLOR = '#334155';

const num = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
// Oranı gereksiz sıfır olmadan yaz: 0.015 → "1,5", 0.002 → "0,2", 0.15 → "15"
const rateText = (v: number) => (v * 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);

// UC-33 · FR-084 / FR-085
export default function FeeScreen() {
  const [type, setType] = useState<AssetType>('hisse');
  const [amountText, setAmountText] = useState('10000');
  const [months, setMonths] = useState(12);
  const [grossAnnual, setGrossAnnual] = useState(RATES.hisse.defaultReturn);
  const [trades, setTrades] = useState(2);
  const [ratesOpen, setRatesOpen] = useState(false);

  const amount = Number(amountText) || 0;
  const r = RATES[type];
  const valid = amount > 0;
  const res = calcFees({ type, amount, months, grossAnnual, tradesPerYear: trades });
  // Daha az al-sat yapsaydı ne olurdu? (sadece al-sat yapılabilen türlerde)
  const calm = r.tradeable && trades > 1 ? calcFees({ type, amount, months, grossAnnual, tradesPerYear: 1 }) : null;

  // Diğer seçenekler: aynı tutar ve süre, her biri kendi örnek getirisiyle
  const others = TYPES.map((t) => ({
    key: t.key,
    ...calcFees({ type: t.key, amount: valid ? amount : 10000, months, grossAnnual: RATES[t.key].defaultReturn, tradesPerYear: 2 }),
  })).sort((a, b) => b.net - a.net);
  const maxGross = Math.max(...others.map((o) => o.gross));

  const pickType = (t: AssetType) => {
    setType(t);
    setGrossAnnual(RATES[t].defaultReturn); // örnek getiriyi o türe göre doldur
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Masraf hesapla" />
          <Text style={styles.lead}>Kazancının ne kadarı masrafa ve vergiye gider? Elinde gerçekte ne kalır?</Text>

          {/* ── GİRİŞLER ───────────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.label}>NEYE YATIRIM?</Text>
            <View style={styles.typeGrid}>
              {TYPES.map((t) => {
                const on = type === t.key;
                return (
                  <Pressable key={t.key} style={[styles.typeChip, on && styles.typeOn]} onPress={() => pickType(t.key)}>
                    <Ionicons name={t.icon} size={18} color={on ? colors.text.inverse : colors.accent.default} />
                    <Text style={[styles.typeText, on && { color: colors.text.inverse }]}>{RATES[t.key].label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>NE KADAR?</Text>
            <View style={styles.amountBox}>
              <Text style={styles.prefix}>₺</Text>
              <TextInput
                style={styles.amountInput}
                value={amountText ? new Intl.NumberFormat('tr-TR').format(amount) : ''}
                onChangeText={(t) => setAmountText(digits(t))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.text.secondary}
              />
            </View>

            <Text style={styles.label}>NE KADAR SÜRE?</Text>
            <View style={styles.segment}>
              {DURATIONS.map((d) => (
                <Pressable key={d.months} style={[styles.segItem, months === d.months && styles.segActive]} onPress={() => setMonths(d.months)}>
                  <Text style={[styles.segText, months === d.months && styles.segTextActive]}>{d.label}</Text>
                </Pressable>
              ))}
            </View>

            <Stepper
              title="Yıllık beklenen getiri"
              hint="Masraflardan önce · örnek değer, değiştirebilirsin"
              value={`%${grossAnnual}`}
              onMinus={() => setGrossAnnual(Math.max(0, grossAnnual - 5))}
              onPlus={() => setGrossAnnual(Math.min(100, grossAnnual + 5))}
            />
            {r.tradeable && (
              <Stepper
                title="Yılda kaç kez al-sat?"
                hint="Her al-sat turunda masraf ödersin"
                value={`${trades} kez`}
                onMinus={() => setTrades(Math.max(1, trades - 1))}
                onPlus={() => setTrades(Math.min(24, trades + 1))}
              />
            )}
          </View>

          {!valid ? (
            <Text style={styles.caption}>Sonucu görmek için bir tutar gir.</Text>
          ) : (
            <>
              {/* ── SONUÇ: brüt ve net yan yana (FR-084) ── */}
              <View style={styles.glass}>
                <View style={styles.bnRow}>
                  <View style={styles.bnBox}>
                    <Text style={styles.small}>Brüt kazanç</Text>
                    <Text style={styles.bnGross}>{formatTL0(res.gross)}</Text>
                    <Text style={styles.small}>masraflardan önce</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={18} color={colors.text.secondary} />
                  <View style={[styles.bnBox, styles.bnNetBox]}>
                    <Text style={[styles.small, { color: colors.positive.text }]}>Net kazanç</Text>
                    <Text style={styles.bnNet}>{formatTL0(res.net)}</Text>
                    <Text style={[styles.small, { color: colors.positive.text }]}>eline geçen</Text>
                  </View>
                </View>

                <Text style={styles.headline}>
                  Masraf ve vergi, kazancının <Text style={styles.bold}>%{num(res.costShare, 0)}</Text> kadarını götürüyor.
                </Text>

                {/* Brüt kazancın parçaları: net + her masraf */}
                {res.gross > 0 && (
                  <View style={styles.stack}>
                    <View style={{ flex: Math.max(0, res.net), backgroundColor: NET_COLOR }} />
                    {res.items.map((it) => (
                      <View key={it.key} style={{ flex: it.tl, backgroundColor: ITEM_COLOR[it.key] }} />
                    ))}
                  </View>
                )}

                {/* Kalem kalem */}
                <View style={styles.itemRow}>
                  <View style={[styles.dot, { backgroundColor: NET_COLOR }]} />
                  <Text style={[styles.bodyMedium, { flex: 1 }]}>Sana kalan</Text>
                  <Text style={styles.bodyMedium}>{formatTL0(res.net)}</Text>
                </View>
                {res.items.map((it) => (
                  <View key={it.key} style={styles.itemRow}>
                    <View style={[styles.dot, { backgroundColor: ITEM_COLOR[it.key] }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{it.label}</Text>
                      <Text style={styles.small}>{it.why}</Text>
                    </View>
                    <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>−{formatTL0(it.tl)}</Text>
                  </View>
                ))}
                {res.items.length === 0 && <Text style={styles.small}>Bu seçenekte masraf yok.</Text>}

                <View style={styles.effective}>
                  <Text style={styles.small}>Yıllık getirin</Text>
                  <Text style={styles.bodyMedium}>
                    brüt %{grossAnnual} → <Text style={{ color: colors.positive.text }}>net %{num(res.netAnnual)}</Text>
                  </Text>
                </View>
              </View>

              {/* Daha az al-sat ipucu */}
              {calm && calm.totalCost < res.totalCost - 0.5 && (
                <View style={[styles.glass, styles.tipRow]}>
                  <Ionicons name="bulb" size={20} color={colors.accent.default} />
                  <Text style={[styles.body, { flex: 1 }]}>
                    Yılda <Text style={styles.bold}>1 kez</Text> al-sat yapsaydın masraf {formatTL0(calm.totalCost)} olurdu.{' '}
                    <Text style={{ color: colors.positive.text, fontWeight: '700' }}>{formatTL0(res.totalCost - calm.totalCost)} cebinde kalırdı.</Text>
                  </Text>
                </View>
              )}

              {/* ── DİĞER SEÇENEKLER ─────────────────── */}
              <View style={styles.glass}>
                <Text style={styles.cardHeading}>Aynı parayla diğer seçenekler</Text>
                <Text style={styles.small}>
                  {formatTL0(amount)} · {DURATIONS.find((d) => d.months === months)!.label} · her biri kendi örnek getirisiyle
                </Text>
                {others.map((o) => (
                  <Pressable key={o.key} style={styles.otherRow} onPress={() => pickType(o.key)}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.bodyMedium, o.key === type && { color: colors.accent.default }]}>{RATES[o.key].label}</Text>
                      <Text style={styles.small}>
                        net <Text style={styles.smallStrong}>{formatTL0(o.net)}</Text> · masraf %{num(o.costShare, 0)}
                      </Text>
                    </View>
                    <View style={styles.otherTrack}>
                      <View style={{ width: `${(Math.max(0, o.net) / maxGross) * 100}%`, backgroundColor: NET_COLOR }} />
                      <View style={{ width: `${(o.totalCost / maxGross) * 100}%`, backgroundColor: colors.negative.icon, opacity: 0.6 }} />
                    </View>
                  </Pressable>
                ))}
                <View style={styles.row}>
                  <View style={[styles.dot, { backgroundColor: NET_COLOR }]} />
                  <Text style={styles.small}>sana kalan</Text>
                  <View style={[styles.dot, { backgroundColor: colors.negative.icon, opacity: 0.6, marginLeft: spacing.sm }]} />
                  <Text style={styles.small}>masraf + vergi</Text>
                </View>
              </View>
            </>
          )}

          {/* ── ORANLAR (FR-085) ───────────────────── */}
          <Pressable style={styles.ratesBtn} onPress={() => setRatesOpen(!ratesOpen)}>
            <Ionicons name="document-text-outline" size={16} color={colors.accent.default} />
            <Text style={styles.link}>Oranlar {RATES_VALID_FROM} itibarıyla · tahmini</Text>
            <Ionicons name={ratesOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accent.default} />
          </Pressable>
          {ratesOpen && (
            <View style={styles.glass}>
              <View style={styles.rateHead}>
                <Text style={[styles.rateCell, styles.rateName]} />
                {['Kom.', 'Fark', 'Ücret', 'Stopaj'].map((h) => (
                  <Text key={h} style={[styles.rateCell, styles.rateH]}>
                    {h}
                  </Text>
                ))}
              </View>
              {TYPES.map((t) => {
                const x = RATES[t.key];
                return (
                  <View key={t.key} style={styles.rateRow}>
                    <Text style={[styles.rateCell, styles.rateName, t.key === type && { color: colors.accent.default }]}>{x.label}</Text>
                    {[x.commission, x.spread, x.fundFee, x.stopaj].map((v, k) => (
                      <Text key={k} style={styles.rateCell}>
                        {v ? `%${rateText(v)}` : '—'}
                      </Text>
                    ))}
                  </View>
                );
              })}
              <Text style={styles.small}>Kom.: her alım ya da satımda · Fark: her al-sat turunda · Ücret: yıllık · Stopaj: kazançtan</Text>
            </View>
          )}

          <Notice variant="warning" message="Tahmini değerdir. Gerçek oranlar bankaya, aracı kuruma ve vergi mevzuatına göre değişir." />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Stepper({ title, hint, value, onMinus, onPlus }: { title: string; hint: string; value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.stepRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.bodyMedium}>{title}</Text>
        <Text style={styles.small}>{hint}</Text>
      </View>
      <Pressable style={styles.stepBtn} onPress={onMinus} hitSlop={6}>
        <Ionicons name="remove" size={16} color={colors.text.primary} />
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable style={styles.stepBtn} onPress={onPlus} hitSlop={6}>
        <Ionicons name="add" size={16} color={colors.text.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  lead: { ...typography.body, color: colors.text.secondary },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginTop: spacing.xs },
  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },

  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  typeChip: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    paddingVertical: 10,
  },
  typeOn: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  typeText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },

  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  prefix: { fontSize: 22, color: colors.text.secondary },
  amountInput: { flex: 1, fontSize: 24, fontWeight: '500', color: colors.text.primary, paddingVertical: 8, outlineWidth: 0 },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },

  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 56, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.text.primary },

  bnRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  bnBox: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  bnNetBox: { backgroundColor: colors.positive.background },
  bnGross: { fontSize: 20, fontWeight: '600', color: colors.text.secondary },
  bnNet: { fontSize: 24, fontWeight: '800', color: colors.text.primary },
  headline: { ...typography.body, fontSize: 16, color: colors.text.primary },
  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  effective: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(30,41,59,0.04)', borderRadius: radius.md, padding: spacing.sm },
  tipRow: { flexDirection: 'row', alignItems: 'center' },

  otherRow: { gap: 5, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  otherTrack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(30,41,59,0.05)' },

  ratesBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },
  rateHead: { flexDirection: 'row', paddingBottom: 4 },
  rateRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.edge, paddingVertical: 6 },
  rateCell: { flex: 1, textAlign: 'right', fontSize: 12, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  rateName: { flex: 1.8, textAlign: 'left', fontWeight: '600' },
  rateH: { fontSize: 11, fontWeight: '700', color: colors.text.secondary },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  bold: { fontWeight: '700' },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
