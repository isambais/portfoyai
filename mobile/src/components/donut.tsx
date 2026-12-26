// Halka (donut) grafik — sistem tasarımı: dilimler boşluksuz, birbirine bağlı tek halka; her dilimin arkasında kendi renginde
// ışık (parıltı). Seçili dilim kalınlaşır ve daha çok parlar, diğerleri söner. Ortada seçili dilimin (yoksa toplamın) tutarı ve oranı. Yanda yüzde çubuklu lejant.
// Hangi dilimin seçili olduğunu EBEVEYN tutar (selected / onSelect).
import { t } from '@/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { colors, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

type Slice = { label: string; pct: number; color: string; deger?: number };

export function Donut({
  data,
  selected,
  onSelect,
  size = 170,
  thickness = 18,
  toplam,
}: {
  data: Slice[];
  selected: string | null;
  onSelect: (label: string | null) => void;
  size?: number;
  thickness?: number;
  toplam?: number;
}) {
  const kalin = thickness + 6; // seçili dilim
  const r = (size - thickness * 3.2) / 2; // ışığa yer kalsın
  const c = 2 * Math.PI * r;

  let start = 0;
  const arcs = data.map((d) => {
    const len = (d.pct / 100) * c;
    // dilimler birbirine bağlı: aralarında boşluk yok (ince bir taşma, kenarda çizgi kalmasın diye)
    const arc = { ...d, len: Math.min(c, len + 0.6), offset: start };
    start += len;
    return arc;
  });

  const secili = data.find((d) => d.label === selected) ?? null;
  const toggle = (label: string) => onSelect(selected === label ? null : label);
  // Dokunulan nokta: merkeze uzaklığı halkanın üstündeyse açısından hangi dilim olduğunu bul (saat 12'den saat yönüne)
  const halkayaBas = (x: number, y: number) => {
    const dx = x - size / 2;
    const dy = y - size / 2;
    const uzak = Math.sqrt(dx * dx + dy * dy);
    if (uzak < r - thickness * 1.3 || uzak > r + thickness * 1.3) return; // halkanın dışı / ortası
    const aci = (Math.atan2(dy, dx) * 180) / Math.PI + 90; // 0 = tepe
    const yuzde = (((aci % 360) + 360) % 360) / 3.6;
    let top = 0;
    for (const d of data) {
      top += d.pct;
      if (yuzde <= top) return toggle(d.label);
    }
    if (data.length) toggle(data[data.length - 1].label);
  };

  return (
    <View style={st.row}>
      <Pressable
        style={{ width: size, height: size }}
        onPress={(e) => halkayaBas(e.nativeEvent.locationX, e.nativeEvent.locationY)}
        accessibilityLabel={t('Dağılım halkası; bir dilime dokun')}
      >
        <Svg width={size} height={size} pointerEvents="none">
          {/* boş iz */}
          <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={thickness} />
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            {/* ışık: her dilimin altında, geniş ve yarı saydam (üç kat, dışa doğru söner) */}
            {[3.2, 2.2, 1.5].map((kat, k) =>
              arcs.map((a) => {
                const on = selected === a.label;
                const sonuk = selected && !on;
                return (
                  <Circle
                    key={`isik${k}${a.label}`}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={a.color}
                    strokeWidth={thickness * kat}
                    strokeDasharray={`${a.len} ${c - a.len}`}
                    strokeDashoffset={-a.offset}
                    opacity={sonuk ? 0 : (on ? 0.12 : 0.06) * (k + 1) * 0.6}
                  />
                );
              }),
            )}
            {/* asıl halka: boşluksuz dilimler */}
            {arcs.map((a) => {
              const on = selected === a.label;
              const sonuk = selected && !on;
              return (
                <Circle
                  key={a.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={on ? kalin : thickness}
                  strokeDasharray={`${a.len} ${c - a.len}`}
                  strokeDashoffset={-a.offset}
                  opacity={sonuk ? 0.3 : 1}
                />
              );
            })}
          </G>
          {/* parlaklık: halkanın iç ve dış kenarında ince açık çizgi (cam gibi) */}
          <Circle cx={size / 2} cy={size / 2} r={r + thickness / 2} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={1} />
          <Circle cx={size / 2} cy={size / 2} r={r - thickness / 2} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={1} />
        </Svg>
        <View style={st.center} pointerEvents="none">
          {secili ? (
            <>
              <Text style={st.merkezEtiket} numberOfLines={1}>{secili.label}</Text>
              <Text style={[st.merkezDeger, { color: secili.color }]}>%{secili.pct}</Text>
              {secili.deger !== undefined && <Text style={st.merkezAlt}>{formatTL(secili.deger)}</Text>}
            </>
          ) : (
            <>
              <Text style={st.merkezEtiket}>{t('Toplam')}</Text>
              <Text style={st.merkezDeger} numberOfLines={1} adjustsFontSizeToFit>
                {toplam !== undefined ? formatTL(toplam).replace(/,\d+$/, '') : `${data.length}`}
              </Text>
              <Text style={st.merkezAlt}>{t('{a} tür', { a: data.length })}</Text>
            </>
          )}
        </View>
      </Pressable>

      <View style={st.legend}>
        {data.map((d) => {
          const sonuk = selected && selected !== d.label;
          return (
            <Pressable key={d.label} onPress={() => toggle(d.label)} style={[st.legendRow, sonuk && { opacity: 0.4 }]} hitSlop={4}>
              <View style={st.legendUst}>
                <View style={[st.dot, { backgroundColor: d.color }]} />
                <Text style={st.legendLabel} numberOfLines={1}>{d.label}</Text>
                <Text style={st.legendValue}>%{d.pct}</Text>
              </View>
              <View style={st.iz}>
                <View style={[st.dolu, { width: `${Math.max(2, d.pct)}%`, backgroundColor: d.color }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  merkezEtiket: { fontSize: 11, fontWeight: '700', color: colors.text.secondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  merkezDeger: { fontSize: 22, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  merkezAlt: { fontSize: 11, color: colors.text.secondary },
  legend: { flex: 1, gap: spacing.sm + 2 },
  legendRow: { gap: 5 },
  legendUst: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { flex: 1, fontSize: 13, color: colors.text.primary },
  legendValue: { fontSize: 13, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  iz: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  dolu: { height: 4, borderRadius: 2 },
});
