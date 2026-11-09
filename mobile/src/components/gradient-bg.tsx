import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// Ekranların arkasındaki yumuşak renk geçişi. Ekranın en dışına, içeriğin arkasına konur.
export function GradientBg() {
  // Her ekranda benzersiz kimlik: iki ekran aynı anda açıkken renk geçişleri karışmasın
  const id = 'bg' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#DDE7F0" />
          <Stop offset="0.55" stopColor="#EEF3F6" />
          <Stop offset="1" stopColor="#FFFFFF" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
