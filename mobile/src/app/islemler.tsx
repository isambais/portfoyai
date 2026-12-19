import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Emir, emirApi, formatMiktar, type IslemKaydi } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { type NakitHareketi, portfoyApi } from '@/api/portfoy';
import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockReportCard } from '@/data/mock';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL } from '@/utils/format';

// Her durumun rengi [yazı, zemin] (FR-131)
const STATUS_COLORS: Record<string, [string, string]> = {
  Bekliyor: [colors.accent.default, colors.accent.light],
  Manuel: [colors.positive.text, colors.positive.background],
  Uygulandı: [colors.positive.text, colors.positive.background],
  Düzenlendi: [colors.warning.text, colors.warning.background],
  Reddedildi: [colors.negative.text, colors.negative.background],
  İptal: [colors.text.secondary, 'rgba(30,41,59,0.08)'],
  'Para ekleme': [colors.text.primary, colors.background.card],
};
const FILTERS = ['Tümü', 'Bekliyor', 'Manuel', 'Reddedildi', 'İptal', 'Para ekleme'];
const TUR_ETIKET: Record<IslemKaydi['tur'], string> = { manuel: 'Manuel', öneri: 'Uygulandı', düzenlendi: 'Düzenlendi' };
const NAKIT_ETIKET: Record<NakitHareketi['tur'], string> = { baslangic: 'Başlangıç sermayesi', ekleme: 'Para eklendi', otomatik_ekleme: 'Otomatik para ekleme' };

type Satir = { id: string; zaman: string; gun: string; durum: string; baslik: string; alt: string; emir?: Emir };
const gunYaz = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

// Emirler, gerçekleşen işlemler ve nakit hareketleri tek listede, yeniden eskiye (FR-036, FR-129)
function satirlar(emirler: Emir[], islemler: IslemKaydi[], nakit: NakitHareketi[]): Satir[] {
  const a: Satir[] = [];
  for (const e of emirler) {
    if (e.durum === 'gerçekleşti') continue; // işlem kaydı olarak aşağıda görünür
    const ne = `${e.yon === 'al' ? 'Al' : 'Sat'} ${e.varlik} · ${e.yon === 'al' ? formatTL(e.tutar ?? 0) : formatMiktar(e.miktar ?? 0)}`;
    a.push({
      id: e.id,
      zaman: e.verildi,
      gun: gunYaz(e.verildi),
      durum: e.durum === 'bekliyor' ? 'Bekliyor' : e.durum === 'iptal' ? 'İptal' : 'Reddedildi',
      baslik: ne,
      alt: e.durum === 'bekliyor' ? 'Ertesi işlem günü kapanışında gerçekleşecek' : e.red_nedeni ? `Neden: ${e.red_nedeni}` : 'Emir iptal edildi',
      emir: e.durum === 'bekliyor' ? e : undefined,
    });
  }
  for (const u of islemler) {
    const i = u.islemler[0];
    a.push({
      id: u.id,
      zaman: u.gun + 'T18:00:00',
      gun: gunYaz(u.gun),
      durum: TUR_ETIKET[u.tur],
      baslik: i ? `${i.yon === 'al' ? 'Alındı' : 'Satıldı'} ${formatMiktar(i.miktar)} ${i.varlik} · ${formatTL(i.fiyat)}` : 'İşlem',
      alt: `Masraf ${formatTL(u.maliyet)} · işlem öncesi portföy ${formatTL(u.deger_oncesi)}`,
    });
  }
  for (const n of nakit) {
    a.push({ id: `n-${n.zaman}`, zaman: n.zaman, gun: gunYaz(n.zaman), durum: 'Para ekleme', baslik: `${NAKIT_ETIKET[n.tur]} · ${formatTL(n.tutar)}`, alt: '' });
  }
  return a.sort((x, y) => (x.zaman < y.zaman ? 1 : -1));
}

// FR-036 işlem geçmişi + FR-137 karar karnesi (UC-25, UC-58)
export default function TransactionsScreen() {
  const { secili } = usePortfoyler();
  const [filter, setFilter] = useState('Tümü');
  const [liste, setListe] = useState<Satir[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const k = mockReportCard;

  const yukle = useCallback(() => {
    if (!secili) return;
    setHata(null);
    Promise.all([emirApi.listele(secili.id), emirApi.islemler(secili.id), portfoyApi.hareketler(secili.id)]).then(
      ([e, i, n]) => setListe(satirlar(e, i, n)),
      (err) => setHata(hataMetni(err)),
    );
  }, [secili?.id]);
  useFocusEffect(yukle);

  function iptal(e: Emir) {
    if (!secili) return;
    Alert.alert('Emir iptal edilsin mi?', `${e.varlik} ${e.yon === 'al' ? 'alış' : 'satış'} emri`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'İptal et',
        style: 'destructive',
        onPress: () => emirApi.iptal(secili.id, e.id).then(yukle, (err) => Alert.alert('İptal edilemedi', hataMetni(err))),
      },
    ]);
  }

  const gorunen = (liste ?? []).filter((t) => filter === 'Tümü' || t.durum === filter);

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="İşlem geçmişi" />

          {/* ── Karar karnesi (FR-137) — öneriler gelene kadar örnek veri ── */}
          <View style={styles.glass}>
            <Text style={styles.overline}>BU AYIN KARNESİ · ÖRNEK</Text>
            <Text style={styles.headline}>
              Modeli dinlemek bu ay sana {formatTL(k.modelVsYouTL)} kazandırdı.
            </Text>
            <View style={styles.statRow}>
              {[
                { n: k.applied, label: 'uyguladın', avg: k.appliedAvg, color: colors.positive.text },
                { n: k.edited, label: 'düzenledin', avg: k.editedAvg, color: colors.warning.text },
                { n: k.rejected, label: 'reddettin', avg: k.rejectedAvg, color: colors.negative.text, note: 'uygulasaydın' },
              ].map((x) => (
                <View key={x.label} style={styles.stat}>
                  <Text style={[styles.statNum, { color: x.color }]}>{x.n}</Text>
                  <Text style={styles.caption}>{x.label}</Text>
                  <Text style={styles.statAvg}>
                    {x.note ? `${x.note} ` : 'ort. '}+{formatPct(x.avg)}
                  </Text>
                </View>
              ))}
            </View>
            <Text style={styles.caption}>AI önerileri gelince gerçek kararlarından hesaplanacak.</Text>
          </View>

          {/* ── Süzgeç ───────────────────────────── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]}>
                <Text style={[styles.chipText, filter === f && { color: colors.text.inverse }]}>{f}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* ── Liste (FR-036, FR-129) ───────────── */}
          <View style={styles.glass}>
            {liste === null && !hata && <ActivityIndicator color={colors.accent.default} />}
            {hata && <Text style={[styles.caption, { color: colors.negative.text }]}>{hata}</Text>}
            {liste !== null && gorunen.length === 0 && <Text style={styles.caption}>Bu türde kayıt yok.</Text>}
            {gorunen.map((t, i) => {
              const [fg, bg] = STATUS_COLORS[t.durum] ?? [colors.text.primary, colors.background.card];
              return (
                <View key={t.id} style={[styles.item, i < gorunen.length - 1 && styles.itemBorder]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.caption}>{t.gun}</Text>
                    <View style={[styles.tag, { backgroundColor: bg }]}>
                      <Text style={[styles.tagText, { color: fg }]}>{t.durum}</Text>
                    </View>
                  </View>
                  <Text style={styles.bodyMedium}>{t.baslik}</Text>
                  {(t.alt || t.emir) && (
                    <View style={styles.rowBetween}>
                      <Text style={[styles.caption, { flex: 1 }]}>{t.alt}</Text>
                      {t.emir && (
                        <Pressable onPress={() => iptal(t.emir!)} hitSlop={8} style={styles.row}>
                          <Ionicons name="close-circle-outline" size={16} color={colors.negative.text} />
                          <Text style={[styles.caption, { color: colors.negative.text, fontWeight: '700' }]}>İptal</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  extraRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  reasonTag: { borderWidth: 1, borderColor: colors.negative.background, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  reasonText: { fontSize: 12, color: colors.negative.text, fontWeight: '600' },
  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  overline: { ...typography.caption, letterSpacing: 0.8, color: colors.text.secondary },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '500', color: colors.text.primary },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  statNum: { fontSize: 28, lineHeight: 32, fontWeight: '300' },
  statAvg: { ...typography.caption, fontSize: 11, color: colors.text.secondary },

  chips: { gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  item: { paddingVertical: spacing.sm, gap: 4 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: colors.background.card },
  tag: { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { ...typography.caption, fontWeight: '700' },

  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
