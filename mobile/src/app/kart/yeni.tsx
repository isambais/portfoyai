import { t as tx } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { EN_FAZLA_KART, type KartAgi, type KartRengi, type KartTasarimi, kartApi, type SanalKart } from '@/api/kart';
import { GradientBg } from '@/components/gradient-bg';
import { PressScale } from '@/components/motion';
import { AGLAR, KART_RENK, KART_RENKLERI, KartGorunum, RENK_ADI, TASARIMLAR } from '@/components/sanal-kart';
import { ScreenHeader } from '@/components/screen-header';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, spacing, typography } from '@/theme';

// Yeni sanal kart (id yoksa) ya da var olan kartın tasarımını değiştir (id varsa).
// Üstte tasarımlar, ortada eğik duran büyük önizleme, altında renkler, açıklama ve buton.
export default function KartTasarlaScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const duzenle = !!id;
  const { secili } = usePortfoyler();
  const { width } = useWindowDimensions();
  const [tasarim, setTasarim] = useState<KartTasarimi>('klasik');
  const [renk, setRenk] = useState<KartRengi>('black');
  const [ag, setAg] = useState<KartAgi>('troy');
  const [ad, setAd] = useState('');
  const [mevcut, setMevcut] = useState<SanalKart | null>(null);
  const [sayi, setSayi] = useState(0);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    if (!secili) return;
    kartApi.listele(secili.id).then((l) => {
      setSayi(l.length);
      const k = l.find((x) => x.id === id);
      if (k) {
        setMevcut(k);
        setTasarim(k.tasarim);
        setAg(k.ag);
        setRenk(KART_RENKLERI.includes(k.renk) ? k.renk : 'black');
        setAd(k.ad);
      }
    }, () => {});
  }, [secili?.id, id]);

  const t = TASARIMLAR.find((x) => x.key === tasarim)!;
  const dolu = !duzenle && sayi >= EN_FAZLA_KART;
  const gecerli = ad.trim().length > 0 && !dolu;
  const buyuk = Math.min(270, width - 110);

  const kaydet = async () => {
    if (!secili || !gecerli || busy) return;
    setBusy(true);
    setHata(null);
    try {
      if (duzenle && mevcut) {
        await kartApi.degistir(secili.id, mevcut.id, { tasarim, renk, ag, ad: ad.trim() });
        router.back();
      } else {
        const l = await kartApi.olustur(secili.id, ad.trim(), renk, tasarim, ag);
        const yeni = [...l].sort((a, b) => b.olusturma.localeCompare(a.olusturma))[0];
        router.replace({ pathname: '/kart/[id]', params: { id: yeni.id } });
      }
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title={duzenle ? tx('Tasarımı değiştir') : tx('Sanal kart')} />

          {/* ── TASARIMLAR ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.serit} contentContainerStyle={styles.seritIc}>
            {TASARIMLAR.map((x) => {
              const on = x.key === tasarim;
              return (
                <Pressable key={x.key} style={styles.secenek} onPress={() => setTasarim(x.key)} accessibilityLabel={tx('{a} tasarım', { a: x.ad })} accessibilityState={{ selected: on }}>
                  <View style={[styles.kucuk, on && styles.kucukOn]}>
                    <KartGorunum genislik={92} ad="" renk={renk} tasarim={x.key} son4="" sade />
                  </View>
                  <Text style={[styles.secenekAd, on && { color: colors.text.primary, fontWeight: '700' }]}>{x.ad}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* ── BÜYÜK ÖNİZLEME: iki kart üst üste, eğik ── */}
          <View style={[styles.sahne, { height: buyuk * 1.05 }]}>
            <Animated.View key={'arka' + tasarim + renk} entering={FadeIn.duration(300)} style={[styles.arka, { transform: [{ rotate: '-24deg' }] }]}>
              <KartGorunum genislik={buyuk} ad="" renk={renk} tasarim={tasarim} ag={ag} son4="" sade />
            </Animated.View>
            <Animated.View key={'on' + tasarim + renk} entering={ZoomIn.springify().damping(14)} style={[styles.on, { transform: [{ rotate: '-24deg' }] }]}>
              <KartGorunum genislik={buyuk} ad={ad || 'Kartın adı'} renk={renk} tasarim={tasarim} ag={ag} son4={mevcut?.son4 ?? '••••'} />
            </Animated.View>
          </View>

          {/* ── RENKLER ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.serit} contentContainerStyle={styles.seritIc}>
            {KART_RENKLERI.map((r) => {
              const on = r === renk;
              return (
                <Pressable key={r} style={[styles.renk, on && styles.renkOn]} onPress={() => setRenk(r)} accessibilityLabel={RENK_ADI[r]} accessibilityState={{ selected: on }}>
                  <View style={[styles.nokta, { backgroundColor: KART_RENK[r] }]} />
                  <Text style={styles.renkAd}>{RENK_ADI[r]}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* ── KART TİPİ ── */}
          <View style={styles.tipler}>
            {AGLAR.map((x) => {
              const on = x.key === ag;
              return (
                <Pressable key={x.key} style={[styles.tip, on && styles.tipOn]} onPress={() => setAg(x.key)} accessibilityLabel={tx('Kart tipi {a}', { a: x.ad })} accessibilityState={{ selected: on }}>
                  <Text style={[styles.tipText, on && { color: colors.text.inverse }]}>{x.ad}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.baslik}>{t.ad} Kart</Text>
          <Text style={styles.aciklama}>{t.aciklama}</Text>

          <TextInput
            style={styles.input}
            value={ad}
            onChangeText={(x) => setAd(x.slice(0, 24))}
            placeholder={tx('Kartın adı (ör. Harçlık, Birikim, Tatil)')}
            placeholderTextColor={colors.text.secondary}
            accessibilityLabel={tx('Kartın adı')}
          />
          {dolu && <Text style={[styles.not, { color: colors.warning.text }]}>{tx('En fazla {a} kartın olabilir. Yeni kart için önce birini iptal et.', { a: EN_FAZLA_KART })}</Text>}
          {hata && <Text style={[styles.not, { color: colors.negative.text }]}>{hata}</Text>}

          <PressScale style={[styles.buton, (!gecerli || busy) && { opacity: 0.45 }]} disabled={!gecerli || busy} onPress={kaydet}>
            {busy ? <ActivityIndicator color={colors.text.primary} /> : <Text style={styles.butonText}>{duzenle ? tx('Tasarımı kaydet') : tx('Kartı oluştur')}</Text>}
          </PressScale>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  serit: { marginHorizontal: -spacing.lg, flexGrow: 0 },
  seritIc: { paddingHorizontal: spacing.lg, gap: spacing.sm + 4 },
  secenek: { alignItems: 'center', gap: 8 },
  kucuk: { borderRadius: 12, padding: 2, borderWidth: 2, borderColor: 'transparent', opacity: 0.6 },
  kucukOn: { borderColor: colors.text.primary, opacity: 1 },
  secenekAd: { fontSize: 13, color: colors.text.secondary },

  sahne: { alignItems: 'center', justifyContent: 'center' },
  arka: { position: 'absolute', top: '34%', left: '22%', opacity: 0.55 },
  on: { position: 'absolute', top: '10%', left: '8%', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 10 },

  renk: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line },
  renkOn: { borderColor: colors.text.primary, borderWidth: 1.5 },
  nokta: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  renkAd: { fontSize: 13, fontWeight: '700', letterSpacing: 0.4, color: colors.text.primary },

  tipler: { flexDirection: 'row', gap: spacing.sm },
  tip: { flex: 1, height: 42, borderRadius: 21, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  tipOn: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  tipText: { fontSize: 14, fontWeight: '700', color: colors.text.primary },
  baslik: { fontSize: 30, fontWeight: '700', textAlign: 'center', color: colors.text.primary, marginTop: spacing.sm },
  aciklama: { ...typography.body, textAlign: 'center', color: colors.text.secondary, paddingHorizontal: spacing.sm },
  input: { height: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: spacing.md, fontSize: 16, color: colors.text.primary },
  buton: { height: 56, borderRadius: 18, borderWidth: 1.5, borderColor: colors.text.primary, alignItems: 'center', justifyContent: 'center' },
  butonText: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  not: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
