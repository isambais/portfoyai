import { t as tx, YEREL } from '@/i18n';
// UC-32 · FR-081–083: Ajan laboratuvarı.
// Her deney 5 seed ile (5 kez sıfırdan) eğitilmiş gibi düşünülür. Seed sonuçları sahte (mock),
// ama ortalama, standart sapma ve p-değeri bu 5 sayıdan GERÇEKTEN hesaplanır.

export type PeriodKey = 'test' | 'kriz2018' | 'kur2021';
export type MetricKey = 'ret' | 'sharpe' | 'sortino' | 'dd';

export const PERIODS: { key: PeriodKey; label: string; sub: string }[] = [
  { key: 'test', label: tx('Test dönemi'), sub: tx('2024–2026 · model bu yılları hiç görmedi') },
  { key: 'kriz2018', label: tx('2018 kur krizi'), sub: tx('Ağu 2018 – Haz 2019') },
  { key: 'kur2021', label: tx('2021 kur şoku'), sub: tx('Eyl 2021 – Mar 2022') },
];

export const METRICS: { key: MetricKey; label: string; tech: string; higherBetter: boolean; info: string }[] = [
  { key: 'ret', label: tx('Yıllık getiri'), tech: tx('Getiri'), higherBetter: true, info: tx('Yılda ortalama yüzde kaç kazandırdı.') },
  { key: 'sharpe', label: tx('Riske göre kazanç'), tech: tx('Riske göre'), higherBetter: true, info: tx('Aldığı her birim risk için ne kadar ekstra kazandırdı. 1’in üstü iyi.') },
  { key: 'sortino', label: tx('Düşüş riskine göre'), tech: tx('Düşüşe göre'), higherBetter: true, info: tx('Riske göre kazanç gibi, ama sadece düşüşleri risk sayar. Yükseliş kimseyi üzmez.') },
  { key: 'dd', label: tx('En kötü düşüş'), tech: tx('Maks. düşüş'), higherBetter: true, info: tx('Zirveden sonraki en büyük kayıp. Sıfıra yakın olması iyi.') },
];

export type Experiment = {
  id: string;
  name: string; // sade ad
  what: string; // ne değişti (bir cümle)
  tags: string[]; // teknik etiketler
  kind: 'model' | 'baseline';
  base: Record<MetricKey, number>; // test dönemi ortalaması
  spread: number; // seed'ler arası oynama (0 = deterministik yöntem)
  crisisGuard: number; // kriz dönemlerinde ne kadar iyi korur (0–1)
};

export const EXPERIMENTS: Experiment[] = [
  { id: 'full', name: tx('Tam model'), what: tx('Uygulamada kullanılan model'), tags: [tx('Yöntem A'), tx('Açıklanabilir'), tx('Ön eğitimli')], kind: 'model', base: { ret: 38, sharpe: 1.12, sortino: 0, dd: -9 }, spread: 0.06, crisisGuard: 0.8 },
  { id: 'sac', name: tx('B yöntemiyle öğrenmiş'), what: tx('Başka bir deneme-yanılma yöntemiyle öğrendi'), tags: [tx('Yöntem B'), tx('Açıklanabilir'), tx('Ön eğitimli')], kind: 'model', base: { ret: 36, sharpe: 1.03, sortino: 0, dd: -11 }, spread: 0.09, crisisGuard: 0.7 },
  { id: 'td3', name: tx('C yöntemiyle öğrenmiş'), what: tx('Üçüncü bir deneme-yanılma yöntemiyle öğrendi'), tags: [tx('Yöntem C'), tx('Açıklanabilir'), tx('Ön eğitimli')], kind: 'model', base: { ret: 34, sharpe: 0.96, sortino: 0, dd: -12 }, spread: 0.1, crisisGuard: 0.65 },
  { id: 'nossl', name: tx('Ön eğitimsiz'), what: tx('Fiyat geçmişini önceden öğrenme adımı çıkarıldı'), tags: [tx('Yöntem A'), tx('Açıklanabilir'), tx('Ön eğitimsiz')], kind: 'model', base: { ret: 31, sharpe: 0.84, sortino: 0, dd: -14 }, spread: 0.08, crisisGuard: 0.55 },
  { id: 'mlp', name: tx('Basit karar katmanı'), what: tx('Kararını açıklayamayan basit bir katman kullanıldı'), tags: [tx('Yöntem A'), tx('Basit karar'), tx('Ön eğitimli')], kind: 'model', base: { ret: 37, sharpe: 1.08, sortino: 0, dd: -10 }, spread: 0.07, crisisGuard: 0.75 },
  { id: 'esit', name: tx('Eşit böl'), what: tx('Karşılaştırma: parayı eşit böler'), tags: [tx('Eşit')], kind: 'baseline', base: { ret: 27, sharpe: 0.55, sortino: 0, dd: -17 }, spread: 0, crisisGuard: 0.35 },
  { id: 'mark', name: tx('Klasik yöntem'), what: tx('Karşılaştırma: risk dengeleme formülü'), tags: [tx('Klasik')], kind: 'baseline', base: { ret: 29, sharpe: 0.68, sortino: 0, dd: -14 }, spread: 0, crisisGuard: 0.45 },
  { id: 'xu', name: tx('Sadece borsa'), what: tx('Karşılaştırma: tüm para BIST 100’de'), tags: ['BIST 100'], kind: 'baseline', base: { ret: 30, sharpe: 0.35, sortino: 0, dd: -26 }, spread: 0, crisisGuard: 0 },
];

// ── İstatistik yardımcıları ─────────────────────────────────────────────
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
// Örneklem standart sapması (n − 1 ile bölünür, 5 seed az olduğu için)
const sd = (xs: number[]) => {
  const m = mean(xs);
  return xs.length < 2 ? 0 : Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

// ln Γ(x) — Lanczos yaklaşımı (t dağılımı için gerekli)
function lnGamma(x: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

// Student-t dağılımında P(|T| > t): 0'dan t'ye yoğunluğu Simpson kuralıyla toplarız
function twoSidedP(t: number, df: number): number {
  const k = Math.exp(lnGamma((df + 1) / 2) - lnGamma(df / 2)) / Math.sqrt(df * Math.PI);
  const pdf = (x: number) => k * Math.pow(1 + (x * x) / df, -(df + 1) / 2);
  const T = Math.abs(t);
  const n = 200;
  const h = T / n;
  let s = pdf(0) + pdf(T);
  for (let i = 1; i < n; i++) s += pdf(i * h) * (i % 2 ? 4 : 2);
  const area = (s * h) / 3; // P(0 < T < t)
  return Math.max(0, Math.min(1, 1 - 2 * area));
}

/**
 * Welch t-testi: iki grubun ortalaması gerçekten farklı mı, yoksa şans mı?
 *   t = (m1 − m2) / √(s1²/n1 + s2²/n2)
 *   p < 0,05 → "fark anlamlı" (şansla bu kadar fark çıkma ihtimali %5'ten az)
 */
export function welchP(a: number[], b: number[]): number {
  const va = sd(a) ** 2 / a.length;
  const vb = sd(b) ** 2 / b.length;
  if (va + vb === 0) return mean(a) === mean(b) ? 1 : 0;
  const t = (mean(a) - mean(b)) / Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  return twoSidedP(t, df);
}

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

export type Stat = { mean: number; sd: number; seeds: number[] };
export type LabRow = { exp: Experiment; stats: Record<MetricKey, Stat>; pVsFull: number | null };

// Bir dönem için tüm deneylerin 5 seed sonucunu üret ve özetle
// Bir deneyin 5 seed sonucunu üret ve özetle (salt: her deneyin kendi "şans" dizisi)
function simulate(exp: Experiment, period: PeriodKey, salt: number): Record<MetricKey, Stat> {
  const crisis = period !== 'test';
  const rnd = seeded(101 + salt * 13 + (period === 'test' ? 0 : period === 'kriz2018' ? 500 : 900));
  const nSeeds = exp.kind === 'model' ? 5 : 1;
  const per: Record<MetricKey, number[]> = { ret: [], sharpe: [], sortino: [], dd: [] };
  for (let s = 0; s < nSeeds; s++) {
    const z = (rnd() - 0.5) * 2; // −1..1
    // Krizde: getiri düşer, düşüş derinleşir; iyi koruyan model daha az etkilenir
    const hit = crisis ? 1 - exp.crisisGuard : 0;
    const sharpe = exp.base.sharpe - (crisis ? 0.9 * hit + 0.15 : 0) + z * exp.spread * 1.6;
    const ret = exp.base.ret - (crisis ? 30 * hit + 6 : 0) + z * exp.spread * 40;
    const dd = Math.min(-1, exp.base.dd * (crisis ? 1.15 + 0.5 * hit : 1) + z * exp.spread * 15);
    per.sharpe.push(sharpe);
    per.ret.push(ret);
    per.dd.push(dd);
    per.sortino.push(sharpe * (1.35 + 0.25 * exp.crisisGuard)); // aşağı oynaması az olan modelde Sortino daha yüksek
  }
  return Object.fromEntries(
    (Object.keys(per) as MetricKey[]).map((k) => [k, { mean: mean(per[k]), sd: sd(per[k]), seeds: per[k] }]),
  ) as Record<MetricKey, Stat>;
}

export function runLab(period: PeriodKey): LabRow[] {
  const rows: LabRow[] = EXPERIMENTS.map((exp, ei) => ({ exp, stats: simulate(exp, period, ei), pVsFull: null }));
  // FR-082: her model deneyini tam modelle karşılaştır (Sharpe üzerinden)
  const full = rows.find((r) => r.exp.id === 'full')!;
  for (const r of rows) if (r.exp.kind === 'model' && r !== full) r.pVsFull = welchP(full.stats.sharpe.seeds, r.stats.sharpe.seeds);
  return rows;
}

// ── "Kendi modelini kur": 3 algoritma × 2 karar katmanı × SSL açık/kapalı = 12 model ──
// Hepsi önceden (GPU'da) eğitilmiş varsayılır; telefon sadece hazır sonucu getirir.
export type Alg = 'ppo' | 'sac' | 'td3';
export type Layer = 'kan' | 'mlp';
export type Combo = { alg: Alg; layer: Layer; ssl: boolean };

export const FULL_COMBO: Combo = { alg: 'ppo', layer: 'kan', ssl: true };
export const ALG_LABEL: Record<Alg, string> = { ppo: tx('Yöntem A'), sac: tx('Yöntem B'), td3: tx('Yöntem C') };
export const comboTags = (c: Combo) => [ALG_LABEL[c.alg], c.layer === 'kan' ? tx('Açıklanabilir') : tx('Basit karar'), c.ssl ? tx('Ön eğitimli') : tx('Ön eğitimsiz')];
export const comboKey = (c: Combo) => `${c.alg}-${c.layer}-${c.ssl ? 'ssl' : 'nossl'}`;
export const isFull = (c: Combo) => comboKey(c) === comboKey(FULL_COMBO);

// Laboratuvardaki hazır deneyler hangi kombinasyona denk geliyor? (aynı sonucu göstermek için)
const KNOWN: Record<string, string> = {
  'ppo-kan-ssl': 'full',
  'sac-kan-ssl': 'sac',
  'td3-kan-ssl': 'td3',
  'ppo-kan-nossl': 'nossl',
  'ppo-mlp-ssl': 'mlp',
};
export const comboOf = (expId: string): Combo | null => {
  const k = Object.entries(KNOWN).find(([, id]) => id === expId)?.[0];
  if (!k) return null;
  const [alg, layer, ssl] = k.split('-');
  return { alg: alg as Alg, layer: layer as Layer, ssl: ssl === 'ssl' };
};

// Her parçanın tam modele göre "cezası" (geri kalanı tam modelle aynı)
const PEN = {
  alg: { ppo: [0, 0, 0, 0, 0], sac: [0.09, 2, 2, 0.03, 0.1], td3: [0.17, 4, 3, 0.04, 0.15] },
  layer: { kan: [0, 0, 0, 0, 0], mlp: [0.05, 1.5, 1, 0.01, 0.05] },
  ssl: { on: [0, 0, 0, 0, 0], off: [0.27, 7, 5, 0.02, 0.25] },
} as const; // [sharpe, getiri, düşüş, oynama, kriz koruması]

export function comboExperiment(c: Combo): Experiment {
  const known = EXPERIMENTS.find((e) => e.id === KNOWN[comboKey(c)]);
  if (known) return known;
  const p = [PEN.alg[c.alg], PEN.layer[c.layer], PEN.ssl[c.ssl ? 'on' : 'off']];
  const sum = (i: number) => p.reduce((a, x) => a + x[i], 0);
  const full = EXPERIMENTS[0];
  return {
    id: comboKey(c),
    name: tx('Senin modelin'),
    what: comboTags(c).join(' + '),
    tags: comboTags(c),
    kind: 'model',
    base: { ret: full.base.ret - sum(1), sharpe: full.base.sharpe - sum(0), sortino: 0, dd: full.base.dd - sum(2) },
    spread: full.spread + sum(3),
    crisisGuard: full.crisisGuard - sum(4),
  };
}

export function runCombo(c: Combo, period: PeriodKey): LabRow {
  const exp = comboExperiment(c);
  const idx = EXPERIMENTS.indexOf(exp);
  // Hazır deneyse aynı "şans" dizisini kullan → kartlardaki sonuçla birebir aynı çıkar
  const salt = idx >= 0 ? idx : 20 + ['ppo', 'sac', 'td3'].indexOf(c.alg) * 4 + (c.layer === 'mlp' ? 2 : 0) + (c.ssl ? 0 : 1);
  const stats = simulate(exp, period, salt);
  const fullStats = simulate(EXPERIMENTS[0], period, 0);
  return { exp, stats, pVsFull: isFull(c) ? null : welchP(fullStats.sharpe.seeds, stats.sharpe.seeds) };
}

// ── FR-083: modelin en kötü 5 ayı (o aydaki dağılımıyla) ────────────────
export type WorstMonth = { month: string; ret: number; note: string; alloc: { hisse: number; altin: number; doviz: number; mevduat: number } };

export const WORST_MONTHS: Record<PeriodKey, WorstMonth[]> = {
  test: [
    { month: tx('Mar 2025'), ret: -6.8, note: tx('Siyasi belirsizlik, borsa sert düştü'), alloc: { hisse: 45, altin: 15, doviz: 10, mevduat: 30 } },
    { month: tx('Ağu 2024'), ret: -4.9, note: tx('Küresel satış dalgası'), alloc: { hisse: 50, altin: 12, doviz: 8, mevduat: 30 } },
    { month: tx('Eki 2025'), ret: -3.7, note: tx('Faiz beklentisi değişti'), alloc: { hisse: 40, altin: 20, doviz: 10, mevduat: 30 } },
    { month: tx('Haz 2024'), ret: -2.9, note: tx('Altın geri çekildi'), alloc: { hisse: 35, altin: 25, doviz: 10, mevduat: 30 } },
    { month: tx('Oca 2026'), ret: -2.2, note: tx('Yıl başı kâr satışları'), alloc: { hisse: 42, altin: 18, doviz: 10, mevduat: 30 } },
  ],
  kriz2018: [
    { month: tx('Ağu 2018'), ret: -8.4, note: tx('Kur krizi zirvesi'), alloc: { hisse: 40, altin: 20, doviz: 15, mevduat: 25 } },
    { month: tx('Eyl 2018'), ret: -3.1, note: tx('Faiz 6,25 puan artırıldı'), alloc: { hisse: 22, altin: 30, doviz: 23, mevduat: 25 } },
    { month: tx('Mar 2019'), ret: -2.6, note: tx('Seçim öncesi kur dalgalanması'), alloc: { hisse: 25, altin: 28, doviz: 22, mevduat: 25 } },
    { month: tx('Eki 2018'), ret: -1.4, note: tx('Borsa dipte yatay'), alloc: { hisse: 20, altin: 32, doviz: 23, mevduat: 25 } },
    { month: tx('May 2019'), ret: -1.1, note: tx('İkinci kur dalgası'), alloc: { hisse: 24, altin: 30, doviz: 21, mevduat: 25 } },
  ],
  kur2021: [
    { month: tx('Kas 2021'), ret: -5.2, note: tx('Faiz indirimiyle kur fırladı'), alloc: { hisse: 42, altin: 18, doviz: 10, mevduat: 30 } },
    { month: tx('Ara 2021'), ret: -4.6, note: tx('Kur şoku ve sert geri dönüş'), alloc: { hisse: 30, altin: 25, doviz: 20, mevduat: 25 } },
    { month: tx('Şub 2022'), ret: -2.0, note: tx('Savaş haberleri'), alloc: { hisse: 28, altin: 27, doviz: 20, mevduat: 25 } },
    { month: tx('Eyl 2021'), ret: -1.7, note: tx('Beklenmedik faiz indirimi'), alloc: { hisse: 45, altin: 15, doviz: 10, mevduat: 30 } },
    { month: tx('Oca 2022'), ret: -0.9, note: tx('KKM sonrası belirsizlik'), alloc: { hisse: 32, altin: 24, doviz: 19, mevduat: 25 } },
  ],
};

// ── "O ay AI ne yaptı?" ─────────────────────────────────────────────────
// Her kötü ay için kısa bir hikâye: ajanlar ne düşündü, AI ne yaptı, sonradan bakınca ne daha iyi olurdu.
export type Stance = 'olumlu' | 'nötr' | 'olumsuz';
export type MonthStory = {
  agents: { key: 'Trend' | 'Makro' | 'Haber' | 'Risk'; stance: Stance; text: string }[];
  did: string; // AI o ay ne yaptı
  hindsight: { text: string; ret: number }; // sonradan bakınca daha iyi seçenek ve tahmini sonucu
  lesson: string; // bu aydan çıkan ders
};

export function monthStory(w: WorstMonth): MonthStory {
  const stocksHigh = w.alloc.hisse >= 40;
  const safe = w.alloc.altin + w.alloc.doviz;
  // Sonradan bakınca: hisseyi %20'ye indirip farkı altına koysaydı
  const cut = Math.max(0, w.alloc.hisse - 20);
  const better = w.ret * ((w.alloc.hisse - cut * 0.85) / w.alloc.hisse);
  const kur = /kur|faiz|KKM/i.test(w.note);
  return {
    agents: [
      {
        key: 'Trend',
        stance: stocksHigh ? 'olumlu' : 'nötr',
        text: stocksHigh ? tx('Önceki aylardaki yükselişin süreceğini düşündü.') : tx('Belirgin bir yön görmedi.'),
      },
      {
        key: 'Makro',
        stance: kur ? 'olumsuz' : 'nötr',
        text: kur ? tx('Kur ve faiz baskısının arttığını gördü.') : tx('Ekonomide belirgin bir değişiklik görmedi.'),
      },
      {
        key: 'Haber',
        stance: 'olumsuz',
        text: tx('Haberler kötüleşti: {a}. Ama sinyal ay ortasında geldi.', { a: w.note.toLocaleLowerCase(YEREL) }),
      },
      {
        key: 'Risk',
        stance: stocksHigh ? 'olumsuz' : 'nötr',
        text: stocksHigh ? tx('Hisse payını azaltmayı önerdi, ama diğer ajanlar ağır bastı.') : tx('Riski kabul edilebilir buldu.'),
      },
    ],
    did: stocksHigh
      ? tx('Hisse payını %{a} tuttu; korunma (altın + döviz) %{b} kaldı.', { a: w.alloc.hisse, b: safe })
      : tx('Hisse payı zaten düşüktü (%{a}); korunma (altın + döviz) %{b} idi.', { a: w.alloc.hisse, b: safe }),
    hindsight: {
      text: cut > 0 ? tx('Hisseyi %20\'ye indirip farkı altına koysaydı') : tx('Bu ay daha iyisini yapmak zordu; dağılım zaten temkinliydi'),
      ret: cut > 0 ? better : w.ret,
    },
    lesson: stocksHigh
      ? tx('Trend ajanı geçmiş yükselişe fazla güvendi. Haber ve Risk ajanlarının uyarısı daha erken dikkate alınabilirdi.')
      : tx('Kayıp, ani bir şoktan geldi. Model zaten temkinliydi; bu tür ayları tamamen önlemek mümkün değil.'),
  };
}
