import { t, YEREL } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Fiyat } from '@/api/piyasa';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { favoriler, useFavoriler } from '@/hooks/use-favoriler';
import { altAd, degisim, fiyatYaz, kisaAd, usePiyasa, yuzdeYaz, type Donem } from '@/hooks/use-piyasa';
import { colors, radius, spacing, tint } from '@/theme';

// Tüm piyasa: arama + filtre + sıralama ile bütün varlıklar (Piyasa sekmesindeki "Tümünü göster")
const FILTRE: { kod: string; ad: string; uye: (f: Fiyat) => boolean }[] = [
  { kod: 'tumu', ad: t('Tümü'), uye: (f) => f.tur !== 'index' },
  { kod: 'hisse', ad: t('Hisse'), uye: (f) => f.tur === 'stock' },
  { kod: 'emtia', ad: t('Altın ve emtia'), uye: (f) => ['gold', 'silver', 'commodity'].includes(f.tur) },
  { kod: 'doviz', ad: t('Döviz'), uye: (f) => f.tur === 'fx' },
  { kod: 'kripto', ad: t('Kripto'), uye: (f) => f.tur === 'crypto' },
  { kod: 'endeks', ad: t('Endeks'), uye: (f) => f.tur === 'index' },
];
const SIRA = [
  { kod: 'ad', ad: 'A-Z' },
  { kod: 'artan', ad: t('Yükselen') },
  { kod: 'azalan', ad: t('Düşen') },
];
const renk = (v: number | null | undefined) => (v == null || v === 0 ? colors.text.secondary : v > 0 ? colors.positive.text : colors.negative.text);
const kucuk = (s: string) => s.toLocaleLowerCase(YEREL);

export default function TumPiyasaScreen() {
  const p = useLocalSearchParams<{ filtre?: string }>();
  const { liste } = usePiyasa();
  const fav = useFavoriler();
  const [arama, setArama] = useState('');
  const [filtre, setFiltre] = useState(p.filtre && FILTRE.some((f) => f.kod === p.filtre) ? p.filtre : 'tumu');
  const [sira, setSira] = useState('ad');
  const [donem, setDonem] = useState<Donem>('1g');

  const sonuc = useMemo(() => {
    const q = kucuk(arama.trim());
    const f = FILTRE.find((x) => x.kod === filtre)!;
    const d = (x: Fiyat) => degisim(x, donem) ?? -1e9;
    return liste
      .filter((x) => (q ? kucuk(x.sembol).includes(q) || kucuk(x.ad).includes(q) || kucuk(kisaAd(x)).includes(q) : f.uye(x)))
      .sort((a, b) => (sira === 'ad' ? kisaAd(a).localeCompare(kisaAd(b), 'tr') : sira === 'artan' ? d(b) - d(a) : d(a) - d(b)));
  }, [liste, arama, filtre, sira, donem]);

  const favDegistir = (f: Fiyat) => {
    const var_ = fav.includes(f.sembol);
    Uyari.alert(kisaAd(f), var_ ? t('Favorilerinden çıkarılsın mı?') : 'Favorilerine eklensin mi?', [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: var_ ? t('Çıkar') : t('Ekle'), style: var_ ? 'destructive' : 'default', onPress: () => favoriler.degistir(f.sembol) },
    ]);
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* ── Üst: geri + arama ── */}
        <View style={styles.ust}>
          <View style={styles.rowBetween}>
            <Pressable style={styles.yuvarlak} onPress={() => router.back()} accessibilityLabel={t('Geri')}>
              <Ikon name="arrow-back" size={20} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.baslik}>{t('Tüm piyasa')}</Text>
            <View style={{ width: 42 }} />
          </View>
          <View style={styles.arama}>
            <Ikon name="search" size={18} color={colors.text.secondary} />
            <TextInput
              value={arama}
              onChangeText={setArama}
              placeholder={t('Hisse, altın, döviz ara')}
              placeholderTextColor={colors.text.secondary}
              style={styles.aramaGiris}
              autoCorrect={false}
              returnKeyType="search"
            />
            {!!arama && (
              <Pressable onPress={() => setArama('')} hitSlop={8} accessibilityLabel={t('Aramayı temizle')}>
                <Ikon name="close-circle" size={18} color={colors.text.secondary} weight="fill" />
              </Pressable>
            )}
          </View>
          {!arama.trim() && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
              {FILTRE.map((x) => (
                <Pressable key={x.kod} style={[styles.cip, filtre === x.kod && styles.cipOn]} onPress={() => setFiltre(x.kod)}>
                  <Text style={[styles.cipText, filtre === x.kod && { color: colors.text.primary }]}>{x.ad}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={styles.rowBetween}>
            <View style={styles.row}>
              {SIRA.map((s) => (
                <Pressable key={s.kod} onPress={() => setSira(s.kod)} hitSlop={6} style={{ paddingRight: spacing.sm }}>
                  <Text style={[styles.secim, sira === s.kod && styles.secimOn]}>{s.ad}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.row}>
              {(['1g', '1h', '1y'] as Donem[]).map((d) => (
                <Pressable key={d} onPress={() => setDonem(d)} hitSlop={6} style={{ paddingLeft: spacing.sm }}>
                  <Text style={[styles.secim, donem === d && styles.secimOn]}>{d === '1g' ? t('1 Gün') : d === '1h' ? t('1 Hafta') : t('1 Yıl')}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <FlatList
          data={sonuc}
          keyExtractor={(f) => f.sembol}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 60 }}
          ListHeaderComponent={<Text style={[styles.alt, { marginBottom: spacing.xs }]}>{sonuc.length} {t('varlık')}</Text>}
          ListEmptyComponent={<Text style={[styles.alt, { textAlign: 'center', marginTop: spacing.xl }]}>{t('Sonuç yok')}</Text>}
          renderItem={({ item: f, index }) => {
            const d = degisim(f, donem);
            return (
              <Pressable
                style={[styles.satir, index === 0 && styles.ilk, index === sonuc.length - 1 && styles.son]}
                onPress={() => router.push({ pathname: '/varlik/[name]', params: { name: f.sembol } })}
                onLongPress={() => favDegistir(f)}
              >
                <AssetLogo name={f.sembol} size={38} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.row}>
                    <Text style={styles.ad} numberOfLines={1}>
                      {kisaAd(f)}
                    </Text>
                    {fav.includes(f.sembol) && <Ikon name="star" size={12} color="#F5B83D" weight="fill" />}
                  </View>
                  <Text style={styles.alt} numberOfLines={1}>
                    {altAd(f)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.fiyat}>{fiyatYaz(f)}</Text>
                  <View style={styles.row}>
                    {d != null && d !== 0 && <Ikon name={d > 0 ? 'trending-up' : 'trending-down'} size={12} color={renk(d)} />}
                    <Text style={[styles.yuzde, { color: renk(d) }]}>{yuzdeYaz(d)}</Text>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  ust: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  yuvarlak: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.background.card, alignItems: 'center', justifyContent: 'center' },
  baslik: { fontSize: 18, fontWeight: '700', color: colors.text.primary },
  arama: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.background.card, borderRadius: radius.md, paddingHorizontal: spacing.sm + 2, height: 46 },
  aramaGiris: { flex: 1, fontSize: 15, color: colors.text.primary },
  cip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.background.card },
  cipOn: { backgroundColor: tint(0.14) },
  cipText: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  secim: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  secimOn: { color: colors.accent.default },
  satir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    backgroundColor: colors.background.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  ilk: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  son: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  ad: { fontSize: 15, fontWeight: '600', color: colors.text.primary, flexShrink: 1 },
  alt: { fontSize: 12, color: colors.text.secondary },
  fiyat: { fontSize: 15, fontWeight: '600', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  yuzde: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
