import { t } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { kategoriFotoAdresi, useKategoriFotolari } from '@/api/kategori-foto';
import type { Fiyat } from '@/api/piyasa';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { kategoriBul, ortalama } from '@/data/kategoriler';
import { altAd, degisim, fiyatYaz, kisaAd, usePiyasa, yuzdeYaz, type Donem } from '@/hooks/use-piyasa';
import { colors, radius, spacing } from '@/theme';

// Kategori sayfası — sistem tasarımı: siyah zemin, üstten KATEGORİNİN KENDİ RENGİNDE ışık, ince kenarlı koyu kartlar,
// kart dışında küçük renkli bölüm başlıkları, haplar. İçerik aynı: görsel, açıklama, 3 ortalama, sıralanabilir varlık listesi.
const YESIL = '#34D399';
const KIRMIZI = '#F87171';
const renk = (v: number | null | undefined) => (v == null || v === 0 ? colors.text.secondary : v > 0 ? YESIL : KIRMIZI);
const SIRALAR: { kod: string; ad: string }[] = [
  { kod: 'artan', ad: t('En çok yükselen') },
  { kod: 'azalan', ad: t('En çok düşen') },
  { kod: 'ad', ad: t('Ada göre') },
];
const DONEMLER: { kod: Donem; ad: string }[] = [
  { kod: '1g', ad: '1G' },
  { kod: '1h', ad: '1H' },
  { kod: '1y', ad: '1Y' },
];

export default function KategoriScreen() {
  const { kod } = useLocalSearchParams<{ kod: string }>();
  const k = kategoriBul(kod ?? '');
  const { liste } = usePiyasa();
  const fotolar = useKategoriFotolari();
  const [donem, setDonem] = useState<Donem>('1g');
  const [sira, setSira] = useState('artan');

  const R = useMemo(() => renkler(k?.renk ?? '#38BDF8', k?.renk ?? '#0284C7', '#000000', k?.renk ?? '#7DD3FC'), [k?.renk]);
  const S = useMemo(() => stiller(R), [R]);

  const uyeler = useMemo(() => (k ? liste.filter((f) => f.fiyat != null && k.uye(f)) : []), [liste, k]);
  const sirali = useMemo(() => {
    const d = (f: Fiyat) => degisim(f, donem) ?? -1e9;
    return [...uyeler].sort((a, b) => (sira === 'ad' ? kisaAd(a).localeCompare(kisaAd(b), 'tr') : sira === 'artan' ? d(b) - d(a) : d(a) - d(b)));
  }, [uyeler, sira, donem]);

  if (!k) {
    return (
      <RenkliEkran r={R} baslik={t('Kategori bulunamadı')}>
        <Text style={S.caption}>{t('Bu kategori artık yok.')}</Text>
      </RenkliEkran>
    );
  }
  const olcu = [
    { ad: t('Bugün'), v: ortalama(uyeler, (f) => f.degisim_1g) },
    { ad: t('1 hafta'), v: ortalama(uyeler, (f) => f.degisim_1h) },
    { ad: t('1 yıl'), v: ortalama(uyeler, (f) => f.degisim_1y) },
  ];
  const yukselen = uyeler.filter((f) => (degisim(f, donem) ?? 0) > 0).length;
  const foto = fotolar.has(k.kod);

  return (
    <RenkliEkran r={R} baslik={k.ad} alt={t('{a} varlık', { a: uyeler.length })}>
      {/* ── Görsel + açıklama ── */}
      <View style={[S.kart, st.kapakKart]}>
        <View style={[st.kapak, { backgroundColor: R.HAFIF(0.12) }]}>
          {foto ? (
            <>
              <Image source={{ uri: kategoriFotoAdresi(k.kod, fotolar.get(k.kod)) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <View style={[StyleSheet.absoluteFill, st.karartma]} />
            </>
          ) : (
            <Ikon name={k.ikon} size={72} color={k.renk} weight="duotone" />
          )}
          <View style={[st.kapakHap, { borderColor: R.HAFIF(0.5) }]}>
            <Ikon name={k.ikon} size={13} color={k.renk} />
            <Text style={[st.kapakHapYazi, { color: k.renk }]}>{k.ad}</Text>
          </View>
        </View>
        <Text style={[S.body, { color: colors.text.secondary, paddingHorizontal: spacing.md, paddingBottom: spacing.md }]}>{k.aciklama}</Text>
      </View>

      {/* ── Ortalama değişim ── */}
      <Text style={S.bolum}>{t('Ortalama değişim')}</Text>
      <View style={st.ucKutu}>
        {olcu.map((o) => (
          <View key={o.ad} style={[S.ic, st.olcu, o.v != null && o.v !== 0 && { borderColor: renk(o.v) + '40' }]}>
            <Text style={S.caption}>{o.ad}</Text>
            <View style={st.row}>
              {o.v != null && o.v !== 0 && <Ikon name={o.v > 0 ? 'trending-up' : 'trending-down'} size={14} color={renk(o.v)} />}
              <Text style={[st.olcuDeger, { color: renk(o.v) }]}>{yuzdeYaz(o.v)}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* ── Varlıklar ── */}
      <View style={S.rowBetween}>
        <Text style={S.bolum}>{t('Varlıklar')}</Text>
        <View style={[S.segment, { marginTop: spacing.sm }]}>
          {DONEMLER.map((d) => (
            <Pressable key={d.kod} onPress={() => setDonem(d.kod)} style={[st.donem, donem === d.kod && S.segmentOn]}>
              <Text style={[S.segmentText, donem === d.kod && S.segmentTextOn]}>{d.ad}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
        {SIRALAR.map((s) => (
          <Pressable key={s.kod} style={[S.chip, sira === s.kod && { backgroundColor: R.HAFIF(0.16), borderColor: k.renk }]} onPress={() => setSira(s.kod)}>
            <Text style={[S.chipText, sira === s.kod && { color: k.renk }]}>{s.ad}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={[S.kart, { paddingVertical: spacing.xs, gap: 0 }]}>
        {uyeler.length > 0 && (
          <View style={st.oranSatir}>
            <View style={st.oranIz}>
              <View style={[st.oranDolu, { flex: yukselen || 0.0001, backgroundColor: YESIL }]} />
              <View style={[st.oranDolu, { flex: uyeler.length - yukselen || 0.0001, backgroundColor: KIRMIZI }]} />
            </View>
            <Text style={S.caption}>{t('{a} yükseldi · {b} düştü', { a: yukselen, b: uyeler.length - yukselen })}</Text>
          </View>
        )}
        {sirali.map((f, i) => {
          const d = degisim(f, donem);
          return (
            <Pressable
              key={f.sembol}
              style={({ pressed }) => [st.satir, (i > 0 || uyeler.length > 0) && S.ayrac, pressed && { opacity: 0.6 }]}
              onPress={() => router.push({ pathname: '/varlik/[name]', params: { name: f.sembol } })}
            >
              <AssetLogo name={f.sembol} size={38} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.ad} numberOfLines={1}>
                  {kisaAd(f)}
                </Text>
                <Text style={S.caption} numberOfLines={1}>
                  {altAd(f)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={st.fiyat}>{fiyatYaz(f)}</Text>
                <View style={[st.yuzdeHap, { backgroundColor: renk(d) + '1F' }]}>
                  <Text style={[st.yuzde, { color: renk(d) }]}>{yuzdeYaz(d)}</Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </RenkliEkran>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kapakKart: { padding: 0, overflow: 'hidden', gap: spacing.sm },
  kapak: { height: 160, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  karartma: { backgroundColor: 'rgba(0,0,0,0.35)' },
  kapakHap: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  kapakHapYazi: { fontSize: 12, fontWeight: '800' },
  ucKutu: { flexDirection: 'row', gap: spacing.sm },
  olcu: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 2 },
  olcuDeger: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  donem: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full },
  oranSatir: { gap: 6, paddingVertical: spacing.sm + 2 },
  oranIz: { flexDirection: 'row', height: 5, borderRadius: 3, overflow: 'hidden', gap: 2 },
  oranDolu: { height: 5, borderRadius: 3 },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  ad: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
  fiyat: { fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  yuzdeHap: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  yuzde: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
