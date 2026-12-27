import { t } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors, tint } from '@/theme';
import { formatTL0 } from '@/utils/format';

export const PAY_CARD_W = 150;
export const PAY_CARD_H = 200;

// Kart renkleri sıraya göre döner (1. kart mavi, 2. turuncu, 3. yeşil…)
const THEMES = [
  ['#4F5BD5', '#2B33A6'],
  ['#F2B24C', '#E07B1F'],
  ['#2BB58A', '#13795B'],
  ['#475569', '#1E293B'],
];

type Props = { label: string; last4: string; expiry: string; loaded: number; index: number };

// Dikey kart (Kartlarım şeridi). Sabit boyutlu → SVG'ye sayı verebiliyoruz (Android güvenli)
export function PayCard({ label, last4, expiry, loaded, index }: Props) {
  const [from, to] = THEMES[index % THEMES.length];
  const id = 'pc' + useId().replace(/:/g, '');

  return (
    <View style={[styles.card, { backgroundColor: to }]}>
      <Svg width={PAY_CARD_W} height={PAY_CARD_H} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width={PAY_CARD_W} height={PAY_CARD_H} rx={22} fill={`url(#${id})`} />
        {/* dekoratif büyük daireler */}
        <Circle cx={PAY_CARD_W * 0.95} cy={PAY_CARD_H * 0.1} r={95} fill="#FFFFFF" opacity={0.08} />
        <Circle cx={PAY_CARD_W * 0.05} cy={PAY_CARD_H * 1.0} r={110} fill="#FFFFFF" opacity={0.1} />
      </Svg>

      <Text style={styles.number}>•••• {last4}</Text>

      <View>
        <Text style={styles.loaded}>{formatTL0(Number(loaded) || 0)}</Text>
        <Text style={styles.loadedLabel}>{t('yüklendi · {a}', { a: label })}</Text>
      </View>

      <View style={styles.bottom}>
        <View style={styles.demo}>
          <Ikon name="hardware-chip-outline" size={14} color="#FFFFFF" />
          <Text style={styles.demoText}>DEMO</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.expLabel}>{t('SON KUL.')}</Text>
          <Text style={styles.exp}>{expiry}</Text>
        </View>
      </View>
    </View>
  );
}

// Şeridin sonundaki "+ Kart ekle" kartı
export function AddPayCard() {
  return (
    <View style={[styles.card, styles.addCard]}>
      <View style={styles.addCircle}>
        <Ikon name="add" size={24} color={colors.text.primary} />
      </View>
      <Text style={styles.addText}>{t('Kart ekle')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: PAY_CARD_W,
    height: PAY_CARD_H,
    borderRadius: 22,
    padding: 14,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  number: { alignSelf: 'flex-end', color: '#FFFFFF', fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  loaded: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  loadedLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 2 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  demoText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  expLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 8, letterSpacing: 0.5 },
  exp: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },

  addCard: {
    backgroundColor: colors.glass,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tint(0.2),
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  addText: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
});
