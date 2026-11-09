import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockRealAccounts } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL, splitMoney } from '@/utils/format';

const KINDS = ['Vadesiz', 'Vadeli', 'Döviz', 'Altın'];
const KIND_ICONS: Record<string, 'wallet-outline' | 'time-outline' | 'cash-outline' | 'diamond-outline'> = {
  Vadesiz: 'wallet-outline',
  Vadeli: 'time-outline',
  Döviz: 'cash-outline',
  Altın: 'diamond-outline',
};

// Gerçek hesaplarım: SADECE TAKİP. Kullanıcı bakiyeyi elle yazar; para hareket etmez, banka şifresi istenmez.
export default function AccountsScreen() {
  const [accounts, setAccounts] = useState(mockRealAccounts);
  const [open, setOpen] = useState(false);
  // yeni hesap formu
  const [name, setName] = useState('');
  const [kind, setKind] = useState('Vadesiz');
  const [balanceText, setBalanceText] = useState('');

  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const t = splitMoney(total);
  const balance = Number(balanceText.replace(/\./g, '').replace(',', '.'));
  const valid = name.trim().length > 0 && balance > 0;

  const save = () => {
    setAccounts([...accounts, { id: `a${accounts.length + 1}`, name: name.trim(), kind, balance, note: '' }]);
    setName('');
    setBalanceText('');
    setKind('Vadesiz');
    setOpen(false);
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Gerçek hesaplarım" />

          <View style={styles.note}>
            <Ionicons name="eye-outline" size={16} color={colors.accent.default} />
            <Text style={styles.noteText}>
              Sadece takip için. Bakiyeleri sen yazarsın; para hareket etmez, banka şifresi ya da kart bilgisi istenmez.
            </Text>
          </View>

          <Text style={styles.label}>Toplam · Gerçek</Text>
          <View style={styles.valueRow}>
            <Text style={styles.bigNumber}>{t.main}</Text>
            <Text style={styles.cents}>{t.cents}</Text>
          </View>

          <View style={styles.glass}>
            {accounts.map((a, i) => (
              <View key={a.id} style={[styles.account, i < accounts.length - 1 && styles.border]}>
                <View style={styles.iconCircle}>
                  <Ionicons name={KIND_ICONS[a.kind] ?? 'wallet-outline'} size={18} color={colors.warning.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bodyMedium}>{a.name}</Text>
                  <Text style={styles.caption}>{a.note ? `${a.kind} · ${a.note}` : a.kind}</Text>
                </View>
                <Text style={styles.bodyMedium}>{formatTL(a.balance)}</Text>
              </View>
            ))}
          </View>

          <Pressable style={styles.primaryPill} onPress={() => setOpen(true)}>
            <Text style={styles.primaryPillText}>+ HESAP EKLE</Text>
          </Pressable>

          {/* UC-28 ile bağlantı: faizi karşılaştır */}
          <Pressable style={[styles.glass, styles.rowCard]} onPress={() => router.push('/arac/nerede')}>
            <View style={[styles.iconCircle, { backgroundColor: colors.accent.light }]}>
              <Ionicons name="calculator-outline" size={18} color={colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>Paramı nerede tutsam?</Text>
              <Text style={styles.caption}>Vadeli faiz, altın ve fon getirilerini enflasyonla karşılaştır.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      {/* Hesap ekle formu */}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.cardHeading}>Hesap ekle</Text>

          <Text style={styles.label}>Hesabın adı</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="ör. Maaş hesabım"
            placeholderTextColor={colors.text.secondary}
          />

          <Text style={styles.label}>Türü</Text>
          <View style={styles.chips}>
            {KINDS.map((k) => (
              <Pressable key={k} onPress={() => setKind(k)} style={[styles.chip, kind === k && styles.chipActive]}>
                <Text style={[styles.chipText, kind === k && { color: colors.text.inverse }]}>{k}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Güncel bakiye (TL)</Text>
          <TextInput
            style={styles.input}
            value={balanceText}
            onChangeText={setBalanceText}
            placeholder="ör. 15.000"
            placeholderTextColor={colors.text.secondary}
            keyboardType="numeric"
          />

          <Pressable style={[styles.primaryPill, !valid && { opacity: 0.4 }]} disabled={!valid} onPress={save}>
            <Text style={styles.primaryPillText}>KAYDET</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  note: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.md },
  noteText: { ...typography.caption, color: colors.accent.default, flex: 1 },

  label: { ...typography.caption, color: colors.text.secondary },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 42, lineHeight: 48, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  account: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  border: { borderBottomWidth: 1, borderBottomColor: colors.background.card },
  iconCircle: { width: 36, height: 36, borderRadius: radius.full, backgroundColor: colors.warning.background, alignItems: 'center', justifyContent: 'center' },

  primaryPill: { backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: spacing.md, alignItems: 'center' },
  primaryPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.inverse },

  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: radius.lg + 8, borderTopRightRadius: radius.lg + 8, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.background.card },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  input: {
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.background.card,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    ...typography.body,
    color: colors.text.primary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 8 },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
