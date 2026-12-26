import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import type { ComponentRef } from 'react';
import type { ScrollView } from 'react-native';

/**
 * Alttaki çubukta bu sekmeye basınca sayfa en baştan açılsın: ScrollView en üste döner.
 * Başka sekmedeyken basılırsa sayfa görünmeden önce anında başa alınır; zaten bu sekmedeyken basılırsa
 * kayarak başa çıkar (banka uygulamalarındaki gibi). Kullanım: const ref = useSekmeBasi(); <ScrollView ref={ref} …>
 */
export function useSekmeBasi() {
  const navigation = useNavigation();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    const kaldir = navigation.addListener('tabPress' as never, () => {
      ref.current?.scrollTo({ y: 0, animated: navigation.isFocused() });
    });
    return kaldir;
  }, [navigation]);
  return ref;
}
