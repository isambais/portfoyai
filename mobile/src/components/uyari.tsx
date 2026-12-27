// Uygulamanın uyarı kutusu (Alert yerine) — sistem tasarımı: bulanık zemin, koyu cam kart, ince kenar,
// iptal: çerçeveli · sil/çıkış gibi tehlikeli işlem: kırmızı · diğerleri: parlayan ana renk.
// Kullanım React Native'in Alert.alert'iyle aynı: Uyari.alert(baslik, mesaj?, butonlar?).
// Görünmesi için <UyariAlani /> kök düzende ve her Modal'ın içinde durur; en üstte açık olan alan gösterir
// (iOS'ta bir Modal açıkken yeni Modal açılamadığı için uyarı açık panelin içinde çizilir).
import { t } from '@/i18n';
import { BlurView } from 'expo-blur';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';

import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { colors, karanlik, spacing } from '@/theme';

type Buton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
type Kayit = { id: number; baslik: string; mesaj?: string; butonlar: Buton[] };

const VURGU = karanlik ? '#818CF8' : '#4F46E5';
const VURGU_YAZI = karanlik ? '#0B0D2A' : '#FFFFFF';
const KIRMIZI = karanlik ? '#F87171' : '#DC2626';

let sira: Kayit[] = [];
let sayac = 0;
const dinleyiciler = new Set<() => void>();
const yay = () => dinleyiciler.forEach((d) => d());
const abone = (d: () => void) => {
  dinleyiciler.add(d);
  return () => dinleyiciler.delete(d);
};

// Açık uyarı alanları: en son açılan (en üstteki Modal) uyarıyı gösterir
let alanlar: number[] = [];
let alanSayac = 0;

export const Uyari = {
  alert(baslik: string, mesaj?: string, butonlar?: Buton[], _secenek?: unknown) {
    sira = [...sira, { id: ++sayac, baslik, mesaj, butonlar: butonlar?.length ? butonlar : [{ text: t('Tamam') }] }];
    yay();
  },
};

function kapat(k: Kayit, b?: Buton) {
  sira = sira.filter((x) => x.id !== k.id);
  yay();
  if (b?.onPress) setTimeout(b.onPress, 120); // kutu kapanırken işlem başlasın
}

export function UyariAlani() {
  const id = useRef(0);
  if (!id.current) id.current = ++alanSayac;
  useEffect(() => {
    alanlar = [...alanlar, id.current];
    yay();
    return () => {
      alanlar = alanlar.filter((x) => x !== id.current);
      yay();
    };
  }, []);
  const ust = useSyncExternalStore(abone, () => alanlar[alanlar.length - 1]);
  const k = useSyncExternalStore(abone, () => sira[0]);
  if (!k || ust !== id.current) return null;

  const tehlikeli = k.butonlar.some((b) => b.style === 'destructive');
  const iptalVar = k.butonlar.find((b) => b.style === 'cancel');
  const ikiButon = k.butonlar.length === 2;
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, st.zemin]}>
      <BlurView intensity={karanlik ? 60 : 40} tint={karanlik ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={() => iptalVar && kapat(k, iptalVar)} />
      <Animated.View entering={FadeInDown.duration(220).withInitialValues({ transform: [{ translateY: 12 }] })} style={st.kart}>
        <View style={[st.daire, { backgroundColor: (tehlikeli ? KIRMIZI : VURGU) + '22' }]}>
          <Ikon name={tehlikeli ? 'alert-circle' : 'information-circle'} size={24} color={tehlikeli ? KIRMIZI : VURGU} />
        </View>
        <Text style={st.baslik}>{k.baslik}</Text>
        {!!k.mesaj && <Text style={st.mesaj}>{k.mesaj}</Text>}
        <View style={[st.butonlar, !ikiButon && { flexDirection: 'column' }]}>
          {k.butonlar.map((b, i) => {
            const iptal = b.style === 'cancel';
            const sil = b.style === 'destructive';
            return (
              <PressScale
                key={i}
                style={[
                  st.buton,
                  ikiButon && { flex: 1 },
                  iptal ? st.iptal : sil ? { backgroundColor: KIRMIZI } : { backgroundColor: VURGU, shadowColor: VURGU, shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 3 } },
                ]}
                onPress={() => kapat(k, b)}
                accessibilityRole="button"
              >
                <Text style={[st.butonYazi, { color: iptal ? colors.text.primary : sil ? '#1A0505' : VURGU_YAZI }]}>{b.text ?? t('Tamam')}</Text>
              </PressScale>
            );
          })}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  zemin: { zIndex: 1000, elevation: 1000, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  kart: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)',
    backgroundColor: karanlik ? 'rgba(18,18,22,0.96)' : 'rgba(255,255,255,0.97)',
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  daire: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  baslik: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: colors.text.primary, textAlign: 'center', letterSpacing: -0.2 },
  mesaj: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, textAlign: 'center' },
  butonlar: { flexDirection: 'row', alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.sm },
  buton: { height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  iptal: { borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)', backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : 'transparent' },
  butonYazi: { fontSize: 15, fontWeight: '800' },
});
