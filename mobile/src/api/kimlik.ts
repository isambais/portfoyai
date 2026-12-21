// Kimlik uç noktaları (backend/app/api/kimlik.py) — UC-01, UC-02 · FR-001–010
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api } from '@/api/istemci';
import { kilit } from '@/api/kilit';
import { oturum, type Tokenlar } from '@/api/oturum';
import { portfoyleriSifirla } from '@/hooks/use-portfoyler';

export type Ben = {
  id: string;
  ad_soyad: string;
  eposta: string;
  telefon: string; // maskeli
  eposta_dogrulandi: boolean;
  rol: string;
  risk_profili: string;
  dil: string;
  tema: string;
  pin_anahtari: string; // FR-138: aynı hesap + aynı şifre sürümü → telefondaki PIN korunur
};

type Mesaj = { mesaj: string };
export type RiskProfilKodu = 'temkinli' | 'dengeli' | 'cesur';
export type RiskDurumu = {
  profil: RiskProfilKodu;
  gecmis: { profil: RiskProfilKodu; puan: number; tarih: string }[];
};

// Giriş kodunu yeniden göndermek için backend şifreyi tekrar ister. Şifre YALNIZ bellekte, kod girilene kadar
// tutulur; diske yazılmaz ve giriş bitince silinir.
const bekleyen = { kimlik: '', sifre: '' };

const POST = (yol: string, govde: unknown) => api<Mesaj>(yol, { yontem: 'POST', govde });

export const kimlikApi = {
  kayit: (b: { ad_soyad: string; eposta: string; telefon: string; sifre: string; kvkk_onay: boolean; tavsiye_degil_onay: boolean }) =>
    api<{ kullanici_id: string; mesaj: string }>('/api/v1/auth/kayit', { yontem: 'POST', govde: b }),

  kayitDogrula: (eposta: string, kod: string) => POST('/api/v1/auth/kayit/dogrula', { eposta, kod }),
  kayitKodTekrar: (eposta: string) => POST('/api/v1/auth/kayit/kod-tekrar', { eposta }),

  async giris(kimlik: string, sifre: string) {
    const r = await POST('/api/v1/auth/giris', { kimlik, sifre });
    Object.assign(bekleyen, { kimlik, sifre });
    return r;
  },
  girisKodTekrar: () => POST('/api/v1/auth/giris', bekleyen),

  async girisDogrula(kimlik: string, kod: string) {
    const cihaz = `${Device.osName ?? Platform.OS} · ${Device.modelName ?? 'cihaz'}`.slice(0, 80);
    const t = await api<Tokenlar>('/api/v1/auth/giris/dogrula', { yontem: 'POST', govde: { kimlik, kod, cihaz } });
    await oturum.kaydet(t);
    // Aynı hesap ve şifre değişmemişse eski PIN korunur; başka hesap ya da şifre sıfırlandıysa yeni PIN istenir
    const pinKorundu = await kilit.girisSonrasi((await kimlikApi.ben()).pin_anahtari);
    portfoyleriSifirla(); // önceki hesabın portföyleri bellekte kalmasın
    bekleyen.sifre = '';
    return { ...t, pinKorundu };
  },

  // FR-011: şifre sıfırlama — kod → 10 dk'lık token → yeni şifre
  sifreSifirla: (kimlik: string) => POST('/api/v1/auth/sifre-sifirla', { kimlik }),
  sifirlamaDogrula: (kimlik: string, kod: string) =>
    api<{ sifirlama_token: string }>('/api/v1/auth/sifre-sifirla/dogrula', { yontem: 'POST', govde: { kimlik, kod } }),
  yeniSifre: (sifirlama_token: string, yeni_sifre: string) => POST('/api/v1/auth/sifre-sifirla/yeni', { sifirlama_token, yeni_sifre }),

  ben: () => api<Ben>('/api/v1/auth/ben', { yetkili: true }),
  riskProfili: () => api<RiskDurumu>('/api/v1/auth/risk-profili', { yetkili: true }),
  riskKaydet: (cevaplar: number[]) =>
    api<RiskDurumu>('/api/v1/auth/risk-profili', { yontem: 'POST', yetkili: true, govde: { cevaplar } }),

  // pinSil: 5 hatalı PIN gibi güvenlik çıkışlarında true. Normal çıkışta PIN telefonda kalır; aynı hesapla tekrar
  // girişte yeniden sorulmaz (başka hesap girerse zaten silinir).
  async cikis(pinSil = false) {
    const y = await oturum.yenileme();
    if (y) await api('/api/v1/auth/cikis', { yontem: 'POST', govde: { yenileme_token: y } }).catch(() => undefined);
    await oturum.temizle();
    if (pinSil) await kilit.sil();
    else kilit.kilitle();
    portfoyleriSifirla();
  },
};
