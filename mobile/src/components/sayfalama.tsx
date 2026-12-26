// Liste altındaki sayfa numaraları: ‹ 1 … 4 5 6 … 12 › (en fazla 7 numara). Tek sayfa varsa hiçbir şey çizmez.
import { t } from '@/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Ikon } from '@/components/ikon';
import { colors } from '@/theme';

export function numaralar(simdiki: number, toplam: number): (number | '…')[] {
  if (toplam <= 7) return Array.from({ length: toplam }, (_, i) => i + 1);
  const orta = [simdiki - 1, simdiki, simdiki + 1].filter((n) => n > 1 && n < toplam);
  const l: (number | '…')[] = [1];
  if (orta[0] > 2) l.push('…');
  l.push(...orta);
  if (orta[orta.length - 1] < toplam - 1) l.push('…');
  l.push(toplam);
  return l;
}

// renk / yaziRenk: seçili sayfanın rengi (ekranın kendi vurgu rengi); verilmezse eski görünüm
export function Sayfalama({ sayfa, toplam, onGit, renk, yaziRenk }: { sayfa: number; toplam: number; onGit: (n: number) => void; renk?: string; yaziRenk?: string }) {
  if (toplam <= 1) return null;
  const git = (n: number) => onGit(Math.min(toplam, Math.max(1, n)));
  return (
    <View style={{ gap: 6 }}>
      <View style={s.pager}>
        <Pressable style={[s.btn, sayfa === 1 && s.off]} onPress={() => git(sayfa - 1)} disabled={sayfa === 1} accessibilityLabel={t('Önceki sayfa')}>
          <Ikon name="chevron-back" size={18} color={colors.text.primary} />
        </Pressable>
        {numaralar(sayfa, toplam).map((n, i) =>
          n === '…' ? (
            <Text key={'e' + i} style={s.dots}>
              …
            </Text>
          ) : (
            <Pressable
              key={n}
              style={[s.btn, n === sayfa && s.on, n === sayfa && renk ? { backgroundColor: renk, borderColor: renk } : null]}
              onPress={() => git(n)}
              accessibilityLabel={t('Sayfa {a}', { a: n })}
              accessibilityState={{ selected: n === sayfa }}
            >
              <Text style={[s.text, n === sayfa && { color: yaziRenk ?? colors.text.inverse }]}>{n}</Text>
            </Pressable>
          ),
        )}
        <Pressable style={[s.btn, sayfa === toplam && s.off]} onPress={() => git(sayfa + 1)} disabled={sayfa === toplam} accessibilityLabel={t('Sonraki sayfa')}>
          <Ikon name="chevron-forward" size={18} color={colors.text.primary} />
        </Pressable>
      </View>
      <Text style={s.alt}>
        Sayfa {sayfa} / {toplam}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  pager: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  btn: { minWidth: 38, height: 38, borderRadius: 19, paddingHorizontal: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  text: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  dots: { width: 18, textAlign: 'center', color: colors.text.secondary },
  off: { opacity: 0.35 },
  alt: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
});
