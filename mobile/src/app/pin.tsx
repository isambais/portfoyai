import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { kimlikApi } from '@/api/kimlik';
import { kilit, PIN_DENEME, PIN_UZUNLUK, zayifMi } from '@/api/kilit';
import { AuthScreen, enterApp, InfoBox, LinkButton } from '@/components/auth-ui';
import { colors, spacing } from '@/theme';

// FR-138 Uygulama PIN'i — iki kip:
//   mod=olustur → kodlu girişten hemen sonra: PIN belirle → tekrar gir → ana sayfa
//   mod=ac      → uygulama açılışında / 60 sn'den uzun arka plandan dönüşte: PIN gir → kaldığın yer
// 5 hatalı PIN → oturum kapatılır (sunucuda da), giriş ekranına dönülür.

export default function PinScreen() {
  const { mod = 'ac' } = useLocalSearchParams<{ mod?: 'olustur' | 'ac' }>();
  const olustur = mod === 'olustur';
  const [pin, setPin] = useState('');
  const [ilk, setIlk] = useState<string | null>(null); // olustur: ilk girilen PIN (onay için)
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Kilit ekranından Android geri tuşuyla kaçılmasın
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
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
          if (zayifMi(p)) return hata("Bu PIN tahmin etmesi kolay (ör. 111111, 123456). Başka bir PIN seç.");
          setIlk(p);
          setPin('');
          setError(null);
        } else if (p !== ilk) {
          setIlk(null);
          hata("PIN'ler eşleşmedi. Baştan belirle.");
        } else {
          await kilit.pinKur(p);
          enterApp();
        }
        return;
      }
      const r = await kilit.dene(p);
      if (r.dogru) return bitti();
      if (r.kalan === 0) return cikisYap('Çok fazla hatalı PIN denemesi. Güvenliğin için oturumu kapattık.');
      hata(`PIN hatalı. ${r.kalan} deneme hakkın kaldı.`);
    } finally {
      setBusy(false);
    }
  }

  function hata(m: string) {
    setError(m);
    setPin('');
  }

  async function cikisYap(neden?: string) {
    await kimlikApi.cikis(!!neden); // 5 hatalı PIN → PIN de silinir
    if (router.canDismiss()) router.dismissAll();
    // 5 hatadan sonra giriş ekranı "oturumun sona erdi" uyarısıyla açılır
    if (neden) router.replace({ pathname: '/giris', params: { sure: '1' } });
    else router.replace('/giris');
  }

  const baslik = olustur ? (ilk === null ? 'PIN belirle' : "PIN'i tekrar gir") : "PIN'ini gir";
  const alt = olustur
    ? ilk === null
      ? 'Uygulamayı her açtığında bu 6 haneli PIN istenecek. E-posta kodunu her seferinde girmen gerekmez.'
      : 'Doğru yazdığından emin olmak için bir kez daha gir.'
    : `Güvenliğin için uygulamayı açarken PIN istiyoruz. ${PIN_DENEME} hatalı denemede oturum kapanır.`;

  return (
    <AuthScreen back={false} title={baslik} sub={alt}>
      <Pressable style={s.noktalar} onPress={() => input.current?.focus()} accessibilityLabel="PIN alanı">
        {Array.from({ length: PIN_UZUNLUK }, (_, i) => (
          <View key={i} style={[s.nokta, i < pin.length && s.dolu, !!error && s.hatali]} />
        ))}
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
          maxLength={PIN_UZUNLUK}
          style={s.gizli}
          accessibilityLabel="PIN"
        />
      </Pressable>

      {error && <InfoBox tone="error" icon="alert-circle">{error}</InfoBox>}

      {olustur ? (
        <View style={s.bilgi}>
          <Ionicons name="shield-checkmark-outline" size={14} color={colors.text.secondary} />
          <Text style={s.bilgiText}>PIN sunucuya gönderilmez; telefonunda yalnızca şifreli özeti tutulur.</Text>
        </View>
      ) : (
        <LinkButton label="PIN'imi unuttum · çıkış yap ve yeniden giriş yap" onPress={() => cikisYap()} />
      )}
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  noktalar: { flexDirection: 'row', gap: 16, justifyContent: 'center', paddingVertical: spacing.lg },
  nokta: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.text.secondary },
  dolu: { backgroundColor: colors.accent.default, borderColor: colors.accent.default },
  hatali: { borderColor: colors.negative.icon },
  gizli: { position: 'absolute', opacity: 0, width: '100%', height: '100%' },
  bilgi: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  bilgiText: { fontSize: 12, color: colors.text.secondary, flexShrink: 1 },
});
