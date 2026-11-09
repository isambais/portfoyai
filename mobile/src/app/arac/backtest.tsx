import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useId, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { colors, radius, spacing, typography } from '@/theme';
import {
  type AgentKey,
  type AssetKey,
  type BacktestParams,
  DATA_FIRST_YEAR,
  DATA_LAST_YEAR,
  type Metrics,
  paramsKey,
  runBacktest,
  type StrategyKey,
  type StrategyResult,
  validateParams,
} from '@/utils/backtest';

// ── Seçenekler ──────────────────────────────────────────────────────────
const PRESETS = [
  { label: 'Son 1 yıl', start: 2025, end: 2026 },
  { label: 'Son 3 yıl', start: 2023, end: 2026 },
  { label: '2018 kur krizi', start: 2018, end: 2019 },
  { label: 'Tüm veri', start: 2010, end: 2026 },
];

// Yatırım seçenekleri: gruplar halinde (hisseler BIST 30'dan)
const ASSET_GROUPS: { title: string; icon: 'business-outline' | 'diamond-outline' | 'cash-outline' | 'shield-checkmark-outline'; items: { key: AssetKey; label: string }[] }[] = [
  {
    title: 'Hisse senetleri',
    icon: 'business-outline',
    items: [
      { key: 'THYAO', label: 'THY' },
      { key: 'GARAN', label: 'Garanti' },
      { key: 'ASELS', label: 'Aselsan' },
      { key: 'BIMAS', label: 'BİM' },
      { key: 'KCHOL', label: 'Koç Holding' },
      { key: 'AKBNK', label: 'Akbank' },
      { key: 'EREGL', label: 'Ereğli Demir' },
      { key: 'TUPRS', label: 'Tüpraş' },
      { key: 'SISE', label: 'Şişecam' },
      { key: 'FROTO', label: 'Ford Otosan' },
    ],
  },
  {
    title: 'Altın ve gümüş',
    icon: 'diamond-outline',
    items: [
      { key: 'ALTIN', label: 'Gram altın' },
      { key: 'GUMUS', label: 'Gümüş' },
    ],
  },
  {
    title: 'Döviz',
    icon: 'cash-outline',
    items: [
      { key: 'USD', label: 'Dolar' },
      { key: 'EUR', label: 'Euro' },
    ],
  },
  {
    title: 'Faiz ve fon',
    icon: 'shield-checkmark-outline',
    items: [
      { key: 'MEVDUAT', label: 'Mevduat' },
      { key: 'TAHVIL', label: 'Devlet tahvili' },
      { key: 'PPF', label: 'Para piyasası fonu' },
    ],
  },
];
const ALL_ASSETS = ASSET_GROUPS.flatMap((g) => g.items.map((i) => i.key));

// Hazır seçimler: tek dokunuşla doldur
const ASSET_PRESETS: { label: string; keys: AssetKey[] }[] = [
  { label: 'Benim portföyüm', keys: ['THYAO', 'GARAN', 'ASELS', 'BIMAS', 'KCHOL', 'MEVDUAT', 'ALTIN', 'USD'] },
  { label: 'Temkinli', keys: ['MEVDUAT', 'TAHVIL', 'ALTIN', 'USD'] },
  { label: 'Sadece hisse', keys: ['THYAO', 'GARAN', 'ASELS', 'BIMAS', 'KCHOL', 'AKBNK', 'EREGL', 'TUPRS', 'SISE', 'FROTO'] },
  { label: 'Hepsi', keys: ALL_ASSETS },
];

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

// Teknik adlar sadece "Uzman ayarları"nda, küçük yazıyla görünür
const AGENTS: { key: AgentKey; label: string; sub: string }[] = [
  { key: 'ppo', label: 'PortföyAI', sub: 'Önerilen' },
  { key: 'sac', label: 'Deneme 1', sub: 'SAC' },
  { key: 'td3', label: 'Deneme 2', sub: 'TD3' },
];

// Yarıştığı yöntemler: kullanıcı dili + bir cümlelik açıklama (teknik ad parantezde)
const STRATEGIES: Record<StrategyKey, { label: string; short: string; desc: string; color: string }> = {
  ai: { label: 'PortföyAI', short: 'AI', desc: '4 uzman ajan her gün birlikte karar verir', color: colors.chart[0] },
  esit: { label: 'Eşit böl', short: 'Eşit', desc: 'Parayı seçtiklerine eşit böler, hiç düşünmez (1/N)', color: colors.chart[2] },
  xu100: { label: 'Sadece borsa', short: 'Borsa', desc: "Tüm parayı BIST 100'e koyup bekler", color: colors.chart[1] },
  markowitz: { label: 'Klasik yöntem', short: 'Klasik', desc: "1950'lerden beri kullanılan risk dengeleme (Markowitz)", color: colors.chart[3] },
};

// Sharpe sayısını kelimeye çevir: kullanıcı "0,21" görünce bir şey anlamaz
const sharpeWord = (v: number) => (v < 0 ? 'Zayıf' : v < 0.5 ? 'Orta' : v < 1 ? 'İyi' : 'Çok iyi');

// Detay tablosu satırları (ikinci seviye): hangisi "en iyi"?
const METRIC_ROWS: {
  key: keyof Metrics;
  label: string;
  info: string;
  fmt: (v: number) => string;
  best: 'max' | 'none';
}[] = [
  { key: 'total', label: 'Toplam kazanç', info: 'Baştaki paran sonunda yüzde kaç arttı.', fmt: (v) => pct(v, 0), best: 'max' },
  { key: 'annual', label: 'Yılda ortalama', info: 'Her yıl ortalama yüzde kaç büyüdü.', fmt: (v) => pct(v, 1), best: 'max' },
  { key: 'maxDrawdown', label: 'En kötü düşüş', info: 'En yüksek noktadan sonra en çok ne kadar düştü. Küçük olması daha az korku demek.', fmt: (v) => pct(v, 1), best: 'max' },
  { key: 'sharpe', label: 'Riske göre kazanç', info: 'Aldığı riske göre ne kadar kazandırdı. Uzmanlar buna Sharpe oranı der; 1’in üstü çok iyi sayılır.', fmt: sharpeWord, best: 'max' },
  { key: 'trades', label: 'Kaç kez al-sat', info: 'Dönem boyunca yapılan alım-satım sayısı. Çok işlem, çok masraf demek.', fmt: (v) => String(v), best: 'none' },
];

function pct(v: number, digits: number) {
  const s = Math.abs(v).toFixed(digits).replace('.', ',');
  return (v < 0 ? '−%' : '%') + s;
}

// FR-075: bu kadar aydan uzun backtest "arka planda" çalışır (30 sn'den uzun süreceği varsayımı)
const LONG_MONTHS = 96;

// FR-076: önbellek. Bileşenin DIŞINDA → ekrandan çıkıp girince de hatırlanır (uygulama açık kaldıkça)
const cache = new Map<string, StrategyResult[]>();

type Phase = 'idle' | 'running' | 'background' | 'done';
type Source = 'fresh' | 'cache' | 'background';

const STEPS = ['O günlerin bilgileri hazırlanıyor (gelecek bilinmiyormuş gibi)…', 'AI 5 kez deneniyor, ortalaması alınıyor…', 'Masraflar düşülüyor, sonuçlar hesaplanıyor…'];

// UC-29 · FR-071–076
export default function BacktestScreen() {
  const [startYear, setStartYear] = useState(2023);
  const [endYear, setEndYear] = useState(2026);
  const [assets, setAssets] = useState<AssetKey[]>(ASSET_PRESETS[0].keys); // varsayılan: kendi portföyün
  const [openGroup, setOpenGroup] = useState<string | null>(null); // hangi grup açık?
  // Ajan laboratuvarından gelindiyse model parçaları adres satırında gelir (?alg=sac&layer=mlp&ssl=0)
  const q = useLocalSearchParams<{ alg?: string; layer?: string; ssl?: string }>();
  const [agent, setAgent] = useState<AgentKey>(q.alg === 'sac' || q.alg === 'td3' ? q.alg : 'ppo');
  const [layer, setLayer] = useState<'kan' | 'mlp'>(q.layer === 'mlp' ? 'mlp' : 'kan');
  const [ssl, setSsl] = useState(q.ssl !== '0');
  const labModel = agent !== 'ppo' || layer !== 'kan' || !ssl; // tam modelden farklı mı?
  const [withCosts, setWithCosts] = useState(true);

  const [phase, setPhase] = useState<Phase>('idle');
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<{ key: string; data: StrategyResult[]; source: Source } | null>(null);
  const [info, setInfo] = useState<keyof Metrics | null>(null);
  const [expert, setExpert] = useState(false); // Uzman ayarları açık mı?
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Ekrandan çıkınca bekleyen zamanlayıcıları temizle
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const params: BacktestParams = { startYear, endYear, assets, agent, withCosts, layer, ssl };
  const errors = validateParams(params);
  const key = paramsKey(params);
  const months = (endYear - startYear) * 12;
  const stale = result !== null && result.key !== key; // ayarlar değişti, sonuç eski

  const toggleAsset = (a: AssetKey) =>
    setAssets(assets.includes(a) ? assets.filter((x) => x !== a) : [...assets, a]);

  const finish = (data: StrategyResult[], source: Source) => {
    setResult({ key, data, source });
    setPhase('done');
  };

  const run = () => {
    if (errors.length) return;
    timers.current.forEach(clearTimeout);

    // FR-076: daha önce çalıştırıldıysa hemen getir
    const hit = cache.get(key);
    if (hit) return finish(hit, 'cache');

    const data = runBacktest(params);
    cache.set(key, data);

    if (months > LONG_MONTHS) {
      // FR-075: uzun iş → arka planda; bitince "bildirim"
      setPhase('background');
      timers.current = [setTimeout(() => finish(data, 'background'), 3500)];
      return;
    }

    // Normal iş: 3 adımlı ilerleme göster, sonra sonuç
    setPhase('running');
    setStep(0);
    timers.current = [
      setTimeout(() => setStep(1), 600),
      setTimeout(() => setStep(2), 1200),
      setTimeout(() => finish(data, 'fresh'), 1800),
    ];
  };

  const busy = phase === 'running' || phase === 'background';

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Geçmişte dene" />
          <Text style={styles.lead}>AI geçmişte olsaydı ne yapardı? Seçtiğin dönemde AI'yi 3 basit yöntemle yarıştır.</Text>

          {/* Laboratuvardan gelen model */}
          {labModel && (
            <View style={styles.labBanner}>
              <Ionicons name="flask" size={16} color={colors.warning.text} />
              <View style={{ flex: 1 }}>
                <Text style={styles.labTitle}>Laboratuvardaki modelin deneniyor</Text>
                <Text style={styles.small}>
                  {[agent.toUpperCase(), layer.toUpperCase(), ssl ? 'SSL' : 'SSL yok'].join(' · ')}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setAgent('ppo');
                  setLayer('kan');
                  setSsl(true);
                }}
                hitSlop={8}
              >
                <Text style={styles.labReset}>Tam modele dön</Text>
              </Pressable>
            </View>
          )}

          {/* ── 1) DÖNEM ──────────────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Ne zaman?</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {PRESETS.map((p) => {
                const active = p.start === startYear && p.end === endYear;
                return (
                  <Pressable
                    key={p.label}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setStartYear(p.start);
                      setEndYear(p.end);
                    }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{p.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.yearRow}>
              <YearStepper label="Başlangıç" value={startYear} onChange={setStartYear} />
              <Ionicons name="arrow-forward" size={18} color={colors.text.secondary} style={{ marginTop: 18 }} />
              <YearStepper label="Bitiş" value={endYear} onChange={setEndYear} />
            </View>
            <Text style={styles.caption}>
              Ocak {startYear} → Ocak {endYear} · {months > 0 ? `${months} ay` : '—'}
            </Text>
          </View>

          {/* ── 2) VARLIKLAR: hazır seçim + gruplar ──── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Nelere yatırım yapılsın?</Text>
              <Text style={styles.caption}>{assets.length} seçili</Text>
            </View>
            <Text style={styles.small}>AI sadece seçtiklerin arasında paranı dağıtır. Hızlı seç ya da tek tek belirle:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {ASSET_PRESETS.map((p) => {
                const active = sameSet(assets, p.keys);
                return (
                  <Pressable key={p.label} style={[styles.chip, active && styles.chipActive]} onPress={() => setAssets(p.keys)}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{p.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {ASSET_GROUPS.map((g) => {
              const keys = g.items.map((i) => i.key);
              const chosen = keys.filter((k) => assets.includes(k));
              const open = openGroup === g.title;
              const allOn = chosen.length === keys.length;
              return (
                <View key={g.title} style={styles.group}>
                  <Pressable style={styles.groupHead} onPress={() => setOpenGroup(open ? null : g.title)}>
                    <View style={styles.groupIcon}>
                      <Ionicons name={g.icon} size={16} color={colors.accent.default} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{g.title}</Text>
                      <Text style={styles.small} numberOfLines={1}>
                        {chosen.length === 0
                          ? 'Seçilmedi'
                          : g.items.filter((i) => assets.includes(i.key)).map((i) => i.label).join(', ')}
                      </Text>
                    </View>
                    <Text style={styles.groupCount}>
                      {chosen.length}/{keys.length}
                    </Text>
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.secondary} />
                  </Pressable>
                  {open && (
                    <View style={styles.chipsWrap}>
                      <Pressable
                        style={[styles.chip, styles.chipGhost]}
                        onPress={() =>
                          setAssets(allOn ? assets.filter((a) => !keys.includes(a)) : [...new Set([...assets, ...keys])])
                        }
                      >
                        <Text style={[styles.chipText, { color: colors.accent.default }]}>{allOn ? 'Hiçbiri' : 'Tümü'}</Text>
                      </Pressable>
                      {g.items.map((a) => {
                        const on = assets.includes(a.key);
                        return (
                          <Pressable key={a.key} style={[styles.chip, on && styles.chipOn]} onPress={() => toggleAsset(a.key)}>
                            {on && <Ionicons name="checkmark" size={14} color={colors.accent.default} />}
                            <Text style={[styles.chipText, on && { color: colors.accent.default }]}>{a.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {/* ── 3) UZMAN AYARLARI (katlanır) ─────────── */}
          <View style={styles.glass}>
            <Pressable style={styles.rowBetween} onPress={() => setExpert(!expert)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeading}>Uzman ayarları</Text>
                {!expert && <Text style={styles.small}>Emin değilsen dokunma; varsayılanlar en doğrusu.</Text>}
              </View>
              <Ionicons name={expert ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.secondary} />
            </Pressable>
            {expert && (
              <>
                <Text style={styles.caption}>Hangi AI modeli denensin?</Text>
                <View style={styles.agentRow}>
                  {AGENTS.map((a) => (
                    <Pressable key={a.key} style={[styles.agentCard, agent === a.key && styles.agentActive]} onPress={() => setAgent(a.key)}>
                      <Text style={[styles.agentLabel, agent === a.key && { color: colors.text.inverse }]}>{a.label}</Text>
                      <Text style={[styles.small, agent === a.key && { color: 'rgba(255,255,255,0.7)' }]}>{a.sub}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={[styles.rowBetween, { marginTop: spacing.xs }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>Masrafları hesaba kat</Text>
                    <Text style={styles.small}>Gerçekte her alım-satımda küçük bir ücret ödenir. Kapatırsan sonuç olduğundan iyi görünür.</Text>
                  </View>
                  <Switch value={withCosts} onValueChange={setWithCosts} trackColor={{ true: colors.accent.default }} />
                </View>
              </>
            )}
          </View>

          {/* ── HATALAR (FR-072) + ÇALIŞTIR ───────────── */}
          {errors.map((e) => (
            <Notice key={e} variant="danger" message={e} />
          ))}
          <Pressable style={[styles.primaryPill, (errors.length > 0 || busy) && styles.disabled]} onPress={run} disabled={errors.length > 0 || busy}>
            <Ionicons name="play" size={16} color={colors.text.inverse} />
            <Text style={styles.primaryPillText}>{busy ? 'DENENİYOR…' : 'GEÇMİŞTE DENE'}</Text>
          </Pressable>

          {/* ── ÇALIŞIYOR ─────────────────────────────── */}
          {phase === 'running' && (
            <View style={styles.glass}>
              {STEPS.map((s, i) => (
                <View key={s} style={styles.row}>
                  <Ionicons
                    name={i < step ? 'checkmark-circle' : i === step ? 'ellipse' : 'ellipse-outline'}
                    size={18}
                    color={i <= step ? colors.accent.default : colors.text.secondary}
                  />
                  <Text style={[styles.body, i > step && { color: colors.text.secondary }]}>{s}</Text>
                </View>
              ))}
            </View>
          )}

          {/* FR-075: uzun backtest arka planda */}
          {phase === 'background' && (
            <View style={[styles.glass, styles.row]}>
              <Ionicons name="notifications-outline" size={22} color={colors.accent.default} />
              <View style={{ flex: 1 }}>
                <Text style={styles.bodyMedium}>{endYear - startYear} yıllık deneme biraz sürecek</Text>
                <Text style={styles.caption}>Arka planda çalışıyor. Hazır olunca bildirim göndereceğiz, bu ekrandan çıkabilirsin.</Text>
              </View>
            </View>
          )}

          {/* ── SONUÇ ─────────────────────────────────── */}
          {phase === 'done' && result && stale && (
            <Notice variant="info" message="Ayarları değiştirdin. Yeni sonucu görmek için tekrar çalıştır." />
          )}
          {phase === 'done' && result && !stale && (
            <Results data={result.data} source={result.source} info={info} setInfo={setInfo} params={params} />
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// ── Yıl seçici: − 2023 + ───────────────────────────────────────────────
function YearStepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={styles.caption}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable style={styles.stepBtn} onPress={() => onChange(Math.max(DATA_FIRST_YEAR, value - 1))} hitSlop={6}>
          <Ionicons name="remove" size={18} color={colors.text.primary} />
        </Pressable>
        <Text style={styles.stepValue}>{value}</Text>
        <Pressable style={styles.stepBtn} onPress={() => onChange(Math.min(DATA_LAST_YEAR, value + 1))} hitSlop={6}>
          <Ionicons name="add" size={18} color={colors.text.primary} />
        </Pressable>
      </View>
    </View>
  );
}

// ── Sonuç (FR-074) ─────────────────────────────────────────────────────
// 1) Karar kartı (koyu): AI kaçıncı oldu, 100 TL ne oldu
// 2) Rakiplerle tek tek: AI önde mi geride mi, kaç TL?
// 3) Üç küçük kutu: en kötü anı, riske göre kazanç, al-sat sayısı
// 4) Grafik + "Detayları incele" tablosu (ikinci seviye)
function Results({
  data,
  source,
  info,
  setInfo,
  params,
}: {
  data: StrategyResult[];
  source: Source;
  info: keyof Metrics | null;
  setInfo: (k: keyof Metrics | null) => void;
  params: BacktestParams;
}) {
  const [details, setDetails] = useState(false);
  const [hero, setHero] = useState({ w: 0, h: 0 }); // Android: SVG boyutunu ölçerek ver
  const gid = 'bt' + useId().replace(/:/g, '');
  const last = (d: StrategyResult) => d.values[d.values.length - 1];

  const ai = data.find((d) => d.key === 'ai')!;
  const rivals = data.filter((d) => d.key !== 'ai');
  const ranked = [...data].sort((a, b) => last(b) - last(a));
  const rank = ranked.findIndex((d) => d.key === 'ai') + 1; // 1..4
  const beaten = rivals.filter((r) => last(ai) > last(r)).length;
  const aiFinal = last(ai);
  const maxVal = Math.max(...data.map(last));
  const avgRivalDd = rivals.reduce((s, r) => s + r.metrics.maxDrawdown, 0) / rivals.length;

  // Karar: başlık + alt cümle + rozet rengi
  const verdict =
    rank === 1
      ? { title: 'AI kazandı', sub: '3 yöntemin hepsini geçti.', icon: 'trophy' as const, tone: '#34D399' }
      : rank === 4
        ? { title: 'AI geride kaldı', sub: 'Bu dönemde 3 yöntem de daha iyi yaptı.', icon: 'trending-down' as const, tone: '#F87171' }
        : { title: `AI ${rank}. oldu`, sub: `3 yöntemden ${beaten} tanesini geçti.`, icon: 'podium' as const, tone: '#FBBF24' };

  const SOURCE_TEXT: Record<Source, string> = {
    fresh: 'Yeni',
    cache: 'Önceden hazır',
    background: 'Bildirim gönderildi',
  };

  return (
    <View style={{ gap: spacing.md }}>
      {/* ── 1) KARAR KARTI ─────────────────────────── */}
      <View style={styles.hero} onLayout={(e) => setHero({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        <Svg width={hero.w} height={hero.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#0F172A" />
              <Stop offset="1" stopColor="#312E81" />
            </LinearGradient>
          </Defs>
          <Rect width={hero.w} height={hero.h} rx={20} fill={`url(#${gid})`} />
          <Circle cx={hero.w * 0.95} cy={0} r={110} fill="#FFFFFF" opacity={0.05} />
        </Svg>

        <View style={styles.rowBetween}>
          <Text style={styles.heroOver}>
            SONUÇ · {params.startYear}–{params.endYear}
          </Text>
          <View style={styles.heroTag}>
            <Ionicons name={source === 'cache' ? 'flash' : 'checkmark'} size={11} color="#C7D2FE" />
            <Text style={styles.heroTagText}>{SOURCE_TEXT[source]}</Text>
          </View>
        </View>

        <View style={styles.verdictRow}>
          <View style={[styles.verdictIcon, { backgroundColor: verdict.tone + '33' }]}>
            <Ionicons name={verdict.icon} size={22} color={verdict.tone} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.verdictTitle}>{verdict.title}</Text>
            <Text style={styles.verdictSub}>{verdict.sub}</Text>
          </View>
        </View>

        {/* 100 TL → X TL */}
        <View style={styles.heroMoney}>
          <View>
            <Text style={styles.heroLabel}>Başta</Text>
            <Text style={styles.heroStart}>100 TL</Text>
          </View>
          <Ionicons name="arrow-forward" size={18} color="rgba(255,255,255,0.5)" />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>AI ile sonunda</Text>
            <Text style={styles.heroEnd}>{Math.round(aiFinal)} TL</Text>
          </View>
          <View style={[styles.heroPct, { backgroundColor: aiFinal >= 100 ? '#34D39926' : '#F8717126' }]}>
            <Text style={[styles.heroPctText, { color: aiFinal >= 100 ? '#6EE7B7' : '#FCA5A5' }]}>{pct(aiFinal - 100, 0).replace('%', aiFinal >= 100 ? '+%' : '%')}</Text>
          </View>
        </View>
      </View>

      {/* ── 2) RAKİPLERLE TEK TEK ──────────────────── */}
      <View style={styles.glass}>
        <Text style={styles.cardHeading}>Rakiplerle karşılaştırma</Text>
        {rivals.map((r) => {
          const st = STRATEGIES[r.key];
          const diff = aiFinal - last(r);
          const ahead = diff >= 0;
          return (
            <View key={r.key} style={styles.vsRow}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bodyMedium}>{st.label}</Text>
                  <Text style={styles.small}>{st.desc}</Text>
                </View>
                <View style={[styles.vsChip, { backgroundColor: ahead ? colors.positive.background : colors.negative.background }]}>
                  <Ionicons name={ahead ? 'arrow-up' : 'arrow-down'} size={12} color={ahead ? colors.positive.text : colors.negative.text} />
                  <Text style={[styles.vsChipText, { color: ahead ? colors.positive.text : colors.negative.text }]}>
                    AI {Math.abs(Math.round(diff))} TL {ahead ? 'önde' : 'geride'}
                  </Text>
                </View>
              </View>
              {/* iki çubuk: üstte AI, altta rakip (aynı ölçek) */}
              <View style={styles.vsBars}>
                <View style={styles.vsBarLine}>
                  <View style={styles.vsTrack}>
                    <View style={[styles.vsBar, { width: `${(aiFinal / maxVal) * 100}%`, backgroundColor: STRATEGIES.ai.color }]} />
                  </View>
                  <Text style={styles.vsVal}>{Math.round(aiFinal)}</Text>
                </View>
                <View style={styles.vsBarLine}>
                  <View style={styles.vsTrack}>
                    <View style={[styles.vsBar, { width: `${(last(r) / maxVal) * 100}%`, backgroundColor: st.color }]} />
                  </View>
                  <Text style={styles.vsVal}>{Math.round(last(r))}</Text>
                </View>
              </View>
            </View>
          );
        })}
        <View style={styles.row}>
          <View style={[styles.dot, { backgroundColor: STRATEGIES.ai.color }]} />
          <Text style={styles.small}>AI · çubuklar 100 TL'nin sonunda kaç TL olduğunu gösterir</Text>
        </View>
      </View>

      {/* ── 3) ÜÇ KÜÇÜK KUTU ───────────────────────── */}
      <View style={styles.statRow}>
        <View style={styles.statTile}>
          <Ionicons name="pulse" size={16} color={colors.accent.default} />
          <Text style={styles.statValue}>{pct(ai.metrics.maxDrawdown, 0)}</Text>
          <Text style={styles.statLabel}>En kötü anı</Text>
          <Text style={styles.statHint}>rakipler ort. {pct(avgRivalDd, 0)}</Text>
        </View>
        <View style={styles.statTile}>
          <Ionicons name="shield-checkmark" size={16} color={colors.accent.default} />
          <Text style={styles.statValue}>{sharpeWord(ai.metrics.sharpe)}</Text>
          <Text style={styles.statLabel}>Riske göre kazanç</Text>
          <Text style={styles.statHint}>aldığı riske değdi mi?</Text>
        </View>
        <View style={styles.statTile}>
          <Ionicons name="swap-horizontal" size={16} color={colors.accent.default} />
          <Text style={styles.statValue}>{ai.metrics.trades}</Text>
          <Text style={styles.statLabel}>Al-sat</Text>
          <Text style={styles.statHint}>{params.withCosts ? 'masraflar düşüldü' : 'masrafsız'}</Text>
        </View>
      </View>

      {/* ── 4) GRAFİK + DETAY ──────────────────────── */}
      <View style={styles.glass}>
        <Text style={styles.cardHeading}>Yol boyunca</Text>
        <LineChart
          series={data.map((d) => ({ name: STRATEGIES[d.key].label, values: d.values, color: STRATEGIES[d.key].color }))}
          unit="ay"
          height={180}
          format={(v) => `${Math.round(v)} TL`}
          hint="Hepsi 100 TL ile başlar. Görmek için grafiğe dokun."
        />
        <Pressable style={styles.detailBtn} onPress={() => setDetails(!details)}>
          <Text style={styles.detailText}>{details ? 'DETAYLARI GİZLE' : 'DETAYLARI İNCELE'}</Text>
          <Ionicons name={details ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.primary} />
        </Pressable>
      </View>

      {details && (
        <View style={styles.glass}>
          <Text style={styles.cardHeading}>Detaylı karşılaştırma</Text>
          <View style={styles.tRow}>
            <View style={styles.tLabelCell} />
            {data.map((d) => (
              <View key={d.key} style={styles.tCell}>
                <View style={[styles.dot, { backgroundColor: STRATEGIES[d.key].color }]} />
                <Text style={styles.tHead}>{STRATEGIES[d.key].short}</Text>
              </View>
            ))}
          </View>
          {METRIC_ROWS.map((m) => {
            const vals = data.map((d) => d.metrics[m.key]);
            const bestVal = m.best === 'max' ? Math.max(...vals) : null;
            return (
              <View key={m.key}>
                <View style={[styles.tRow, styles.tBorder]}>
                  <Pressable style={[styles.tLabelCell, styles.row]} onPress={() => setInfo(info === m.key ? null : m.key)}>
                    <Text style={styles.tLabel}>{m.label}</Text>
                    <Ionicons name="information-circle-outline" size={14} color={colors.text.secondary} />
                  </Pressable>
                  {data.map((d) => {
                    const v = d.metrics[m.key];
                    return (
                      <View key={d.key} style={styles.tCell}>
                        <Text style={[styles.tValue, v === bestVal && styles.tBest]}>{m.fmt(v)}</Text>
                      </View>
                    );
                  })}
                </View>
                {info === m.key && <Text style={styles.infoText}>{m.info}</Text>}
              </View>
            );
          })}
          <Text style={styles.small}>Kalın: o satırdaki en iyi. AI sonucu, modelin 5 ayrı denemesinin ortalamasıdır.</Text>
        </View>
      )}

      {/* FR-073 + FR-071 */}
      <Notice
        variant="info"
        message={`Hile yok: AI her gün sadece o güne kadar olanları bildi, işlemler ertesi gün yapıldı${
          params.withCosts ? ' ve masraflar düşüldü.' : '. Masraflar kapalı olduğu için sonuç gerçekte biraz daha düşük olur.'
        }`}
      />
      <Notice variant="warning" message="Geçmişte iyi gitmesi gelecekte de iyi gideceği anlamına gelmez. Bu bir yatırım tavsiyesi değildir." />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  lead: { ...typography.body, color: colors.text.secondary },
  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  heading: { ...typography.h2, color: colors.text.primary },

  chipsRow: { gap: spacing.xs },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipGhost: { borderStyle: 'dashed', borderColor: colors.accent.default, backgroundColor: 'transparent' },
  group: { gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  groupIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  groupCount: { ...typography.caption, fontWeight: '700', color: colors.text.secondary },
  chipOn: { backgroundColor: colors.accent.light, borderColor: colors.accent.default },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  chipTextActive: { color: colors.text.inverse },

  yearRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.full,
    padding: 4,
  },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 18, fontWeight: '600', color: colors.text.primary, fontVariant: ['tabular-nums'] },

  agentRow: { flexDirection: 'row', gap: spacing.xs },
  agentCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 2,
  },
  agentActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  agentLabel: { ...typography.bodyMedium, color: colors.text.primary },

  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary.pressed,
    borderRadius: radius.full,
    paddingVertical: 16,
  },
  primaryPillText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },
  disabled: { opacity: 0.4 },

  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent.light,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sourceText: { fontSize: 11, fontWeight: '700', color: colors.accent.default },

  labBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warning.background,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  labTitle: { fontSize: 13, fontWeight: '700', color: colors.warning.text },
  labReset: { fontSize: 12, fontWeight: '700', color: colors.accent.default },
  hero: { borderRadius: 20, padding: spacing.md + 2, gap: spacing.md, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  heroTagText: { fontSize: 10, fontWeight: '700', color: '#C7D2FE' },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  verdictIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  verdictTitle: { fontSize: 24, fontWeight: '700', color: '#FFFFFF' },
  verdictSub: { fontSize: 13, color: 'rgba(255,255,255,0.7)' },
  rankBadge: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  rankBig: { fontSize: 26, fontWeight: '800', color: '#FFFFFF' },
  rankSmall: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.5)' },
  heroMoney: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, padding: spacing.sm + 2 },
  heroLabel: { fontSize: 11, color: 'rgba(255,255,255,0.55)' },
  heroStart: { fontSize: 17, fontWeight: '500', color: 'rgba(255,255,255,0.8)' },
  heroEnd: { fontSize: 26, fontWeight: '700', color: '#FFFFFF' },
  heroPct: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  heroPctText: { fontSize: 13, fontWeight: '800' },

  vsRow: { gap: 8, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  vsChip: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  vsChipText: { fontSize: 12, fontWeight: '700' },
  vsBars: { gap: 4 },
  vsBarLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  vsTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden' },
  vsBar: { height: 8, borderRadius: 4 },
  vsVal: { width: 34, textAlign: 'right', fontSize: 12, fontWeight: '600', color: colors.text.secondary, fontVariant: ['tabular-nums'] },

  statRow: { flexDirection: 'row', gap: spacing.xs },
  statTile: { flex: 1, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.sm + 2, gap: 2 },
  statValue: { fontSize: 20, fontWeight: '700', color: colors.text.primary, marginTop: 4 },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.text.primary },
  statHint: { fontSize: 10, color: colors.text.secondary },

  subheading: { ...typography.bodyMedium, color: colors.text.primary, marginTop: spacing.xs },
  rankRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingVertical: 2 },
  rankNo: { width: 16, ...typography.bodyMedium, color: colors.text.secondary, textAlign: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  detailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingVertical: 12,
  },
  detailText: { fontSize: 13, fontWeight: '700', letterSpacing: 0.8, color: colors.text.primary },
  tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  tBorder: { borderTopWidth: 1, borderTopColor: colors.edge },
  tLabelCell: { flex: 2, gap: 3 },
  tCell: { flex: 1, alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'flex-end', gap: 4 },
  tHead: { fontSize: 11, fontWeight: '700', color: colors.text.secondary },
  tLabel: { fontSize: 12, color: colors.text.primary, flexShrink: 1 },
  tValue: { fontSize: 12, color: colors.text.secondary, fontVariant: ['tabular-nums'] },
  tBest: { fontWeight: '800', color: colors.text.primary },
  dot: { width: 8, height: 8, borderRadius: 4 },
  infoText: { ...typography.caption, color: colors.text.secondary, backgroundColor: colors.background.card, borderRadius: radius.sm, padding: spacing.sm, marginBottom: 6 },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
});
