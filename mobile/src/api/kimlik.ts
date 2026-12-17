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
};

type Mesaj = { mesaj: string };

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
    await kilit.sil(); // her kodlu girişte PIN yeniden belirlenir (önceki hesabın PIN'i kalmasın)
    portfoyleriSifirla(); // önceki hesabın portföyleri bellekte kalmasın
    bekleyen.sifre = '';
    return t;
  },

  ben: () => api<Ben>('/api/v1/auth/ben', { yetkili: true }),

  async cikis() {
    const y = await oturum.yenileme();
    if (y) await api('/api/v1/auth/cikis', { yontem: 'POST', govde: { yenileme_token: y } }).catch(() => undefined);
    await oturum.temizle();
    await kilit.sil();
    portfoyleriSifirla();
  },
};
