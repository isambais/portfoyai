import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useId, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { AiOrb } from '@/components/ai-orb';
import { radius, spacing } from '@/theme';

// Karşılama ekranı: uygulamayı ilk açan (ya da çıkış yapan) kullanıcı buradan başlar.
// Amaç: 5 saniyede "bu ne işe yarar?" sorusunu cevaplayıp kayda yönlendirmek (NFR-054).

const POINTS = [
  { icon: 'sparkles', text: 'Her iş günü sade bir öneri' },
  { icon: 'shield-checkmark', text: 'Sanal parayla, risksiz dene' },
  { icon: 'bulb', text: 'Her kararın nedeni açık' },
] as const;

export default function WelcomeScreen() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const gid = 'hg' + useId().replace(/[^a-zA-Z0-9]/g, '');

  return (
    <View style={styles.screen} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor="#0F172A" />
            <Stop offset="0.6" stopColor="#1E1B4B" />
            <Stop offset="1" stopColor="#312E81" />
          </LinearGradient>
        </Defs>
        <Rect width={size.w} height={size.h} fill={`url(#${gid})`} />
        <Circle cx={size.w} cy={size.h * 0.15} r={size.w * 0.55} fill="#818CF8" opacity={0.08} />
        <Circle cx={0} cy={size.h * 0.75} r={size.w * 0.45} fill="#F0ABFC" opacity={0.06} />
      </Svg>

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Ionicons name="pie-chart" size={16} color="#0F172A" />
          </View>
          <Text style={styles.brand}>PortföyAI</Text>
        </View>

        <View style={styles.center}>
          <AiOrb size={200} />
          <Text style={styles.title}>
            Paranı nerede tutacağına{'\n'}
            <Text style={{ color: '#C4B5FD' }}>AI ile birlikte</Text> karar ver.
          </Text>
          <View style={styles.points}>
            {POINTS.map((p) => (
              <View key={p.text} style={styles.point}>
                <Ionicons name={p.icon} size={16} color="#A5B4FC" />
                <Text style={styles.pointText}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable style={styles.primary} onPress={() => router.push('/kayit')}>
            <Text style={styles.primaryText}>Hesap oluştur</Text>
            <Ionicons name="arrow-forward" size={18} color="#0F172A" />
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => router.push('/giris')}>
            <Text style={styles.secondaryText}>Zaten hesabım var · Giriş yap</Text>
          </Pressable>
          <Text style={styles.foot}>Bu bir eğitim simülatörüdür. Gerçek para kullanılmaz, yatırım tavsiyesi değildir.</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0F172A' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  logo: { width: 28, height: 28, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '700', color: '#FFFFFF', textAlign: 'center', marginTop: spacing.sm },
  points: { gap: 10, alignSelf: 'stretch', alignItems: 'center' },
  point: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.full, paddingHorizontal: 14, paddingVertical: 8 },
  pointText: { fontSize: 14, color: 'rgba(255,255,255,0.85)', fontWeight: '500' },

  actions: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: radius.full, minHeight: 56 },
  primaryText: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  secondary: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, minHeight: 52, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  secondaryText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  foot: { fontSize: 11, lineHeight: 16, color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginTop: 4 },
});
