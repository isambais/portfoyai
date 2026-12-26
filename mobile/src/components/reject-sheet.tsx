import { t } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';

import { REJECT_REASONS, type Tx } from '@/data/mock';
import { colors, radius, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

// FR-130: öneriyi reddet. Sebep İSTEĞE BAĞLI — seçmeden de reddedilebilir.
// Reddedince portföy değişmez; 1 ay sonra "uygulasaydın ne olurdu?" işlem geçmişinde gösterilir (FR-062).

export function RejectSheet({ visible, onClose, onReject }: { visible: boolean; onClose: () => void; onReject: (reason: string | null) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState('');

  function submit() {
    const r = reason === t('Diğer') && other.trim() ? t('Diğer: {a}', { a: other.trim() }) : reason;
    onReject(r);
    setReason(null);
    setOther('');
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <View style={s.iconWrap}>
            <Ikon name="close" size={26} color={colors.negative.text} />
          </View>
          <Text style={s.title}>{t('Bu öneriyi reddet')}</Text>
          <Text style={s.text}>Portföyün olduğu gibi kalır. 1 ay sonra t('uygulasaydın ne olurdu?') sonucunu işlem geçmişinde görürsün.</Text>

          <Text style={s.label}>Neden? <Text style={s.optional}>(isteğe bağlı)</Text></Text>
          <View style={s.chips}>
            {REJECT_REASONS.map((r) => {
              const on = reason === r;
              return (
                <Pressable key={r} style={[s.chip, on && s.chipOn]} onPress={() => setReason(on ? null : r)} accessibilityState={{ selected: on }}>
                  {on && <Ikon name="checkmark" size={14} color="#FFFFFF" />}
                  <Text style={[s.chipText, on && { color: '#FFFFFF' }]}>{r}</Text>
                </Pressable>
              );
            })}
          </View>
          {reason === t('Diğer') && (
            <TextInput
              value={other}
              onChangeText={setOther}
              placeholder={t('Kısaca yaz (isteğe bağlı)')}
              placeholderTextColor="#94A3B8"
              maxLength={140}
              style={s.input}
            />
          )}
          <Text style={s.hint}>{t('Sebebin modelin hangi durumlarda ikna edici olmadığını anlamamıza yardım eder.')}</Text>

          <Pressable style={s.danger} onPress={submit}>
            <Text style={s.dangerText}>{t('Öneriyi reddet')}</Text>
          </Pressable>
          <Pressable style={s.cancel} onPress={onClose}>
            <Text style={s.cancelText}>{t('Vazgeç')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <UyariAlani />
      </Modal>
  );
}

// FR-131: öneri artık beklemiyorsa butonların yerine durumu göster
const META: Record<string, { icon: IkonAdi; fg: string; bg: string; text: string }> = {
  [t('Uygulandı')]: { icon: 'checkmark-circle', fg: colors.positive.text, bg: colors.positive.background, text: t('Bu öneriyi uyguladın.') },
  [t('Düzenlendi')]: { icon: 'options', fg: colors.warning.text, bg: colors.warning.background, text: t('Bu öneriyi düzenleyerek uyguladın.') },
  [t('Reddedildi')]: { icon: 'close-circle', fg: colors.negative.text, bg: colors.negative.background, text: t('Bu öneriyi reddettin.') },
  [t('Süresi doldu')]: { icon: 'time', fg: colors.text.secondary, bg: colors.background.card, text: t('Yeni öneri geldiği için bu önerinin süresi doldu.') },
};

export function StatusBanner({ tx, justNow }: { tx: Tx; justNow?: boolean }) {
  const m = META[tx.status];
  if (!m) return null;
  const showResult = (tx.status === 'Reddedildi' || tx.status === t('Süresi doldu')) && tx.ifAppliedTL != null;
  return (
    <View style={[s.banner, { backgroundColor: m.bg }]}>
      <View style={s.bannerRow}>
        <Ikon name={m.icon} size={22} color={m.fg} />
        <Text style={[s.bannerTitle, { color: m.fg }]}>{m.text}</Text>
      </View>
      {tx.reason && <Text style={s.bannerText}>Sebep: {tx.reason}</Text>}
      {showResult ? (
        <Text style={s.bannerText}>
          Uygulasaydın 1 ayda{' '}
          <Text style={{ fontWeight: '700', color: tx.ifAppliedTL! >= 0 ? colors.positive.text : colors.negative.text }}>
            {tx.ifAppliedTL! >= 0 ? '+' : '−'}
            {formatTL(Math.abs(tx.ifAppliedTL!))}
          </Text>{' '}
          {tx.ifAppliedTL! >= 0 ? t('daha fazla kazanacaktın.') : t('daha az kazanacaktın.')}
        </Text>
      ) : (
        tx.status === t('Reddedildi') && (
          <Text style={s.bannerText}>{justNow ? 'Portföyün değişmedi. ' : ''}Uygulasaydın ne olurdu, 1 ay sonra burada göreceksin.</Text>
        )
      )}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: spacing.sm },
  iconWrap: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: colors.negative.background, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: colors.text.primary, textAlign: 'center' },
  text: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, textAlign: 'center' },
  label: { fontSize: 14, fontWeight: '700', color: colors.text.primary, marginTop: spacing.sm },
  optional: { fontWeight: '400', color: colors.text.secondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.line, borderRadius: radius.full, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.text.primary, outlineWidth: 0 } as object,
  hint: { fontSize: 12, color: colors.text.secondary },
  danger: { backgroundColor: colors.negative.text, borderRadius: radius.full, paddingVertical: 16, alignItems: 'center', marginTop: spacing.sm },
  dangerText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  cancel: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontSize: 15, fontWeight: '600', color: colors.text.secondary },

  banner: { borderRadius: radius.lg, padding: spacing.md, gap: 6 },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bannerTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  bannerText: { fontSize: 14, lineHeight: 20, color: colors.text.primary },
});
