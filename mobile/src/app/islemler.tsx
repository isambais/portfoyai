import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { type Emir, emirApi, formatMiktar, type IslemKaydi } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { type Karne, oneriApi } from '@/api/oneri';
import { type NakitHareketi, portfoyApi } from '@/api/portfoy';
import { Sayfalama } from '@/components/sayfalama';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL } from '@/utils/format';

// İşlem geçmişi rengi: turuncu (siyah zemin, üstten ışık, ince kenarlı koyu kartlar)
const VURGU = karanlik ? '#FB923C' : '#EA580C';
const VURGU_ACIK = karanlik ? '#FED7AA' : '#C2410C';
const VURGU_YAZI = karanlik ? '#2A1205' : '#FFFFFF';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(251,146,60,0.12)' : 'transparent';
const ZEMIN = karanlik ? '#000000' : colors.background.screen;
const HAFIF = (o: number) => `rgba(251,146,60,${o})`;
const AYRAC = karanlik ? 'rgba(255,255,255,0.05)' : colors.edge;

// Her durumun rengi ve simgesi (FR-131)
type Gorunum = { renk: string; ikon: 'time-outline' | 'swap-horizontal' | 'sparkles' | 'options-outline' | 'close-circle-outline' | 'add' };
const DURUM: Record<string, Gorunum> = {
  [tx('Bekliyor')]: { renk: VURGU, ikon: 'time-outline' },
  [tx('Manuel')]: { renk: colors.positive.text, ikon: 'swap-horizontal' },
  [tx('Uygulandı')]: { renk: colors.positive.text, ikon: 'sparkles' },
  [tx('Düzenlendi')]: { renk: colors.warning.text, ikon: 'options-outline' },
  [tx('Reddedildi')]: { renk: colors.negative.text, ikon: 'close-circle-outline' },
  [tx('İptal')]: { renk: colors.text.secondary, ikon: 'close-circle-outline' },
  [tx('Para ekleme')]: { renk: '#60A5FA', ikon: 'add' },
};
const FILTERS = [tx('Tümü'), tx('Bekliyor'), tx('Manuel'), tx('Reddedildi'), tx('İptal'), tx('Para ekleme')];
const TUR_ETIKET: Record<IslemKaydi['tur'], string> = { manuel: tx('Manuel'), öneri: tx('Uygulandı'), düzenlendi: tx('Düzenlendi') };
const NAKIT_ETIKET: Record<NakitHareketi['tur'], string> = { baslangic: tx('Başlangıç sermayesi'), ekleme: tx('Para eklendi'), otomatik_ekleme: tx('Otomatik para ekleme'), aktarim_gelen: tx('Başka portföyden geldi'), aktarim_giden: tx('Başka portföye aktarıldı') };

const SAYFA = 10;
type Satir = { id: string; zaman: string; gun: string; durum: string; baslik: string; alt: string; emir?: Emir };
const gunYaz = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });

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
      durum: e.durum === 'bekliyor' ? tx('Bekliyor') : e.durum === 'iptal' ? tx('İptal') : tx('Reddedildi'),
      baslik: ne,
      alt: e.durum === 'bekliyor' ? tx('Sonraki iş günü kapanışında gerçekleşir') : e.red_nedeni ? tx('Neden: {a}', { a: e.red_nedeni }) : tx('Emir iptal edildi'),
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
      baslik: i ? `${i.varlik} ${i.yon === 'al' ? 'alındı' : 'satıldı'} · ${formatMiktar(i.miktar)} × ${formatTL(i.fiyat)}` : tx('İşlem'),
      alt: `Masraf ${formatTL(u.maliyet)}${u.islemler.length > 1 ? ` · ${u.islemler.length} işlem` : ''}`,
    });
  }
  for (const n of nakit) {
    a.push({ id: `n-${n.zaman}`, zaman: n.zaman, gun: gunYaz(n.zaman), durum: tx('Para ekleme'), baslik: NAKIT_ETIKET[n.tur], alt: formatTL(n.tutar) });
  }
  return a.sort((x, y) => (x.zaman < y.zaman ? 1 : -1));
}

const ayAdi = (ay: string) => new Date(ay + '-15').toLocaleDateString(YEREL, { month: 'long' }).toLocaleUpperCase(YEREL);
const isaretli = (v: number) => `${v >= 0 ? '+' : '−'}${formatPct(Math.abs(v * 100))}`;

function KarneKarti({ k }: { k: Karne }) {
  const kararYok = k.uygulanan.adet + k.duzenlenen.adet + k.reddedilen.adet === 0;
  let baslik = tx('Bu ay henüz bir öneriye karar vermedin.');
  if (k.dinleyince_tl != null) {
    baslik = tx('Öneriyi dinlemek bu ay sana {a} {b}.', { a: formatTL(Math.abs(k.dinleyince_tl)), b: k.dinleyince_tl >= 0 ? 'kazandırdı' : 'kaybettirdi' });
  } else if (k.reddedince_tl != null) {
    baslik = tx('Reddettiğin öneriler uygulansaydı {a} {b} olurdu.', { a: formatTL(Math.abs(k.reddedince_tl)), b: k.reddedince_tl >= 0 ? 'daha fazla' : 'daha az' });
  }
  const kutular = [
    { s: k.uygulanan, ad: tx('Uyguladın'), renk: colors.positive.text, on: 'ort.' },
    { s: k.duzenlenen, ad: tx('Düzenledin'), renk: colors.warning.text, on: 'ort.' },
    { s: k.reddedilen, ad: tx('Reddettin'), renk: colors.negative.text, on: tx('uygulasaydın') },
  ];
  return (
    <View style={styles.kart}>
      <View style={styles.ayPill}>
        <Ikon name="sparkles" size={12} color={VURGU} weight="fill" />
        <Text style={styles.ayPillText}>{tx('{a} KARNESİ', { a: ayAdi(k.ay) })}</Text>
      </View>
      <Text style={styles.headline}>{baslik}</Text>
      {!kararYok && (
        <View style={styles.statRow}>
          {kutular.map((x) => (
            <View key={x.ad} style={styles.stat}>
              <Text style={styles.statAd}>{x.ad}</Text>
              <Text style={[styles.statNum, { color: x.renk }]}>{x.s.adet}</Text>
              <Text style={styles.statAvg}>{x.s.ortalama_getiri != null ? `${x.on} ${isaretli(x.s.ortalama_getiri)}` : 'öneri'}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={styles.caption}>Öneri gününden bugüne fiyatlarla hesaplanır; garanti değildir.</Text>
    </View>
  );
}

// FR-036 işlem geçmişi + FR-137 karar karnesi (UC-25, UC-58)
export default function TransactionsScreen() {
  const { secili } = usePortfoyler();
  const [en, setEn] = useState(0);
  const [filter, setFilter] = useState(tx('Tümü'));
  const [sayfa, setSayfa] = useState(1);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const listeY = useRef(0);
  const [liste, setListe] = useState<Satir[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [k, setK] = useState<Karne | null>(null);

  const yukle = useCallback(() => {
    if (!secili) return;
    setHata(null);
    Promise.all([emirApi.listele(secili.id), emirApi.islemler(secili.id), portfoyApi.hareketler(secili.id)]).then(
      ([e, i, n]) => setListe(satirlar(e, i, n)),
      (err) => setHata(hataMetni(err)),
    );
    oneriApi.karne(secili.id).then(setK, () => setK(null));
  }, [secili?.id]);
  useFocusEffect(yukle);

  function iptal(e: Emir) {
    if (!secili) return;
    Uyari.alert('Emir iptal edilsin mi?', tx('{a} {b} emri', { a: e.varlik, b: e.yon === 'al' ? tx('alış') : tx('satış') }), [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('İptal et'),
        style: 'destructive',
        onPress: () => emirApi.iptal(secili.id, e.id).then(yukle, (err) => Uyari.alert(tx('İptal edilemedi'), hataMetni(err))),
      },
    ]);
  }

  const sayilar = Object.fromEntries(FILTERS.map((f) => [f, (liste ?? []).filter((t) => f === 'Tümü' || t.durum === f).length]));
  const suzulen = (liste ?? []).filter((t) => filter === 'Tümü' || t.durum === filter);
  // Sayfa sayfa: her sayfada 10 kayıt, ekran uzamaz
  const toplamSayfa = Math.max(1, Math.ceil(suzulen.length / SAYFA));
  const gorunen = suzulen.slice((sayfa - 1) * SAYFA, sayfa * SAYFA);
  useEffect(() => setSayfa(1), [filter, secili?.id]);
  const git = (n: number) => {
    setSayfa(n);
    scroll.current?.scrollTo({ y: listeY.current, animated: true });
  };

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={420} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="islemIsik" cx="75%" cy="5%" rx="85%" ry="85%">
              <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.3 : 0.14} />
              <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.06 : 0.03} />
              <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={420} fill="url(#islemIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          {/* ── Üst satır ── */}
          <View style={styles.ust}>
            <Pressable style={styles.geri} onPress={() => router.back()} accessibilityLabel={tx('Geri')} hitSlop={6}>
              <Ikon name="chevron-back" size={20} color={colors.text.primary} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{tx('İşlem geçmişi')}</Text>
              {secili && <Text style={styles.caption}>{secili.ad}</Text>}
            </View>
          </View>

          {/* ── Karar karnesi (FR-137) ── */}
          {k && <KarneKarti k={k} />}

          {/* ── Süzgeç ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => {
              const on = filter === f;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, on && styles.chipActive]}>
                  <Text style={[styles.chipText, on && { color: VURGU_YAZI }]}>{f}</Text>
                  {liste !== null && (
                    <View style={[styles.chipSayi, on && { backgroundColor: 'rgba(0,0,0,0.18)' }]}>
                      <Text style={[styles.chipSayiText, on && { color: VURGU_YAZI }]}>{sayilar[f]}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* ── Liste (FR-036, FR-129) ── */}
          <View style={styles.kart} onLayout={(e) => (listeY.current = Math.max(0, e.nativeEvent.layout.y - spacing.md))}>
            {liste === null && !hata && <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.lg }} />}
            {hata && <Text style={[styles.caption, { color: colors.negative.text }]}>{hata}</Text>}
            {liste !== null && gorunen.length === 0 && (
              <View style={styles.bos}>
                <Ikon name="time-outline" size={26} color={VURGU} />
                <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('Bu türde kayıt yok.')}</Text>
              </View>
            )}
            {gorunen.map((t, i) => {
              const g = DURUM[t.durum] ?? { renk: colors.text.secondary, ikon: 'time-outline' as const };
              return (
                <View key={t.id} style={[styles.item, i > 0 && styles.itemBorder]}>
                  <View style={[styles.ikonDaire, { backgroundColor: g.renk + '22' }]}>
                    <Ikon name={g.ikon} size={18} color={g.renk} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.bodyMedium, { flex: 1 }]} numberOfLines={2}>
                        {t.baslik}
                      </Text>
                      <View style={[styles.tag, { backgroundColor: g.renk + '1F' }]}>
                        <Text style={[styles.tagText, { color: g.renk }]}>{t.durum}</Text>
                      </View>
                    </View>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.caption, { flex: 1 }]} numberOfLines={2}>
                        {t.gun}
                        {t.alt ? ` · ${t.alt}` : ''}
                      </Text>
                      {t.emir && (
                        <Pressable onPress={() => iptal(t.emir!)} hitSlop={8} style={styles.iptalBtn}>
                          <Text style={styles.iptalText}>{tx('İptal')}</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
          <Sayfalama sayfa={Math.min(sayfa, toplamSayfa)} toplam={toplamSayfa} onGit={git} renk={VURGU} yaziRenk={VURGU_YAZI} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ZEMIN },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  geri: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '500', color: colors.text.primary },

  kart: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  ayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: HAFIF(0.12),
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  ayPillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: VURGU_ACIK },
  headline: { fontSize: 19, lineHeight: 25, fontWeight: '500', color: colors.text.primary },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: karanlik ? '#121215' : colors.surface,
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    gap: 2,
  },
  statAd: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  statNum: { fontSize: 26, lineHeight: 30, fontWeight: '600', fontVariant: ['tabular-nums'] },
  statAvg: { fontSize: 11, color: colors.text.secondary },

  chips: { gap: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.1)' : colors.edge,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface,
    borderRadius: radius.full,
    paddingLeft: spacing.md,
    paddingRight: 6,
    paddingVertical: 5,
  },
  chipActive: {
    backgroundColor: VURGU,
    borderColor: VURGU,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.5 : 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  chipText: { ...typography.caption, fontWeight: '700', color: colors.text.primary },
  chipSayi: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  chipSayiText: { fontSize: 11, fontWeight: '800', color: colors.text.secondary },

  bos: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  itemBorder: { borderTopWidth: 1, borderTopColor: AYRAC },
  ikonDaire: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tag: { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '800' },
  iptalBtn: { borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  iptalText: { ...typography.caption, fontWeight: '700', color: colors.negative.text },

  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
