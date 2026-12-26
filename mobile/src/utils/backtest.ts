import { t } from '@/i18n';
// UC-29 · FR-072–074: sahte (mock) backtest motoru.
// Gerçekte bu hesap backend'de, eğitilmiş ajanla ve point-in-time veriyle yapılacak.
// Burada amaç: ekranın gösterdiği sayıların birbiriyle TUTARLI olması.

// Varlık kodu (ör. 'THYAO', 'ALTIN', 'USD'). Liste ekranda tanımlı (gruplar halinde).
export type AssetKey = string;
export type AgentKey = 'ppo' | 'sac' | 'td3';
export type StrategyKey = 'ai' | 'esit' | 'xu100' | 'markowitz';

export const DATA_FIRST_YEAR = 2010;
export const DATA_LAST_YEAR = 2026;
export const RISK_FREE_ANNUAL = 0.15; // Sharpe için "risksiz" getiri (dönem boyunca ortalama mevduat, sahte)

export type BacktestParams = {
  startYear: number;
  endYear: number;
  assets: AssetKey[];
  agent: AgentKey;
  withCosts: boolean;
  // Ajan laboratuvarından gelen model parçaları (verilmezse tam model: KAN + SSL)
  layer?: 'kan' | 'mlp';
  ssl?: boolean;
};

export type Metrics = {
  total: number; // toplam getiri %
  annual: number; // yıllık ortalama (bileşik) %
  maxDrawdown: number; // en derin düşüş % (negatif)
  sharpe: number;
  trades: number;
};

export type StrategyResult = { key: StrategyKey; values: number[]; metrics: Metrics };

// ── FR-072: giriş kuralları ─────────────────────────────────────────────
export function validateParams(p: BacktestParams): string[] {
  const errors: string[] = [];
  if (p.startYear < DATA_FIRST_YEAR || p.endYear > DATA_LAST_YEAR)
    errors.push(t('Tarih aralığı {a}–{b} arasında olmalı.', { a: DATA_FIRST_YEAR, b: DATA_LAST_YEAR }));
  if (p.startYear >= p.endYear) errors.push(t('Başlangıç, bitişten önce olmalı.'));
  if (p.assets.length < 2) errors.push(t('En az 2 varlık seçmelisin.'));
  return errors;
}

// FR-076: aynı ayarlar → aynı anahtar → önbellekten gelir
export const paramsKey = (p: BacktestParams) =>
  [p.startYear, p.endYear, [...p.assets].sort().join('+'), p.agent, p.layer ?? 'kan', p.ssl === false ? 'nossl' : 'ssl', p.withCosts ? 'c' : 'nc'].join('|');

// ── Yardımcılar ─────────────────────────────────────────────────────────
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Bilinen kriz ayları (yıl-ay): her strateji farklı etkilenir. AI'nin risk ajanı darbeyi azaltır.
const SHOCKS: Record<string, Record<StrategyKey, number>> = {
  '2018-8': { ai: -0.07, esit: -0.1, xu100: -0.19, markowitz: -0.09 }, // kur krizi
  '2018-9': { ai: -0.02, esit: -0.04, xu100: -0.08, markowitz: -0.03 },
  '2020-3': { ai: -0.06, esit: -0.09, xu100: -0.2, markowitz: -0.08 }, // pandemi
  '2021-12': { ai: -0.03, esit: -0.05, xu100: -0.12, markowitz: -0.05 }, // kur şoku
  '2023-2': { ai: -0.02, esit: -0.03, xu100: -0.09, markowitz: -0.03 }, // deprem
};

// Aylık ortalama getiri ve oynaklık (sahte ama sıralaması makul)
const AGENT_DRIFT: Record<AgentKey, number> = { ppo: 0.0215, sac: 0.0195, td3: 0.018 };
const BASE: Record<Exclude<StrategyKey, 'ai'>, { drift: number; vol: number }> = {
  esit: { drift: 0.0165, vol: 0.05 },
  xu100: { drift: 0.0175, vol: 0.1 },
  markowitz: { drift: 0.017, vol: 0.045 },
};
// Masraf (aylık, işlem sıklığına göre): AI daha sık işlem yapar → daha çok masraf
const MONTHLY_COST: Record<StrategyKey, number> = { ai: 0.0018, esit: 0.0008, xu100: 0.0001, markowitz: 0.0006 };

export function metricsOf(values: number[], tradesPerMonth: number): Metrics {
  const months = values.length - 1;
  const total = (values[months] / values[0] - 1) * 100;
  const annual = (Math.pow(values[months] / values[0], 12 / months) - 1) * 100;

  // En derin düşüş: o ana kadarki zirveye göre en büyük kayıp
  let peak = values[0];
  let maxDd = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    maxDd = Math.min(maxDd, v / peak - 1);
  }

  // Sharpe = (ortalama aylık getiri − risksiz) ÷ aylık oynaklık × √12
  const rets = values.slice(1).map((v, i) => v / values[i] - 1);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, r) => a + (r - mean) ** 2, 0) / rets.length);
  const rf = Math.pow(1 + RISK_FREE_ANNUAL, 1 / 12) - 1;
  const sharpe = sd === 0 ? 0 : ((mean - rf) / sd) * Math.sqrt(12);

  return { total, annual, maxDrawdown: maxDd * 100, sharpe, trades: Math.max(1, Math.round(tradesPerMonth * months)) };
}

// ── Asıl motor ──────────────────────────────────────────────────────────
export function runBacktest(p: BacktestParams): StrategyResult[] {
  const months = (p.endYear - p.startYear) * 12;
  // Az varlık = az çeşitlendirme = daha oynak
  const diversify = 1 + Math.max(0, 6 - p.assets.length) * 0.08;

  const plan: { key: StrategyKey; drift: number; vol: number; seed: number; trades: number }[] = [
    {
      key: 'ai',
      // MLP ve ön eğitimsiz (SSL yok) model biraz daha zayıf ve oynak (laboratuvar sonuçlarıyla tutarlı)
      drift: AGENT_DRIFT[p.agent] - (p.layer === 'mlp' ? 0.0008 : 0) - (p.ssl === false ? 0.003 : 0),
      vol: 0.048 * diversify * (p.ssl === false ? 1.15 : 1),
      seed: 7 + p.agent.length,
      trades: 1.6,
    },
    { key: 'esit', ...BASE.esit, vol: BASE.esit.vol * diversify, seed: 11, trades: p.assets.length * 0.5 },
    { key: 'xu100', ...BASE.xu100, seed: 13, trades: 0.02 },
    { key: 'markowitz', ...BASE.markowitz, vol: BASE.markowitz.vol * diversify, seed: 17, trades: 1.0 },
  ];

  return plan.map((s) => {
    const rnd = seeded(s.seed * 1000 + p.startYear);
    const values = [100];
    for (let m = 1; m <= months; m++) {
      const year = p.startYear + Math.floor((m - 1) / 12);
      const month = ((m - 1) % 12) + 1;
      let r = s.drift + (rnd() - 0.5) * 2 * s.vol;
      r += SHOCKS[`${year}-${month}`]?.[s.key] ?? 0;
      if (p.withCosts) r -= MONTHLY_COST[s.key];
      values.push(values[m - 1] * (1 + r));
    }
    return { key: s.key, values, metrics: metricsOf(values, s.trades) };
  });
}
