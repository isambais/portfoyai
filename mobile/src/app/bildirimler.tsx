import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Bildirim, type BildirimAyarlari, bildirimApi } from '@/api/bildirim';
import { hataMetni } from '@/api/istemci';
import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { colors, radius, spacing, typography } from '@/theme';

// Bildirim merkezi (UC-37 · FR-101): dokununca ilgili ekran açılır ve okundu sayılır. Tercihler: FR-097, FR-113.
const IKON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  öneri: 'sparkles-outline',
  işlem: 'swap-horizontal-outline',
  kriz: 'warning-outline',
  alarm: 'alarm-outline',
  özet: 'newspaper-outline',
};

function ne_zaman(z: string) {
  const d = new Date(z);
  const fark = (Date.now() - d.getTime()) / 60000;
  if (fark < 60) return `${Math.max(1, Math.round(fark))} dk önce`;
  if (fark < 60 * 24) return `${Math.round(fark / 60)} sa önce`;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}

export default function BildirimlerScreen() {
  const [liste, setListe] = useState<Bildirim[] | null>(null);
  const [ayar, setAyar] = useState<BildirimAyarlari | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(() => {
    Promise.all([bildirimApi.listele(), bildirimApi.ayarlar()]).then(
      ([l, a]) => {
        setListe(l.bildirimler);
        setAyar(a);
      },
      (e) => setHata(hataMetni(e)),
    );
  }, []);
  useFocusEffect(yukle);

  async function ac(b: Bildirim) {
    if (!b.okundu) {
      setListe((x) => x?.map((y) => (y.id === b.id ? { ...y, okundu: true } : y)) ?? null);
      bildirimApi.okundu(b.id).catch(() => {});
    }
    if (b.link) router.push(b.link as Href);
  }

  async function hepsi() {
    setListe((x) => x?.map((y) => ({ ...y, okundu: true })) ?? null);
    await bildirimApi.hepsiOkundu().catch(() => {});
  }

  async function oneriAyari(v: boolean) {
    if (!ayar) return;
    const yeni = { ...ayar, oneri: v };
    setAyar(yeni);
    try {
      setAyar(await bildirimApi.ayarKaydet(yeni));
    } catch (e) {
      setHata(hataMetni(e));
    }
  }

  const okunmamis = liste?.filter((b) => !b.okundu).length ?? 0;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel="Geri">
              <Ionicons name="arrow-back" size={20} color={colors.text.primary} />
            </Pressable>
            {okunmamis > 0 && (
              <Pressable onPress={hepsi}>
                <Text style={styles.link}>Hepsini okundu say</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.h1}>Bildirimler</Text>

          {hata && <Notice variant="danger" message={hata} />}
          {liste === null && !hata && <ActivityIndicator color={colors.text.primary} />}
          {liste?.length === 0 && (
            <View style={styles.glass}>
              <Text style={styles.body}>Henüz bildirim yok. Yeni öneri, gerçekleşen emir ve otomatik para eklemeleri burada görünür.</Text>
            </View>
          )}
          {liste?.map((b) => (
            <Pressable key={b.id} style={[styles.glass, styles.row, !b.okundu && styles.yeni]} onPress={() => ac(b)}>
              <View style={styles.ikon}>
                <Ionicons name={IKON[b.tur] ?? 'notifications-outline'} size={18} color={colors.text.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.bodyMedium, !b.okundu && { fontWeight: '700' }]}>{b.baslik}</Text>
                <Text style={styles.caption}>{b.metin}</Text>
                <Text style={styles.caption}>{ne_zaman(b.zaman)}</Text>
              </View>
              {!b.okundu && <View style={styles.nokta} />}
            </Pressable>
          ))}

          {ayar && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Tercihler</Text>
              <View style={styles.row}>
                <Text style={[styles.body, { flex: 1 }]}>Yeni öneri ve uygulanan öneri bildirimleri</Text>
                <Switch value={ayar.oneri} onValueChange={oneriAyari} />
              </View>
              <Text style={styles.caption}>
                Emir ve otomatik para bildirimleri her zaman gelir. Sessiz saatler ({ayar.sessiz_bas.slice(0, 5)}–{ayar.sessiz_bit.slice(0, 5)})
                içinde telefon bildirimi ertelenir; bu listede hemen görünür.
              </Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const GLASS = 'rgba(255,255,255,0.75)';
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  circleBtn: { width: 40, height: 40, borderRadius: radius.full, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  link: { ...typography.bodyMedium, color: colors.accent.default },
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary, marginVertical: spacing.sm },
  glass: { backgroundColor: GLASS, borderWidth: 1, borderColor: 'rgba(30,41,59,0.06)', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  yeni: { borderColor: colors.accent.default },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ikon: { width: 36, height: 36, borderRadius: radius.full, backgroundColor: colors.background.card, alignItems: 'center', justifyContent: 'center' },
  nokta: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent.default },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
