import { t } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiHatasi, hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { AuthScreen, authStyles as a, enterApp, InfoBox, OtpStep, PrimaryButton } from '@/components/auth-ui';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { colors, spacing } from '@/theme';
import { pendingSignup } from '@/utils/auth';

// Doğrulama kodu ekranı — iki yerden gelinir:
//   amac=kayit  → e-posta kodu (FR-003)     → POST /auth/kayit/dogrula  → "Hesabın hazır" → girişe
//   amac=giris  → 2. adım doğrulama (FR-007) → POST /auth/giris/dogrula → token'lar kaydedilir → PIN belirle (FR-138)
// Kod kuralları (5 dk, tek kullanım, 5 deneme, 60 sn'de bir yeniden gönder) sunucuda uygulanır (FR-008).
// amac=telefon → girişten sonra kayıtlı telefonu doğrula (FR-004).

// Sistem tasarımı: siyah zemin, üstten ışık; SMS mor, e-posta mavi
const R_SMS = renkler('#818CF8', '#4F46E5', '#0B0D2A', '#C7D2FE');
const R_EPOSTA = renkler('#38BDF8', '#0284C7', '#04263A', '#BAE6FD');

export default function VerifyScreen() {
  const { amac = 'giris', kanal = 'email', hedef = '' } = useLocalSearchParams<{ amac?: string; kanal?: 'email' | 'sms'; hedef?: string }>();
  const [done, setDone] = useState(false);
  const signup = amac === 'kayit';
  const telefon = amac === 'telefon';
  const target = String(hedef);

  if (done) return <Ready />;

  async function submit(kod: string): Promise<string | null> {
    try {
      if (signup) {
        await kimlikApi.kayitDogrula(target, kod);
        setDone(true);
      } else if (telefon) {
        await kimlikApi.telefonDogrula(kod);
        router.back();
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
      if (e instanceof ApiHatasi && (e.durum === 400 || e.durum === 401)) return t('Kod hatalı veya süresi dolmuş.');
      return hataMetni(e);
    }
  }

  async function resend(): Promise<string | null> {
    try {
      if (signup) await kimlikApi.kayitKodTekrar(target);
      else if (telefon) await kimlikApi.telefonKodu();
      else await kimlikApi.girisKodTekrar();
      return null;
    } catch (e) {
      return hataMetni(e); // ör. 429 "Yeni kod için 42 saniye bekleyin"
    }
  }

  const R = kanal === 'email' ? R_EPOSTA : R_SMS;
  const S = stiller(R);
  return (
    <RenkliEkran
      r={R}
      baslik={kanal === 'email' ? t('E-postanı kontrol et') : t('SMS kodunu gir')}
      alt={signup || telefon ? t('6 haneli kodu yaz, kendiliğinden doğrulanır') : t('Güvenliğin için her girişte kod istiyoruz')}
    >
      {signup && (
        <View style={[S.hap, { alignSelf: 'flex-start' }]}>
          <Text style={S.hapText}>{t('Adım 3 / 3 · E-posta doğrulama')}</Text>
        </View>
      )}
      <View style={[S.kart, { borderColor: R.HAFIF(0.18) }]}>
        <OtpStep renk={R.VURGU} kind={kanal === 'sms' ? 'sms' : 'email'} target={target} onSubmit={submit} onResend={resend} />
      </View>
      {!signup && !telefon && (
        <View style={styles.guvenlik}>
          <Ikon name="lock-closed-outline" size={14} color={colors.text.secondary} />
          <Text style={[a.small, { flex: 1 }]}>{t('Kodu sen istemediysen şifreni hemen değiştir.')}</Text>
        </View>
      )}
    </RenkliEkran>
  );
}

// ── Kayıt bitti: ne yapıldı + sıradaki adım (FR-017, NFR-054) ──────────
function Ready() {
  const first = pendingSignup.name.split(' ')[0] || 'hoş geldin';
  const rows = [
    { ok: true, text: t('E-posta doğrulandı') },
    { ok: true, text: t('Aydınlatma metni ve "yatırım tavsiyesi değildir" onaylandı') },
    { ok: false, text: t('Telefon doğrulanmadı · Girişten sonra Profil’den doğrulayabilirsin') },
  ];
  return (
    <AuthScreen
      back={false}
      title={t('Hesabın hazır, {a}!', { a: first })}
      sub={t('Şimdi giriş yap. Giriş yaptıktan sonra kısa risk testini çözebilirsin.')}
      footer={<PrimaryButton label={t('Giriş yap')} onPress={() => router.replace('/giris')} />}
    >
      <View style={styles.badge}>
        <Ikon name="checkmark" size={36} color="#FFFFFF" />
      </View>
      <View style={a.card}>
        {rows.map((r) => (
          <View key={r.text} style={a.row}>
            <Ikon name={r.ok ? 'checkmark-circle' : 'time-outline'} size={18} color={r.ok ? colors.positive.text : colors.warning.text} />
            <Text style={[styles.rowText, !r.ok && { color: colors.warning.text }]}>{r.text}</Text>
          </View>
        ))}
      </View>
      <InfoBox icon="speedometer-outline">{t('Testi çözene kadar sana "dengeli" profil için öneri gösterilir. İstediğin zaman çözebilirsin.')}</InfoBox>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, backgroundColor: colors.positive.text, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  rowText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text.primary },
  guvenlik: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm },
});
