// Hedef tamamlanınca kutlama penceresi. Her hedef bir kez kutlanır (telefonda hatırlanır).
import { t as tx } from '@/i18n';
import { Ikon } from '@/components/ikon';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import type { Goal } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';

const ANAHTAR = 'pai_kutlanan_hedefler_v1';

function kutlananlar(): string[] {
  try {
    return JSON.parse(SecureStore.getItem(ANAHTAR) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** Tamamlanmış ama henüz kutlanmamış ilk hedef (varsa). */
export function kutlanacak(hedefler: Goal[]): Goal | null {
  const k = new Set(kutlananlar());
  return hedefler.find((g) => g.completedAt && !k.has(g.id)) ?? null;
}

export function kutlandi(id: string) {
  const k = kutlananlar().filter((x) => x !== id);
  k.push(id);
  SecureStore.setItem(ANAHTAR, JSON.stringify(k.slice(-100)));
}

// Konfeti yerine kupanın etrafında süzülen birkaç renkli nokta (hareket azaltma açıksa reanimated kendisi durdurur)
const NOKTA = [
  { x: -70, y: -40, c: '#F59E0B' },
  { x: 72, y: -30, c: '#6366F1' },
  { x: -58, y: 44, c: '#10B981' },
  { x: 64, y: 50, c: '#EC4899' },
  { x: 0, y: -78, c: '#0EA5E9' },
];

function Nokta({ x, y, c, i }: { x: number; y: number; c: string; i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(i * 120, withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1));
  }, []);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x }, { translateY: y - t.value * 10 }, { scale: 0.7 + t.value * 0.5 }], opacity: 0.5 + t.value * 0.5 }));
  return <Animated.View style={[styles.nokta, { backgroundColor: c }, st]} />;
}

export function Kutlama({ hedef, onKapat }: { hedef: Goal | null; onKapat: () => void }) {
  const olcek = useSharedValue(0.4);
  useEffect(() => {
    if (hedef) olcek.value = withSpring(1, { damping: 9, stiffness: 140 });
    else olcek.value = 0.4;
  }, [hedef?.id]);
  const kupa = useAnimatedStyle(() => ({ transform: [{ scale: olcek.value }] }));
  if (!hedef) return null;
  const kapat = () => {
    kutlandi(hedef.id);
    onKapat();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={kapat}>
      <View style={styles.perde}>
        <View style={styles.kart}>
          <View style={styles.sahne}>
            {NOKTA.map((n, i) => (
              <Nokta key={i} {...n} i={i} />
            ))}
            <Animated.View style={[styles.kupa, kupa]}>
              <Ikon name="trophy" size={44} color="#B45309" />
            </Animated.View>
          </View>
          <Text style={styles.baslik}>{tx('Tebrikler!')}</Text>
          <Text style={styles.metin}>
            <Text style={{ fontWeight: '700', color: colors.text.primary }}>{hedef.name}</Text>{tx('hedefine ulaştın. Biriken tutar {a}.', { a: formatTL0(hedef.target) })}</Text>
          <Pressable style={styles.btn} onPress={kapat}>
            <Text style={styles.btnText}>{tx('Tamam')}</Text>
          </Pressable>
        </View>
      </View>
      <UyariAlani />
      </Modal>
  );
}

const styles = StyleSheet.create({
  perde: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  kart: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: 28, padding: spacing.lg, alignItems: 'center', gap: spacing.sm },
  sahne: { width: 180, height: 150, alignItems: 'center', justifyContent: 'center' },
  kupa: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' },
  nokta: { position: 'absolute', width: 12, height: 12, borderRadius: 6 },
  baslik: { fontSize: 26, fontWeight: '700', color: colors.text.primary },
  metin: { ...typography.body, color: colors.text.secondary, textAlign: 'center' },
  btn: { alignSelf: 'stretch', alignItems: 'center', backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 14, marginTop: spacing.sm },
  btnText: { color: colors.text.inverse, fontWeight: '700', fontSize: 15 },
});
