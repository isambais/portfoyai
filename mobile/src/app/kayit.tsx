import { t as tx } from '@/i18n';
import { Ikon, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiHatasi, hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { AuthScreen, authStyles as a, Check, Field, InfoBox, LinkButton, PrimaryButton, Rules } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';
import {
  digits,
  emailOk,
  KVKK_CURRENT,
  KVKK_TEXT,
  passwordOk,
  passwordRules,
  pendingSignup,
  phoneOk,
  prettyPhone,
} from '@/utils/auth';

// UC-01 Kayıt ol + UC-03 KVKK onayı (FR-001, 002, 005 · NFR-016, NFR-020) — backend: POST /api/v1/auth/kayit
// 3 adım:  ① Bilgiler → ② Onaylar → ③ E-posta kodu (/dogrula ekranında)
// Aynı e-posta/telefonla ikinci hesap (FR-001) ve şifre kuralı (FR-002) sunucuda da kontrol edilir.

export default function SignupScreen() {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [dupe, setDupe] = useState(false);
  const [kvkk, setKvkk] = useState(false);
  const [risk, setRisk] = useState(false);
  const [openText, setOpenText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = (k: string) => setTouched((v) => ({ ...v, [k]: true }));
  const errs = {
    name: name.trim().length < 2 ? tx('Adını yaz') : null,
    email: !emailOk(email) ? tx('Geçerli bir e-posta yaz (ör. ad@mail.com)') : null,
    phone: !phoneOk(phone) ? tx('5 ile başlayan 10 haneli numara yaz') : null,
    pass: !passwordOk(pass) ? tx('Şifre aşağıdaki kurallara uymuyor') : null,
  };
  const infoOk = !errs.name && !errs.email && !errs.phone && !errs.pass;

  function next() {
    setTouched({ name: true, email: true, phone: true, pass: true });
    if (!infoOk) return;
    setDupe(false);
    setError(null);
    setStep(2);
  }

  async function finish() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await kimlikApi.kayit({ ad_soyad: name.trim(), eposta: email.trim(), telefon: digits(phone), sifre: pass, kvkk_onay: kvkk, tavsiye_degil_onay: risk });
      Object.assign(pendingSignup, { name: name.trim(), email: email.trim(), phone: digits(phone), smsVerified: false });
      router.push({ pathname: '/dogrula', params: { amac: 'kayit', kanal: 'email', hedef: email.trim() } });
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 409) {
        setDupe(true); // FR-001: bilgiler ekranına dön ve uyarıyı göster
        setStep(1);
      } else setError(hataMetni(e));
    } finally {
      setBusy(false);
    }
  }

  if (step === 1) {
    return (
      <AuthScreen
        title={tx('Hesabını oluştur')}
        sub={tx('Sadece 4 bilgi istiyoruz. Bir dakikadan kısa sürer.')}
        step={{ now: 1, total: 3, label: tx('Bilgilerin') }}
        footer={
          <>
            <PrimaryButton label={tx('Devam et')} onPress={next} />
            <LinkButton label={tx('Zaten hesabın var mı? Giriş yap')} onPress={() => router.replace('/giris')} />
          </>
        }
      >
        <Field label={tx('Adın')} icon="person-outline" value={name} onChangeText={setName} onBlur={() => t('name')} placeholder={tx('Adın ve soyadın')} autoComplete="name" error={touched.name ? errs.name : null} />
        <Field
          label={tx('E-posta')}
          icon="mail-outline"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setDupe(false);
          }}
          onBlur={() => t('email')}
          placeholder="ornek@mail.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={touched.email ? errs.email : null}
        />
        <Field
          label={tx('Telefon')}
          icon="call-outline"
          prefix="+90"
          value={prettyPhone(phone)}
          onChangeText={(v) => {
            setPhone(digits(v));
            setDupe(false);
          }}
          onBlur={() => t('phone')}
          placeholder={tx('5XX XXX XX XX')}
          keyboardType="phone-pad"
          autoComplete="tel"
          error={touched.phone ? errs.phone : null}
        />
        <View style={{ gap: 8 }}>
          <Field label={tx('Şifre')} icon="lock-closed-outline" value={pass} onChangeText={setPass} onBlur={() => t('pass')} placeholder={tx('Bir şifre belirle')} secure autoComplete="new-password" error={touched.pass ? errs.pass : null} />
          <Rules rules={passwordRules(pass)} password={pass} />
        </View>

        {dupe && (
          <InfoBox tone="error" icon="person-circle-outline">
            {tx('Bu bilgiyle kayıtlı bir hesap var. Giriş yapmayı ya da şifreni sıfırlamayı dene.')}
          </InfoBox>
        )}

        <InfoBox icon="shield-checkmark-outline">{tx('TC kimlik, adres ya da banka bilgisi istemiyoruz. Uygulamada gerçek para kullanılmaz.')}</InfoBox>
      </AuthScreen>
    );
  }

  // ── ② Onaylar (FR-005): ikisi de işaretlenmeden "Kayıt ol" pasif ──
  return (
    <AuthScreen
      title={tx('Son bir adım')}
      sub={tx('Hesabını açmadan önce bunları okuyup onaylaman gerekiyor.')}
      step={{ now: 2, total: 3, label: tx('Onaylar') }}
      onBack={() => setStep(1)}
      footer={<PrimaryButton label={busy ? tx('Hesap açılıyor…') : tx('Kayıt ol')} onPress={finish} disabled={!kvkk || !risk || busy} icon="checkmark" />}
    >
      <View style={a.card}>
        <Pressable style={styles.docHead} onPress={() => setOpenText((v) => !v)}>
          <View style={[styles.docIcon, KUTUSUZ]}>
            <Ikon name="document-text" size={18} color="#818CF8" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.docTitle}>{tx('KVKK aydınlatma metni')}</Text>
            <Text style={a.small}>{tx('Sürüm {a} · 2 dk okuma', { a: KVKK_CURRENT })}</Text>
          </View>
          <Ikon name={openText ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.secondary} />
        </Pressable>
        {openText && (
          <View style={styles.docBody}>
            {KVKK_TEXT.map((p) => (
              <View key={p.h} style={{ gap: 2 }}>
                <Text style={styles.docH}>{p.h}</Text>
                <Text style={a.small}>{p.b}</Text>
              </View>
            ))}
          </View>
        )}
        <View style={styles.divider} />
        <Check on={kvkk} onToggle={() => setKvkk((v) => !v)}>
          <Text style={styles.checkText}>{tx('Aydınlatma metnini okudum, kişisel verilerimin bu metne göre işlenmesini kabul ediyorum.')}</Text>
        </Check>
      </View>

      <View style={a.card}>
        <View style={styles.docHead}>
          <View style={[styles.docIcon, { backgroundColor: 'rgba(251,191,36,0.14)' }, KUTUSUZ]}>
            <Ikon name="alert-circle" size={18} color="#FBBF24" />
          </View>
          <Text style={[styles.docTitle, { flex: 1 }]}>{tx('Yatırım tavsiyesi değildir')}</Text>
        </View>
        <Text style={a.small}>
          PortföyAI bir eğitim simülatörüdür. AI önerileri tahmindir; yanılabilir ve geçmiş başarı geleceği garanti etmez. Gerçek para ile karar verirken bir uzmana danış.
        </Text>
        <View style={styles.divider} />
        <Check on={risk} onToggle={() => setRisk((v) => !v)}>
          <Text style={styles.checkText}>{tx('Önerilerin yatırım tavsiyesi olmadığını anladım.')}</Text>
        </Check>
      </View>

      {(!kvkk || !risk) && <Text style={[a.small, { textAlign: 'center' }]}>{tx('Devam etmek için iki kutuyu da işaretle.')}</Text>}
      {error && <InfoBox tone="error" icon="alert-circle">{error}</InfoBox>}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  docHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  docIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(129,140,248,0.14)', alignItems: 'center', justifyContent: 'center' },
  docTitle: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  docBody: { gap: 10, backgroundColor: '#121215', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: 12 },
  docH: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.06)', marginVertical: 2 },
  checkText: { fontSize: 14, lineHeight: 20, color: colors.text.primary },
});
