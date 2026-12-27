import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hataMetni } from '@/api/istemci';
import { colors, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';

// Alttan açılan küçük form: başlık + tek alan (tutar ya da yazı) + ana buton (+ isteğe bağlı ikinci bağlantı)
type Props = {
  visible: boolean;
  baslik: string;
  aciklama?: string;
  tur: 'tutar' | 'yazi';
  baslangic: string;
  hizli?: number[]; // tutar için hızlı seçimler
  buton: (deger: string) => string;
  gecerli: (deger: string) => boolean;
  renk?: string;
  ikinci?: { metin: string; tehlikeli?: boolean; onPress: () => Promise<void> };
  onKaydet: (deger: string) => Promise<void>;
  onClose: () => void;
};

export function FormSheet({ visible, baslik, aciklama, tur, baslangic, hizli, buton, gecerli, renk = colors.primary.pressed, ikinci, onKaydet, onClose }: Props) {
  const [deger, setDeger] = useState(baslangic);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setDeger(baslangic);
      setHata(null);
    }
  }, [visible]);

  const calis = async (fn: () => Promise<void>) => {
    setBusy(true);
    setHata(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };
  const n = Number(deger) || 0;
  const ok = gecerli(deger);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.overlay} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>{baslik}</Text>
          {aciklama && <Text style={styles.small}>{aciklama}</Text>}
          <View style={styles.input}>
            {tur === 'tutar' && <Text style={styles.prefix}>₺</Text>}
            <TextInput
              style={styles.inputText}
              value={tur === 'tutar' ? (deger ? new Intl.NumberFormat(YEREL).format(n) : '') : deger}
              onChangeText={(t) => setDeger(tur === 'tutar' ? t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7) : t.slice(0, 24))}
              keyboardType={tur === 'tutar' ? 'number-pad' : 'default'}
              placeholder={tur === 'tutar' ? '0' : tx('Kartın adı')}
              placeholderTextColor={colors.text.secondary}
              autoFocus={tur === 'yazi'}
              accessibilityLabel={baslik}
            />
          </View>
          {hizli && (
            <View style={styles.chips}>
              {hizli.map((t) => (
                <Pressable key={t} style={[styles.chip, n === t && { backgroundColor: renk, borderColor: renk }]} onPress={() => setDeger(String(t))}>
                  <Text style={[styles.chipText, n === t && { color: '#FFFFFF' }]}>{formatTL0(t)}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {hata && <Text style={styles.hata}>{hata}</Text>}
          <Pressable style={[styles.btn, { backgroundColor: renk }, (!ok || busy) && styles.off]} disabled={!ok || busy} onPress={() => calis(() => onKaydet(deger))}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Ikon name="checkmark" size={18} color="#FFFFFF" />}
            <Text style={styles.btnText}>{buton(deger)}</Text>
          </Pressable>
          {ikinci && (
            <Pressable style={styles.ikinci} disabled={busy} onPress={() => calis(ikinci.onPress)}>
              <Text style={[styles.link, ikinci.tehlikeli && { color: colors.negative.text }]}>{ikinci.metin}</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
      <UyariAlani />
      </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm + 4 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line },
  title: { ...typography.h2, color: colors.text.primary },
  small: { ...typography.caption, color: colors.text.secondary },
  input: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.background.screen, paddingHorizontal: spacing.md },
  prefix: { fontSize: 20, color: colors.text.secondary },
  inputText: { flex: 1, fontSize: 18, fontWeight: '500', color: colors.text.primary, paddingVertical: 0 },
  chips: { flexDirection: 'row', gap: spacing.sm },
  chip: { flex: 1, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
  btn: { height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  off: { opacity: 0.45 },
  ikinci: { alignSelf: 'center', paddingVertical: spacing.xs },
  link: { fontSize: 14, fontWeight: '700', color: colors.accent.default },
  hata: { ...typography.caption, color: colors.negative.text },
});
