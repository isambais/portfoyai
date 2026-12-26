import { t as tx } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { AuthScreen, authStyles as a, Field, InfoBox, OtpStep, PrimaryButton, Rules, Segmented } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';
import { digits, emailOk, passwordOk, passwordRules, phoneOk, prettyPhone } from '@/utils/auth';

// UC-04 Şifre sıfırla (FR-011)
// ① nereye kod gitsin? → ② kodu gir → ③ yeni şifre → ④ bitti (eski şifre artık çalışmaz)
// Güvenlik: hesap var mı yok mu SÖYLEMİYORUZ ("varsa kod gönderdik"), böylece kimse e-posta tarayamaz.

type Kind = 'email' | 'sms';

export default function ResetScreen() {
  const { hedef = '' } = useLocalSearchParams<{ hedef?: string }>();
  const startPhone = /^\d+$/.test(String(hedef));
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [kind, setKind] = useState<Kind>(startPhone ? 'sms' : 'email');
  const [email, setEmail] = useState(startPhone ? '' : String(hedef));
  const [phone, setPhone] = useState(startPhone ? String(hedef) : '');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const target = kind === 'email' ? email.trim() : digits(phone);
  const targetOk = kind === 'email' ? emailOk(email) : phoneOk(phone);
  const match = pass2.length > 0 && pass === pass2;
  const back = step === 2 || step === 3 ? () => setStep((s) => (s - 1) as 1 | 2) : undefined;

  if (step === 1) {
    return (
      <AuthScreen
        title={tx('Şifreni mi unuttun?')}
        sub={tx('Sorun değil. Sana bir kod gönderelim, yeni şifreni belirle.')}
        step={{ now: 1, total: 3, label: 'Kod nereye gitsin?' }}
        footer={
          <PrimaryButton
            label={busy ? tx('Gönderiliyor…') : tx('Kod gönder')}
            onPress={async () => {
              setBusy(true);
              setHata(null);
              try {
                await kimlikApi.sifreSifirla(target);
                setStep(2);
              } catch (e) {
                setHata(hataMetni(e));
              } finally {
                setBusy(false);
              }
            }}
            disabled={!targetOk || busy}
            icon="send"
          />
        }
      >
        <Segmented<Kind>
          value={kind}
          onChange={setKind}
          options={[
            { key: 'email', label: tx('E-posta'), icon: 'mail-outline' },
            { key: 'sms', label: 'SMS', icon: 'chatbubble-outline' },
          ]}
        />
        {kind === 'email' ? (
          <Field label={tx('Kayıtlı e-postan')} icon="mail-outline" value={email} onChangeText={setEmail} placeholder="ornek@mail.com" keyboardType="email-address" autoCapitalize="none" />
        ) : (
          <Field label={tx('Kayıtlı telefonun')} icon="call-outline" prefix="+90" value={prettyPhone(phone)} onChangeText={(t) => setPhone(digits(t))} placeholder={tx('5XX XXX XX XX')} keyboardType="phone-pad" />
        )}
        <InfoBox icon="information-circle-outline">{tx('Bu bilgiyle bir hesap varsa birkaç saniye içinde kod gelir.')}</InfoBox>
        {hata && <InfoBox tone="error" icon="alert-circle">{hata}</InfoBox>}
      </AuthScreen>
    );
  }

  if (step === 2) {
    return (
      <AuthScreen title={tx('Kodu gir')} sub={tx('Gönderdiğimiz 6 haneli kodu yaz.')} step={{ now: 2, total: 3, label: tx('Doğrulama') }} onBack={back}>
        <OtpStep
          kind={kind}
          target={target}
          onSubmit={async (kod) => {
            try {
              setToken((await kimlikApi.sifirlamaDogrula(target, kod)).sifirlama_token);
              setStep(3);
              return null;
            } catch (e) {
              return hataMetni(e);
            }
          }}
          onResend={async () => {
            try {
              await kimlikApi.sifreSifirla(target);
              return null;
            } catch (e) {
              return hataMetni(e);
            }
          }}
        />
      </AuthScreen>
    );
  }

  if (step === 3) {
    return (
      <AuthScreen
        title={tx('Yeni şifreni belirle')}
        sub={tx('Daha önce kullanmadığın bir şifre seç.')}
        step={{ now: 3, total: 3, label: tx('Yeni şifre') }}
        onBack={back}
        footer={
          <PrimaryButton
            label={busy ? tx('Kaydediliyor…') : tx('Şifreyi değiştir')}
            onPress={async () => {
              setBusy(true);
              setHata(null);
              try {
                await kimlikApi.yeniSifre(token, pass);
                setStep(4);
              } catch (e) {
                setHata(hataMetni(e));
              } finally {
                setBusy(false);
              }
            }}
            disabled={!passwordOk(pass) || !match || busy}
            icon="checkmark"
          />
        }
      >
        <View style={{ gap: 8 }}>
          <Field label={tx('Yeni şifre')} icon="lock-closed-outline" value={pass} onChangeText={setPass} placeholder={tx('Yeni şifre')} secure autoComplete="new-password" />
          <Rules rules={passwordRules(pass)} password={pass} />
        </View>
        <Field
          label={tx('Yeni şifre (tekrar)')}
          icon="lock-closed-outline"
          value={pass2}
          onChangeText={setPass2}
          placeholder={tx('Aynı şifreyi tekrar yaz')}
          secure
          error={pass2.length > 0 && !match ? tx('Şifreler aynı değil') : null}
        />
        {hata && <InfoBox tone="error" icon="alert-circle">{hata}</InfoBox>}
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      back={false}
      title={tx('Şifren değişti')}
      sub={tx('Artık yeni şifrenle giriş yapabilirsin.')}
      footer={<PrimaryButton label={tx('Giriş yap')} onPress={() => router.replace('/giris')} />}
    >
      <View style={styles.badge}>
        <Ikon name="key" size={32} color="#FFFFFF" />
      </View>
      <View style={a.card}>
        <View style={a.row}>
          <Ikon name="close-circle" size={18} color={colors.negative.text} />
          <Text style={styles.rowText}>{tx('Eski şifren artık çalışmaz.')}</Text>
        </View>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accent.default, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  rowText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text.primary },
});
