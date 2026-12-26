// Sunucuya ulaşılamayınca bütün ekranların üstünde açılan panel.
// "Sunucu yok" diye bırakmaz: kendi kendine artan aralıklarla tekrar dener (3 · 5 · 10 · 15 sn), geri sayım gösterir,
// "Tekrar dene" ile hemen denenir. Bağlantı gelince kapanır, kısa bir "Bağlantı geri geldi" şeridi çıkar ve
// odaktaki ekran verilerini yeniden yükler (hooks/odak.ts).
import { t } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { baglanti, useBaglanti } from '@/api/baglanti';
import { API } from '@/api/istemci';
import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { ActivityIndicator } from '@/components/yukleniyor';

const RENK = '#FBBF24';
const RENK_YAZI = '#2A1D02';
const ARALIK = [3, 5, 10, 15];   // sn

export function BaglantiPaneli() {
  const { kopuk, tur, deniyor } = useBaglanti();
  const { width: en, height: boy } = useWindowDimensions();
  const ic = useSafeAreaInsets();
  const [kalan, setKalan] = useState(ARALIK[0]);
  const deneme = useRef(0);
  const [geldi, setGeldi] = useState(false);
  const oncekiKopuk = useRef(false);

  // Kopukken geri sayım; sıfırlanınca kendiliğinden dene
  useEffect(() => {
    if (!kopuk) {
      deneme.current = 0;
      return;
    }
    if (deniyor) return;
    if (kalan <= 0) {
      deneme.current = Math.min(deneme.current + 1, ARALIK.length - 1);
      baglanti.kontrolEt(API).then((ok) => { if (!ok) setKalan(ARALIK[deneme.current]); });
      return;
    }
    const z = setTimeout(() => setKalan((k) => k - 1), 1000);
    return () => clearTimeout(z);
  }, [kopuk, deniyor, kalan]);

  // Panel açıldığında sayaç baştan
  useEffect(() => {
    if (kopuk && !oncekiKopuk.current) setKalan(ARALIK[0]);
    if (!kopuk && oncekiKopuk.current) {
      setGeldi(true);
      const z = setTimeout(() => setGeldi(false), 2200);
      oncekiKopuk.current = kopuk;
      return () => clearTimeout(z);
    }
    oncekiKopuk.current = kopuk;
  }, [kopuk]);

  // Uygulamaya dönülünce hemen dene
  useEffect(() => {
    const s = AppState.addEventListener('change', (d) => {
      if (d === 'active' && baglanti.durum().kopuk) baglanti.kontrolEt(API).then((ok) => { if (!ok) setKalan(ARALIK[0]); });
    });
    return () => s.remove();
  }, []);

  const simdiDene = () => {
    if (deniyor) return;
    baglanti.kontrolEt(API).then((ok) => { if (!ok) setKalan(ARALIK[deneme.current]); });
  };

  const sunucu = tur === 'sunucu';
  return (
    <>
      {kopuk && (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, st.zemin]}>
          <Svg width={en} height={boy * 0.6} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
              <RadialGradient id="bagIsik" cx="50%" cy="0%" rx="80%" ry="70%">
                <Stop offset="0" stopColor={RENK} stopOpacity={0.22} />
                <Stop offset="0.6" stopColor={RENK} stopOpacity={0.04} />
                <Stop offset="1" stopColor={RENK} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={en} height={boy * 0.6} fill="url(#bagIsik)" />
          </Svg>

          <View style={[st.icerik, { paddingTop: ic.top + 40, paddingBottom: ic.bottom + 24 }]}>
            <View style={{ flex: 1, justifyContent: 'center', gap: 22 }}>
              <View style={st.halkaDis}>
                <View style={st.halka}>
                  <Ikon name={sunucu ? 'cloud-offline' : 'wifi-off'} size={38} color={RENK} />
                </View>
              </View>

              <View style={{ gap: 8, alignItems: 'center' }}>
                <Text style={st.baslik}>{sunucu ? t('Sunucu şu an yanıt vermiyor') : t('Bağlantı kurulamadı')}</Text>
                <Text style={st.metin}>
                  {sunucu ? t('Kısa bir sorun var. Biz tekrar deniyoruz.') : t('İnternetini kontrol et. Biz tekrar deniyoruz.')}
                </Text>
              </View>

              <View style={st.hap}>
                {deniyor ? <ActivityIndicator size="small" color={RENK} /> : <View style={st.nokta} />}
                <Text style={st.hapYazi}>{deniyor ? t('Deneniyor…') : t('{a} sn sonra tekrar denenecek', { a: kalan })}</Text>
              </View>

              <View style={st.kart}>
                <Satir ikon="shield-checkmark-outline" metin={t('Verilerin güvende, hiçbir şey kaybolmadı.')} />
                <View style={st.ayrac} />
                <Satir ikon="refresh" metin={t('Bağlantı gelince kaldığın yerden devam edersin.')} />
              </View>
            </View>

            <PressScale scaleTo={0.97} onPress={simdiDene} disabled={deniyor} style={[st.buton, deniyor && { opacity: 0.6 }]} accessibilityRole="button">
              <Ikon name="refresh" size={18} color={RENK_YAZI} />
              <Text style={st.butonYazi}>{t('Tekrar dene')}</Text>
            </PressScale>
          </View>
        </Animated.View>
      )}

      {geldi && !kopuk && (
        <Animated.View entering={FadeInUp.duration(250)} exiting={FadeOutUp.duration(250)} style={[st.serit, { top: ic.top + 8 }]} pointerEvents="none">
          <Ikon name="checkmark-circle" size={16} color="#34D399" />
          <Text style={st.seritYazi}>{t('Bağlantı geri geldi')}</Text>
        </Animated.View>
      )}
    </>
  );
}

function Satir({ ikon, metin }: { ikon: 'shield-checkmark-outline' | 'refresh'; metin: string }) {
  return (
    <View style={st.satir}>
      <View style={st.satirIkon}>
        <Ikon name={ikon} size={15} color={RENK} />
      </View>
      <Text style={st.satirYazi}>{metin}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  zemin: { backgroundColor: '#000000', zIndex: 1000, elevation: 1000 },
  icerik: { flex: 1, paddingHorizontal: 24 },
  halkaDis: { alignSelf: 'center', width: 124, height: 124, borderRadius: 62, borderWidth: 1, borderColor: 'rgba(251,191,36,0.18)', alignItems: 'center', justifyContent: 'center' },
  halka: {
    width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(251,191,36,0.12)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.35)',
    alignItems: 'center', justifyContent: 'center', shadowColor: RENK, shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
  baslik: { fontSize: 24, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3, textAlign: 'center' },
  metin: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
  hap: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(251,191,36,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.28)',
  },
  nokta: { width: 7, height: 7, borderRadius: 4, backgroundColor: RENK },
  hapYazi: { fontSize: 13, fontWeight: '700', color: '#FCD34D', fontVariant: ['tabular-nums'] },
  kart: { backgroundColor: '#0C0C0E', borderRadius: 22, borderWidth: 1, borderColor: 'rgba(251,191,36,0.14)', padding: 14, gap: 12 },
  satir: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  satirIkon: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(251,191,36,0.12)', alignItems: 'center', justifyContent: 'center' },
  satirYazi: { flex: 1, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.85)' },
  ayrac: { height: 1, backgroundColor: 'rgba(255,255,255,0.06)' },
  buton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 56, borderRadius: 28, backgroundColor: RENK,
    shadowColor: RENK, shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  butonYazi: { fontSize: 16, fontWeight: '800', color: RENK_YAZI },
  serit: {
    position: 'absolute', alignSelf: 'center', zIndex: 1001, elevation: 1001, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: 'rgba(12,12,14,0.95)', borderWidth: 1, borderColor: 'rgba(52,211,153,0.35)',
  },
  seritYazi: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
