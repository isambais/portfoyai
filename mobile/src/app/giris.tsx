import { t as tx } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { ApiHatasi, hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { AuthScreen, authStyles as a, Field, InfoBox, LinkButton, PrimaryButton, Segmented } from '@/components/auth-ui';
import { digits, emailOk, phoneOk, prettyPhone } from '@/utils/auth';

// UC-02 Giriş yap (FR-006, 009, 010) — backend: POST /api/v1/auth/giris
// Akış:  e-posta/telefon + şifre → (doğruysa) aynı kanala kod → /dogrula
// Hatalı denemede HANGİ bilginin yanlış olduğu söylenmez (FR-009); 5 hatada kilit sunucuda tutulur (423).

type Mode = 'email' | 'phone';

export default function LoginScreen() {
  const { sure } = useLocalSearchParams<{ sure?: string }>(); // FR-010: oturum süresi dolunca buraya gelinir
  const [mode, setMode] = useState<Mode>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ident = mode === 'email' ? email.trim() : digits(phone);
  const formOk = (mode === 'email' ? emailOk(email) : phoneOk(phone)) && pass.length > 0;

  async function submit() {
    if (!formOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await kimlikApi.giris(ident, pass);
      setLocked(null);
      router.push({ pathname: '/dogrula', params: { amac: 'giris', kanal: mode === 'email' ? 'email' : 'sms', hedef: ident } });
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 423) setLocked(e.message);
      else setError(e instanceof ApiHatasi && e.durum === 401 ? tx('Bilgiler hatalı.') : hataMetni(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      title={tx('Tekrar hoş geldin')}
      sub={tx('Giriş yapınca güvenliğin için bir doğrulama kodu göndereceğiz.')}
      footer={
        <>
          <PrimaryButton label={busy ? tx('Kontrol ediliyor…') : tx('Giriş yap')} onPress={submit} disabled={!formOk || busy} icon={locked ? 'lock-closed' : 'arrow-forward'} />
          <LinkButton label={tx('Hesabın yok mu? Kayıt ol')} onPress={() => router.replace('/kayit')} />
        </>
      }
    >
      {sure && <InfoBox tone="warn" icon="time-outline">{tx('Oturumun sona erdi. Güvenliğin için tekrar giriş yap.')}</InfoBox>}

      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        options={[
          { key: 'email', label: tx('E-posta'), icon: 'mail-outline' },
          { key: 'phone', label: tx('Telefon'), icon: 'call-outline' },
        ]}
      />

      {mode === 'email' ? (
        <Field label={tx('E-posta')} icon="mail-outline" value={email} onChangeText={setEmail} placeholder="ornek@mail.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      ) : (
        <Field label={tx('Telefon')} icon="call-outline" prefix="+90" value={prettyPhone(phone)} onChangeText={(t) => setPhone(digits(t))} placeholder={tx('5XX XXX XX XX')} keyboardType="phone-pad" autoComplete="tel" />
      )}
      <Field label={tx('Şifre')} icon="lock-closed-outline" value={pass} onChangeText={setPass} placeholder={tx('Şifren')} secure autoComplete="password" onSubmitEditing={submit} />

      <View style={{ alignItems: 'flex-end', marginTop: -6 }}>
        <Text style={a.linkInline} onPress={() => router.push({ pathname: '/sifre', params: { hedef: ident } })}>
          {tx('Şifremi unuttum')}
        </Text>
      </View>

      {locked ? (
        <InfoBox tone="error" icon="lock-closed">{tx('{a}. Şifreni hatırlamıyorsan sıfırlayabilirsin.', { a: locked })}</InfoBox>
      ) : (
        error && <InfoBox tone="error" icon="alert-circle">{error}</InfoBox>
      )}
    </AuthScreen>
  );
}
