// Simülatör · Paramı nerede tutsam (backend/app/api/simulasyon.py): gerçek aylık fiyatlarla 6 seçenek
import { useEffect, useRef, useState } from 'react';

import { api, hataMetni } from '@/api/istemci';

export type NeredeSecenek = { key: string; name: string; note: string; nominal: number[]; real: number[] };
export type NeredeSonuc = {
  results: NeredeSecenek[];
  invested: number;
  investedReal: number;
  cpi: number[];
  months: number;
  baslangic: string;
  bitis: string;
  yillik_enflasyon: number | null;
};

export const simulasyonApi = {
  nerede: (baslangic: number, aylik: number, yil: number) =>
    api<NeredeSonuc>(`/api/v1/simulasyon/nerede?baslangic=${baslangic}&aylik=${aylik}&yil=${yil}`, { yetkili: true }),
};

// Rakam değiştikçe (yazarken her harfte değil, 400 ms durunca) yeniden hesaplatır; eski sonuç ekranda kalır
export function useNerede(baslangic: number, aylik: number, yil: number, gecerli: boolean) {
  const [sonuc, setSonuc] = useState<NeredeSonuc | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sira = useRef(0);
  useEffect(() => {
    if (!gecerli) return;
    const no = ++sira.current;
    setYukleniyor(true);
    const t = setTimeout(() => {
      simulasyonApi.nerede(baslangic, aylik, yil).then(
        (s) => {
          if (no !== sira.current) return;
          setSonuc(s);
          setHata(null);
          setYukleniyor(false);
        },
        (e) => {
          if (no !== sira.current) return;
          setHata(hataMetni(e));
          setYukleniyor(false);
        },
      );
    }, 400);
    return () => clearTimeout(t);
  }, [baslangic, aylik, yil, gecerli]);
  return { sonuc, yukleniyor, hata };
}

// ── Masraf hesapla (backend: /api/v1/simulasyon/masraf) ──
export type TurOrani = {
  kod: string;
  ad: string;
  komisyon: number;
  fark: number;
  ucret: number;
  stopaj: number;
  al_sat: boolean;
  ornek_getiri: number;
  getiri_kaynagi: string;
};
export type MasrafKalemi = { kod: 'commission' | 'spread' | 'fundFee' | 'stopaj'; ad: string; neden: string; tl: number };
export type MasrafSonucu = {
  tur: string;
  brut: number;
  net: number;
  toplam_masraf: number;
  kalemler: MasrafKalemi[];
  tur_sayisi: number;
  net_yillik: number;
  masraf_payi: number;
};
export type ParaBirimi = 'TRY' | 'USD' | 'EUR';
export type Masraf = { para: ParaBirimi; kur: number; sonuc: MasrafSonucu; sakin: MasrafSonucu | null; digerleri: MasrafSonucu[] };

export const masrafApi = {
  oranlar: () => api<{ gecerlilik: string; turler: TurOrani[] }>('/api/v1/simulasyon/masraf/oranlar', { yetkili: true }),
  hesapla: (tur: string, tutar: number, ay: number, brut: number, islem: number, para: ParaBirimi = 'TRY') =>
    api<Masraf>(`/api/v1/simulasyon/masraf?tur=${tur}&tutar=${tutar}&ay=${ay}&brut=${brut}&islem=${islem}&para=${para}`, { yetkili: true }),
};

export function useMasraf(tur: string, tutar: number, ay: number, brut: number, islem: number, gecerli: boolean, para: ParaBirimi = 'TRY') {
  const [sonuc, setSonuc] = useState<Masraf | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sira = useRef(0);
  useEffect(() => {
    if (!gecerli) return;
    const no = ++sira.current;
    setYukleniyor(true);
    const t = setTimeout(() => {
      masrafApi.hesapla(tur, tutar, ay, brut, islem, para).then(
        (s) => {
          if (no !== sira.current) return;
          setSonuc(s);
          setHata(null);
          setYukleniyor(false);
        },
        (e) => {
          if (no !== sira.current) return;
          setHata(hataMetni(e));
          setYukleniyor(false);
        },
      );
    }, 300);
    return () => clearTimeout(t);
  }, [tur, tutar, ay, brut, islem, gecerli, para]);
  return { sonuc, yukleniyor, hata };
}

// ── Ya şöyle yapsaydım? (backend: /api/v1/simulasyon/ikiz) ──
export type IkizVarlik = { kod: string; ad: string; grup: string };
export type IkizPortfoy = { portfoy_id: string | null; ad: string | null; deger: number; agirliklar: Record<string, number> };
export type IkizOlcu = { toplam: number; yillik: number; en_kotu: number; riske_gore: number };
export type IkizSeri = { degerler: number[]; olcu: IkizOlcu };
export type IkizSonuc = { aylar: string[]; deneme: IkizSeri; karsilastirma: IkizSeri | null };
export type Deneme = { id: string; ad: string; agirliklar: Record<string, number>; tarih: string };

const IK = '/api/v1/simulasyon/ikiz';
export const ikizApi = {
  varliklar: () => api<IkizVarlik[]>(`${IK}/varliklar`, { yetkili: true }),
  portfoy: (pid?: string | null) => api<IkizPortfoy>(`${IK}/portfoy${pid ? `?portfoy_id=${pid}` : ''}`, { yetkili: true }),
  hesapla: (agirliklar: Record<string, number>, karsilastir: Record<string, number>, yil: number, baslangic: number) =>
    api<IkizSonuc>(`${IK}/hesapla`, { yetkili: true, yontem: 'POST', govde: { agirliklar, karsilastir, yil, baslangic } }),
  denemeler: () => api<Deneme[]>(`${IK}/denemeler`, { yetkili: true }),
  kaydet: (ad: string, agirliklar: Record<string, number>) => api<Deneme>(`${IK}/denemeler`, { yetkili: true, yontem: 'POST', govde: { ad, agirliklar } }),
  sil: (id: string) => api<void>(`${IK}/denemeler/${id}`, { yetkili: true, yontem: 'DELETE' }),
};

// Dağılım değiştikçe (400 ms durunca) yeniden hesaplatır; eski sonuç ekranda kalır
export function useIkiz(agirliklar: Record<string, number>, karsilastir: Record<string, number> | null, yil: number, baslangic: number, gecerli: boolean) {
  const [sonuc, setSonuc] = useState<IkizSonuc | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sira = useRef(0);
  const anahtar = JSON.stringify([agirliklar, karsilastir, yil, baslangic]);
  useEffect(() => {
    if (!gecerli || !karsilastir) return;
    const no = ++sira.current;
    setYukleniyor(true);
    const t = setTimeout(() => {
      ikizApi.hesapla(agirliklar, karsilastir, yil, baslangic).then(
        (s) => {
          if (no !== sira.current) return;
          setSonuc(s);
          setHata(null);
          setYukleniyor(false);
        },
        (e) => {
          if (no !== sira.current) return;
          setHata(hataMetni(e));
          setYukleniyor(false);
        },
      );
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar, gecerli]);
  return { sonuc, yukleniyor, hata };
}

// ── Stres testi (backend: /api/v1/simulasyon/stres) ──
export type Faktor = 'usd' | 'gold' | 'bist' | 'rate';
export type Sok = Record<Faktor, number>;
export type StresSenaryo = { id: string; baslik: string; aciklama: string; ikon: string; sok: Sok; gecmis: boolean; baslangic: string | null; bitis: string | null };
export type StresVarlik = {
  kod: string;
  ad: string;
  deger: number;
  yuzde: number;
  tl: number;
  parcalar: Sok;
  duyarlilik: Sok;
  kaynak: 'tanim' | 'gecmis' | 'varsayim';
  gercek: number | null;
};
export type StresSonuc = {
  varliklar: StresVarlik[];
  toplam_tl: number;
  toplam_yuzde: number;
  sonra: number;
  ay: number;
  gercek_tl: number | null;
  gercek_yuzde: number | null;
  gercek_eksik: string[];
};

const ST = '/api/v1/simulasyon/stres';
export const stresApi = {
  senaryolar: () => api<StresSenaryo[]>(`${ST}/senaryolar`, { yetkili: true }),
  hesapla: (agirliklar: Record<string, number>, deger: number, sok: Sok, donem: string | null) =>
    api<StresSonuc>(`${ST}/hesapla`, { yetkili: true, yontem: 'POST', govde: { agirliklar, deger, sok, donem } }),
};

// Şok değiştikçe (300 ms durunca) yeniden hesaplatır; eski sonuç ekranda kalır
export function useStres(agirliklar: Record<string, number> | null, deger: number, sok: Sok, donem: string | null) {
  const [sonuc, setSonuc] = useState<StresSonuc | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sira = useRef(0);
  const anahtar = JSON.stringify([agirliklar, deger, sok, donem]);
  useEffect(() => {
    if (!agirliklar) return;
    const no = ++sira.current;
    setYukleniyor(true);
    const t = setTimeout(() => {
      stresApi.hesapla(agirliklar, deger, sok, donem).then(
        (s) => {
          if (no !== sira.current) return;
          setSonuc(s);
          setHata(null);
          setYukleniyor(false);
        },
        (e) => {
          if (no !== sira.current) return;
          setHata(hataMetni(e));
          setYukleniyor(false);
        },
      );
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar]);
  return { sonuc, yukleniyor, hata };
}

// ── AI geçmişte işe yarar mıydı? (backend: /api/v1/simulasyon/gecmis) ──
export type GecmisKod = 'ai' | 'klasik' | 'esit' | 'xu100';
export type GecmisOlcu = { toplam: number; yillik: number; en_kotu: number; riske_gore: number; islem: number };
export type GecmisStrateji = { kod: GecmisKod; ad: string; degerler: number[]; olcu: GecmisOlcu; yillar: Record<string, number> };
export type GecmisPay = { kod: string; ad: string; ortalama: number; son: number };
export type GecmisSonuc = {
  tarihler: string[];
  stratejiler: GecmisStrateji[];
  ai_dagilim: GecmisPay[];
  ai_disi: string[];
  ai_not: string | null;
  baslangic: string;
  bitis: string;
};
export const gecmisApi = {
  calistir: (varliklar: string[], baslangic: number, bitis: number, masraf: boolean, tutar: number) =>
    api<GecmisSonuc>('/api/v1/simulasyon/gecmis/calistir', { yetkili: true, yontem: 'POST', govde: { varliklar, baslangic, bitis, masraf, tutar } }),
};

// ── Ajan laboratuvarı (backend: /api/v1/simulasyon/lab) ──
export type LabDonem = 'test' | 'dogrulama' | 'egitim';
export type LabPara = 'USD' | 'reel_TL' | 'nominal_TL';
export type LabOlcuKod = 'getiri' | 'sharpe' | 'sortino' | 'dusus' | 'devir';
export type LabIst = { ort: number; sd: number; seedler: number[] };
export type LabDeney = {
  kod: string;
  ad: string;
  aciklama: string;
  tur: 'model' | 'karsilastirma';
  yontem: 'ppo' | 'sac' | 'td3' | null;
  katman: 'kan' | 'mlp' | null;
  on_egitim: boolean | null;
  uygulamada: boolean;
  olcu: Record<LabOlcuKod, LabIst>;
  p: number | null;
};
export type LabSonuc = {
  donem: LabDonem;
  donem_ad: string;
  aralik: string;
  not_: string;
  para: LabPara;
  deneyler: LabDeney[];
  ezber: { kod: string; ad: string; egitim: number; dogrulama: number; test: number }[];
  bant: { kod: string; ad: string; deney: string; sharpe: number; sd: number; devir: number }[];
  on_egitim: { ad: string; sharpe: number; sd: number }[];
  kapi: { gecti: boolean; sartlar: { ad: string; deger: string; sinir: string; gecti: boolean }[] } | null;
};
export type KotuAy = { ay: string; getiri: number; borsa: number | null; esit: number | null; dagilim: Record<string, number> };
export type KotuAylar = { aylar: KotuAy[]; varlik_sayisi: number; baslangic: string; bitis: string };
export const labApi = {
  getir: (donem: LabDonem, para: LabPara) => api<LabSonuc>(`/api/v1/simulasyon/lab?donem=${donem}&para=${para}`, { yetkili: true }),
  kotuAylar: () => api<KotuAylar>('/api/v1/simulasyon/lab/kotu-aylar', { yetkili: true }),
};

// ── Son denemeler (Simülatör ana sayfası; backend: /api/v1/simulasyon/son-denemeler) ──
export type SonArac = 'stres' | 'backtest' | 'ikiz' | 'nerede' | 'masraf';
export type SonDeneme = { id: string; arac: SonArac; baslik: string; ayar: Record<string, unknown>; ozet: string | null; tarih: string };
const SD = '/api/v1/simulasyon/son-denemeler';
export const sonApi = {
  liste: (limit = 6) => api<SonDeneme[]>(`${SD}?limit=${limit}`, { yetkili: true }),
  // Kayıt düşmek ekranın işini engellemesin: hata olursa sessizce geçilir
  yaz: (arac: SonArac, baslik: string, ayar: Record<string, unknown>, ozet?: string | null) =>
    api<SonDeneme>(SD, { yetkili: true, yontem: 'POST', govde: { arac, baslik: baslik.slice(0, 60), ayar, ozet: ozet ?? null } }).catch(() => null),
  sil: (id: string) => api<void>(`${SD}/${id}`, { yetkili: true, yontem: 'DELETE' }),
};
