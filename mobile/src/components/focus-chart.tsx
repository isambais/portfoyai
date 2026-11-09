import { useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { useSwipeLock } from '@/hooks/use-swipe-lock';
import { colors } from '@/theme';

export type FocusSeries = { key: string; name: string; color: string; values: number[]; dashed?: boolean };

type Props = {
  series: FocusSeries[];
  focus: string; // vurgulanan çizginin anahtarı
  reference?: { name: string; values: number[] }; // kesikli gri "yatırdığın" çizgisi
  xLabel: (i: number) => string; // i. noktanın tarihi
  height?: number;
};

// ₺92.095 → "₺92B", ₺1.250.000 → "₺1,3M" (eksende yer kaplamasın)
export const compactTL = (v: number) =>
  v >= 1e6 ? `₺${(v / 1e6).toFixed(1).replace('.', ',')}M` : v >= 1e3 ? `₺${Math.round(v / 1e3)}B` : `₺${Math.round(v)}`;
const fullTL = (v: number) => '₺' + Math.round(v).toLocaleString('tr-TR');

const PAD = { l: 44, r: 12, t: 14, b: 22 };
const REF = '#334155'; // "yatırdığın" çizgisi: koyu gri, sık kesikli (gri seçeneklerle karışmasın)
const FONT = Platform.OS === 'web' ? 'sans-serif' : undefined; // web'de SVG yazısı serif olmasın

/**
 * Vurgulu çizgi grafik:
 *  - seçili seçenek kalın çizgi + altında renkli alan
 *  - diğerleri ince ve soluk (bağlam için)
 *  - gri kesikli çizgi: o ana kadar yatırdığın toplam
 *  - dokun/kaydır: dikey çizgi + o ayın değerleri
 */
export function FocusChart({ series, focus, reference, xLabel, height = 220 }: Props) {
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const lockSwipe = useSwipeLock();

  const n = series[0]?.values.length ?? 0;
  const all = [...series.flatMap((s) => s.values), ...(reference?.values ?? [])];
  const max = Math.max(...all) * 1.05;
  const min = Math.min(0, Math.min(...all));

  const iw = Math.max(1, w - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (i / (n - 1)) * iw;
  const y = (v: number) => PAD.t + ih - ((v - min) / (max - min)) * ih;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const f = series.find((s) => s.key === focus) ?? series[0];
  const area = `${path(f.values)} L${x(n - 1)},${y(min)} L${x(0)},${y(min)} Z`;
  const ticks = [0, 1, 2, 3].map((k) => min + ((max - min) * k) / 3);

  const pick = (e: GestureResponderEvent) => {
    const lx = e.nativeEvent.locationX;
    const i = Math.round(((lx - PAD.l) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const at = hover ?? n - 1;
  const gid = `fc-${f.key}`;

  return (
    <View>
      {/* Bilgi satırı: dokunulan ay ya da son ay */}
      <View style={styles.tip}>
        <Text style={styles.tipDate}>{hover === null ? 'Bugün' : xLabel(at)}</Text>
        <View style={styles.tipRow}>
          <View style={[styles.dot, { backgroundColor: f.color }]} />
          <Text style={styles.tipName}>{f.name}</Text>
          <Text style={styles.tipVal}>{fullTL(f.values[at])}</Text>
        </View>
        {reference && (
          <View style={styles.tipRow}>
            <View style={[styles.dot, styles.refDot]} />
            <Text style={styles.tipName}>{reference.name}</Text>
            <Text style={styles.tipRef}>{fullTL(reference.values[at])}</Text>
          </View>
        )}
      </View>

      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          lockSwipe(true);
          pick(e);
        }}
        onResponderMove={pick}
        onResponderTerminationRequest={() => false}
        onResponderRelease={() => {
          lockSwipe(false);
          setHover(null);
        }}
        onResponderTerminate={() => {
          lockSwipe(false);
          setHover(null);
        }}
      >
        {w > 0 && (
          <Svg width={w} height={height}>
            <Defs>
              <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={f.color} stopOpacity={0.28} />
                <Stop offset="1" stopColor={f.color} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {/* yatay ızgara + TL etiketleri */}
            {ticks.map((t) => (
              <Line key={t} x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="rgba(30,41,59,0.07)" strokeWidth={1} />
            ))}
            {ticks.map((t) => (
              <SvgText key={`l${t}`} x={PAD.l - 6} y={y(t) + 4} fontSize={10} fontFamily={FONT} fill={colors.text.secondary} textAnchor="end">
                {compactTL(t)}
              </SvgText>
            ))}

            {/* alt eksen: başlangıç, orta, bugün */}
            {[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => (
              <SvgText key={`x${i}`} x={x(i)} y={height - 6} fontSize={10} fontFamily={FONT} fill={colors.text.secondary} textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}>
                {k === 2 ? 'Bugün' : xLabel(i)}
              </SvgText>
            ))}

            {/* diğer seçenekler: soluk */}
            {series
              .filter((s) => s.key !== f.key)
              .map((s) => (
                <Path key={s.key} d={path(s.values)} stroke={s.color} strokeOpacity={0.28} strokeWidth={1.5} fill="none" strokeDasharray={s.dashed ? '4 4' : undefined} />
              ))}

            {/* yatırdığın toplam */}
            {reference && <Path d={path(reference.values)} stroke={REF} strokeWidth={1.5} strokeDasharray="2 4" strokeLinecap="round" fill="none" />}

            {/* seçili seçenek: alan + kalın çizgi */}
            <Path d={area} fill={`url(#${gid})`} />
            <Path d={path(f.values)} stroke={f.color} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={f.dashed ? '6 5' : undefined} />

            {/* dokunulan ay */}
            {hover !== null && <Line x1={x(at)} x2={x(at)} y1={PAD.t} y2={PAD.t + ih} stroke="rgba(30,41,59,0.3)" strokeWidth={1} />}
            {reference && <Circle cx={x(at)} cy={y(reference.values[at])} r={3.5} fill="#FFFFFF" stroke={REF} strokeWidth={2} />}
            <Circle cx={x(at)} cy={y(f.values[at])} r={6} fill="#FFFFFF" stroke={f.color} strokeWidth={3} />
          </Svg>
        )}
      </View>
      <Text style={styles.hint}>{hover === null ? 'Ay ay görmek için grafiğin üstünde parmağını gezdir.' : ' '}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { gap: 3, marginBottom: 4 },
  tipDate: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: colors.text.secondary },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  refDot: { backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: REF },
  tipName: { flex: 1, fontSize: 13, color: colors.text.primary },
  tipVal: { fontSize: 17, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  tipRef: { fontSize: 13, fontWeight: '600', color: colors.text.secondary, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 11, color: colors.text.secondary, textAlign: 'center', marginTop: 2 },
});
