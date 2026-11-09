import { useEffect, useId, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

// AI Asistan'ın "canlı" küresi: yumuşak, yanardöner bir damla.
// Bulanıklık filtresi her telefonda çalışmadığı için, bulanık görünümü üst üste
// binen yarı saydam radyal geçişlerle taklit ediyoruz.

// Organik damla şekli: çember etrafında 8 nokta, yarıçapları biraz farklı → yumuşak eğri
function blobPath(cx: number, cy: number, r: number, wobble: number[]) {
  const n = wobble.length;
  const pts = wobble.map((w, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r * w, cy + Math.sin(a) * r * w];
  });
  // Catmull-Rom → Bezier: her noktadan geçen pürüzsüz kapalı eğri
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d + 'Z';
}

export function AiOrb({ size = 180 }: { size?: number }) {
  const id = 'orb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const native = Platform.OS !== 'web';
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: native }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [spin, pulse]);

  const s = size;
  const c = s / 2;
  const body = blobPath(c, c, s * 0.4, [1, 0.9, 1.06, 0.93, 1.02, 0.95]);

  return (
    <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
      {/* yumuşak dış hale */}
      <Svg width={s} height={s} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id={id + 'h'} cx="50%" cy="55%" r="50%">
            <Stop offset="0.5" stopColor="#A5B4FC" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#A5B4FC" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={c} cy={c * 1.08} rx={c} ry={c * 0.92} fill={`url(#${id}h)`} />
      </Svg>

      <Animated.View
        style={{
          transform: [
            { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.03] }) },
          ],
        }}
      >
        <Svg width={s} height={s}>
          <Defs>
            {/* ana gövde: mavi → lila */}
            <RadialGradient id={id + 'a'} cx="40%" cy="35%" r="70%">
              <Stop offset="0" stopColor="#E0F2FE" />
              <Stop offset="0.45" stopColor="#93C5FD" />
              <Stop offset="1" stopColor="#8B5CF6" />
            </RadialGradient>
            {/* pembe yanardönerlik */}
            <RadialGradient id={id + 'b'} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#F0ABFC" stopOpacity={0.85} />
              <Stop offset="1" stopColor="#F0ABFC" stopOpacity={0} />
            </RadialGradient>
            {/* camgöbeği parlama */}
            <RadialGradient id={id + 'c'} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#67E8F9" stopOpacity={0.8} />
              <Stop offset="1" stopColor="#67E8F9" stopOpacity={0} />
            </RadialGradient>
            {/* beyaz ışık */}
            <RadialGradient id={id + 'w'} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Path d={body} fill={`url(#${id}a)`} />
          <G opacity={0.9}>
            <Ellipse cx={c * 0.7} cy={c * 1.35} rx={s * 0.26} ry={s * 0.2} fill={`url(#${id}b)`} />
            <Ellipse cx={c * 1.4} cy={c * 0.85} rx={s * 0.2} ry={s * 0.24} fill={`url(#${id}c)`} />
            <Ellipse cx={c * 1.25} cy={c * 1.4} rx={s * 0.18} ry={s * 0.14} fill={`url(#${id}b)`} />
          </G>
          <Ellipse cx={c * 0.78} cy={c * 0.7} rx={s * 0.17} ry={s * 0.12} fill={`url(#${id}w)`} />
          <Ellipse cx={c * 1.05} cy={c * 1.1} rx={s * 0.12} ry={s * 0.1} fill={`url(#${id}w)`} opacity={0.5} />
        </Svg>
      </Animated.View>
    </View>
  );
}
