import { Stack } from 'expo-router';

import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      {/* Giriş / kayıt akışı (UC-01–04, NFR-020) */}
      <Stack.Screen name="hosgeldin" />
      <Stack.Screen name="giris" />
      <Stack.Screen name="kayit" />
      <Stack.Screen name="dogrula" />
      <Stack.Screen name="sifre" />
      <Stack.Screen name="kvkk" options={{ gestureEnabled: false }} />
      {/* Öneri detayı kendi üst satırını çiziyor (yuvarlak geri butonu) */}
      <Stack.Screen name="oneri/[id]" />
      <Stack.Screen
        name="duzenle/[id]"
        options={{ headerShown: true, title: 'Öneriyi düzenle', headerTintColor: colors.text.primary }}
      />
      <Stack.Screen
        name="icgoruler"
        options={{ headerShown: true, title: 'İçgörüler', headerTintColor: colors.text.primary }}
      />
      {/* Kendi üst satırını çizen ekranlar (yuvarlak geri butonu) */}
      <Stack.Screen name="islemler" />
      <Stack.Screen name="profil" />
      <Stack.Screen name="asistan" />
      <Stack.Screen name="cuzdan" />
      <Stack.Screen name="hesaplar" />
      <Stack.Screen name="arac/backtest" />
      <Stack.Screen name="arac/ikiz" />
      <Stack.Screen name="arac/stres" />
      <Stack.Screen name="arac/lab" />
      <Stack.Screen name="arac/masraf" />
      <Stack.Screen name="arac/nerede" />
      <Stack.Screen name="veri" />
      <Stack.Screen name="ogren" />
      <Stack.Screen name="risk" />
      <Stack.Screen name="raporlar" />
      <Stack.Screen name="alarmlar" />
      <Stack.Screen name="hedefler" />
      <Stack.Screen name="arac/[id]" />
      <Stack.Screen name="varlik/[name]" />
      <Stack.Screen name="onay/[id]" options={{ presentation: 'modal' }} />
    </Stack>
  );
}