// Uygulama kilidi (FR-138). PIN sunucuya gitmez: yalnız bu telefondaki oturumun kilidini açar.
// Saklanan şey PIN'in kendisi değil, rastgele tuzla alınmış SHA-256 özeti (güvenli depoda).
// Hatalı deneme sayısı da depoda tutulur: uygulamayı kapatıp açmak sayacı sıfırlamaz.
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const OZET = 'portfoyai.pin_ozet';
const TUZ = 'portfoyai.pin_tuz';
const HATA = 'portfoyai.pin_hata';
const SAHIP = 'portfoyai.pin_sahip'; // PIN'in ait olduğu hesap + şifre sürümü (sunucudan pin_anahtari)

export const PIN_UZUNLUK = 6;
export const PIN_DENEME = 5;
export const ARKA_PLAN_SN = 60;

let acik = false; // bu çalıştırmada kilit açıldı mı (bellekte; uygulama kapanınca sıfırlanır)

const ozetle = (pin: string, tuz: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${tuz}:${pin}`);

// Tahmini kolay PIN'ler: hepsi aynı rakam (111111) ya da ardışık (123456, 654321)
export function zayifMi(pin: string): boolean {
  const r = [...pin].map(Number);
  const fark = r.slice(1).map((v, i) => v - r[i]);
  return fark.every((f) => f === 0) || fark.every((f) => f === 1) || fark.every((f) => f === -1);
}

export const kilit = {
  async pinVarMi(): Promise<boolean> {
    return (await SecureStore.getItemAsync(OZET)) !== null;
  },

  async pinKur(pin: string) {
    const tuz = Crypto.randomUUID();
    await SecureStore.setItemAsync(TUZ, tuz);
    await SecureStore.setItemAsync(OZET, await ozetle(pin, tuz));
    await SecureStore.setItemAsync(HATA, '0');
    acik = true;
  },

  // Dönen: doğru mu, kalan hak
  async dene(pin: string): Promise<{ dogru: boolean; kalan: number }> {
    const [ozet, tuz] = [await SecureStore.getItemAsync(OZET), await SecureStore.getItemAsync(TUZ)];
    if (!ozet || !tuz) return { dogru: false, kalan: 0 };
    if ((await ozetle(pin, tuz)) === ozet) {
      await SecureStore.setItemAsync(HATA, '0');
      acik = true;
      return { dogru: true, kalan: PIN_DENEME };
    }
    const hata = Number((await SecureStore.getItemAsync(HATA)) ?? '0') + 1;
    await SecureStore.setItemAsync(HATA, String(hata));
    return { dogru: false, kalan: Math.max(0, PIN_DENEME - hata) };
  },

  async sil() {
    acik = false;
    await SecureStore.deleteItemAsync(OZET);
    await SecureStore.deleteItemAsync(TUZ);
    await SecureStore.deleteItemAsync(HATA);
    await SecureStore.deleteItemAsync(SAHIP);
  },

  // Kodlu girişten sonra: PIN aynı hesaba ve aynı şifre sürümüne aitse korunur (ve kilit açılır, kod zaten doğrulandı).
  // Başka hesap ya da şifre değişmişse PIN silinir, yeni PIN istenir. Dönen: PIN korundu mu.
  async girisSonrasi(pinAnahtari: string): Promise<boolean> {
    const ayni = (await SecureStore.getItemAsync(SAHIP)) === pinAnahtari && (await kilit.pinVarMi());
    if (ayni) {
      await SecureStore.setItemAsync(HATA, '0');
      acik = true;
      return true;
    }
    await kilit.sil();
    await SecureStore.setItemAsync(SAHIP, pinAnahtari);
    return false;
  },

  acikMi: () => acik,
  kilitle: () => {
    acik = false;
  },
};
