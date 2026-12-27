// Fiyat alarmı kur / düzenle (UC-38 · FR-098): tutamaç grafikte her yöne sürüklenir —
// yukarı/aşağı: alarm fiyatı değişir · sağa/sola: o günün tarihi ve fiyatı görünür (grafikte gezinme)
import { t, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { type Donem, type FiyatGrafigi, alarmApi, fiyatYaz } from '@/api/alarm';
import { hataMetni } from '@/api/istemci';
import { H, useAlarmZemini } from '@/components/alarm-renk';
import { AssetLogo } from '@/components/asset-logo';
import { Notice } from '@/components/notice';
import { radius, spacing } from '@/theme';

const DONEMLER: { k: Donem; ad: string }[] = [
  { k: '1a', ad: '1A' },
  { k: '3a', ad: '3A' },
  { k: '1y', ad: '1Y' },
  { k: '5y', ad: '5Y' },
  { k: 'tum', ad: t('Tümü') },
];
const YUKSEKLIK = 280;
const TUTAMAC = 40;
const yuvarla = (n: number) => (n >= 1000 ? Math.round(n) : Math.round(n * 100) / 100);
const yuzdeYaz = (n: number) => '%' + Math.abs(n).toLocaleString(YEREL, { maximumFractionDigits: 1 });

export default function AlarmKur() {
  useAlarmZemini();
  const p = useLocalSearchParams<{
    sembol: string;
    id?: string;
    esik?: string;
  }>();
  const duzenle = !!p.id;
  const [donem, setDonem] = useState<Donem>('3a');
  const [g, setG] = useState<FiyatGrafigi | null>(null);
  const [esik, setEsik] = useState<number | null>(p.esik ? Number(p.esik) : null);
  const [genislik, setGenislik] = useState(0);
  const [tx, setTx] = useState<number | null>(null); // tutamacın yatay yeri (px); null: ortada
  const [suruk, setSuruk] = useState(false); // parmak tutamaçta mı
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    setHata(null);
    alarmApi.grafik(p.sembol, donem).then(
      (r) => {
        setG(r);
        setEsik((e) => e ?? r.fiyat);
      },
      (e) => setHata(hataMetni(e)),
    );
  }, [p.sembol, donem]);

  // Grafiğin fiyat aralığı: veri ± %15 pay (çizgi biraz dışarı da çekilebilsin)
  const aralik = useMemo(() => {
    if (!g) return { alt: 0, ust: 1 };
    const f = g.noktalar.map((n) => n.f);
    let alt = Math.min(...f, esik ?? g.fiyat);
    let ust = Math.max(...f, esik ?? g.fiyat);
    const pay = (ust - alt || ust * 0.1) * 0.15;
    alt = Math.max(0, alt - pay);
    ust += pay;
    return { alt, ust };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g]);
  const yBul = (f: number) => YUKSEKLIK - ((f - aralik.alt) / (aralik.ust - aralik.alt)) * YUKSEKLIK;

  // Sürükleme: dikey kayma fiyatı, yatay kayma grafikteki günü değiştirir (ikisi birlikte de olur)
  const baslangic = useRef({ esik: 0, x: 0 });
  const durum = useRef({ esik, aralik, g, genislik, tx });
  durum.current = { esik, aralik, g, genislik, tx };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const d = durum.current;
        // dokunulan yer: tutamaç oraya gelir (yatay), fiyat sürüklemeyle değişir
        const x = Math.max(0, Math.min(d.genislik, e.nativeEvent.locationX));
        baslangic.current = { esik: d.esik ?? d.g?.fiyat ?? 0, x };
        setTx(x);
        setSuruk(true);
      },
      onPanResponderMove: (_, s) => {
        const d = durum.current;
        const { alt, ust } = d.aralik;
        const yeni = baslangic.current.esik - (s.dy * (ust - alt)) / YUKSEKLIK;
        setEsik(yuvarla(Math.min(ust, Math.max(alt, yeni))));
        setTx(Math.max(0, Math.min(d.genislik, baslangic.current.x + s.dx)));
      },
      onPanResponderRelease: () => setSuruk(false),
      onPanResponderTerminate: () => setSuruk(false),
    }),
  ).current;

  const fark = g && esik != null ? ((esik - g.fiyat) / g.fiyat) * 100 : 0;
  const ayni = !g || esik == null || esik === g.fiyat;
  const yon = ayni ? 'ayni' : fark > 0 ? 'yukari' : 'asagi';
  const renk = yon === 'yukari' ? H.yesil : yon === 'asagi' ? H.kirmizi : H.ikinci;

  const yol = useMemo(() => {
    if (!g || genislik === 0 || g.noktalar.length < 2) return null;
    const n = g.noktalar.length;
    const pts = g.noktalar.map((x, i) => [(i / (n - 1)) * genislik, yBul(x.f)] as const);
    const cizgi = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    return {
      cizgi,
      alan: `${cizgi} L${genislik},${YUKSEKLIK} L0,${YUKSEKLIK} Z`,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, genislik, aralik]);

  const kaydet = async () => {
    if (ayni || esik == null) return;
    setBusy(true);
    setHata(null);
    try {
      if (duzenle) await alarmApi.degistir(p.id!, { esik, aktif: true });
      else await alarmApi.kur(p.sembol, esik);
      router.back();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };
  const sil = () =>
    Uyari.alert('Alarm silinsin mi?', undefined, [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Sil'),
        style: 'destructive',
        onPress: async () => {
          try {
            await alarmApi.sil(p.id!);
            router.back();
          } catch (e) {
            setHata(hataMetni(e));
          }
        },
      },
    ]);

  const tutamacY = esik != null && g ? yBul(esik) : YUKSEKLIK / 2;
  const tutamacX = tx ?? genislik / 2;
  // tutamacın altındaki gün (grafikte gezinme)
  const gunIdx = g && g.noktalar.length > 1 && genislik ? Math.round((tutamacX / genislik) * (g.noktalar.length - 1)) : null;
  const gun = gunIdx != null && g ? g.noktalar[Math.max(0, Math.min(g.noktalar.length - 1, gunIdx))] : null;
  const gunY = gun ? yBul(gun.f) : 0;
  const gunTarih = gun ? new Date(gun.t + (gun.t.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(YEREL, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  return (
    <View style={styles.screen}>
      <StatusBar style={H.durum} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.ust}>
          <Pressable style={styles.yuvarlak} onPress={() => router.back()} accessibilityLabel={t('Geri')}>
            <Ikon name="arrow-back" size={20} color={H.yazi} />
          </Pressable>
          <Text style={styles.ustBaslik} numberOfLines={1}>
            {g?.ad ?? ''}
          </Text>
          {duzenle ? (
            <Pressable style={styles.yuvarlak} onPress={sil} accessibilityLabel={t('Alarmı sil')}>
              <Ikon name="trash-outline" size={19} color={H.kirmizi} />
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>

        {!g ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: spacing.lg }}>
            {hata ? <Notice variant="danger" message={hata} /> : <ActivityIndicator color={H.turuncu} />}
          </View>
        ) : (
          <>
            <View style={styles.baslikAlani}>
              <AssetLogo name={g.sembol} size={48} />
              <Text style={styles.altBaslik}>{duzenle ? t('Alarmı düzenle') : t('Fiyat alarmı kur')}</Text>
              <Text style={styles.fiyat}>{fiyatYaz(esik ?? g.fiyat)}</Text>
              <View style={styles.farkSatiri}>
                {yon === 'ayni' ? (
                  <Ikon name="remove" size={14} color={renk} />
                ) : (
                  <Ikon name={yon === 'yukari' ? 'caret-up' : 'caret-down'} size={13} color={renk} />
                )}
                <Text style={styles.farkText}>
                  <Text style={{ color: renk, fontWeight: '600' }}>{yuzdeYaz(fark)}</Text> şu anki fiyattan{' '}
                  <Text style={{ color: H.yazi, fontWeight: '600' }}>({fiyatYaz(g.fiyat)})</Text>
                </Text>
              </View>
            </View>

            {/* tutamacın altındaki gün: sağa-sola sürükleyince değişir */}
            <View style={[styles.gunEtiket, { opacity: gun ? 1 : 0 }]}>
              <Text style={styles.gunEtiketText}>
                {gunTarih} · <Text style={{ color: H.yazi, fontWeight: '700' }}>{gun ? fiyatYaz(gun.f) : ''}</Text>
              </Text>
            </View>

            {/* ── Grafik + her yöne sürüklenen tutamaç ── */}
            <View style={styles.grafik} onLayout={(e) => setGenislik(e.nativeEvent.layout.width)} {...pan.panHandlers}>
              {yol && (
                <Svg width={genislik} height={YUKSEKLIK}>
                  <Defs>
                    <LinearGradient id="alan" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={H.turuncu} stopOpacity={0.35} />
                      <Stop offset="1" stopColor={H.turuncu} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Path d={yol.alan} fill="url(#alan)" />
                  <Path d={yol.cizgi} stroke={H.turuncu} strokeWidth={2} fill="none" strokeLinejoin="round" />
                  <Line x1={0} x2={genislik} y1={tutamacY} y2={tutamacY} stroke={renk} strokeWidth={1.2} strokeDasharray="5 5" />
                  {gun && (
                    <>
                      <Line x1={tutamacX} x2={tutamacX} y1={0} y2={YUKSEKLIK} stroke="rgba(255,255,255,0.28)" strokeWidth={1} />
                      <Circle cx={tutamacX} cy={gunY} r={5} fill={H.turuncu} stroke="#FFFFFF" strokeWidth={2} />
                    </>
                  )}
                </Svg>
              )}
              <View
                pointerEvents="none"
                style={[
                  styles.tutamac,
                  {
                    top: tutamacY - TUTAMAC / 2,
                    left: tutamacX - TUTAMAC / 2,
                    transform: [{ scale: suruk ? 1.12 : 1 }],
                    backgroundColor: yon === 'ayni' ? H.tus : renk,
                  },
                ]}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24">
                  {/* dört yön oku: her yöne sürüklenebilir */}
                  <Path d="M12 2l3.5 4h-7zM12 22l-3.5-4h7zM2 12l4-3.5v7zM22 12l-4 3.5v-7z" fill={yon === 'ayni' ? H.yazi : '#FFFFFF'} />
                  <Circle cx={12} cy={12} r={2.2} fill={yon === 'ayni' ? H.yazi : '#FFFFFF'} />
                </Svg>
              </View>
            </View>

            <View style={styles.alt}>
              <View style={styles.donemler}>
                {DONEMLER.map((d) => (
                  <Pressable key={d.k} style={[styles.donem, donem === d.k && styles.donemSecili]} onPress={() => setDonem(d.k)}>
                    <Text style={[styles.donemText, donem === d.k && { color: H.yazi, fontWeight: '600' }]}>{d.ad}</Text>
                  </Pressable>
                ))}
              </View>
              {hata && <Notice variant="danger" message={hata} />}
              <Pressable style={[styles.buton, (ayni || busy) && { opacity: 0.45 }]} disabled={ayni || busy} onPress={kaydet}>
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.butonText}>{ayni ? t('Tutamacı yukarı ya da aşağı sürükle') : duzenle ? t('Kaydet') : t('Alarmı kur')}</Text>
                    {!ayni && <Ikon name="checkmark" size={18} color="#FFFFFF" />}
                  </>
                )}
              </Pressable>
            </View>
          </>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: H.zemin },
  ust: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  yuvarlak: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: H.kart,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ustBaslik: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    color: H.yazi,
  },
  baslikAlani: {
    alignItems: 'center',
    gap: 6,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  simge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: H.turuncu,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simgeHarf: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  altBaslik: { fontSize: 16, fontWeight: '500', color: H.yazi, marginTop: 4 },
  fiyat: {
    fontSize: 40,
    fontWeight: '700',
    color: H.yazi,
    letterSpacing: -0.5,
  },
  farkSatiri: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  farkText: { fontSize: 14, color: H.ikinci },
  grafik: { height: YUKSEKLIK, marginTop: spacing.xs },
  gunEtiket: { alignSelf: 'center', marginTop: spacing.md, backgroundColor: H.turuncuAcik, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  gunEtiketText: { fontSize: 12, color: H.ikinci },
  tutamac: {
    position: 'absolute',
    width: TUTAMAC,
    height: TUTAMAC,
    borderRadius: TUTAMAC / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: H.kart,
  },
  alt: {
    marginTop: 'auto',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  donemler: {
    flexDirection: 'row',
    backgroundColor: H.kart,
    borderRadius: radius.full,
    padding: 4,
  },
  donem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  donemSecili: { backgroundColor: H.tus },
  donemText: { fontSize: 13, color: H.ikinci },
  buton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: H.turuncu,
    borderRadius: radius.full,
    height: 54,
  },
  butonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});
