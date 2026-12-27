import { t } from '@/i18n';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';

import { H as ALARM } from '@/components/alarm-renk';
import { H } from '@/components/hedef-renk';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { ARKA_PLAN_SN, kilit } from '@/api/kilit';
import { UyariAlani } from '@/components/uyari';
import { BaglantiPaneli } from '@/components/baglanti-paneli';
import { sunucuyuUyandir } from '@/api/istemci';
import { colors, karanlik } from '@/theme';

// Pencerenin en alttaki zemini de temaya uysun (ekran geçişlerinde beyaz parlama olmasın)
SystemUI.setBackgroundColorAsync(colors.background.screen).catch(() => {});

// Gezinme teması: ekran geçişinde alttaki kap varsayılan (beyaz) temayla boyanmasın — beyaz parlamanın asıl sebebi
const TEMA = karanlik
  ? { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.background.screen, card: colors.background.screen } }
  : { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.background.screen, card: colors.background.screen } };

const ZEMIN = { contentStyle: { backgroundColor: colors.background.screen } };

export default function RootLayout() {
  useEffect(() => sunucuyuUyandir(), []);
  // FR-138: uygulama 60 sn'den uzun arka planda kaldıysa dönüşte PIN iste (kilit ekranı mevcut ekranın üstüne açılır)
  useEffect(() => {
    let arkaPlan = 0;
    const sub = AppState.addEventListener('change', async (durum) => {
      if (durum === 'background') arkaPlan = Date.now();
      else if (durum === 'active' && arkaPlan) {
        const gecen = Date.now() - arkaPlan;
        arkaPlan = 0;
        if (gecen > ARKA_PLAN_SN * 1000 && kilit.acikMi() && (await kilit.pinVarMi())) {
          kilit.kilitle();
          router.push({ pathname: '/pin', params: { mod: 'ac' } });
        }
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <ThemeProvider value={TEMA}>
    {/* Geçiş: ios_from_right iki ekranı da çizerek kaydırır (geri dönünce alttaki ekran baştan hazır: siyah ara kare yok);
        freezeOnBlur kapalı: alttaki ekran dondurulmaz, dönüşte yeniden çizilmeyi beklemez. */}
    <StatusBar style={karanlik ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right', animationDuration: 280, freezeOnBlur: false, contentStyle: { backgroundColor: colors.background.screen }, headerStyle: { backgroundColor: colors.background.screen } }}>
      <Stack.Screen name="(tabs)" options={ZEMIN} />
      {/* Giriş / kayıt akışı (UC-01–04, NFR-020) */}
      <Stack.Screen name="hosgeldin" options={ZEMIN} />
      <Stack.Screen name="giris" options={ZEMIN} />
      <Stack.Screen name="kayit" options={ZEMIN} />
      <Stack.Screen name="dogrula" options={ZEMIN} />
      <Stack.Screen name="sifre" options={ZEMIN} />
      <Stack.Screen name="kvkk" options={{ ...ZEMIN, gestureEnabled: false }} />
      <Stack.Screen name="pin" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="portfoy-yeni" options={ZEMIN} />
      <Stack.Screen name="portfoy-varliklar" />
      <Stack.Screen name="bildirimler" />
      <Stack.Screen name="al-sat" />
      {/* Öneri detayı kendi üst satırını çiziyor (yuvarlak geri butonu) */}
      <Stack.Screen name="oneri/[id]" />
      <Stack.Screen
        name="duzenle/[id]"
        options={{ headerShown: true, title: t('Öneriyi düzenle'), headerTintColor: colors.text.primary }}
      />
      <Stack.Screen
        name="icgoruler"
        options={{ headerShown: true, title: t('İçgörüler'), headerTintColor: colors.text.primary }}
      />
      {/* Kendi üst satırını çizen ekranlar (yuvarlak geri butonu) */}
      <Stack.Screen name="islemler" />
      <Stack.Screen name="profil" />
      <Stack.Screen name="asistan" />
      <Stack.Screen name="cuzdan" />
      <Stack.Screen name="cuzdan-hareketler" />
      <Stack.Screen name="kart/[id]" />
      <Stack.Screen name="kart/yeni" />
      <Stack.Screen name="hedef/[id]" options={{ contentStyle: { backgroundColor: H.zemin } }} />
      <Stack.Screen name="hedef/ekle" options={{ contentStyle: { backgroundColor: H.zemin } }} />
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
      <Stack.Screen name="alarmlar" options={{ contentStyle: { backgroundColor: ALARM.zemin } }} />
      <Stack.Screen name="alarm/kur" options={{ contentStyle: { backgroundColor: ALARM.zemin } }} />
      <Stack.Screen name="hedefler" options={{ contentStyle: { backgroundColor: H.zemin } }} />
      <Stack.Screen name="arac/[id]" />
      <Stack.Screen name="varlik/[name]" />
      <Stack.Screen name="piyasa/kategori/[kod]" />
      <Stack.Screen name="piyasa/tumu" />
      <Stack.Screen name="onay/[id]" options={{ presentation: 'modal' }} />
    </Stack>
    {/* Sunucuya ulaşılamazsa: tekrar deneyen bağlantı paneli */}
    <BaglantiPaneli />
    {/* Uygulamanın uyarı kutusu (Alert yerine), her ekranın üstünde */}
    <UyariAlani />
    </ThemeProvider>
  );
}