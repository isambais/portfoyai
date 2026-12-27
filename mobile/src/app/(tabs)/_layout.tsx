import { t } from '@/i18n';
import { Redirect } from 'expo-router';
import { TopTabs } from 'expo-router/js-top-tabs';
import { useEffect, useState } from 'react';

import { kilit } from '@/api/kilit';
import { oturum } from '@/api/oturum';

import { FloatingTabBar } from '@/components/tab-bar';

// Alt menüdeki 5 sekme. Simgeler components/tab-bar.tsx içinde.
const TABS = [
  { name: 'index', title: t('Ana Sayfa') },
  { name: 'portfoy', title: t('Portföy') },
  { name: 'ai', title: 'AI' }, // ortada: projenin kalbi
  { name: 'simulator', title: t('Simülatör') },
  { name: 'piyasa', title: t('Piyasa') },
];

// TopTabs: sayfalar yan yana dizilir, parmakla sağa-sola kaydırarak ya da alttaki çubuktan geçilir (react-native-pager-view).
// Adı "Top" ama menüyü tabBarPosition="bottom" ile alta koyuyoruz.
export default function TabsLayout() {
  // Oturum kapısı: kayıtlı yenileme token'ı yoksa karşılama ekranına (UC-02). Token'ın geçerliliğini
  // ilk API isteği sınar; süresi dolmuşsa istemci kendiliğinden giriş ekranına yönlendirir (FR-010).
  // FR-138: oturum açıksa ama PIN yoksa önce PIN belirlenir; PIN varsa bu çalıştırmada açılmadıysa PIN istenir.
  const [durum, setDurum] = useState<'bekle' | 'oturum-yok' | 'pin-yok' | 'kilitli' | 'acik'>('bekle');
  useEffect(() => {
    (async () => {
      if (!(await oturum.acikMi())) return setDurum('oturum-yok');
      if (!(await kilit.pinVarMi())) return setDurum('pin-yok');
      setDurum(kilit.acikMi() ? 'acik' : 'kilitli');
    })();
  }, []);
  if (durum === 'bekle') return null;
  if (durum === 'oturum-yok') return <Redirect href="/hosgeldin" />;
  if (durum === 'pin-yok') return <Redirect href={{ pathname: '/pin', params: { mod: 'olustur' } }} />;
  if (durum === 'kilitli') return <Redirect href={{ pathname: '/pin', params: { mod: 'ac' } }} />;

  return (
    <TopTabs
      tabBarPosition="bottom"
      tabBar={(props) => <FloatingTabBar {...props} />} // kendi tasarımımız
      // Yana kaydırarak sekme geçişi açık; ama sayfa yukarı/aşağı kaydırılırken kilitlenir (hooks/use-swipe-lock.ts → useDikeyKaydirma),
      // böylece dikey kaydırmadaki hafif yana kayma sekme değiştirmez. lazy: sekme ilk açıldığında çizilir (hızlı açılış)
      screenOptions={{ swipeEnabled: true, lazy: true }}
    >
      {TABS.map((tab) => (
        <TopTabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
    </TopTabs>
  );
}
