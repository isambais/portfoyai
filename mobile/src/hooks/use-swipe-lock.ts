import { useNavigation } from 'expo-router';
import { useMemo, useRef } from 'react';

// Sekmeler arası yana kaydırma kilidi. Birden çok kaynak aynı anda kilitleyebilir (sayfa dikey kayarken + grafik dokunulurken);
// hepsi bırakınca kaydırma yeniden açılır.
// Aynı sekmedeki tüm kilitler tek yerde sayılır (sekmenin navigation nesnesine göre)
const KILITLER = new WeakMap<object, Set<string>>();
let sayac = 0;

function useKilit() {
  const navigation = useNavigation();
  const ad = useRef(`k${++sayac}`); // bu bileşenin kilit adı (aynı sekmede iki grafik karışmasın)
  return (kaynak: string, kilitli: boolean) => {
    let kume = KILITLER.get(navigation);
    if (!kume) KILITLER.set(navigation, (kume = new Set()));
    const anahtar = `${ad.current}:${kaynak}`;
    const once = kume.size > 0;
    if (kilitli) kume.add(anahtar);
    else kume.delete(anahtar);
    const sonra = kume.size > 0;
    if (once !== sonra) navigation.setOptions({ swipeEnabled: !sonra } as never);
  };
}

/**
 * Grafiğin üstünde parmak gezdirirken sekmeler kaymasın diye: parmak grafiğe değince kilitle, kalkınca bırak.
 * (Grafik bir sekmenin içinde değilse zararsızdır.)
 */
export function useSwipeLock() {
  const kilit = useKilit();
  return (locked: boolean) => kilit('grafik', locked);
}

/**
 * Sekme sayfalarının ana ScrollView'una yayılır: sayfa yukarı/aşağı sürüklenirken (ve bırakıldıktan sonra kayarken)
 * yana sekme geçişi kilitlenir. Böylece dikey kaydırmadaki küçük yana kayma sekme değiştirmez;
 * sayfa durunca yana kaydırma yeniden çalışır.
 */
export function useDikeyKaydirma() {
  const kilit = useKilit();
  const zaman = useRef<ReturnType<typeof setTimeout> | null>(null);
  return useMemo(() => {
    const iptal = () => {
      if (zaman.current) clearTimeout(zaman.current);
      zaman.current = null;
    };
    return {
      onScrollBeginDrag: () => {
        iptal();
        kilit('dikey', true);
      },
      onScrollEndDrag: () => {
        // ardından savrulma (momentum) gelmezse kısa süre sonra aç
        iptal();
        zaman.current = setTimeout(() => kilit('dikey', false), 180);
      },
      onMomentumScrollBegin: () => {
        iptal();
        kilit('dikey', true);
      },
      onMomentumScrollEnd: () => {
        iptal();
        kilit('dikey', false);
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
