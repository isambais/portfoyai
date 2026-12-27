// Performansını paylaş (v1.16): tutar göstermeden, yalnız yüzdelerle şık bir kart görseli — eToro / Robinhood gibi.
// Kart görsele çevrilir (react-native-view-shot) ve telefonun paylaş menüsüyle gönderilir (expo-sharing).
import { t as tx, YEREL } from '@/i18n';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';

import { type Donem, emirApi, type Performans, type Pozisyonlar } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { Ikon } from '@/components/ikon';
import { LineChart } from '@/components/line-chart';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';

const R = renkler('#818CF8', '#4F46E5', '#0B0D2A', '#C7D2FE');
const S = stiller(R);
const DONEMLER: { k: Donem; ad: string; uzun: string }[] = [
  { k: '1A', ad: '1A', uzun: tx('Son 1 ay') },
  { k: '3A', ad: '3A', uzun: tx('Son 3 ay') },
  { k: '1Y', ad: '1Y', uzun: tx('Son 1 yıl') },
  { k: 'tumu', ad: tx('Tümü'), uzun: tx('Başından beri') },
];
const TUR: Record<string, string> = { stock: tx('Hisse'), gold: tx('Altın'), silver: tx('Gümüş'), fx: tx('Döviz'), commodity: tx('Emtia'), crypto: tx('Kripto'), index: tx('Endeks') };
const RENK = ['#818CF8', '#F59E0B', '#34D399', '#60A5FA', '#F472B6', '#A78BFA', '#94A3B8'];
const yuzde = (x: number | null | undefined) =>
  x == null ? '—' : `${x >= 0 ? '+' : '−'}%${Math.abs(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;

export default function PaylasEkrani() {
  const { secili } = usePortfoyler();
  const [donem, setDonem] = useState<Donem>('3A');
  const [perf, setPerf] = useState<Performans | null>(null);
  const [poz, setPoz] = useState<Pozisyonlar | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [en, setEn] = useState(0);
  const kart = useRef<React.ComponentRef<typeof View>>(null);

  useFocusEffect(
    useCallback(() => {
      if (!secili) return;
      setPerf(null);
      setHata(null);
      emirApi.performans(secili.id, donem).then(setPerf, (e) => setHata(hataMetni(e)));
      emirApi.pozisyonlar(secili.id).then(setPoz, () => setPoz(null));
    }, [secili?.id, donem]),
  );

  // Dağılım: türlere göre yüzde (tutar yok)
  const toplam = poz?.toplam_deger ?? 0;
  const dagilim = (() => {
    const t: Record<string, number> = {};
    for (const x of poz?.pozisyonlar ?? []) t[TUR[x.tur] ?? x.tur] = (t[TUR[x.tur] ?? x.tur] ?? 0) + (x.deger ?? 0);
    if ((poz?.nakit ?? 0) > 0) t.Nakit = poz!.nakit;
    return Object.entries(t)
      .map(([ad, v]) => ({ ad, pay: toplam > 0 ? v / toplam : 0 }))
      .filter((x) => x.pay > 0.005)
      .sort((a, b) => b.pay - a.pay);
  })();
  const fark = perf?.getiri != null && perf.xu100_getiri != null ? perf.getiri - perf.xu100_getiri : null;
  const hazir = !!perf && perf.gun_sayisi >= 2;

  async function paylas() {
    if (!kart.current) return;
    try {
      const uri = await captureRef(kart, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: tx('Performansını paylaş') });
      else await Share.share({ url: uri, message: tx('PortföyAI · {a}: {b}', { a: DONEMLER.find((d) => d.k === donem)!.uzun, b: yuzde(perf?.getiri) }) });
    } catch (e) {
      Uyari.alert(tx('Paylaşılamadı'), hataMetni(e));
    }
  }

  return (
    <RenkliEkran r={R} baslik={tx('Paylaş')} alt={tx('Tutar görünmez, yalnız yüzdeler')}>
      <View style={S.segment}>
        {DONEMLER.map((d) => (
          <Pressable key={d.k} style={[S.segmentItem, donem === d.k && S.segmentOn]} onPress={() => setDonem(d.k)}>
            <Text style={[S.segmentText, donem === d.k && S.segmentTextOn]}>{d.ad}</Text>
          </Pressable>
        ))}
      </View>

      {hata && <Text style={S.hata}>{hata}</Text>}
      {!perf && !hata && <ActivityIndicator color={R.VURGU} />}
      {perf && !hazir && <Text style={S.caption}>{tx('Paylaşmak için en az 2 iş günlük geçmiş gerekiyor.')}</Text>}

      {hazir && (
        <>
          {/* ── Paylaşılacak kart (görsele çevrilir) ── */}
          <View ref={kart} collapsable={false} style={k.kart} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
            {en > 0 && (
              <Svg width={en} height={420} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="kz" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#0B0B12" />
                    <Stop offset="1" stopColor="#050507" />
                  </LinearGradient>
                  <RadialGradient id="ki" cx="85%" cy="0%" rx="80%" ry="70%">
                    <Stop offset="0" stopColor={R.VURGU} stopOpacity={0.45} />
                    <Stop offset="1" stopColor={R.VURGU} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width={en} height={420} fill="url(#kz)" />
                <Rect width={en} height={420} fill="url(#ki)" />
              </Svg>
            )}
            <View style={k.ust}>
              <Text style={k.marka}>PortföyAI</Text>
              <Text style={k.donem}>{DONEMLER.find((d) => d.k === donem)!.uzun}</Text>
            </View>
            <Text style={[k.getiri, { color: (perf!.getiri ?? 0) >= 0 ? '#34D399' : '#F87171' }]}>{yuzde(perf!.getiri)}</Text>
            <Text style={k.alt}>{fark === null ? tx('Portföy getirisi') : fark >= 0 ? tx('BIST 100\'ün {a} önünde', { a: yuzde(fark).replace('+', '') }) : tx('BIST 100\'ün {a} gerisinde', { a: yuzde(fark).replace('−', '') })}</Text>
            <View style={{ height: 110, marginHorizontal: -4 }} pointerEvents="none">
              <LineChart height={96} hint="" series={[{ name: tx('Portföy'), values: perf!.portfoy, color: R.VURGU }]} />
            </View>
            <View style={k.kutular}>
              {[
                { ad: 'BIST 100', v: perf!.xu100_getiri },
                { ad: tx('Enflasyon'), v: perf!.enflasyon_getiri },
                { ad: tx('Reel'), v: perf!.reel_getiri },
              ].map((x) => (
                <View key={x.ad} style={k.kutu}>
                  <Text style={k.kutuAd}>{x.ad}</Text>
                  <Text style={k.kutuDeger}>{yuzde(x.v)}</Text>
                </View>
              ))}
            </View>
            {dagilim.length > 0 && (
              <View style={{ gap: 6 }}>
                <View style={k.cubuk}>
                  {dagilim.map((x, i) => (
                    <View key={x.ad} style={{ flex: x.pay, backgroundColor: RENK[i % RENK.length], height: 8 }} />
                  ))}
                </View>
                <View style={k.etiketler}>
                  {dagilim.slice(0, 5).map((x, i) => (
                    <View key={x.ad} style={k.etiket}>
                      <View style={[k.nokta, { backgroundColor: RENK[i % RENK.length] }]} />
                      <Text style={k.etiketYazi}>
                        {x.ad} %{Math.round(x.pay * 100)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
            <Text style={k.dip}>{tx('Sanal portföy · yatırım tavsiyesi değildir')}</Text>
          </View>

          <Pressable style={S.anaBtn} onPress={paylas}>
            <Ikon name="share" size={18} color={R.VURGU_YAZI} />
            <Text style={S.anaBtnText}>{tx('Görseli paylaş')}</Text>
          </Pressable>
          <Text style={S.caption}>{tx('Kartta para tutarı, portföy adı ya da adın yer almaz.')}</Text>
        </>
      )}
    </RenkliEkran>
  );
}

const k = StyleSheet.create({
  kart: { borderRadius: 26, overflow: 'hidden', padding: 20, gap: 10, borderWidth: 1, borderColor: 'rgba(129,140,248,0.25)', backgroundColor: '#07070B' },
  ust: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  marka: { fontSize: 15, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.3 },
  donem: { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  getiri: { fontSize: 52, lineHeight: 58, fontWeight: '700', letterSpacing: -1.5, marginTop: 6 },
  alt: { fontSize: 13, color: 'rgba(255,255,255,0.75)', marginTop: -4 },
  kutular: { flexDirection: 'row', gap: 8 },
  kutu: { flex: 1, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, padding: 10, gap: 2 },
  kutuAd: { fontSize: 11, color: 'rgba(255,255,255,0.55)', fontWeight: '600' },
  kutuDeger: { fontSize: 15, color: '#FFFFFF', fontWeight: '700' },
  cubuk: { flexDirection: 'row', borderRadius: 4, overflow: 'hidden', gap: 2 },
  etiketler: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  etiket: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nokta: { width: 7, height: 7, borderRadius: 4 },
  etiketYazi: { fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: '600' },
  dip: { fontSize: 10, color: 'rgba(255,255,255,0.4)', marginTop: 4 },
});
