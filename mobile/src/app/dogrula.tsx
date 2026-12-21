import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiHatasi, hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { AuthScreen, authStyles as a, enterApp, InfoBox, OtpStep, PrimaryButton } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';
import { pendingSignup } from '@/utils/auth';

// Doğrulama kodu ekranı — iki yerden gelinir:
//   amac=kayit  → e-posta kodu (FR-003)     → POST /auth/kayit/dogrula  → "Hesabın hazır" → girişe
//   amac=giris  → 2. adım doğrulama (FR-007) → POST /auth/giris/dogrula → token'lar kaydedilir → PIN belirle (FR-138)
// Kod kuralları (5 dk, tek kullanım, 5 deneme, 60 sn'de bir yeniden gönder) sunucuda uygulanır (FR-008).
// Telefonla doğrulama (FR-004) backend'de henüz yok: kayıtta yalnız e-posta doğrulanır.

export default function VerifyScreen() {
  const { amac = 'giris', kanal = 'email', hedef = '' } = useLocalSearchParams<{ amac?: string; kanal?: 'email' | 'sms'; hedef?: string }>();
  const [done, setDone] = useState(false);
  const signup = amac === 'kayit';
  const target = String(hedef);

  if (done) return <Ready />;

  async function submit(kod: string): Promise<string | null> {
    try {
      if (signup) {
        await kimlikApi.kayitDogrula(target, kod);
        setDone(true);
      } else {
        const { pinKorundu } = await kimlikApi.girisDogrula(target, kod);
        if (pinKorundu) enterApp(); // aynı hesap, şifre değişmemiş: eski PIN geçerli
        else router.replace({ pathname: '/pin', params: { mod: 'olustur' } }); // FR-138: yeni PIN belirle
      }
      return null;
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 423) {
        router.replace('/giris'); // FR-009: hatalı kodlar da sayılır; kilitlenince giriş ekranı kilidi gösterir
        return e.message;
      }
      if (e instanceof ApiHatasi && (e.durum === 400 || e.durum === 401)) return 'Kod hatalı veya süresi dolmuş.';
      return hataMetni(e);
    }
  }

  async function resend(): Promise<string | null> {
    try {
      if (signup) await kimlikApi.kayitKodTekrar(target);
      else await kimlikApi.girisKodTekrar();
      return null;
    } catch (e) {
      return hataMetni(e); // ör. 429 "Yeni kod için 42 saniye bekleyin"
    }
  }

  return (
    <AuthScreen
      title={kanal === 'email' ? 'E-postanı kontrol et' : 'SMS kodunu gir'}
      sub={signup ? 'Gönderdiğimiz 6 haneli kodu yaz. Kod gelince kendiliğinden doğrulanır.' : 'Güvenliğin için her girişte kod istiyoruz.'}
      step={signup ? { now: 3, total: 3, label: 'E-posta doğrulama' } : undefined}
    >
      <OtpStep kind={kanal === 'sms' ? 'sms' : 'email'} target={target} onSubmit={submit} onResend={resend} />
      {!signup && <Text style={[a.small, { textAlign: 'center' }]}>Kodu sen istemediysen şifreni hemen değiştir.</Text>}
    </AuthScreen>
  );
}

// ── Kayıt bitti: ne yapıldı + sıradaki adım (FR-017, NFR-054) ──────────
function Ready() {
  const first = pendingSignup.name.split(' ')[0] || 'hoş geldin';
  const rows = [
    { ok: true, text: 'E-posta doğrulandı' },
    { ok: true, text: 'Aydınlatma metni ve "yatırım tavsiyesi değildir" onaylandı' },
    { ok: false, text: 'Telefon doğrulanmadı · Profil > Kişisel bilgiler’den yapabilirsin' },
  ];
  return (
    <AuthScreen
      back={false}
      title={`Hesabın hazır, ${first}!`}
      sub="Şimdi giriş yap. Giriş yaptıktan sonra kısa risk testini çözebilirsin."
      footer={<PrimaryButton label="Giriş yap" onPress={() => router.replace('/giris')} />}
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
  badge: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, backgroundColor: colors.positive.text, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  rowText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text.primary },
});
