// "Nasıl gidiyor?" grafiği: portföy (alanı dolgulu ana çizgi) + BIST 100 + enflasyon (ince çizgiler), hepsi 100'den başlar.
// Parmakla gezinince o günün tarihi ve her serinin değişimi üstte yazar. Hız için: çizgiler bir kez çizilir (memo),
// parmak hareketinde yalnız ince imleç katmanı değişir; en çok ~150 nokta.
import { t, YEREL } from '@/i18n';
import { memo, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { useKaydirmaKilidi } from '@/components/renkli-ekran';
import { useSwipeLock } from '@/hooks/use-swipe-lock';
import { colors } from '@/theme';

export type Seri = { ad: string; degerler: number[]; renk: string; kesikli?: boolean };
type Props = { gunler: string[]; seriler: Seri[]; yukseklik?: number };

const EN_COK = 150;
const yuzde = (v: number) => {
  const d = v - 100;
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}%${Math.abs(d).toLocaleString(YEREL, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
};
const gunYaz = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'short', year: 'numeric' });

function seyrelt<T>(a: T[]): T[] {
  if (a.length <= EN_COK) return a;
  const adim = (a.length - 1) / (EN_COK - 1);
  return Array.from({ length: EN_COK }, (_, i) => a[Math.round(i * adim)]);
}

type Olcek = { x: (i: number) => number; y: (v: number) => number };

const Cizgiler = memo(function Cizgiler({ seriler, w, H, o, n }: { seriler: Seri[]; w: number; H: number; o: Olcek; n: number }) {
  const yol = (d: number[]) => d.map((v, i) => `${i ? 'L' : 'M'}${o.x(i).toFixed(1)},${o.y(v).toFixed(1)}`).join('');
  const ana = seriler[0];
  const anaYol = yol(ana.degerler);
  return (
    <Svg width={w} height={H}>
      <Defs>
        <LinearGradient id="pfAlan" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ana.renk} stopOpacity={0.28} />
          <Stop offset="1" stopColor={ana.renk} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <Line key={f} x1={0} x2={w} y1={f * H} y2={f * H} stroke="rgba(255,255,255,0.05)" />
      ))}
      <Line x1={0} x2={w} y1={o.y(100)} y2={o.y(100)} stroke="rgba(255,255,255,0.2)" strokeDasharray="2 5" />
      {seriler.slice(1).map((s) => (
        <Path key={s.ad} d={yol(s.degerler)} stroke={s.renk} strokeWidth={1.6} fill="none" strokeDasharray={s.kesikli ? '4 4' : undefined} strokeOpacity={0.85} />
      ))}
      <Path d={`${anaYol}L${o.x(n - 1).toFixed(1)},${H}L0,${H}Z`} fill="url(#pfAlan)" />
      <Path d={anaYol} stroke={ana.renk} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {seriler.map((s) => (
        <Circle key={s.ad} cx={o.x(n - 1)} cy={o.y(s.degerler[n - 1])} r={s === ana ? 4 : 3} fill={s.renk} />
      ))}
    </Svg>
  );
});

export function PerformansGrafik({ gunler, seriler: ham, yukseklik = 190 }: Props) {
  const [w, setW] = useState(0);
  const [sec, setSec] = useState<number | null>(null);
  const son = useRef<number | null>(null);
  const solX = useRef(0);
  const sekme = useSwipeLock();
  const sayfa = useKaydirmaKilidi();
  const kilit = (k: boolean) => {
    sekme(k);
    sayfa(k);
  };
  const H = yukseklik;

  const { g, seriler } = useMemo(() => {
    const idx = seyrelt(gunler.map((_, i) => i));
    return { g: idx.map((i) => gunler[i]), seriler: ham.map((s) => ({ ...s, degerler: idx.map((i) => s.degerler[i]) })) };
  }, [gunler, ham]);
  const n = g.length;
  const o = useMemo<Olcek>(() => {
    let mn = 100;
    let mx = 100;
    for (const s of seriler) for (const v of s.degerler) {
      mn = Math.min(mn, v);
      mx = Math.max(mx, v);
    }
    const pay = (mx - mn) * 0.12 || 1;
    const lo = mn - pay;
    const hi = mx + pay;
    return { x: (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * w), y: (v: number) => (1 - (v - lo) / (hi - lo)) * H };
  }, [seriler, w, H, n]);

  if (n < 2) return null;
  const dokun = (e: GestureResponderEvent) => {
    if (!w) return;
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.nativeEvent.pageX - solX.current) / w) * (n - 1))));
    if (i !== son.current) {
      son.current = i;
      setSec(i);
    }
  };
  const birak = () => {
    kilit(false);
    son.current = null;
    setSec(null);
  };
  const at = sec ?? n - 1;

  return (
    <View style={{ gap: 10 }}>
      {/* Üst satır: tarih + her serinin değişimi (dokununca o gün) */}
      <View style={st.ust}>
        <Text style={st.tarih}>{sec === null ? t('{a} – bugün', { a: gunYaz(g[0]) }) : gunYaz(g[at])}</Text>
        <View style={st.degerler}>
          {seriler.map((s) => (
            <View key={s.ad} style={st.deger}>
              <View style={[st.nokta, { backgroundColor: s.renk }]} />
              <Text style={st.degerAd}>{s.ad}</Text>
              <Text style={[st.degerYazi, { color: s.degerler[at] >= 100 ? colors.positive.text : colors.negative.text }]}>{yuzde(s.degerler[at])}</Text>
            </View>
          ))}
        </View>
      </View>
      <View
        style={{ height: H }}
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          kilit(true);
          solX.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
          dokun(e);
        }}
        onResponderMove={dokun}
        onResponderTerminationRequest={() => false}
        onResponderRelease={birak}
        onResponderTerminate={birak}
      >
        {w > 0 && (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Cizgiler seriler={seriler} w={w} H={H} o={o} n={n} />
            {sec !== null && (
              <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
                <Line x1={o.x(sec)} x2={o.x(sec)} y1={0} y2={H} stroke="rgba(255,255,255,0.35)" />
                {seriler.map((s, i) => (
                  <Circle key={s.ad} cx={o.x(sec)} cy={o.y(s.degerler[sec])} r={i === 0 ? 5 : 3.5} fill={s.renk} stroke="#000" strokeWidth={1.5} />
                ))}
              </Svg>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  ust: { gap: 6 },
  tarih: { fontSize: 12, color: colors.text.secondary },
  degerler: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  deger: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  degerAd: { fontSize: 12, color: colors.text.secondary },
  degerYazi: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
