// Kart ağı görselleri (Visa, Mastercard, Troy) — kartların sağ üstünde yazı yerine görünür.
// Görseller bu klasöre konur (depoda yok; markalar ilgili şirketlerindir, kendi kaynağından koyarsın):
//   visa.png   mastercard.png   troy.png      (şeffaf arka planlı PNG önerilir, en az ~200 px genişlik)
// Bir görseli koyunca aşağıdaki satırının başındaki // işaretini kaldır. Görseli olmayan ağ yazıyla görünür.
import type { ImageSourcePropType } from 'react-native';

export const KART_AGI_GORSELI: Partial<Record<'visa' | 'mastercard' | 'troy', ImageSourcePropType>> = {
  visa: require('./visa.png'),
  mastercard: require('./mastercard.png'),
  troy: require('./troy.png'),
};
