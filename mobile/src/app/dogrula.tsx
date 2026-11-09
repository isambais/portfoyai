import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthScreen, authStyles as a, enterApp, InfoBox, LinkButton, OtpStep, PrimaryButton } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';
import { KVKK_CURRENT, KVKK_USER, lockLeftSec, MAX_TRIES, pendingSignup, registerFail, resetFails } from '@/utils/auth';

// Doğrulama kodu ekranı — üç yerden gelinir:
//   amac=kayit, kanal=email  → ③ e-posta kodu (FR-003)  → ④'e geç
//   amac=kayit, kanal=sms    → ④ SMS kodu (FR-004)      → "Hesabın hazır"
//   amac=giris               → 2. adım doğrulama (FR-007) → (KVKK güncelse) Ana sayfa
// Kod kuralları (5 dk, tek kullanım, 60 sn'de bir yeniden gönder) OtpStep içinde (FR-008).

export default function VerifyScreen() {
  const { amac = 'giris', kanal = 'email', hedef = '' } = useLocalSearchParams<{ amac?: string; kanal?: 'email' | 'sms'; hedef?: string }>();
  const [done, setDone] = useState(false);
  const signup = amac === 'kayit';

  if (done) return <Ready />;

  function verified() {
    if (amac === 'giris') {
      resetFails();
      // NFR-020: onaylanan KVKK sürümü eskiyse önce yeniden onay
      if (KVKK_USER !== KVKK_CURRENT) router.replace('/kvkk');
      else enterApp();
    } else if (kanal === 'email') {
      router.replace({ pathname: '/dogrula', params: { amac: 'kayit', kanal: 'sms', hedef: pendingSignup.phone } });
    } else {
      pendingSignup.smsVerified = true;
      setDone(true);
    }
  }

  // FR-009: girişte hatalı kod da hatalı deneme sayılır
  function failed(): string | null {
    if (amac !== 'giris') return null;
    const r = registerFail();
    if (r.locked) {
      router.replace('/giris');
      return null;
    }
    return r.left < MAX_TRIES - 1 ? `${r.left} deneme hakkın kaldı.` : null;
  }

  return (
    <AuthScreen
      title={kanal === 'email' ? 'E-postanı kontrol et' : 'SMS kodunu gir'}
      sub={signup ? 'Gönderdiğimiz 6 haneli kodu yaz. Kod gelince kendiliğinden doğrulanır.' : 'Güvenliğin için her girişte kod istiyoruz.'}
      step={signup ? { now: kanal === 'email' ? 3 : 4, total: 4, label: kanal === 'email' ? 'E-posta doğrulama' : 'Telefon doğrulama' } : undefined}
    >
      <OtpStep kind={kanal === 'sms' ? 'sms' : 'email'} target={String(hedef)} onVerified={verified} onFail={failed} />

      {/* FR-004: SMS servisi erişilemezse kayıt e-postayla tamamlanır, telefon sonra doğrulanır */}
      {signup && kanal === 'sms' && (
        <View style={styles.later}>
          <Text style={a.small}>SMS gelmedi mi?</Text>
          <LinkButton label="Telefonu sonra doğrula" onPress={() => setDone(true)} />
        </View>
      )}
      {!signup && lockLeftSec() === 0 && (
        <Text style={[a.small, { textAlign: 'center' }]}>Kodu sen istemediysen şifreni hemen değiştir.</Text>
      )}
    </AuthScreen>
  );
}

// ── Kayıt bitti: ne yapıldı + sıradaki adım (FR-017, NFR-054) ──────────
function Ready() {
  const p = pendingSignup;
  const first = p.name.split(' ')[0] || 'hoş geldin';
  const rows = [
    { ok: true, text: 'E-posta doğrulandı' },
    { ok: p.smsVerified, text: p.smsVerified ? 'Telefon doğrulandı' : 'Telefon doğrulanmadı · Profil > Kişisel bilgiler’den yapabilirsin' },
    { ok: true, text: `Aydınlatma metni onaylandı (${KVKK_CURRENT})` },
  ];
  return (
    <AuthScreen
      back={false}
      title={`Hesabın hazır, ${first}!`}
      sub="Son olarak sana uygun önerileri görmek için kısa risk testini çöz."
      footer={
        <>
          <PrimaryButton label="Risk testini çöz · 2 dk" onPress={() => enterApp('/risk')} />
          <LinkButton label="Şimdilik geç, ana sayfaya git" onPress={() => enterApp()} />
        </>
      }
    >
      <View style={styles.badge}>
        <Ionicons name="checkmark" size={36} color="#FFFFFF" />
      </View>
      <View style={a.card}>
        {rows.map((r) => (
          <View key={r.text} style={a.row}>
            <Ionicons name={r.ok ? 'checkmark-circle' : 'time-outline'} size={18} color={r.ok ? colors.positive.text : colors.warning.text} />
            <Text style={[styles.rowText, !r.ok && { color: colors.warning.text }]}>{r.text}</Text>
          </View>
        ))}
      </View>
      <InfoBox icon="speedometer-outline">Testi çözene kadar sana "dengeli" profil için öneri gösterilir. İstediğin zaman çözebilirsin.</InfoBox>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  later: { alignItems: 'center', gap: 0, marginTop: spacing.sm },
  badge: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, backgroundColor: colors.positive.text, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  rowText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text.primary },
});
