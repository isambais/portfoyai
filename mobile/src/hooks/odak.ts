// expo-router'ın useFocusEffect'i + bağlantı geri gelince odaktaki ekranın yükleyicisini yeniden çalıştırır.
// Ekranlar `import { useFocusEffect } from '@/hooks/odak'` kullanır; davranış aynı, yalnız bağlantı kopup gelince
// kullanıcı sayfadan çıkıp girmeden veriler tazelenir.
import { useFocusEffect as useOdak } from 'expo-router';
import { type EffectCallback, useCallback, useEffect, useRef } from 'react';

import { baglanti } from '@/api/baglanti';

export function useFocusEffect(cb: EffectCallback) {
  const odakta = useRef(false);
  const son = useRef(cb);
  son.current = cb;
  useOdak(
    useCallback(() => {
      odakta.current = true;
      const temizle = cb();
      return () => {
        odakta.current = false;
        if (typeof temizle === 'function') temizle();
      };
    }, [cb]),
  );
  useEffect(() => baglanti.geriGelince(() => {
    if (odakta.current) son.current();
  }), []);
}
