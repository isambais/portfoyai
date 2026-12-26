// "Paramı nerede tutsam?" grafiği — sistem tasarımı:
//  - seçili seçenek: yumuşak, kalın, ışıklı çizgi + altında renkli alan; sonunda değer etiketi
//  - diğer seçenekler: ince ve soluk (bağlam için)
//  - kesikli beyaz çizgi: o ana kadar yatırdığın para (bunun üstü kazanç, altı kayıp)
//  - parmağını kaydır: dikey çizgi + o ayın değeri, yatırdığın ve aradaki fark
import { t as tx, YEREL } from '@/i18n';
import { useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { useKaydirmaKilidi } from '@/components/renkli-ekran';
import { useSwipeLock } from '@/hooks/use-swipe-lock';
import { colors } from '@/theme';

export type FocusSeries = { key: string; name: string; color: string; values: number[]; dashed?: boolean };

type Props = {
  series: FocusSeries[];
  focus: string; // vurgulanan çizginin anahtarı
  reference?: { name: string; values: number[] }; // kesikli "yatırdığın" çizgisi
  xLabel: (i: number) => string; // i. noktanın tarihi
  height?: number;
};

// ₺92.095 → "₺92B", ₺1.250.000 → "₺1,3M" (eksende yer kaplamasın)
export const compactTL = (v: number) =>
  v >= 1e6 ? `₺${(v / 1e6).toFixed(1).replace('.', ',')}M` : v >= 1e3 ? `₺${Math.round(v / 1e3)}B` : `₺${Math.round(v)}`;
const fullTL = (v: number) => '₺' + Math.round(v).toLocaleString(YEREL);

const PAD = { l: 8, r: 52, t: 16, b: 24 }; // sağda bitiş değeri etiketi için yer
const REF = 'rgba(255,255,255,0.5)';
const FONT = Platform.OS === 'web' ? 'sans-serif' : undefined;

// Noktalardan yumuşak eğri (Catmull-Rom → Bezier), aşırı salınım olmasın diye 1/6 gerginlik
const egri = (pts: [number, number][]) => {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
};

export function FocusChart({ series, focus, reference, xLabel, height = 220 }: Props) {
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const lockSwipe = useSwipeLock();
  const kaydirmaKilidi = useKaydirmaKilidi(); // grafikte gezinirken sayfa kaymasın
  const solX = useRef(0); // grafiğin ekrandaki sol kenarı (pageX ile hesap)

  const n = series[0]?.values.length ?? 0;
  const all = [...series.flatMap((s) => s.values), ...(reference?.values ?? [])];
  const max = Math.max(...all) * 1.06;
  const min = Math.min(...all) * 0.94;

  const iw = Math.max(1, w - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => PAD.t + ih - ((v - min) / (max - min || 1)) * ih;
  const yol = (vals: number[]) => egri(vals.map((v, i) => [x(i), y(v)]));

  const f = series.find((s) => s.key === focus) ?? series[0];
  const fYol = yol(f.values);
  const alan = `${fYol} L${x(n - 1)},${PAD.t + ih} L${x(0)},${PAD.t + ih} Z`;
  const ticks = [0, 1, 2, 3].map((k) => min + ((max - min) * k) / 3);

  const pick = (e: GestureResponderEvent) => {
    const lx = e.nativeEvent.pageX - solX.current;
    const i = Math.round(((lx - PAD.l) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const at = hover ?? n - 1;
  const deger = f.values[at];
  const yatirdigin = reference?.values[at];
  const fark = yatirdigin !== undefined ? deger - yatirdigin : null;
  const gid = `fc-${f.key}`;

  return (
    <View style={{ gap: 8 }}>
      {/* ── Bilgi satırı: dokunulan ay ya da bugün ── */}
      <View style={st.bilgi}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={st.satir}>
            <View style={[st.nokta, { backgroundColor: f.color }]} />
            <Text style={st.ad} numberOfLines={1}>{f.name}</Text>
            <Text style={st.tarih}>· {hover === null ? tx('Bugün') : xLabel(at)}</Text>
          </View>
          <Text style={st.buyuk}>{fullTL(deger)}</Text>
        </View>
        {fark !== null && (
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View style={[st.farkHap, { backgroundColor: (fark >= 0 ? '#34D399' : '#F87171') + '22' }]}>
              <Text style={[st.farkYazi, { color: fark >= 0 ? '#34D399' : '#F87171' }]}>
                {fark >= 0 ? '+' : '−'}
                {fullTL(Math.abs(fark))}
              </Text>
            </View>
            <Text style={st.kucuk}>{tx('yatırdığın {a}', { a: fullTL(yatirdigin!) })}</Text>
          </View>
        )}
      </View>

      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          lockSwipe(true);
          kaydirmaKilidi(true);
          solX.current = e.nativeEvent.pageX - e.nativeEvent.locationX; // SVG dokunmaları almıyor: ilk dokunuş kutunun kendisinde
          pick(e);
        }}
        onResponderMove={pick}
        onResponderTerminationRequest={() => false}
        onResponderRelease={() => {
          lockSwipe(false);
          kaydirmaKilidi(false);
          setHover(null);
        }}
        onResponderTerminate={() => {
          lockSwipe(false);
          kaydirmaKilidi(false);
          setHover(null);
        }}
      >
        {w > 0 && n > 1 && (
          <Svg width={w} height={height} pointerEvents="none">
            <Defs>
              <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={f.color} stopOpacity={0.32} />
                <Stop offset="0.7" stopColor={f.color} stopOpacity={0.05} />
                <Stop offset="1" stopColor={f.color} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {/* yatay ızgara + sağda TL etiketleri */}
            {ticks.map((t) => (
              <Line key={t} x1={PAD.l} x2={PAD.l + iw} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" strokeWidth={1} strokeDasharray="2 6" />
            ))}
            {ticks.slice(1).map((t) => (
              <SvgText key={`l${t}`} x={PAD.l + iw + 6} y={y(t) + 3} fontSize={10} fontFamily={FONT} fill="rgba(255,255,255,0.35)">
                {compactTL(t)}
              </SvgText>
            ))}

            {/* alt eksen: başlangıç, orta, bugün */}
            {[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => (
              <SvgText
                key={`x${i}`}
                x={x(i)}
                y={height - 6}
                fontSize={10}
                fontFamily={FONT}
                fill="rgba(255,255,255,0.4)"
                textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}
              >
                {k === 2 ? tx('Bugün') : xLabel(i)}
              </SvgText>
            ))}

            {/* diğer seçenekler: soluk */}
            {series
              .filter((s) => s.key !== f.key)
              .map((s) => (
                <Path key={s.key} d={yol(s.values)} stroke={s.color} strokeOpacity={0.25} strokeWidth={1.4} fill="none" strokeDasharray={s.dashed ? '4 4' : undefined} />
              ))}

            {/* seçili: alan + ışık + kalın çizgi */}
            <Path d={alan} fill={`url(#${gid})`} />
            <Path d={fYol} stroke={f.color} strokeOpacity={0.2} strokeWidth={10} fill="none" strokeLinecap="round" />
            <Path d={fYol} stroke={f.color} strokeWidth={2.8} fill="none" strokeLinecap="round" strokeDasharray={f.dashed ? '6 5' : undefined} />

            {/* yatırdığın para */}
            {reference && <Path d={yol(reference.values)} stroke={REF} strokeWidth={1.4} strokeDasharray="3 5" strokeLinecap="round" fill="none" />}

            {/* bitiş değeri etiketi (sağda, çizginin hizasında) */}
            {hover === null && (
              <>
                <Rect x={PAD.l + iw + 4} y={y(f.values[n - 1]) - 10} width={PAD.r - 6} height={20} rx={10} fill={f.color} />
                <SvgText x={PAD.l + iw + 4 + (PAD.r - 6) / 2} y={y(f.values[n - 1]) + 4} fontSize={10} fontWeight="800" fontFamily={FONT} fill="#000" textAnchor="middle">
                  {compactTL(f.values[n - 1])}
                </SvgText>
              </>
            )}

            {/* dokunulan ay */}
            {hover !== null && <Line x1={x(at)} x2={x(at)} y1={PAD.t} y2={PAD.t + ih} stroke="rgba(255,255,255,0.3)" strokeWidth={1} />}
            {reference && <Circle cx={x(at)} cy={y(reference.values[at])} r={3.5} fill="#000" stroke={REF} strokeWidth={2} />}
            <Circle cx={x(at)} cy={y(deger)} r={12} fill={f.color} opacity={0.22} />
            <Circle cx={x(at)} cy={y(deger)} r={5} fill="#FFFFFF" stroke={f.color} strokeWidth={3} />
          </Svg>
        )}
      </View>

      {/* ── Açıklama ── */}
      <View style={st.lejant}>
        <View style={st.satir}>
          <View style={[st.cizgi, { backgroundColor: f.color }]} />
          <Text style={st.kucuk}>{f.name}</Text>
        </View>
        {reference && (
          <View style={st.satir}>
            <View style={st.kesik}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={st.kesikParca} />
              ))}
            </View>
            <Text style={st.kucuk}>{tx('Yatırdığın para')}</Text>
          </View>
        )}
        <View style={st.satir}>
          <View style={[st.cizgi, { backgroundColor: 'rgba(255,255,255,0.25)' }]} />
          <Text style={st.kucuk}>{tx('Diğerleri')}</Text>
        </View>
      </View>
      <Text style={st.ipucu}>{hover === null ? tx('Ay ay görmek için parmağını kaydır.') : ' '}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  bilgi: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  satir: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  ad: { fontSize: 13, fontWeight: '700', color: colors.text.primary, flexShrink: 1 },
  tarih: { fontSize: 12, color: colors.text.secondary },
  buyuk: { fontSize: 24, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  farkHap: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  farkYazi: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kucuk: { fontSize: 11, color: colors.text.secondary },
  lejant: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  cizgi: { width: 14, height: 3, borderRadius: 2 },
  kesik: { flexDirection: 'row', gap: 2, width: 14 },
  kesikParca: { width: 3, height: 2, borderRadius: 1, backgroundColor: REF },
  ipucu: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
});
