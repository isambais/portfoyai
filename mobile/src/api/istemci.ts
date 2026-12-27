// Backend ile konuşan tek yer. Görevleri:
//  · adres: EXPO_PUBLIC_API_URL verilmişse o; yoksa Expo'nun çalıştığı bilgisayarın IP'si + :8000
//  · JSON gönder/al, 10 sn zaman aşımı (yavaş uçlar için `sure` ile uzatılabilir)
//  · backend'in hata gövdesini ({detail: "..."} ya da {detail: {mesaj, eksik}}) okunur bir mesaja çevir
//  · bağlantı yoksa / sunucu 502-504 / veritabanı yok (503): GET isteği 2 kez daha denenir (0,6 sn · 1,5 sn),
//    yine olmazsa uygulama genelindeki bağlantı paneli açılır (api/baglanti.ts)
//  · 401 gelirse yenileme token'ıyla BİR kez yenile ve isteği tekrarla (NFR-011); olmazsa giriş ekranına dön (FR-010)
import { dil, t } from '@/i18n';
import Constants from 'expo-constants';
import { router } from 'expo-router';

import { baglanti } from '@/api/baglanti';
import { oturum, type Tokenlar } from '@/api/oturum';

function adres(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:8000`;
}

export const API = adres();

// tur: baglanti (hiç yanıt yok) · zaman (yanıt gecikti) · sunucu (5xx) · istek (4xx: kullanıcının düzeltebileceği)
export type HataTuru = 'baglanti' | 'zaman' | 'sunucu' | 'istek';

export class ApiHatasi extends Error {
  constructor(
    public durum: number,
    mesaj: string,
    public tur: HataTuru = durum === 0 ? 'baglanti' : durum >= 500 ? 'sunucu' : 'istek',
  ) {
    super(mesaj);
  }
}

const bekle = (ms: number) => new Promise((c) => setTimeout(c, ms));
const GECICI = new Set([502, 503, 504]);   // sunucu geçici olarak yok: tekrar denemeye değer

function mesajCikar(govde: unknown, durum: number): string {
  const d = (govde as { detail?: unknown } | null)?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return t('Girilen bilgilerden biri geçersiz.'); // pydantic doğrulama hatası (422)
  if (d && typeof d === 'object') {
    const o = d as { mesaj?: string; eksik?: string[]; varliklar?: string[] };
    const liste = o.eksik ?? o.varliklar;
    return (o.mesaj ?? t('İstek reddedildi')) + (liste?.length ? `: ${liste.join(', ')}` : '');
  }
  if (GECICI.has(durum)) return t('Sunucu şu an yanıt vermiyor. Biraz sonra tekrar dene.');
  if (durum >= 500) return t('Sunucuda bir sorun oluştu. Biraz sonra tekrar dene.');
  return t('İstek tamamlanamadı.');
}

type Secenek = {
  yontem?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  govde?: unknown;
  yetkili?: boolean;
  sure?: number; // ms, varsayılan 15 sn (sunucu uyanana kadar 70 sn)
};

// Ücretsiz bulut sunucusu boştayken uyur ve ilk istekte ~50 sn'de uyanır: sunucudan ilk yanıt gelene kadar 70 sn beklenir,
// sonra 15 sn. Uygulama açılırken sunucuyu uyandırmak için de bir kez /health çağrılır (sunucuyuUyandir).
let isindi = false;
export function sunucuyuUyandir() {
  fetch(API + '/health').then(() => { isindi = true; }, () => {});
}

async function gonder(yol: string, { yontem = 'GET', govde, yetkili = false, sure }: Secenek): Promise<Response> {
  sure ??= isindi ? 15_000 : 70_000;
  const token = yetkili ? await oturum.erisim() : null;
  const iptal = new AbortController();
  const zaman = setTimeout(() => iptal.abort(), sure);
  try {
    return await fetch(API + yol, {
      method: yontem,
      headers: { 'Content-Type': 'application/json', 'Accept-Language': dil, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: govde === undefined ? undefined : JSON.stringify(govde),
      signal: iptal.signal,
    }).then((c) => {
      isindi = true;
      return c;
    });
  } catch {
    if (iptal.signal.aborted) throw new ApiHatasi(0, t('Sunucu geç yanıt verdi. Tekrar dene.'), 'zaman');
    throw new ApiHatasi(0, t('Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.'), 'baglanti');
  } finally {
    clearTimeout(zaman);
  }
}

// Aynı anda birkaç istek 401 alırsa yenileme yalnız bir kez yapılır (rotasyon: eski token ikinci kez çalışmaz)
let yenileniyor: Promise<boolean> | null = null;

async function tokenYenile(): Promise<boolean> {
  const y = await oturum.yenileme();
  if (!y) return false;
  const c = await gonder('/api/v1/auth/yenile', { yontem: 'POST', govde: { yenileme_token: y } });
  if (!c.ok) {
    await oturum.temizle();
    return false;
  }
  await oturum.kaydet((await c.json()) as Tokenlar);
  return true;
}

// Bağlantı hatasında GET'i kısa aralıklarla yeniden dener; sonuca göre bağlantı panelini açar/kapatır.
// Yazma istekleri (POST/PUT/...) iki kez gitmesin diye tekrarlanmaz.
async function dayanikliGonder(yol: string, secenek: Secenek): Promise<Response> {
  const tekrar = (secenek.yontem ?? 'GET') === 'GET' ? [600, 1500] : [];
  for (let i = 0; ; i++) {
    try {
      const c = await gonder(yol, secenek);
      if (GECICI.has(c.status) && i < tekrar.length) {
        await bekle(tekrar[i]);
        continue;
      }
      if (GECICI.has(c.status)) baglanti.kopukBildir('sunucu');
      else baglanti.tamamBildir();
      return c;
    } catch (e) {
      if (e instanceof ApiHatasi && e.tur === 'baglanti') {
        if (i < tekrar.length) {
          await bekle(tekrar[i]);
          continue;
        }
        baglanti.kopukBildir('internet');
      }
      throw e;
    }
  }
}

export async function api<T = unknown>(yol: string, secenek: Secenek = {}): Promise<T> {
  let c = await dayanikliGonder(yol, secenek);
  if (c.status === 401 && secenek.yetkili) {
    if (!yenileniyor) yenileniyor = tokenYenile().finally(() => (yenileniyor = null));
    if (await yenileniyor) {
      c = await dayanikliGonder(yol, secenek);
    } else {
      router.replace({ pathname: '/giris', params: { sure: '1' } });
      throw new ApiHatasi(401, t('Oturumun sona erdi. Tekrar giriş yap.'));
    }
  }
  if (c.status === 204) return undefined as T;
  const govde: unknown = await c.json().catch(() => null);
  if (!c.ok) throw new ApiHatasi(c.status, mesajCikar(govde, c.status));
  return govde as T;
}

export const hataMetni = (e: unknown) => (e instanceof Error ? e.message : t('Beklenmeyen bir hata oluştu.'));
