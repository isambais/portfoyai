import { t } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthScreen, authStyles as a, Check, enterApp, InfoBox, LinkButton, PrimaryButton } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';
import { KVKK_CHANGES, KVKK_CURRENT, KVKK_TEXT, KVKK_USER } from '@/utils/auth';

// NFR-020: KVKK metni değiştiyse kullanıcı yeni metni onaylamadan uygulamaya giremez.
// Girişten hemen sonra (kod doğrulanınca) açılır.

export default function KvkkUpdateScreen() {
  const [ok, setOk] = useState(false);
  const [open, setOpen] = useState(false);
  const [refuse, setRefuse] = useState(false);

  return (
    <AuthScreen
      back={false}
      title={t('Aydınlatma metni güncellendi')}
      sub={t('Devam etmeden önce neyin değiştiğine bir göz at.')}
      footer={
        <>
          <PrimaryButton label={t('Onayla ve devam et')} onPress={() => enterApp()} disabled={!ok} icon="checkmark" />
          <LinkButton label={t('Kabul etmiyorum')} onPress={() => setRefuse(true)} />
        </>
      }
    >
      <View style={styles.versions}>
        <View style={styles.ver}>
          <Text style={styles.verLabel}>{t('Onayladığın')}</Text>
          <Text style={styles.verOld}>{KVKK_USER}</Text>
        </View>
        <Ikon name="arrow-forward" size={18} color={colors.text.secondary} />
        <View style={styles.ver}>
          <Text style={styles.verLabel}>{t('Yeni sürüm')}</Text>
          <Text style={styles.verNew}>{KVKK_CURRENT}</Text>
        </View>
      </View>

      <View style={a.card}>
        <Text style={styles.h}>{t('Ne değişti?')}</Text>
        {KVKK_CHANGES.map((c) => (
          <View key={c} style={a.row}>
            <View style={styles.dot} />
            <Text style={styles.body}>{c}</Text>
          </View>
        ))}
        <Pressable style={[a.row, { marginTop: 4 }]} onPress={() => setOpen((v) => !v)}>
          <Text style={a.linkInline}>{open ? t('Tam metni gizle') : t('Tam metni oku')}</Text>
          <Ikon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.accent.default} />
        </Pressable>
        {open && (
          <View style={styles.doc}>
            {KVKK_TEXT.map((p) => (
              <View key={p.h} style={{ gap: 2 }}>
                <Text style={styles.docH}>{p.h}</Text>
                <Text style={a.small}>{p.b}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <Check on={ok} onToggle={() => setOk((v) => !v)}>
        <Text style={styles.body}>{t('Güncellenen aydınlatma metnini okudum ve kabul ediyorum.')}</Text>
      </Check>

      {refuse && (
        <InfoBox tone="warn">
          Onay vermeden uygulamayı kullanamazsın. İstersen Profil {'>'} Gizlilik’ten verilerini indirip hesabını silebilirsin.{' '}
          <Text style={{ fontWeight: '700', textDecorationLine: 'underline' }} onPress={() => router.replace('/hosgeldin')}>
            {t('Çıkış yap')}
          </Text>
        </InfoBox>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  versions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.glass, borderRadius: 18, padding: spacing.md, borderWidth: 1, borderColor: colors.edge },
  ver: { alignItems: 'center', gap: 2 },
  verLabel: { fontSize: 12, color: colors.text.secondary },
  verOld: { fontSize: 18, fontWeight: '700', color: colors.text.secondary, textDecorationLine: 'line-through' },
  verNew: { fontSize: 18, fontWeight: '700', color: colors.accent.default },
  h: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent.default },
  body: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text.primary },
  doc: { gap: 10, backgroundColor: colors.surface, borderRadius: 14, padding: 12 },
  docH: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
});
