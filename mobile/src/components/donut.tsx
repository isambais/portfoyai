import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors, spacing, typography } from '@/theme';

type Slice = { label: string; pct: number; color: string };

// Halka (donut) grafik + lejant. Hangi dilimin seçili olduğunu EBEVEYN tutar (selected / onSelect).
export function Donut({
  data,
  selected,
  onSelect,
  size = 132,
  thickness = 20,
}: {
  data: Slice[];
  selected: string | null;
  onSelect: (label: string | null) => void;
  size?: number;
  thickness?: number;
}) {
  const r = (size - thickness) / 2; // halkanın yarıçapı (çizginin ortasından)
  const c = 2 * Math.PI * r; // çevre uzunluğu
  const GAP = 2; // dilimler arası boşluk (px)

  // Her dilimin çevredeki başlangıç noktası: kendinden öncekilerin toplamı
  let start = 0;
  const arcs = data.map((d) => {
    const len = (d.pct / 100) * c;
    const arc = { ...d, len: Math.max(len - GAP, 0), offset: start };
    start += len;
    return arc;
  });

  const shown = data.find((d) => d.label === selected) ?? data[0];
  const toggle = (label: string) => onSelect(selected === label ? null : label);

  return (
    <View style={styles.row}>
      <View style={{ width: size, height: size }}>
        {/* -90°: çizim saat 12 yönünden başlasın */}
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
            {arcs.map((a) => (
              <Circle
                key={a.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={a.color}
                strokeWidth={thickness}
                strokeDasharray={`${a.len} ${c - a.len}`}
                strokeDashoffset={-a.offset}
                opacity={selected && selected !== a.label ? 0.3 : 1}
                onPress={() => toggle(a.label)}
              />
            ))}
        </Svg>
        {/* Ortadaki yazı */}
        <View style={styles.center} pointerEvents="none">
          <Text style={styles.centerValue}>%{shown.pct}</Text>
          <Text style={styles.centerLabel} numberOfLines={1}>
            {shown.label}
          </Text>
        </View>
      </View>

      {/* Lejant: renk tek başına bilgi taşımasın diye ad + yüzde yazılı */}
      <View style={styles.legend}>
        {data.map((d) => (
          <Pressable
            key={d.label}
            onPress={() => toggle(d.label)}
            style={[styles.legendRow, selected && selected !== d.label && { opacity: 0.4 }]}
            hitSlop={4}
          >
            <View style={[styles.dot, { backgroundColor: d.color }]} />
            <Text style={styles.legendLabel} numberOfLines={1}>
              {d.label}
            </Text>
            <Text style={styles.legendValue}>%{d.pct}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  centerValue: { ...typography.h2, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  centerLabel: { ...typography.caption, color: colors.text.secondary, maxWidth: 80, textAlign: 'center' },
  legend: { flex: 1, gap: spacing.sm },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { ...typography.body, color: colors.text.primary, flex: 1 },
  legendValue: { ...typography.bodyMedium, color: colors.text.primary, fontVariant: ['tabular-nums'] },
});
