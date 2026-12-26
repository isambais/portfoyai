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
  telefon_dogrulandi: boolean;
  rol: string;
  risk_profili: string;
  dil: string;
  tema: string;
  pin_anahtari: string; // FR-138: aynı hesap + aynı şifre sürümü → telefondaki PIN korunur
  uye_tarihi?: string | null;
  kvkk_surum?: string | null; // onaylanan son KVKK metni sürümü
  kvkk_tarih?: string | null;
  iki_adim?: boolean; // her girişte kod istenir
  foto?: string | null; // profil görseli (data URL) — yoksa baş harf gösterilir
};

type Mesaj = { mesaj: string };
// Güvenlik paneli: açık oturumlar (her cihaz bir satır; bu cihaz işaretli)
// Gizlilik tercihleri (KVKK açık rıza): hepsi varsayılan kapalı
export type Gizlilik = { tutarlari_gizle: boolean; kullanim_istatistigi: boolean; modele_katki: boolean; kampanya_eposta: boolean; guncelleme: string | null };
export type Oturum = { id: string; cihaz: string | null; son_kullanim: string; bu_cihaz: boolean };
export type RiskProfilKodu = 'temkinli' | 'dengeli' | 'cesur';
export type RiskCevabi = { soru: string; cevap: string };
export type RiskKaydi = {
  id: string;
  profil: RiskProfilKodu;
  puan: number;
  tarih: string;
  kaynak?: 'ai' | 'sabit' | null; // soruları kim hazırladı
  detay?: RiskCevabi[] | null; // eski kayıtlarda yok
};
export type RiskDurumu = { profil: RiskProfilKodu; gecmis: RiskKaydi[] };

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
  // Profil görseli: telefonda 512 piksele küçültülmüş JPEG, base64 (backend en çok 400 KB kabul eder)
  // FR-012: hesabındaki tüm kişisel veriler tek JSON (gizli alanlar hariç)
  verilerim: () => api<{ ozet: Record<string, number> } & Record<string, unknown>>('/api/v1/auth/verilerim', { yetkili: true }),
  // FR-013: hesabı kalıcı sil (şifre + "SİL" onayı); sonra telefondaki oturum ve PIN temizlenir
  async hesapSil(sifre: string, onay: string) {
    await api<void>('/api/v1/auth/hesap-sil', { yontem: 'POST', yetkili: true, govde: { sifre, onay } });
    await oturum.temizle();
    await kilit.sil();
    portfoyleriSifirla();
  },
  gizlilik: () => api<Gizlilik>('/api/v1/auth/gizlilik', { yetkili: true }),
  gizlilikGuncelle: (d: Partial<Omit<Gizlilik, 'guncelleme'>>) => api<Gizlilik>('/api/v1/auth/gizlilik', { yontem: 'PATCH', yetkili: true, govde: d }),
  oturumlar: () => api<Oturum[]>('/api/v1/auth/oturumlar', { yetkili: true }),
  oturumKapat: (id: string) => api<Oturum[]>(`/api/v1/auth/oturumlar/${id}`, { yontem: 'DELETE', yetkili: true }),
  digerleriniKapat: () => api<Oturum[]>('/api/v1/auth/oturumlar/digerleri-kapat', { yontem: 'POST', yetkili: true }),
  sifreDegistir: (eski_sifre: string, yeni_sifre: string) =>
    api<Mesaj>('/api/v1/auth/sifre-degistir', { yontem: 'POST', yetkili: true, govde: { eski_sifre, yeni_sifre } }),
  fotoYukle: (veri: string) => api<Ben>('/api/v1/auth/ben/foto', { yontem: 'PUT', yetkili: true, govde: { veri } }),
  fotoSil: () => api<Ben>('/api/v1/auth/ben/foto', { yontem: 'DELETE', yetkili: true }),
  dilGuncelle: (d: 'tr' | 'en' | 'ar') => api<Ben>('/api/v1/auth/ben', { yontem: 'PATCH', yetkili: true, govde: { dil: d } }),
  adGuncelle: (ad_soyad: string) => api<Ben>('/api/v1/auth/ben', { yontem: 'PATCH', yetkili: true, govde: { ad_soyad } }),
  telefonKodu: () => api<Mesaj>('/api/v1/auth/telefon/kod', { yontem: 'POST', yetkili: true }),
  telefonDogrula: (kod: string) =>
    api<Mesaj>('/api/v1/auth/telefon/dogrula', { yontem: 'POST', govde: { kod }, yetkili: true }),
  riskProfili: () => api<RiskDurumu>('/api/v1/auth/risk-profili', { yetkili: true }),
  riskKaydet: (cevaplar: number[], detay?: RiskCevabi[], kaynak?: 'ai' | 'sabit' | null) =>
    api<RiskDurumu>('/api/v1/auth/risk-profili', { yontem: 'POST', yetkili: true, govde: { cevaplar, detay, kaynak: kaynak ?? undefined } }),
  riskSil: (id: string) => api<RiskDurumu>(`/api/v1/auth/risk-profili/${id}`, { yontem: 'DELETE', yetkili: true }),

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
