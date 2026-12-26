import { t as tx, YEREL } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, Vibration, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { kimlikApi } from '@/api/kimlik';
import { kilit, PIN_DENEME, PIN_UZUNLUK, zayifMi } from '@/api/kilit';
import { enterApp } from '@/components/auth-ui';
import { Ikon } from '@/components/ikon';
import { colors, karanlik, spacing } from '@/theme';

// FR-138 Uygulama PIN'i — iki kip:
//   mod=olustur → kodlu girişten hemen sonra: PIN belirle → tekrar gir → ana sayfa
//   mod=ac      → uygulama açılışında / 60 sn'den uzun arka plandan dönüşte: PIN gir → kaldığın yer
// 5 hatalı PIN → oturum kapatılır (sunucuda da), giriş ekranına dönülür.
// Düzen: ortada kişi + başlık, 6 renkli nokta (dokununca telefonun rakam klavyesi açılır), altta "PIN'imi unuttum".

// Sistem tasarımı, tüm renkler: köşelerden dört renkli ışık, avatarın çevresinde renkli halka,
// her PIN hanesi kendi renginde yanar (yükleme simgesiyle aynı renkler).
const RENKLER = ['#FFCC00', '#F9AE00', '#FF3B66', '#E00034', '#8B30FF', '#6A2BE0'];
const ISIKLAR = [
  { renk: '#8B30FF', cx: '10%', cy: '0%' },
  { renk: '#FF3B66', cx: '92%', cy: '4%' },
  { renk: '#FFCC00', cx: '0%', cy: '62%' },
  { renk: '#22D3EE', cx: '100%', cy: '70%' },
];
const YAZI = colors.text.primary;
const IKINCI = colors.text.secondary;
const KIRMIZI = colors.negative.icon;
const ZEMIN = karanlik ? '#000000' : colors.background.screen;

export default function PinScreen() {
  const { mod = 'ac' } = useLocalSearchParams<{ mod?: 'olustur' | 'ac' }>();
  const olustur = mod === 'olustur';
  const [pin, setPin] = useState('');
  const [ilk, setIlk] = useState<string | null>(null); // olustur: ilk girilen PIN (onay için)
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ad, setAd] = useState<string | null>(null);
  const [en, setEn] = useState(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const salla = useSharedValue(0);
  const sallaStil = useAnimatedStyle(() => ({ transform: [{ translateX: salla.value }] }));

  // Kilit ekranından Android geri tuşuyla kaçılmasın
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    kimlikApi.ben().then((b) => setAd(b.ad_soyad), () => {});
  }, []);

  function bitti() {
    if (router.canGoBack()) router.back(); // arka plandan dönüşte: kullanıcı kaldığı ekrana döner
    else enterApp();
  }

  async function tamam(p: string) {
    setBusy(true);
    try {
      if (olustur) {
        if (ilk === null) {
          if (zayifMi(p)) return hata(tx('Tahmini kolay. Başka bir PIN seç.'));
          setIlk(p);
          setPin('');
          setError(null);
        } else if (p !== ilk) {
          setIlk(null);
          hata(tx('PIN\'ler eşleşmedi. Baştan belirle.'));
        } else {
          await kilit.pinKur(p);
          enterApp();
        }
        return;
      }
      const r = await kilit.dene(p);
      if (r.dogru) return bitti();
      if (r.kalan === 0) return cikisYap(tx('Çok fazla hatalı deneme. Oturumu kapattık.'));
      hata(tx('PIN hatalı. {a} hakkın kaldı.', { a: r.kalan }));
    } finally {
      setBusy(false);
    }
  }

  function hata(m: string) {
    setError(m);
    setPin('');
    Vibration.vibrate(60);
    salla.value = withSequence(
      withTiming(-10, { duration: 50 }),
      withTiming(10, { duration: 50 }),
      withTiming(-7, { duration: 50 }),
      withTiming(7, { duration: 50 }),
      withTiming(0, { duration: 50 }),
    );
  }

  async function cikisYap(neden?: string) {
    await kimlikApi.cikis(!!neden); // 5 hatalı PIN → PIN de silinir
    if (router.canDismiss()) router.dismissAll();
    if (neden) router.replace({ pathname: '/giris', params: { sure: '1' } });
    else router.replace('/giris');
  }

  const baslik = olustur ? (ilk === null ? tx('Uygulama için 6 haneli bir PIN belirle.') : tx('PIN\'ini bir kez daha gir.')) : tx('Giriş yapmak için PIN’ini gir.');
  const basHarf = (ad ?? '').trim().charAt(0).toLocaleUpperCase(YEREL) || '•';

  return (
    <View style={s.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={900} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            {ISIKLAR.map((x, i) => (
              <RadialGradient key={i} id={`pin${i}`} cx={x.cx} cy={x.cy} rx="65%" ry="38%">
                <Stop offset="0" stopColor={x.renk} stopOpacity={karanlik ? 0.24 : 0.1} />
                <Stop offset="0.6" stopColor={x.renk} stopOpacity={karanlik ? 0.05 : 0.02} />
                <Stop offset="1" stopColor={x.renk} stopOpacity={0} />
              </RadialGradient>
            ))}
          </Defs>
          {ISIKLAR.map((_, i) => (
            <Rect key={i} width={en} height={900} fill={`url(#pin${i})`} />
          ))}
        </Svg>
      )}
      <StatusBar style={karanlik ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Sağ üst: bu hesabı bu telefondan çıkar */}
        <View style={s.ust}>
          {!olustur && (
            <Pressable onPress={() => cikisYap()} hitSlop={10} accessibilityRole="button" style={s.ustBtn}>
              <Ikon name="log-out-outline" size={14} color={IKINCI} />
              <Text style={s.ustBtnYazi}>{tx('Beni unut')}</Text>
            </Pressable>
          )}
        </View>

        <Animated.View entering={FadeIn.duration(300)} style={s.kisi}>
          {/* Avatar: çevresinde renkten renge geçen halka */}
          <View style={s.avatarAlan}>
            <Svg width={92} height={92} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="halka" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#FFCC00" />
                  <Stop offset="0.35" stopColor="#FF3B66" />
                  <Stop offset="0.7" stopColor="#8B30FF" />
                  <Stop offset="1" stopColor="#22D3EE" />
                </LinearGradient>
              </Defs>
              <Circle cx={46} cy={46} r={44} stroke="url(#halka)" strokeWidth={2.5} fill="none" />
            </Svg>
            <View style={s.avatar}>
              <Text style={s.avatarHarf}>{basHarf}</Text>
            </View>
          </View>
          <View style={{ alignItems: 'center', gap: 2 }}>
            {ad && <Text style={s.ad}>{olustur ? ad : tx('Tekrar hoş geldin, {a}', { a: ad.split(' ')[0] })}</Text>}
            <Text style={s.baslik}>{baslik}</Text>
          </View>
        </Animated.View>

        {/* 6 hane: her biri kendi renginde yanar; dokununca telefonun rakam klavyesi açılır */}
        <Pressable onPress={() => input.current?.focus()} accessibilityLabel={tx('PIN alanı, {a} / {b} hane', { a: pin.length, b: PIN_UZUNLUK })}>
          <Animated.View style={[s.noktalar, sallaStil]}>
            {Array.from({ length: PIN_UZUNLUK }, (_, i) => {
              const dolu = i < pin.length;
              const renk = error ? KIRMIZI : RENKLER[i % RENKLER.length];
              return (
                <View key={i} style={[s.nokta, i === pin.length && !error && s.noktaSirada]}>
                  {dolu && <Animated.View entering={ZoomIn.duration(160)} style={[s.noktaIc, { backgroundColor: renk, shadowColor: renk }]} />}
                </View>
              );
            })}
          </Animated.View>
          <TextInput
            ref={input}
            value={pin}
            onChangeText={(t) => {
              const p = t.replace(/\D/g, '').slice(0, PIN_UZUNLUK);
              setPin(p);
              if (p.length > 0) setError(null);
              if (p.length === PIN_UZUNLUK && !busy) tamam(p);
            }}
            keyboardType="number-pad"
            secureTextEntry
            autoFocus
            caretHidden
            maxLength={PIN_UZUNLUK}
            style={s.gizli}
            accessibilityLabel="PIN"
          />
        </Pressable>

        <View style={s.mesajAlani}>
          {error ? (
            <View style={s.mesaj}>
              <Ikon name="alert-circle-outline" size={15} color={KIRMIZI} />
              <Text style={[s.mesajText, { color: KIRMIZI }]}>{error}</Text>
            </View>
          ) : (
            <Text style={s.mesajText}>{olustur ? tx('PIN yalnızca bu telefonda, şifreli tutulur.') : tx('{a} hatalı denemede oturum kapanır.', { a: PIN_DENEME })}</Text>
          )}
        </View>

        <View style={{ flex: 1 }} />

        {!olustur ? (
          <Pressable onPress={() => cikisYap()} hitSlop={10} style={s.unuttum} accessibilityRole="button">
            <Ikon name="key-outline" size={15} color={IKINCI} />
            <Text style={s.baglanti}>{tx('PIN’imi unuttum')}</Text>
          </Pressable>
        ) : (
          <View style={{ height: spacing.lg }} />
        )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const CAM = karanlik ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)';
const CAM_KENAR = karanlik ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ZEMIN },
  ust: { height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: spacing.lg },
  ustBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: CAM_KENAR, backgroundColor: CAM, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  ustBtnYazi: { fontSize: 13, fontWeight: '700', color: IKINCI },
  kisi: { alignItems: 'center', gap: spacing.md, marginTop: spacing.lg },
  avatarAlan: { width: 92, height: 92, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: karanlik ? '#141418' : colors.surface, alignItems: 'center', justifyContent: 'center' },
  avatarHarf: { fontSize: 30, fontWeight: '800', color: YAZI },
  ad: { fontSize: 14, fontWeight: '600', color: IKINCI },
  baslik: { fontSize: 20, lineHeight: 27, fontWeight: '800', color: YAZI, textAlign: 'center', paddingHorizontal: spacing.xl, letterSpacing: -0.3 },
  noktalar: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: spacing.xl },
  nokta: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: karanlik ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.2)', alignItems: 'center', justifyContent: 'center' },
  noktaSirada: { borderColor: karanlik ? 'rgba(255,255,255,0.6)' : 'rgba(15,23,42,0.5)' },
  noktaIc: { width: 18, height: 18, borderRadius: 9, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  gizli: { position: 'absolute', opacity: 0, width: '100%', height: '100%' },
  mesajAlani: { minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, marginTop: spacing.md },
  mesaj: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mesajText: { fontSize: 13, color: IKINCI, textAlign: 'center' },
  baglanti: { fontSize: 14, fontWeight: '700', color: IKINCI },
  unuttum: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: spacing.sm, marginBottom: spacing.md },
});
