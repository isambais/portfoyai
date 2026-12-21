// Backend ile konuşan tek yer. Görevleri:
//  · adres: EXPO_PUBLIC_API_URL verilmişse o; yoksa Expo'nun çalıştığı bilgisayarın IP'si + :8000
//  · JSON gönder/al, 10 sn zaman aşımı
//  · backend'in hata gövdesini ({detail: "..."} ya da {detail: {mesaj, eksik}}) okunur bir mesaja çevir
//  · 401 gelirse yenileme token'ıyla BİR kez yenile ve isteği tekrarla (NFR-011); olmazsa giriş ekranına dön (FR-010)
import Constants from 'expo-constants';
import { router } from 'expo-router';

import { oturum, type Tokenlar } from '@/api/oturum';

function adres(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:8000`;
}

export const API = adres();

export class ApiHatasi extends Error {
  constructor(
    public durum: number,
    mesaj: string,
  ) {
    super(mesaj);
  }
}

function mesajCikar(govde: unknown, durum: number): string {
  const d = (govde as { detail?: unknown } | null)?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return 'Girilen bilgilerden biri geçersiz.'; // pydantic doğrulama hatası (422)
  if (d && typeof d === 'object') {
    const o = d as { mesaj?: string; eksik?: string[]; varliklar?: string[] };
    const liste = o.eksik ?? o.varliklar;
    return (o.mesaj ?? 'İstek reddedildi') + (liste?.length ? `: ${liste.join(', ')}` : '');
  }
  if (durum >= 500) return 'Sunucuda bir sorun oluştu. Biraz sonra tekrar dene.';
  return 'İstek tamamlanamadı.';
}

type Secenek = { yontem?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; govde?: unknown; yetkili?: boolean };

async function gonder(yol: string, { yontem = 'GET', govde, yetkili = false }: Secenek): Promise<Response> {
  const token = yetkili ? await oturum.erisim() : null;
  const iptal = new AbortController();
  const zaman = setTimeout(() => iptal.abort(), 10_000);
  try {
    return await fetch(API + yol, {
      method: yontem,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: govde === undefined ? undefined : JSON.stringify(govde),
      signal: iptal.signal,
    });
  } catch {
    throw new ApiHatasi(0, `Sunucuya ulaşılamadı (${API}). Telefon ve bilgisayar aynı Wi-Fi'da mı, backend açık mı?`);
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

export async function api<T = unknown>(yol: string, secenek: Secenek = {}): Promise<T> {
  let c = await gonder(yol, secenek);
  if (c.status === 401 && secenek.yetkili) {
    if (!yenileniyor) yenileniyor = tokenYenile().finally(() => (yenileniyor = null));
    if (await yenileniyor) {
      c = await gonder(yol, secenek);
    } else {
      router.replace({ pathname: '/giris', params: { sure: '1' } });
      throw new ApiHatasi(401, 'Oturumun sona erdi. Tekrar giriş yap.');
    }
  }
  if (c.status === 204) return undefined as T;
  const govde: unknown = await c.json().catch(() => null);
  if (!c.ok) throw new ApiHatasi(c.status, mesajCikar(govde, c.status));
  return govde as T;
}

export const hataMetni = (e: unknown) => (e instanceof Error ? e.message : 'Beklenmeyen bir hata oluştu.');
