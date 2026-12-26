import { t } from '@/i18n';
import { useState } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { useSwipeLock } from '@/hooks/use-swipe-lock';
import { colors, radius, spacing, typography } from '@/theme';

export type Series = { name: string; values: number[]; color: string; dashed?: boolean };

// Çizgi grafik (FR-040, FR-042). Tek eksen; parmağını grafikte gezdirince o günün değerleri görünür.
type Props = {
  series: Series[];
  height?: number;
  baseline?: number | null; // kesikli yatay referans çizgisi (varsayılan 100; null = yok)
  format?: (v: number) => string; // lejanttaki değerin yazımı
  unit?: string; // dokununca "3 gün önce" / "3 ay önce"
  hint?: string; // dokunulmuyorken altta yazan ipucu
};

const defaultFormat = (v: number) => v.toFixed(1).replace('.', ',');

export function LineChart({
  series,
  height = 170,
  baseline = 100,
  format = defaultFormat,
  unit = t('gün'),
  hint = t('Hepsi 100\'den başlar. Değerleri görmek için grafiğe dokun.'),
}: Props) {
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null); // parmağın olduğu gün (sıra no)

  const n = series[0].values.length;
  const all = series.flatMap((s) => s.values);
  const ref = baseline ?? all[0];
  const min = Math.min(...all, ref);
  const max = Math.max(...all, ref);
  const pad = (max - min) * 0.1 || 1;
  const lo = min - pad;
  const hi = max + pad;

  // değer → piksel
  const x = (i: number) => (n === 1 ? 0 : (i / (n - 1)) * width);
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height;
  const path = (vals: number[]) => vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  // parmağın x konumu → en yakın gün
  const lockSwipe = useSwipeLock(); // grafikte gezinirken sekmeler kaymasın
  const onTouch = (e: GestureResponderEvent) => {
    if (!width) return;
    const i = Math.round((e.nativeEvent.locationX / width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const at = hover ?? n - 1; // dokunulmuyorsa son gün

  return (
    <View style={{ gap: spacing.sm }}>
      <View
        style={{ height }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          lockSwipe(true);
          onTouch(e);
        }}
        onResponderMove={onTouch}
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
        {width > 0 && (
          <Svg width={width} height={height}>
            {/* 100 çizgisi: başlangıç noktası */}
            {baseline !== null && <Line x1={0} x2={width} y1={y(baseline)} y2={y(baseline)} stroke={colors.text.secondary} strokeOpacity={0.25} strokeDasharray="3 4" />}
            {series.map((s) => (
              <Path
                key={s.name}
                d={path(s.values)}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? '5 5' : undefined}
              />
            ))}
            {hover !== null && (
              <Line x1={x(hover)} x2={x(hover)} y1={0} y2={height} stroke={colors.text.primary} strokeOpacity={0.3} />
            )}
          </Svg>
        )}
      </View>

      {/* Lejant: her çizginin adı ve seçili gündeki değeri (renk tek başına bilgi taşımasın) */}
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.name} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: s.color }, s.dashed && styles.swatchDashed]} />
            <Text style={styles.legendName}>{s.name}</Text>
            <Text style={styles.legendValue}>{format(s.values[at])}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.hint}>
        {hover === null ? hint : hover === n - 1 ? t('Bugün') : t('{a} {b} önce', { a: n - 1 - hover, b: unit })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 3, borderRadius: radius.full },
  swatchDashed: { opacity: 0.6 },
  legendName: { ...typography.caption, color: colors.text.secondary },
  legendValue: { ...typography.caption, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  hint: { ...typography.caption, color: colors.text.secondary },
});
