import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors, tint } from '@/theme';

export // İlerleme halkası: biriken ÷ hedef
function Halka({ oran, renk, boyut = 68, kalinlik = 7 }: { oran: number; renk: string; boyut?: number; kalinlik?: number }) {
  const r = (boyut - kalinlik) / 2;
  const cevre = 2 * Math.PI * r;
  const o = Math.max(0, Math.min(1, oran));
  return (
    <View style={{ width: boyut, height: boyut, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={boyut} height={boyut} style={StyleSheet.absoluteFill}>
        <Circle cx={boyut / 2} cy={boyut / 2} r={r} stroke={tint(0.08)} strokeWidth={kalinlik} fill="none" />
        {o > 0 && (
          <Circle
            cx={boyut / 2}
            cy={boyut / 2}
            r={r}
            stroke={renk}
            strokeWidth={kalinlik}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${cevre * o} ${cevre}`}
            transform={`rotate(-90 ${boyut / 2} ${boyut / 2})`}
          />
        )}
      </Svg>
      <Text style={styles.halkaYazi}>%{Math.round(o * 100)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  halkaYazi: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
});
