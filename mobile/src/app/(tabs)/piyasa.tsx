import { t, YEREL } from '@/i18n';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { Fiyat, Gosterge } from '@/api/piyasa';
import { piyasaApi } from '@/api/piyasa';
import { kategoriFotoAdresi, kategoriFotolariYenile, useKategoriFotolari } from '@/api/kategori-foto';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { KATEGORILER, ortalama, type Kategori } from '@/data/kategoriler';
import { favoriler, useFavoriler } from '@/hooks/use-favoriler';
import { altAd, degisim, fiyatYaz, kisaAd, piyasaYenile, usePiyasa, yuzdeYaz, type Donem } from '@/hooks/use-piyasa';
import { useTabBosluk } from '@/components/tab-bar';
import { useSekmeBasi } from '@/hooks/use-sekme-basi';
import { useDikeyKaydirma } from '@/hooks/use-swipe-lock';
import { colors, karanlik, radius, spacing } from '@/theme';

// Piyasa sekmesi (FR-041, FR-048): gerçek fiyatlar /api/v1/piyasa/fiyatlar'dan gelir.
// Düzen: Dribbble "Crypto Market Intelligence" (Keitoto) — sekmeler, öne çıkanlar, en çok yükselenler, liste.
type Sekme = 'genel' | 'kategoriler' | 'favoriler';
const FILTRE: { kod: string; ad: string; uye: (f: Fiyat) => boolean }[] = [
  { kod: 'tumu', ad: t('Tümü'), uye: (f) => f.tur !== 'index' },
  { kod: 'hisse', ad: t('Hisse'), uye: (f) => f.tur === 'stock' },
  { kod: 'emtia', ad: t('Altın ve emtia'), uye: (f) => ['gold', 'silver', 'commodity'].includes(f.tur) },
  { kod: 'doviz', ad: t('Döviz'), uye: (f) => f.tur === 'fx' },
  { kod: 'kripto', ad: t('Kripto'), uye: (f) => f.tur === 'crypto' },
  { kod: 'endeks', ad: t('Endeks'), uye: (f) => f.tur === 'index' },
];
const AYLAR = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const gunYaz = (g: string) => {
  const d = new Date(g);
  return `${d.getDate()} ${AYLAR[d.getMonth()]}`;
};
const renk = (v: number | null | undefined) => (v == null || v === 0 ? colors.text.secondary : v > 0 ? colors.positive.text : colors.negative.text);
const yukari = (s: string) => s.toLocaleLowerCase(YEREL);
// Ana sekmelerin ortak dili (Simülatör ile aynı): tam siyah zemin, üstten indigo ışık, ince kenarlı koyu kartlar
const VURGU = karanlik ? '#818CF8' : '#4F46E5';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(129,140,248,0.12)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(129,140,248,${a})` : `rgba(79,70,229,${a})`);
const hexA = (h: string, a: number) => {
  const n = parseInt(h.replace('#', '').slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export default function PiyasaScreen() {
  const altBosluk = useTabBosluk(); // alt sekme çubuğunun altında içerik kalmasın
  const dikey = useDikeyKaydirma(); // dikey kaydırırken yana sekme geçişi kilitli
  const sekmeBasi = useSekmeBasi(); // alttaki çubuktan basınca sayfa en baştan açılır
  const { liste, yukleniyor, hata } = usePiyasa();
  const fav = useFavoriler();
  const fotolar = useKategoriFotolari();
  const [sekme, setSekme] = useState<Sekme>('genel');
  const [aramaAcik, setAramaAcik] = useState(false);
  const [arama, setArama] = useState('');
  const [yukselen, setYukselen] = useState(true);
  const [donem, setDonem] = useState<Donem>('1g');
  const [filtre, setFiltre] = useState('tumu');
  const [makro, setMakro] = useState<Gosterge[] | null>(null);
  const [en, setEn] = useState(0);

  useFocusEffect(
    useCallback(() => {
      piyasaYenile();
      kategoriFotolariYenile();
      piyasaApi.ozet().then((o) => setMakro(o.makro), () => setMakro(null));
    }, []),
  );

  const fiyatli = useMemo(() => liste.filter((f) => f.fiyat != null), [liste]);
  const sonGun = useMemo(() => fiyatli.map((f) => f.gun).filter(Boolean).sort().pop() ?? null, [fiyatli]);
  const kategoriler = useMemo(
    () =>
      KATEGORILER.map((k) => {
        const uyeler = fiyatli.filter(k.uye);
        return { k, uyeler, ort: ortalama(uyeler, (f) => degisim(f, donem)) };
      }).filter((x) => x.uyeler.length > 0),
    [fiyatli, donem],
  );
  const siralama = useMemo(
    () =>
      fiyatli
        .filter((f) => f.tur !== 'index' && degisim(f, donem) != null)
        .sort((a, b) => (yukselen ? 1 : -1) * ((degisim(b, donem) ?? 0) - (degisim(a, donem) ?? 0)))
        .slice(0, 5),
    [fiyatli, donem, yukselen],
  );
  const filtreli = useMemo(() => {
    const f = FILTRE.find((x) => x.kod === filtre)!;
    return liste.filter(f.uye);
  }, [liste, filtre]);
  const bulunan = useMemo(() => {
    const q = yukari(arama.trim());
    if (!q) return [];
    return liste.filter((f) => yukari(f.sembol).includes(q) || yukari(f.ad).includes(q) || yukari(kisaAd(f)).includes(q));
  }, [liste, arama]);
  const favListe = useMemo(() => fav.map((s) => liste.find((f) => f.sembol === s)).filter((f): f is Fiyat => !!f), [fav, liste]);

  const favDegistir = (f: Fiyat) => {
    const var_ = fav.includes(f.sembol);
    Uyari.alert(kisaAd(f), var_ ? t('Favorilerinden çıkarılsın mı?') : 'Favorilerine eklensin mi?', [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: var_ ? t('Çıkar') : t('Ekle'), style: var_ ? 'destructive' : 'default', onPress: () => favoriler.degistir(f.sembol) },
    ]);
  };
  const ac = (f: Fiyat) => router.push({ pathname: '/varlik/[name]', params: { name: f.sembol } });

  const Satir = ({ f, son }: { f: Fiyat; son?: boolean }) => {
    const d = degisim(f, donem);
    return (
      <Pressable style={[styles.satir, son && { borderBottomWidth: 0 }]} onPress={() => ac(f)} onLongPress={() => favDegistir(f)}>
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
  };

  const KategoriKarti = ({ k, uyeler, ort }: { k: Kategori; uyeler: Fiyat[]; ort: number | null }) => {
    const ilk = [...uyeler].sort((a, b) => (degisim(b, donem) ?? -1e9) - (degisim(a, donem) ?? -1e9)).slice(0, 2);
    return (
      <Pressable
        style={[styles.oneKart, { borderColor: hexA(k.renk, karanlik ? 0.22 : 0.3) }]}
        onPress={() => router.push({ pathname: '/piyasa/kategori/[kod]', params: { kod: k.kod } })}
      >
        <Svg width={220} height={220} style={{ position: 'absolute', top: -90, right: -90 }} pointerEvents="none">
          <Defs>
            <RadialGradient id={`pk${k.kod}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={k.renk} stopOpacity={karanlik ? 0.3 : 0.15} />
              <Stop offset="1" stopColor={k.renk} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={220} height={220} fill={`url(#pk${k.kod})`} />
        </Svg>
        <View style={[styles.oneUst, { backgroundColor: hexA(k.renk, 0.12) }]}>
          {fotolar.has(k.kod) ? (
            <Image source={{ uri: kategoriFotoAdresi(k.kod, fotolar.get(k.kod)) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <Ikon name={k.ikon} size={38} color={k.renk} weight="duotone" />
          )}
          <View style={[styles.ortHap, { backgroundColor: ort != null && ort < 0 ? colors.negative.background : colors.positive.background }]}>
            <Text style={[styles.ortText, { color: renk(ort) }]}>{yuzdeYaz(ort)}</Text>
          </View>
        </View>
        <View style={{ padding: spacing.sm, gap: 4 }}>
          <Text style={styles.oneAd} numberOfLines={1}>
            {k.ad}
          </Text>
          {ilk.map((f) => (
            <View key={f.sembol} style={styles.rowBetween}>
              <Text style={styles.oneUye} numberOfLines={1}>
                {kisaAd(f)}
              </Text>
              <Text style={[styles.oneUye, { color: renk(degisim(f, donem)) }]}>{yuzdeYaz(degisim(f, donem))}</Text>
            </View>
          ))}
        </View>
      </Pressable>
    );
  };

  const KategoriSatiri = ({ k, uyeler, ort, son }: { k: Kategori; uyeler: Fiyat[]; ort: number | null; son: boolean }) => {
    const ilk = [...uyeler].sort((a, b) => (degisim(b, donem) ?? -1e9) - (degisim(a, donem) ?? -1e9)).slice(0, 2);
    return (
      <Pressable
        style={[styles.satir, son && { borderBottomWidth: 0 }]}
        onPress={() => router.push({ pathname: '/piyasa/kategori/[kod]', params: { kod: k.kod } })}
      >
        <View style={[styles.katIkon, { backgroundColor: k.renk + '26' }]}>
          {fotolar.has(k.kod) ? (
            <Image source={{ uri: kategoriFotoAdresi(k.kod, fotolar.get(k.kod)) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <Ikon name={k.ikon} size={24} color={k.renk} weight="duotone" />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.ad}>{k.ad}</Text>
          {ilk.map((f) => (
            <View key={f.sembol} style={[styles.row, { gap: spacing.xs }]}>
              <Text style={[styles.alt, { width: 82 }]} numberOfLines={1}>
                {kisaAd(f)}
              </Text>
              <Text style={[styles.alt, { color: renk(degisim(f, donem)) }]}>{yuzdeYaz(degisim(f, donem))}</Text>
            </View>
          ))}
        </View>
        <View style={[styles.ortHap, { position: 'relative', top: 0, right: 0, backgroundColor: ort != null && ort < 0 ? colors.negative.background : colors.positive.background }]}>
          <Text style={[styles.ortText, { color: renk(ort) }]}>{yuzdeYaz(ort)}</Text>
        </View>
      </Pressable>
    );
  };

  const DonemSecici = () => (
    <View style={styles.row}>
      {(['1g', '1h'] as Donem[]).map((d) => (
        <Pressable key={d} onPress={() => setDonem(d)} hitSlop={6} style={{ paddingHorizontal: 4 }}>
          <Text style={[styles.donem, donem === d && styles.donemOn]}>{d === '1g' ? t('1 Gün') : t('1 Hafta')}</Text>
        </Pressable>
      ))}
    </View>
  );

  const goster = filtreli.slice(0, 8);
  const tumunuAc = () => router.push({ pathname: '/piyasa/tumu', params: { filtre } });

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={340} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="piyasaIsik" cx="25%" cy="0%" rx="75%" ry="95%">
              <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.32 : 0.14} />
              <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.08 : 0.03} />
              <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={340} fill="url(#piyasaIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={sekmeBasi} {...dikey} contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]} keyboardShouldPersistTaps="handled">
          {/* ── Üst ── */}
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.baslik}>{t('Piyasa')}</Text>
              {sonGun && <Text style={styles.alt}>{t('{a} kapanışı', { a: gunYaz(sonGun) })}</Text>}
            </View>
            <Pressable
              style={styles.yuvarlak}
              onPress={() => {
                setAramaAcik((a) => !a);
                setArama('');
              }}
              accessibilityLabel={t('Ara')}
            >
              <Ikon name={aramaAcik ? 'close' : 'search'} size={20} color={colors.text.primary} />
            </Pressable>
          </View>

          {aramaAcik && (
            <View style={styles.arama}>
              <Ikon name="search" size={18} color={colors.text.secondary} />
              <TextInput
                value={arama}
                onChangeText={setArama}
                placeholder={t('Hisse, altın, döviz ara')}
                placeholderTextColor={colors.text.secondary}
                style={styles.aramaGiris}
                autoFocus
                autoCorrect={false}
              />
            </View>
          )}

          {arama.trim() ? (
            <View style={styles.kart}>
              {bulunan.length === 0 ? (
                <Text style={[styles.alt, { padding: spacing.md, textAlign: 'center' }]}>{t('Sonuç yok')}</Text>
              ) : (
                bulunan.map((f, i) => <Satir key={f.sembol} f={f} son={i === bulunan.length - 1} />)
              )}
            </View>
          ) : (
            <>
              {/* ── Sekmeler ── */}
              <View style={styles.sekmeler}>
                {(
                  [
                    ['genel', t('Genel')],
                    ['kategoriler', t('Kategoriler')],
                    ['favoriler', t('Favoriler')],
                  ] as [Sekme, string][]
                ).map(([k, ad]) => (
                  <Pressable key={k} style={[styles.sekme, sekme === k && styles.sekmeOn]} onPress={() => setSekme(k)}>
                    <Text style={[styles.sekmeText, sekme === k && styles.sekmeTextOn]}>{ad}</Text>
                  </Pressable>
                ))}
              </View>

              {yukleniyor && liste.length === 0 && <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.xl }} />}
              {hata && liste.length === 0 && (
                <Pressable style={[styles.kart, { padding: spacing.md, alignItems: 'center', gap: 6 }]} onPress={() => piyasaYenile(true)}>
                  <Text style={styles.ad}>{t('Fiyatlar yüklenemedi')}</Text>
                  <Text style={styles.alt}>{t('Tekrar denemek için dokun')}</Text>
                </Pressable>
              )}

              {sekme === 'genel' && liste.length > 0 && (
                <>
                  <Text style={styles.bolum}>{t('Öne çıkanlar')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} style={{ marginHorizontal: -spacing.lg }}>
                    <View style={{ width: spacing.lg - spacing.sm }} />
                    {kategoriler.slice(0, 6).map((x) => (
                      <KategoriKarti key={x.k.kod} {...x} />
                    ))}
                    <View style={{ width: spacing.lg - spacing.sm }} />
                  </ScrollView>

                  <View style={[styles.rowBetween, { marginTop: spacing.sm }]}>
                    <Pressable style={styles.row} onPress={() => setYukselen((y) => !y)} hitSlop={6}>
                      <Text style={styles.bolumVurgu}>{yukselen ? t('En çok yükselenler') : t('En çok düşenler')}</Text>
                      <Ikon name="chevron-down" size={16} color={VURGU} />
                    </Pressable>
                    <DonemSecici />
                  </View>
                  <View style={styles.kart}>
                    {siralama.map((f, i) => (
                      <Satir key={f.sembol} f={f} son={i === siralama.length - 1} />
                    ))}
                  </View>

                  <View style={[styles.rowBetween, { marginTop: spacing.sm }]}>
                    <Text style={styles.bolum}>{t('Tüm piyasa')}</Text>
                    <Pressable onPress={tumunuAc} hitSlop={8}>
                      <Text style={styles.dahaText}>{t('Tümü')}</Text>
                    </Pressable>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
                    {FILTRE.map((x) => (
                      <Pressable
                        key={x.kod}
                        style={[styles.cip, filtre === x.kod && styles.cipOn]}
                        onPress={() => setFiltre(x.kod)}
                      >
                        <Text style={[styles.cipText, filtre === x.kod && styles.cipTextOn]}>{x.ad}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <View style={styles.kart}>
                    {goster.map((f, i) => (
                      <Satir key={f.sembol} f={f} son={i === goster.length - 1} />
                    ))}
                  </View>
                  {filtreli.length > goster.length && (
                    <Pressable style={styles.tumuBtn} onPress={tumunuAc}>
                      <Text style={styles.tumuText}>{t('Tümünü göster ({a})', { a: filtreli.length })}</Text>
                      <Ikon name="chevron-forward" size={16} color={VURGU} />
                    </Pressable>
                  )}
                </>
              )}

              {sekme === 'kategoriler' && liste.length > 0 && (
                <>
                  <View style={styles.rowBetween}>
                    <Text style={styles.bolum}>{t('Kategoriler')}</Text>
                    <DonemSecici />
                  </View>
                  <View style={styles.kart}>
                    {kategoriler.map((x, i) => (
                      <KategoriSatiri key={x.k.kod} {...x} son={i === kategoriler.length - 1} />
                    ))}
                  </View>
                </>
              )}

              {sekme === 'favoriler' && liste.length > 0 && (
                <>
                  <View style={styles.rowBetween}>
                    <Text style={styles.bolum}>{t('Favorilerin')}</Text>
                    <DonemSecici />
                  </View>
                  {favListe.length === 0 ? (
                    <View style={[styles.kart, { padding: spacing.lg, alignItems: 'center', gap: 6 }]}>
                      <Ikon name="star-outline" size={28} color={colors.text.secondary} />
                      <Text style={styles.ad}>{t('Henüz favorin yok')}</Text>
                      <Text style={[styles.alt, { textAlign: 'center' }]}>{t('Bir varlığın üstüne basılı tutarak ekleyebilirsin.')}</Text>
                    </View>
                  ) : (
                    <View style={styles.kart}>
                      {favListe.map((f, i) => (
                        <Satir key={f.sembol} f={f} son={i === favListe.length - 1} />
                      ))}
                    </View>
                  )}
                  <Text style={[styles.alt, { textAlign: 'center' }]}>{t('Eklemek ya da çıkarmak için basılı tut.')}</Text>
                </>
              )}

              {/* ── Ekonomi ── */}
              {makro && makro.length > 0 && (
                <>
                  <Text style={[styles.bolum, { marginTop: spacing.sm }]}>{t('Ekonomi')}</Text>
                  <View style={styles.makroSira}>
                    {makro.map((m) => (
                      <View key={m.ad} style={styles.makro}>
                        <Text style={styles.alt} numberOfLines={1}>
                          {m.ad}
                        </Text>
                        <Text style={styles.makroDeger}>
                          {m.deger == null
                            ? '—'
                            : m.birim === '₺'
                              ? `₺${m.deger.toLocaleString(YEREL, { maximumFractionDigits: 2 })}`
                              : `%${m.deger.toLocaleString(YEREL, { maximumFractionDigits: 1 })}`}
                        </Text>
                        <Text style={[styles.alt, { fontSize: 11 }]}>{m.not_}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}

              <Pressable style={styles.kaynak} onPress={() => router.push('/veri')}>
                <Text style={styles.dahaText}>Veriler nereden geliyor?</Text>
              </Pressable>
              <Text style={[styles.alt, { textAlign: 'center', fontSize: 11 }]}>{t('Fiyatlar günlük kapanıştır. Yatırım tavsiyesi değildir.')}</Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.sm + 2, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  baslik: { fontSize: 32, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.8 },
  yuvarlak: { width: 42, height: 42, borderRadius: 21, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  arama: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: KART, borderWidth: 1, borderColor: ince(0.25), borderRadius: radius.full, paddingHorizontal: spacing.md, height: 48 },
  aramaGiris: { flex: 1, fontSize: 15, color: colors.text.primary },

  sekmeler: { flexDirection: 'row', backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: radius.full, padding: 4 },
  sekme: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.full },
  sekmeOn: { backgroundColor: karanlik ? ince(0.18) : colors.text.primary, borderWidth: 1, borderColor: karanlik ? ince(0.35) : 'transparent' },
  sekmeTextOn: { color: karanlik ? '#E0E7FF' : colors.background.screen },
  sekmeText: { fontSize: 14, fontWeight: '600', color: colors.text.secondary },

  bolum: { fontSize: 17, fontWeight: '700', color: colors.text.primary, marginTop: spacing.xs },
  bolumVurgu: { fontSize: 17, fontWeight: '700', color: VURGU },
  donem: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  donemOn: { color: VURGU },

  oneKart: { width: 156, backgroundColor: KART, borderWidth: 1, borderRadius: 22, overflow: 'hidden' },
  oneUst: { height: 96, margin: 6, marginBottom: 0, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ortHap: { position: 'absolute', top: 8, right: 8, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  ortText: { fontSize: 11, fontWeight: '700' },
  oneAd: { fontSize: 14, fontWeight: '700', color: colors.text.primary },
  oneUye: { fontSize: 12, fontWeight: '600', color: colors.text.secondary },

  kart: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, paddingHorizontal: spacing.md },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2, borderBottomWidth: 1, borderBottomColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.line },
  ad: { fontSize: 15, fontWeight: '600', color: colors.text.primary, flexShrink: 1 },
  alt: { fontSize: 12, color: colors.text.secondary },
  fiyat: { fontSize: 15, fontWeight: '600', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  yuzde: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  katIkon: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },

  cip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: KART, borderWidth: 1, borderColor: KENAR },
  cipOn: { backgroundColor: VURGU, borderColor: VURGU },
  cipTextOn: { color: karanlik ? '#0B0D2A' : '#FFFFFF' },
  cipText: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  tumuBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: ince(0.08), borderWidth: 1, borderColor: ince(0.25), borderRadius: radius.full, paddingVertical: spacing.sm + 2 },
  tumuText: { fontSize: 14, fontWeight: '700', color: VURGU },
  dahaText: { fontSize: 13, fontWeight: '700', color: VURGU },

  makroSira: { flexDirection: 'row', gap: spacing.xs },
  makro: { flex: 1, backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 18, padding: spacing.sm + 2, gap: 2 },
  makroDeger: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  kaynak: { alignSelf: 'center', marginTop: spacing.sm },
});
