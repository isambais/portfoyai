import { t, YEREL } from '@/i18n';
import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { type NakitHareketi, portfoyApi } from '@/api/portfoy';
import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, spacing, typography } from '@/theme';
import { formatTLK } from '@/utils/format';

// Cüzdan → Hareketler → "Tümü": bütün nakit hareketleri, sayfa sayfa (her sayfada 10)
// Sayfa uzamasın diye altta 1 2 3 … numaraları var.

type IconName = IkonAdi;
const SAYFA = 10;
const HAREKET: Record<NakitHareketi['tur'], { ad: string; icon: IconName }> = {
  baslangic: { ad: t('Başlangıç parası'), icon: 'flag-outline' },
  ekleme: { ad: t('Para ekleme'), icon: 'add' },
  otomatik_ekleme: { ad: t('Otomatik ekleme'), icon: 'swap-horizontal' },
  aktarim_gelen: { ad: t('Portföyden gelen'), icon: 'arrow-down' },
  aktarim_giden: { ad: t('Portföye aktarılan'), icon: 'arrow-up' },
};
const tarih = (iso: string) => new Date(iso).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });

// Gösterilecek sayfa numaraları: 1 … 4 5 6 … 12 (en fazla 7 düğme)
function numaralar(simdiki: number, toplam: number): (number | '…')[] {
  if (toplam <= 7) return Array.from({ length: toplam }, (_, i) => i + 1);
  const orta = [simdiki - 1, simdiki, simdiki + 1].filter((n) => n > 1 && n < toplam);
  const l: (number | '…')[] = [1];
  if (orta[0] > 2) l.push('…');
  l.push(...orta);
  if (orta[orta.length - 1] < toplam - 1) l.push('…');
  l.push(toplam);
  return l;
}

export default function HareketlerScreen() {
  const { secili } = usePortfoyler();
  const [liste, setListe] = useState<NakitHareketi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sayfa, setSayfa] = useState(1);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!secili) return setListe([]);
    portfoyApi.hareketler(secili.id).then(setListe, (e) => {
      setListe([]);
      setHata(hataMetni(e));
    });
  }, [secili?.id]);

  const toplamSayfa = Math.max(1, Math.ceil((liste?.length ?? 0) / SAYFA));
  const gorunen = (liste ?? []).slice((sayfa - 1) * SAYFA, sayfa * SAYFA);
  const toplam = (liste ?? []).reduce((s, h) => s + h.tutar, 0);
  const git = (n: number) => {
    setSayfa(Math.min(toplamSayfa, Math.max(1, n)));
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          <ScreenHeader title={t('Hareketler')} />
          {liste && liste.length > 0 && (
            <Text style={styles.small}>
              {liste.length} hareket · toplam {formatTLK(toplam)} eklendi
            </Text>
          )}

          <View style={styles.card}>
            {liste === null ? (
              <ActivityIndicator style={{ margin: spacing.lg }} color={colors.accent.default} />
            ) : gorunen.length === 0 ? (
              <Text style={[styles.small, { padding: spacing.md }]}>{hata ?? t('Henüz hareket yok.')}</Text>
            ) : (
              gorunen.map((h, i) => (
                <View key={h.zaman + i} style={[styles.row, i < gorunen.length - 1 && styles.divider]}>
                  <View style={[styles.icon, KUTUSUZ]}>
                    <Ikon name={HAREKET[h.tur]?.icon ?? 'add'} size={18} color={colors.text.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{HAREKET[h.tur]?.ad ?? h.tur}</Text>
                    <Text style={styles.small}>
                      {tarih(h.zaman)}
                      {h.kart ? t(' · {a} kartı', { a: h.kart }) : ''}
                    </Text>
                  </View>
                  <Text style={[styles.title, { fontWeight: '600', color: colors.positive.text }]}>+{formatTLK(h.tutar)}</Text>
                </View>
              ))
            )}
          </View>

          {/* ── SAYFA NUMARALARI ── */}
          {toplamSayfa > 1 && (
            <View style={styles.pager}>
              <Pressable style={[styles.pageBtn, sayfa === 1 && styles.off]} onPress={() => git(sayfa - 1)} disabled={sayfa === 1} accessibilityLabel={t('Önceki sayfa')}>
                <Ikon name="chevron-back" size={18} color={colors.text.primary} />
              </Pressable>
              {numaralar(sayfa, toplamSayfa).map((n, i) =>
                n === '…' ? (
                  <Text key={'e' + i} style={styles.dots}>…</Text>
                ) : (
                  <Pressable
                    key={n}
                    style={[styles.pageBtn, n === sayfa && styles.pageOn]}
                    onPress={() => git(n)}
                    accessibilityLabel={t('Sayfa {a}', { a: n })}
                    accessibilityState={{ selected: n === sayfa }}
                  >
                    <Text style={[styles.pageText, n === sayfa && { color: colors.text.inverse }]}>{n}</Text>
                  </Pressable>
                ),
              )}
              <Pressable style={[styles.pageBtn, sayfa === toplamSayfa && styles.off]} onPress={() => git(sayfa + 1)} disabled={sayfa === toplamSayfa} accessibilityLabel={t('Sonraki sayfa')}>
                <Ikon name="chevron-forward" size={18} color={colors.text.primary} />
              </Pressable>
            </View>
          )}
          {toplamSayfa > 1 && (
            <Text style={[styles.small, { textAlign: 'center' }]}>
              Sayfa {sayfa} / {toplamSayfa}
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  small: { ...typography.caption, color: colors.text.secondary },
  card: { backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.edge, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.md, paddingVertical: 13 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.positive.background, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, color: colors.text.primary },
  pager: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  pageBtn: { minWidth: 38, height: 38, borderRadius: 19, paddingHorizontal: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  pageOn: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  pageText: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  dots: { width: 18, textAlign: 'center', color: colors.text.secondary },
  off: { opacity: 0.35 },
});
