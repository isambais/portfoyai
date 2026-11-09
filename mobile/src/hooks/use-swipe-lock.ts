import { useNavigation } from 'expo-router';

/**
 * Grafiğin üstünde parmak gezdirirken sekmeler kaymasın diye:
 * parmak grafiğe değince sekme kaydırmayı kapat, kalkınca geri aç.
 * (Grafik bir sekmenin içinde değilse zararsızdır: o seçeneği kullanmayan ekran onu görmezden gelir.)
 */
export function useSwipeLock() {
  const navigation = useNavigation();
  return (locked: boolean) => navigation.setOptions({ swipeEnabled: !locked } as never);
}
