import { TopTabs } from 'expo-router/js-top-tabs';

import { FloatingTabBar } from '@/components/tab-bar';

// Alt menüdeki 5 sekme. Simgeler components/tab-bar.tsx içinde.
const TABS = [
  { name: 'index', title: 'Ana Sayfa' },
  { name: 'portfoy', title: 'Portföy' },
  { name: 'ai', title: 'AI' }, // ortada: projenin kalbi
  { name: 'simulator', title: 'Simülatör' },
  { name: 'piyasa', title: 'Piyasa' },
];

// TopTabs: sayfalar yan yana dizilir, parmakla sağa-sola kaydırarak geçilir (react-native-pager-view).
// Adı "Top" ama menüyü tabBarPosition="bottom" ile alta koyuyoruz.
export default function TabsLayout() {
  return (
    <TopTabs
      tabBarPosition="bottom"
      tabBar={(props) => <FloatingTabBar {...props} />} // kendi tasarımımız
      screenOptions={{ swipeEnabled: true, lazy: true }} // lazy: sekme ilk açıldığında çizilir (hızlı açılış)
    >
      {TABS.map((tab) => (
        <TopTabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
    </TopTabs>
  );
}
