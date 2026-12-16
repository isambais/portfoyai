// Token'lar telefonun güvenli deposunda (iOS Keychain / Android Keystore) tutulur — AsyncStorage'da DEĞİL.
// Erişim token'ı her istekte okunmasın diye bellekte de saklanır.
import * as SecureStore from 'expo-secure-store';

const ERISIM = 'portfoyai.erisim';
const YENILEME = 'portfoyai.yenileme';
let bellek: string | null = null;

export type Tokenlar = { erisim_token: string; yenileme_token: string; token_turu?: string; sure_sn?: number };

export const oturum = {
  async kaydet(t: Tokenlar) {
    bellek = t.erisim_token;
    await SecureStore.setItemAsync(ERISIM, t.erisim_token);
    await SecureStore.setItemAsync(YENILEME, t.yenileme_token);
  },
  async erisim(): Promise<string | null> {
    if (bellek === null) bellek = await SecureStore.getItemAsync(ERISIM);
    return bellek;
  },
  yenileme: (): Promise<string | null> => SecureStore.getItemAsync(YENILEME),
  async temizle() {
    bellek = null;
    await SecureStore.deleteItemAsync(ERISIM);
    await SecureStore.deleteItemAsync(YENILEME);
  },
  async acikMi(): Promise<boolean> {
    return (await SecureStore.getItemAsync(YENILEME)) !== null;
  },
};
