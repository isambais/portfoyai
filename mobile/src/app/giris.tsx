import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { AuthScreen, authStyles as a, Field, InfoBox, LinkButton, PrimaryButton, Segmented } from '@/components/auth-ui';
import { DEMO, digits, emailOk, lockLeftSec, mmss, phoneOk, prettyPhone, registerFail } from '@/utils/auth';

// UC-02 Giriş yap (FR-006, 009, 010)
// Akış:  e-posta/telefon + şifre → (doğruysa) seçilen kanala kod → /dogrula
// Hatalı denemede HANGİ bilginin yanlış olduğu söylenmez (FR-009).

type Mode = 'email' | 'phone';

export default function LoginScreen() {
  const { sure } = useLocalSearchParams<{ sure?: string }>(); // FR-010: oturum süresi dolunca buraya gelinir
  const [mode, setMode] = useState<Mode>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lock, setLock] = useState(lockLeftSec());

  // Kilitliyken geri sayım
  useEffect(() => {
    if (lock <= 0) return;
    const t = setInterval(() => setLock(lockLeftSec()), 1000);
    return () => clearInterval(t);
  }, [lock]);

  const ident = mode === 'email' ? email : phone;
  const formOk = (mode === 'email' ? emailOk(email) : phoneOk(phone)) && pass.length > 0;
  const locked = lock > 0;

  function submit() {
    if (locked) return;
    const right = (mode === 'email' ? email.trim().toLowerCase() === DEMO.email : digits(phone) === DEMO.phone) && pass === DEMO.password;
    if (!right) {
      const r = registerFail();
      if (r.locked) {
        setLock(lockLeftSec());
        setError(null);
      } else {
        setError(`Bilgiler hatalı. ${r.left} deneme hakkın kaldı.`);
      }
      return;
    }
    setError(null);
    router.push({ pathname: '/dogrula', params: { amac: 'giris', kanal: mode === 'email' ? 'email' : 'sms', hedef: mode === 'email' ? email.trim() : digits(phone) } });
  }

  return (
    <AuthScreen
      title="Tekrar hoş geldin"
      sub="Giriş yapınca güvenliğin için bir doğrulama kodu göndereceğiz."
      footer={
        <>
          <PrimaryButton label={locked ? `Kilitli · ${mmss(lock)}` : 'Giriş yap'} onPress={submit} disabled={!formOk || locked} icon={locked ? 'lock-closed' : 'arrow-forward'} />
          <LinkButton label="Hesabın yok mu? Kayıt ol" onPress={() => router.replace('/kayit')} />
        </>
      }
    >
      {sure && <InfoBox tone="warn" icon="time-outline">Oturumun sona erdi. Güvenliğin için tekrar giriş yap.</InfoBox>}

      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        options={[
          { key: 'email', label: 'E-posta', icon: 'mail-outline' },
          { key: 'phone', label: 'Telefon', icon: 'call-outline' },
        ]}
      />

      {mode === 'email' ? (
        <Field label="E-posta" icon="mail-outline" value={email} onChangeText={setEmail} placeholder="ornek@mail.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      ) : (
        <Field label="Telefon" icon="call-outline" prefix="+90" value={prettyPhone(phone)} onChangeText={(t) => setPhone(digits(t))} placeholder="5XX XXX XX XX" keyboardType="phone-pad" autoComplete="tel" />
      )}
      <Field label="Şifre" icon="lock-closed-outline" value={pass} onChangeText={setPass} placeholder="Şifren" secure autoComplete="password" onSubmitEditing={submit} />

      <View style={{ alignItems: 'flex-end', marginTop: -6 }}>
        <Text style={a.linkInline} onPress={() => router.push({ pathname: '/sifre', params: { hedef: ident } })}>
          Şifremi unuttum
        </Text>
      </View>

      {locked ? (
        <InfoBox tone="error">
          Çok fazla hatalı deneme yapıldı. Hesabını korumak için girişi {mmss(lock)} süreyle kilitledik. Şifreni hatırlamıyorsan sıfırlayabilirsin.
        </InfoBox>
      ) : (
        error && <InfoBox tone="error" icon="alert-circle">{error}</InfoBox>
      )}

      <View style={[a.card, { marginTop: spacing8 }]}>
        <Text style={a.small}>
          <Text style={a.bold}>Demo hesap:</Text> {DEMO.email} · 0{prettyPhone(DEMO.phone)} · şifre {DEMO.password}
        </Text>
      </View>
    </AuthScreen>
  );
}

const spacing8 = 8;
