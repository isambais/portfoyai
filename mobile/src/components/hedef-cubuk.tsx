import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { H, SARI } from '@/components/hedef-renk';

// Hedeflerim'in ilerleme çubuğu: turuncudan sarıya geçer
export function HedefCubuk({ oran, yukseklik = 6 }: { oran: number; yukseklik?: number }) {
  const [en, setEn] = useState(0);
  const dolu = Math.max(0.02, Math.min(1, oran));
  return (
    <View style={[st.cubuk, { height: yukseklik, borderRadius: yukseklik / 2 }]} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en * dolu} height={yukseklik}>
          <Defs>
            <LinearGradient id="hedefCubuk" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={H.turuncu} />
              <Stop offset="1" stopColor={SARI} />
            </LinearGradient>
          </Defs>
          <Rect width={en * dolu} height={yukseklik} rx={yukseklik / 2} fill="url(#hedefCubuk)" />
        </Svg>
      )}
    </View>
  );
}

const st = StyleSheet.create({ cubuk: { alignSelf: 'stretch', backgroundColor: H.iz, overflow: 'hidden' } });
