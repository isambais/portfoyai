import { t as tx, YEREL } from '@/i18n';
import { type Href, router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { type Bildirim, type BildirimAyarlari, bildirimApi } from '@/api/bildirim';
import { hataMetni } from '@/api/istemci';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { Notice } from '@/components/notice';
import { colors, karanlik, radius, spacing, typography } from '@/theme';

// Bildirimler sayfasının rengi: turkuaz (siyah zemin, üstten ışık, ince kenarlı koyu kartlar)
const VURGU = karanlik ? '#2DD4BF' : '#0D9488';
const VURGU_ACIK = karanlik ? '#99F6E4' : '#0F766E';
const VURGU_YAZI = karanlik ? '#032420' : '#FFFFFF';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(45,212,191,0.12)' : 'transparent';
const ZEMIN = karanlik ? '#000000' : colors.background.screen;
const HAFIF = (o: number) => `rgba(45,212,191,${o})`;
const AYRAC = karanlik ? 'rgba(255,255,255,0.05)' : colors.line;
// Türe göre simge rengi (okunmuşlar soluk)
const TUR_RENK: Record<string, string> = {
  öneri: '#C084FC',
  hedef: '#F59E0B',
  işlem: VURGU,
  kriz: '#F87171',
  alarm: '#FB923C',
  özet: '#60A5FA',
};

// Bildirim merkezi (UC-37 · FR-101): dokununca ilgili ekran açılır ve okundu sayılır. Tercihler: FR-097, FR-113.
const IKON: Record<string, IkonAdi> = {
  öneri: 'sparkles-outline',
  hedef: 'target',
  işlem: 'swap-horizontal-outline',
  kriz: 'warning-outline',
  alarm: 'alarm-outline',
  özet: 'newspaper-outline',
};

function ne_zaman(z: string) {
  const d = new Date(z);
  const fark = (Date.now() - d.getTime()) / 60000;
  if (fark < 60) return tx('{a} dk önce', { a: Math.max(1, Math.round(fark)) });
  if (fark < 60 * 24) return tx('{a} sa önce', { a: Math.round(fark / 60) });
  return d.toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });
}

type Alan = 'oneri' | 'kriz' | 'kisisel_alarm' | 'hedef' | 'gunluk_ozet' | 'haftalik_eposta' | 'sessiz';
const TERCIHLER: { alan: Exclude<Alan, 'sessiz'>; ad: string; alt: string }[] = [
  { alan: 'oneri', ad: tx('Öneri değişikliği'), alt: tx('AI dağılımı önemli ölçüde değiştirince') },
  { alan: 'kriz', ad: tx('Kriz alarmı'), alt: tx('Dolar bir günde %3’ten fazla yükselince') },
  { alan: 'kisisel_alarm', ad: tx('Kişisel alarmlar'), alt: tx('Alarmlarım\'da kurduğun fiyat alarmları') },
  { alan: 'hedef', ad: tx('Hedef hatırlatmaları'), alt: tx('Hedefin geride kalınca, ay sonunda') },
  { alan: 'gunluk_ozet', ad: tx('Günlük özet'), alt: tx('Her iş günü akşamı, kapanıştan sonra') },
  { alan: 'haftalik_eposta', ad: tx('Haftalık e-posta'), alt: tx('Her pazartesi akşamı, e-postana') },
];

export default function BildirimlerScreen() {
  const [liste, setListe] = useState<Bildirim[] | null>(null);
  const [ayar, setAyar] = useState<BildirimAyarlari | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(() => {
    setHata(null);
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

  async function ayarDegistir(alan: Alan, v: boolean) {
    if (!ayar) return;
    const yeni = { ...ayar, [alan]: v };
    setAyar(yeni); // hemen göster
    try {
      setAyar(await bildirimApi.ayarKaydet(yeni));
    } catch (e) {
      setHata(hataMetni(e));
      yukle();
    }
  }

  const [en, setEn] = useState(0);
  const okunmamis = liste?.filter((b) => !b.okundu).length ?? 0;
  const kapali = karanlik ? 'rgba(255,255,255,0.12)' : colors.line;
  const anahtar = { trackColor: { true: VURGU, false: kapali }, thumbColor: '#FFFFFF', ios_backgroundColor: kapali };

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={420} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="bildirimIsik" cx="75%" cy="5%" rx="85%" ry="85%">
              <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.3 : 0.14} />
              <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.06 : 0.03} />
              <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={420} fill="url(#bildirimIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── Üst satır ── */}
          <View style={styles.ust}>
            <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel={tx('Geri')} hitSlop={6}>
              <Ikon name="chevron-back" size={20} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.h1}>{tx('Bildirimler')}</Text>
            {okunmamis > 0 && (
              <View style={styles.sayiPill}>
                <Text style={styles.sayiText}>{okunmamis} yeni</Text>
              </View>
            )}
          </View>

          {hata && <Notice variant="danger" message={hata} />}
          {liste === null && !hata && <ActivityIndicator color={VURGU} style={{ marginTop: spacing.lg }} />}

          {/* ── Bildirim listesi ── */}
          {liste && (
            <View style={styles.kart}>
              {liste.length > 0 && (
                <View style={[styles.rowBetween, styles.kartUst]}>
                  <Text style={styles.kartBaslik}>{okunmamis > 0 ? tx('Okunmamışlar üstte') : tx('Hepsi okundu')}</Text>
                  {okunmamis > 0 && (
                    <Pressable onPress={hepsi} hitSlop={8} style={styles.okunduBtn}>
                      <Ikon name="checkmark-circle" size={14} color={VURGU} />
                      <Text style={styles.okunduText}>{tx('Hepsini okundu say')}</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {liste.length === 0 && (
                <View style={styles.bos}>
                  <View style={[styles.ikonDaire, { width: 56, height: 56, borderRadius: 28, backgroundColor: HAFIF(0.12) }]}>
                    <Ikon name="notifications-outline" size={26} color={VURGU} />
                  </View>
                  <Text style={styles.baslik}>{tx('Henüz bildirim yok')}</Text>
                  <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('Öneri, emir ve alarmlarınla ilgili haberler burada görünür.')}</Text>
                </View>
              )}
              {[...liste]
                .sort((a, b) => Number(a.okundu) - Number(b.okundu))
                .map((b, i) => {
                  const renk = TUR_RENK[b.tur] ?? VURGU;
                  return (
                    <Pressable
                      key={b.id}
                      style={({ pressed }) => [styles.satir, i > 0 && styles.ayrac, pressed && { opacity: 0.6 }]}
                      onPress={() => ac(b)}
                    >
                      <View style={[styles.ikonDaire, { backgroundColor: b.okundu ? (karanlik ? 'rgba(255,255,255,0.05)' : colors.surface) : renk + '22' }]}>
                        <Ikon name={IKON[b.tur] ?? 'notifications-outline'} size={19} color={b.okundu ? colors.text.secondary : renk} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.baslik, { flex: 1 }, !b.okundu && { fontWeight: '700' }]} numberOfLines={1}>
                            {b.baslik}
                          </Text>
                          <Text style={styles.zaman}>{ne_zaman(b.zaman)}</Text>
                        </View>
                        <Text style={[styles.caption, b.okundu && { opacity: 0.8 }]} numberOfLines={3}>
                          {b.metin}
                        </Text>
                      </View>
                      {!b.okundu && <View style={styles.nokta} />}
                    </Pressable>
                  );
                })}
            </View>
          )}

          {/* ── Tercihler ── */}
          {ayar && (
            <>
              <Text style={styles.bolum}>{tx('Bildirim ayarları')}</Text>
              <View style={styles.kart}>
                {TERCIHLER.map((t, i) => (
                  <View key={t.alan} style={[styles.satir, i > 0 && styles.ayrac]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.baslik}>{t.ad}</Text>
                      <Text style={styles.caption}>{t.alt}</Text>
                    </View>
                    <Switch value={ayar[t.alan] !== false} onValueChange={(v) => ayarDegistir(t.alan, v)} {...anahtar} />
                  </View>
                ))}
              </View>
              <View style={styles.sessiz}>
                <View style={[styles.ikonDaire, { backgroundColor: HAFIF(0.16) }]}>
                  <Ikon name="moon" size={18} color={VURGU} weight="fill" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.baslik}>
                    Sessiz saatler{ayar.sessiz !== false ? ` · ${ayar.sessiz_bas.slice(0, 5)} – ${ayar.sessiz_bit.slice(0, 5)}` : ''}
                  </Text>
                  <Text style={styles.caption}>
                    {ayar.sessiz !== false ? tx('Bu saatlerde gelenler {a}\'de topluca gelir.', { a: ayar.sessiz_bit.slice(0, 5) }) : tx('Kapalı. Bildirimler hemen gelir.')}
                  </Text>
                </View>
                <Switch value={ayar.sessiz !== false} onValueChange={(v) => ayarDegistir('sessiz', v)} {...anahtar} />
              </View>
              <Text style={styles.not}>{tx('Emir ve otomatik para bildirimleri her zaman gelir.')}</Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ZEMIN },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  h1: { flex: 1, fontSize: 26, lineHeight: 32, fontWeight: '500', color: colors.text.primary },
  sayiPill: {
    backgroundColor: VURGU,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 4,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.55 : 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  sayiText: { fontSize: 12, fontWeight: '800', color: VURGU_YAZI },
  bolum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: VURGU_ACIK, marginTop: spacing.md, marginLeft: 4, textTransform: 'uppercase' },
  kart: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: 4 },
  kartUst: { paddingTop: spacing.sm + 2, paddingBottom: spacing.xs },
  kartBaslik: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  okunduBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HAFIF(0.1),
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  okunduText: { fontSize: 12, fontWeight: '700', color: VURGU },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: spacing.md - 2 },
  ayrac: { borderTopWidth: 1, borderTopColor: AYRAC },
  ikonDaire: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bos: { alignItems: 'center', gap: 8, paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  baslik: { fontSize: 15, fontWeight: '500', color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  zaman: { fontSize: 11, color: colors.text.secondary },
  nokta: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: VURGU,
    shadowColor: VURGU,
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  sessiz: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: HAFIF(0.25),
    backgroundColor: HAFIF(karanlik ? 0.08 : 0.1),
  },
  not: { ...typography.caption, color: colors.text.secondary, marginLeft: 4, marginTop: spacing.xs },
});
