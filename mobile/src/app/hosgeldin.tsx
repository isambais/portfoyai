import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { AiOrb } from '@/components/ai-orb';
import { Ikon } from '@/components/ikon';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

// Karşılama ekranı: uygulamayı ilk açan (ya da çıkış yapan) kullanıcı buradan başlar.
// Amaç: 5 saniyede "bu ne işe yarar?" sorusunu cevaplayıp kayda yönlendirmek (NFR-054).
// Sistem tasarımı: tam siyah zemin, üstten indigo + pembe ışık, ince kenarlı koyu haplar, parlayan ana buton.
const VURGU = '#818CF8';
const VURGU_YAZI = '#0B0D2A';
const PEMBE = '#F0ABFC';

const POINTS = [
  { icon: 'sparkles', text: t('Her iş günü sade bir öneri'), renk: VURGU },
  { icon: 'shield-checkmark', text: t('Sanal parayla, risksiz dene'), renk: '#34D399' },
  { icon: 'bulb', text: t('Her kararın nedeni açık'), renk: '#FBBF24' },
] as const;

export default function WelcomeScreen() {
  const { width: en } = useWindowDimensions();
  const [boy, setBoy] = useState(0);
  const son = t('karar ver.'); // İngilizce/Arapçada cümle iki parçada biter (boş gelir)

  return (
    <View style={styles.screen} onLayout={(e) => setBoy(e.nativeEvent.layout.height)}>
      {/* Üstten ışık: indigo sağ üstte, pembe sol altta (diğer ekranlardaki ışık dili) */}
      <Svg width={en} height={boy || 800} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="hgUst" cx="70%" cy="8%" rx="85%" ry="55%">
            <Stop offset="0" stopColor={VURGU} stopOpacity={0.34} />
            <Stop offset="0.6" stopColor={VURGU} stopOpacity={0.06} />
            <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="hgAlt" cx="0%" cy="78%" rx="65%" ry="40%">
            <Stop offset="0" stopColor={PEMBE} stopOpacity={0.14} />
            <Stop offset="1" stopColor={PEMBE} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={en} height={boy || 800} fill="url(#hgUst)" />
        <Rect width={en} height={boy || 800} fill="url(#hgAlt)" />
      </Svg>

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Ikon name="pie-chart" size={16} color={VURGU} />
          </View>
          <Text style={styles.brand}>PortföyAI</Text>
        </View>

        <View style={styles.center}>
          <AiOrb size={200} />
          <Text style={styles.title}>
            {t('Paranı nerede tutacağına')}
            {'\n'}
            <Text style={{ color: VURGU }}>{t('AI ile birlikte')}</Text>
            {son ? ` ${son}` : ''}
          </Text>
          <View style={styles.points}>
            {POINTS.map((p) => (
              <View key={p.text} style={[styles.point, { borderColor: p.renk + '33' }]}>
                <View style={[styles.pointIkon, { backgroundColor: p.renk + '22' }]}>
                  <Ikon name={p.icon} size={14} color={p.renk} />
                </View>
                <Text style={styles.pointText}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable style={({ pressed }) => [styles.primary, pressed && { transform: [{ scale: 0.98 }] }]} onPress={() => router.push('/kayit')}>
            <Text style={styles.primaryText}>{t('Hesap oluştur')}</Text>
            <Ikon name="arrow-forward" size={18} color={VURGU_YAZI} />
          </Pressable>
          <Pressable style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]} onPress={() => router.push('/giris')}>
            <Text style={styles.secondaryText}>{t('Zaten hesabım var · Giriş yap')}</Text>
          </Pressable>
          <Text style={styles.foot}>{t('Bu bir eğitim simülatörüdür. Gerçek para kullanılmaz, yatırım tavsiyesi değildir.')}</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  logo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(129,140,248,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(129,140,248,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.2 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: '#FFFFFF', textAlign: 'center', marginTop: spacing.sm, letterSpacing: -0.4 },
  points: { gap: 10, alignSelf: 'stretch', alignItems: 'center' },
  point: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0C0C0E',
    borderWidth: 1,
    borderRadius: radius.full,
    paddingLeft: 6,
    paddingRight: 16,
    paddingVertical: 6,
  },
  pointIkon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pointText: { fontSize: 14, color: colors.text.primary, fontWeight: '600' },

  actions: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: VURGU,
    borderRadius: radius.full,
    minHeight: 56,
    shadowColor: VURGU,
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  primaryText: { fontSize: 16, fontWeight: '800', color: VURGU_YAZI },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    minHeight: 52,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  secondaryText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  foot: { fontSize: 11, lineHeight: 16, color: 'rgba(255,255,255,0.45)', textAlign: 'center', marginTop: 4 },
});
