import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockPortfolios } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';
import {
  ALG_LABEL,
  type Alg,
  type Combo,
  comboOf,
  comboTags,
  FULL_COMBO,
  isFull,
  type LabRow,
  type Layer,
  METRICS,
  type MetricKey,
  monthStory,
  type WorstMonth,
  type PeriodKey,
  PERIODS,
  runCombo,
  runLab,
  WORST_MONTHS,
} from '@/utils/lab';

// Sayı biçimleri (Türkçe ondalık virgül)
const num = (v: number, d = 2) => v.toFixed(d).replace('.', ',').replace('-', '−');
const fmt = (k: MetricKey, v: number) => (k === 'ret' || k === 'dd' ? `%${num(v, 1)}`.replace('%−', '−%') : num(v, 2));
const fmtSd = (k: MetricKey, v: number) => (k === 'ret' || k === 'dd' ? num(v, 1) : num(v, 2));
const pText = (p: number) => (p < 0.001 ? '< 0,001' : `= ${num(p, 3)}`); // "p < 0,001" ya da "p = 0,013"

const ALLOC = [
  { key: 'hisse', label: 'Hisse', color: colors.chart[0] },
  { key: 'altin', label: 'Altın', color: colors.chart[3] },
  { key: 'doviz', label: 'Döviz', color: colors.chart[2] },
  { key: 'mevduat', label: 'Mevduat', color: colors.chart[1] },
] as const;

// UC-32 · FR-081 / FR-082 / FR-083
export default function LabScreen() {
  const [period, setPeriod] = useState<PeriodKey>('test');
  const [sortKey, setSortKey] = useState<MetricKey>('sharpe');
  const [showBase, setShowBase] = useState(true);
  const [statsHelp, setStatsHelp] = useState(false);
  const [info, setInfo] = useState(false);
  const [combo, setCombo] = useState<Combo>(FULL_COMBO); // "Kendi modelini kur"
  const [pfOpen, setPfOpen] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [builderY, setBuilderY] = useState(0);
  const [openExp, setOpenExp] = useState<string | null>('full'); // hangi deney kartı açık?
  const [month, setMonth] = useState<WorstMonth | null>(null); // "O ay AI ne yaptı?"

  const rows = runLab(period);
  const mine = runCombo(combo, period);

  // Bir deney kartındaki modeli kurucuya yükle ve yukarı kaydır
  const loadCombo = (c: Combo) => {
    setCombo(c);
    scrollRef.current?.scrollTo({ y: Math.max(0, builderY - 12), animated: true });
  };
  const tryInBacktest = () =>
    router.push({ pathname: '/arac/backtest', params: { alg: combo.alg, layer: combo.layer, ssl: combo.ssl ? '1' : '0' } });
  const full = rows.find((r) => r.exp.id === 'full')!;
  const visible = rows.filter((r) => showBase || r.exp.kind === 'model');

  // FR-081: seçilen metriğe göre sırala (hepsinde "büyük = iyi"; düşüş negatif olduğu için de geçerli)
  const sorted = [...visible].sort((a, b) => b.stats[sortKey].mean - a.stats[sortKey].mean);


  const metric = METRICS.find((m) => m.key === sortKey)!;
  const bestBase = rows.filter((r) => r.exp.kind === 'baseline').sort((a, b) => b.stats.sharpe.mean - a.stats.sharpe.mean)[0];

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          <ScreenHeader title="Ajan laboratuvarı" />
          <View style={styles.row}>
            <View style={styles.expertPill}>
              <Ionicons name="flask" size={12} color={colors.warning.text} />
              <Text style={styles.expertText}>UZMAN</Text>
            </View>
          </View>
          <Text style={styles.lead}>Modelin parçalarını tek tek değiştirip denedik. Hangi parça gerçekten işe yarıyor?</Text>

          {/* ── DÖNEM (FR-082) ─────────────────────── */}
          <View style={styles.segment}>
            {PERIODS.map((p) => (
              <Pressable key={p.key} style={[styles.segItem, period === p.key && styles.segActive]} onPress={() => setPeriod(p.key)}>
                <Text style={[styles.segText, period === p.key && styles.segTextActive]} numberOfLines={1}>
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.caption}>{PERIODS.find((p) => p.key === period)!.sub}</Text>

          {/* ── KENDİ MODELİNİ KUR ────────────────── */}
          <View style={[styles.glass, styles.builder]} onLayout={(e) => setBuilderY(e.nativeEvent.layout.y)}>
            <View style={styles.row}>
              <Ionicons name="construct" size={18} color={colors.accent.default} />
              <Text style={styles.cardHeading}>Kendi modelini kur</Text>
            </View>
            <Text style={styles.small}>Parçaları seç; o modelin 5 denemelik sonucu hemen gelsin. (12 modelin hepsi önceden eğitildi.)</Text>

            <PartPicker
              title="Öğrenme yöntemi"
              hint="AI deneme-yanılmayla nasıl öğrensin?"
              options={(['ppo', 'sac', 'td3'] as Alg[]).map((a) => ({ value: a, label: ALG_LABEL[a] }))}
              value={combo.alg}
              onChange={(v) => setCombo({ ...combo, alg: v as Alg })}
            />
            <PartPicker
              title="Karar katmanı"
              hint="KAN: kararını açıklayabilir · MLP: klasik"
              options={(['kan', 'mlp'] as Layer[]).map((l) => ({ value: l, label: l.toUpperCase() }))}
              value={combo.layer}
              onChange={(v) => setCombo({ ...combo, layer: v as Layer })}
            />
            <PartPicker
              title="Ön eğitim (SSL)"
              hint="Önce fiyat geçmişini kendi kendine incelesin mi?"
              options={[
                { value: 'on', label: 'Açık' },
                { value: 'off', label: 'Kapalı' },
              ]}
              value={combo.ssl ? 'on' : 'off'}
              onChange={(v) => setCombo({ ...combo, ssl: v === 'on' })}
            />

            {/* Sonuç */}
            <View style={styles.mine}>
              <View style={styles.rowBetween}>
                <Text style={styles.mineTitle}>{isFull(combo) ? 'Bu, uygulamadaki tam model' : 'Senin modelin'}</Text>
                <View style={styles.tags}>
                  {comboTags(combo).map((t) => (
                    <View key={t} style={[styles.tag, t.includes('yok') && styles.tagOff]}>
                      <Text style={[styles.tagText, t.includes('yok') && { color: colors.negative.text }]}>{t}</Text>
                    </View>
                  ))}
                </View>
              </View>
              <View style={styles.metricGrid}>
                {METRICS.map((m) => (
                  <View key={m.key} style={styles.metricCell}>
                    <Text style={styles.metricLabel}>{m.tech}</Text>
                    <Text style={styles.metricVal}>
                      {fmt(m.key, mine.stats[m.key].mean)}
                      <Text style={styles.metricSd}> ± {fmtSd(m.key, mine.stats[m.key].sd)}</Text>
                    </Text>
                  </View>
                ))}
              </View>
              {mine.pVsFull !== null && (
                <MineVerdict
                  delta={((mine.stats.sharpe.mean - full.stats.sharpe.mean) / Math.abs(full.stats.sharpe.mean)) * 100}
                  p={mine.pVsFull}
                />
              )}
            </View>

            <View style={styles.actions}>
              <Pressable style={styles.ghostPill} onPress={tryInBacktest}>
                <Ionicons name="play" size={14} color={colors.text.primary} />
                <Text style={styles.ghostText} numberOfLines={1}>GEÇMİŞTE DENE</Text>
              </Pressable>
              <Pressable style={styles.darkPill} onPress={() => setPfOpen(true)}>
                <Ionicons name="add-circle-outline" size={15} color={colors.text.inverse} />
                <Text style={styles.darkText} numberOfLines={1}>PORTFÖYDE KULLAN</Text>
              </Pressable>
            </View>
          </View>

          {/* ── ÖNE ÇIKANLAR (otomatik cümleler) ───── */}
          <View style={styles.glass}>
            <View style={styles.row}>
              <Ionicons name="bulb" size={18} color={colors.accent.default} />
              <Text style={styles.cardHeading}>Ne öğrendik?</Text>
            </View>
            {rows
              .filter((r) => r.exp.kind === 'model' && r.exp.id !== 'full')
              // en büyük ve anlamlı 2 farkı göster (fazlası kurucuda zaten var)
              .sort((a, b) => {
                const sa = (a.pVsFull ?? 1) < 0.05 ? 1 : 0;
                const sb = (b.pVsFull ?? 1) < 0.05 ? 1 : 0;
                return sb - sa || a.stats.sharpe.mean - b.stats.sharpe.mean;
              })
              .slice(0, 2)
              .map((r) => {
                const d = ((r.stats.sharpe.mean - full.stats.sharpe.mean) / Math.abs(full.stats.sharpe.mean)) * 100;
                const sig = (r.pVsFull ?? 1) < 0.05;
                return (
                  <View key={r.exp.id} style={styles.finding}>
                    <Ionicons
                      name={sig ? 'checkmark-circle' : 'help-circle'}
                      size={16}
                      color={sig ? colors.accent.default : colors.text.secondary}
                      style={{ marginTop: 2 }}
                    />
                    <Text style={[styles.body, { flex: 1 }]}>
                      <Text style={styles.bold}>{r.exp.what}:</Text> riske göre kazanç %{num(Math.abs(d), 0)} {d < 0 ? 'düştü' : 'arttı'}.{' '}
                      <Text style={{ color: sig ? colors.accent.default : colors.text.secondary }}>
                        {sig ? 'Fark gerçek, şans değil.' : 'Fark şans eseri olabilir.'}
                      </Text>
                    </Text>
                  </View>
                );
              })}
            <View style={styles.finding}>
              <Ionicons name="trophy" size={16} color={colors.positive.text} style={{ marginTop: 2 }} />
              <Text style={[styles.body, { flex: 1 }]}>
                <Text style={styles.bold}>Basit yöntemlere karşı:</Text> tam model, en iyi basit yöntemi ({bestBase.exp.name}) riske göre
                kazançta {num(full.stats.sharpe.mean - bestBase.stats.sharpe.mean, 2)} puan geçti.
              </Text>
            </View>
          </View>

          {/* ── SIRALAMA (FR-081) ──────────────────── */}
          <View style={styles.rowBetween}>
            <Text style={styles.label}>SIRALA</Text>
            <View style={styles.row}>
              <Text style={styles.small}>Basit yöntemler</Text>
              <Switch value={showBase} onValueChange={setShowBase} trackColor={{ true: colors.accent.default }} />
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {METRICS.map((m) => (
              <Pressable key={m.key} style={[styles.chip, sortKey === m.key && styles.chipActive]} onPress={() => setSortKey(m.key)}>
                <Text style={[styles.chipText, sortKey === m.key && styles.chipTextActive]}>{m.tech}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable style={styles.metricInfo} onPress={() => setInfo(!info)}>
            <Text style={styles.small}>
              <Text style={styles.smallStrong}>{metric.label}</Text> · en iyiden kötüye{info ? '' : ' · ⓘ'}
            </Text>
          </Pressable>
          {info && <Text style={styles.infoText}>{metric.info}</Text>}

          {/* ── DENEY KARTLARI ─────────────────────── */}
          {sorted.map((r, i) => (
            <ExperimentCard
              key={r.exp.id}
              r={r}
              rank={i + 1}
              sortKey={sortKey}
              open={openExp === r.exp.id}
              onToggle={() => setOpenExp(openExp === r.exp.id ? null : r.exp.id)}
              onLoad={loadCombo}
            />
          ))}

          {/* ± ve p ne demek? */}
          <Pressable style={styles.howBtn} onPress={() => setStatsHelp(!statsHelp)}>
            <Ionicons name="school-outline" size={16} color={colors.accent.default} />
            <Text style={styles.link}>"±" ve "p" ne demek?</Text>
            <Ionicons name={statsHelp ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accent.default} />
          </Pressable>
          {statsHelp && (
            <View style={styles.glass}>
              <Text style={styles.body}>
                <Text style={styles.bold}>5 deneme:</Text> Her model 5 kez sıfırdan eğitildi (5 seed). Her seferinde biraz farklı sonuç çıkar.
                Kartlardaki 5 nokta bu denemeler.
              </Text>
              <Text style={styles.body}>
                <Text style={styles.bold}>1,12 ± 0,05:</Text> 5 denemenin ortalaması 1,12; tipik olarak ±0,05 oynuyor. ± küçükse model
                tutarlı, büyükse şansa bağlı.
              </Text>
              <Text style={styles.body}>
                <Text style={styles.bold}>p değeri:</Text> "İki model aslında aynıysa, sırf şansla bu kadar fark görme ihtimali." p 0,05'ten
                küçükse farkın gerçek olduğunu söyleriz (Welch t-testi).
              </Text>
            </View>
          )}

          {/* ── EN KÖTÜ 5 AY (FR-083) ──────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Tam modelin en kötü 5 ayı</Text>
            <Text style={styles.small}>Model nerede yanıldı? O ayki dağılımıyla birlikte.</Text>
            <View style={styles.legend}>
              {ALLOC.map((a) => (
                <View key={a.key} style={styles.row}>
                  <View style={[styles.dot, { backgroundColor: a.color }]} />
                  <Text style={styles.small}>{a.label}</Text>
                </View>
              ))}
            </View>
            {WORST_MONTHS[period].map((w, i) => (
              <Pressable key={w.month} style={styles.worstRow} onPress={() => setMonth(w)}>
                <View style={styles.rowBetween}>
                  <View style={[styles.row, { flex: 1 }]}>
                    <Text style={styles.worstNo}>{i + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{w.month}</Text>
                      <Text style={styles.small}>{w.note}</Text>
                    </View>
                  </View>
                  <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>−%{num(Math.abs(w.ret), 1)}</Text>
                </View>
                <View style={styles.stack}>
                  {ALLOC.map((a) => (
                    <View key={a.key} style={{ width: `${w.alloc[a.key]}%`, backgroundColor: a.color }} />
                  ))}
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.small}>{ALLOC.map((a) => `${a.label} %${w.alloc[a.key]}`).join(' · ')}</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} />
                </View>
              </Pressable>
            ))}
            <Text style={styles.small}>Bir aya dokun: o ay AI ne düşündü, ne yaptı?</Text>
          </View>

          <Notice
            variant="info"
            message="Bu ekran modelin nasıl geliştirildiğini gösterir. Uygulamada her zaman 'tam model' kullanılır."
          />
        </ScrollView>
      </SafeAreaView>
      <MonthSheet month={month} onClose={() => setMonth(null)} />
      <UsePortfolioSheet visible={pfOpen} combo={combo} weaker={!isFull(combo)} onClose={() => setPfOpen(false)} />
    </View>
  );
}

// ── Seçici: bir parça için seçenekler ──────────────────────────────────
function PartPicker({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.part}>
      <View style={{ flex: 1 }}>
        <Text style={styles.bodyMedium}>{title}</Text>
        <Text style={styles.small}>{hint}</Text>
      </View>
      <View style={styles.partSeg}>
        {options.map((o) => (
          <Pressable key={o.value} style={[styles.partItem, value === o.value && styles.partActive]} onPress={() => onChange(o.value)}>
            <Text style={[styles.partText, value === o.value && styles.partTextActive]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ── Kurulan modelin karar cümlesi ──────────────────────────────────────
function MineVerdict({ delta, p }: { delta: number; p: number }) {
  const sig = p < 0.05;
  const worse = delta < 0;
  return (
    <View style={[styles.pRow, sig ? styles.pSig : styles.pNs]}>
      <Ionicons name={sig ? (worse ? 'arrow-down-circle' : 'arrow-up-circle') : 'help-circle'} size={16} color={sig ? colors.accent.default : colors.text.secondary} />
      <Text style={[styles.pText, { flex: 1, color: sig ? colors.accent.default : colors.text.secondary }]}>
        Tam modelden riske göre kazançta %{num(Math.abs(delta), 0)} {worse ? 'kötü' : 'iyi'}.{' '}
        {sig ? 'Fark gerçek' : 'Fark şans olabilir'} (p {pText(p)}).
      </Text>
    </View>
  );
}

// ── FR-028: bu modelle yeni bir SANAL portföy aç ──────────────────────
const CAPITALS = [10000, 50000, 100000];

function UsePortfolioSheet({ visible, combo, weaker, onClose }: { visible: boolean; combo: Combo; weaker: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [capital, setCapital] = useState(50000);
  const [done, setDone] = useState<string | null>(null);
  const label = comboTags(combo).join(' · ');

  const create = () => {
    const n = name.trim() || `${ALG_LABEL[combo.alg]} denemesi`;
    // Gerçekte backend'e yazılır ve ilk öneri hemen üretilir (FR-028). Burada listeye ekliyoruz.
    mockPortfolios.push({ id: `lab-${Date.now()}`, name: n, type: 'Sanal', totalValue: capital, dailyChange: 0 });
    setDone(n);
  };
  const close = () => {
    setDone(null);
    setName('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        {done ? (
          <View style={{ alignItems: 'center', gap: spacing.sm }}>
            <View style={styles.doneIcon}>
              <Ionicons name="checkmark" size={30} color={colors.positive.text} />
            </View>
            <Text style={styles.cardHeading}>"{done}" hazır</Text>
            <Text style={[styles.body, { textAlign: 'center', color: colors.text.secondary }]}>
              {formatTL0(capital)} sanal parayla açıldı. İlk öneri hazırlandı; Ana Sayfa'daki portföy seçicisinden açabilirsin.
            </Text>
            <Pressable style={[styles.darkPill, { alignSelf: 'stretch' }]} onPress={close}>
              <Text style={styles.darkText}>TAMAM</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.cardHeading}>Bu modeli portföyde kullan</Text>
            <View style={styles.tags}>
              {comboTags(combo).map((t) => (
                <View key={t} style={styles.tag}>
                  <Text style={styles.tagText}>{t}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.small}>
              Yeni bir SANAL portföy açılır ve öneriler bu modelden ({label}) gelir. Ana portföyün değişmez.
            </Text>
            {weaker && (
              <View style={styles.warnBox}>
                <Ionicons name="alert-circle" size={16} color={colors.warning.text} />
                <Text style={[styles.small, { flex: 1, color: colors.warning.text }]}>
                  Bu model testlerde tam modelden daha zayıf çıktı. Deneme ve öğrenme amaçlı kullan.
                </Text>
              </View>
            )}
            <Text style={styles.label}>PORTFÖY ADI</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={`${ALG_LABEL[combo.alg]} denemesi`}
              placeholderTextColor={colors.text.secondary}
              maxLength={24}
            />
            <Text style={styles.label}>BAŞLANGIÇ (SANAL)</Text>
            <View style={styles.capRow}>
              {CAPITALS.map((c) => (
                <Pressable key={c} style={[styles.capChip, capital === c && styles.capActive]} onPress={() => setCapital(c)}>
                  <Text style={[styles.chipText, capital === c && styles.chipTextActive]}>{formatTL0(c)}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.darkPill} onPress={create}>
              <Text style={styles.darkText}>SANAL PORTFÖY OLUŞTUR</Text>
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );
}

// ── Tek deney kartı: kapalıyken tek satır, dokununca detay ───────────
function ExperimentCard({
  r,
  rank,
  sortKey,
  open,
  onToggle,
  onLoad,
}: {
  r: LabRow;
  rank: number;
  sortKey: MetricKey;
  open: boolean;
  onToggle: () => void;
  onLoad: (c: Combo) => void;
}) {
  const c = comboOf(r.exp.id);
  const isFullExp = r.exp.id === 'full';
  const isBase = r.exp.kind === 'baseline';
  const sig = r.pVsFull !== null && r.pVsFull < 0.05;
  const s = r.stats[sortKey];

  // Seed şeridi: kartın KENDİ aralığına göre (noktalar üst üste binmesin)
  const lo = Math.min(...s.seeds);
  const hi = Math.max(...s.seeds);
  const pos = (v: number) => (hi === lo ? 50 : 8 + ((v - lo) / (hi - lo)) * 84);

  return (
    <View style={[styles.card, isFullExp && styles.cardFull, isBase && styles.cardBase]}>
      {/* Kapalı hâl: tek satır */}
      <Pressable style={styles.compact} onPress={onToggle}>
        <Text style={styles.rank}>{rank}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.row}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {r.exp.name}
            </Text>
          </View>
          <Text style={styles.small} numberOfLines={1}>
            {r.exp.tags.join(' · ')}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={styles.compactVal}>
            {fmt(sortKey, s.mean)}
            {!isBase && <Text style={styles.metricSd}> ±{fmtSd(sortKey, s.sd)}</Text>}
          </Text>
          {r.pVsFull !== null ? (
            <View style={[styles.miniP, sig ? styles.pSig : styles.pNs]}>
              <Text style={[styles.miniPText, { color: sig ? colors.accent.default : colors.text.secondary }]}>
                {sig ? 'anlamlı fark' : 'şans olabilir'}
              </Text>
            </View>
          ) : (
            isBase ? (
              <Text style={styles.small}>basit yöntem</Text>
            ) : (
              <View style={styles.refPill}>
                <Text style={styles.refText}>REFERANS</Text>
              </View>
            )
          )}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.secondary} />
      </Pressable>

      {/* Açık hâl: detaylar */}
      {open && (
        <>
          <Text style={styles.small}>{r.exp.what}</Text>
          <View style={styles.metricGrid}>
            {METRICS.map((m) => {
              const st = r.stats[m.key];
              const on = m.key === sortKey;
              return (
                <View key={m.key} style={[styles.metricCell, on && styles.metricOn]}>
                  <Text style={[styles.metricLabel, on && { color: colors.accent.default }]}>{m.tech}</Text>
                  <Text style={styles.metricVal}>
                    {fmt(m.key, st.mean)}
                    {!isBase && <Text style={styles.metricSd}> ± {fmtSd(m.key, st.sd)}</Text>}
                  </Text>
                </View>
              );
            })}
          </View>

          {!isBase && (
            <View style={{ gap: 4 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.seedLabel}>5 deneme · {METRICS.find((m) => m.key === sortKey)!.tech}</Text>
                <Text style={styles.seedLabel}>
                  {fmt(sortKey, lo)} – {fmt(sortKey, hi)}
                </Text>
              </View>
              <View style={styles.seedTrack}>
                <View style={[styles.seedMean, { left: `${pos(s.mean)}%` }]} />
                {s.seeds.map((v, k) => (
                  <View key={k} style={[styles.seedDot, { left: `${pos(v)}%` }, isFullExp && { backgroundColor: colors.accent.default }]} />
                ))}
              </View>
            </View>
          )}

          {r.pVsFull !== null && (
            <View style={[styles.pRow, sig ? styles.pSig : styles.pNs]}>
              <Ionicons name={sig ? 'checkmark-circle' : 'help-circle'} size={14} color={sig ? colors.accent.default : colors.text.secondary} />
              <Text style={[styles.pText, { color: sig ? colors.accent.default : colors.text.secondary }]}>
                Tam modelden farkı {sig ? 'anlamlı' : 'anlamlı değil'} · p {pText(r.pVsFull)}
              </Text>
            </View>
          )}
          {isBase && <Text style={styles.small}>Basit yöntem: her çalıştırmada aynı sonuç, ± yok.</Text>}
          {c && (
            <Pressable style={styles.loadBtn} onPress={() => onLoad(c)} hitSlop={6}>
              <Ionicons name="construct-outline" size={14} color={colors.accent.default} />
              <Text style={styles.link}>Bu modeli kurucuya al</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

// ── "O ay AI ne yaptı?" sayfası ────────────────────────────────────────
const AGENT_ICON = { Trend: 'trending-up', Makro: 'globe-outline', Haber: 'newspaper-outline', Risk: 'shield-outline' } as const;
const STANCE = {
  olumlu: { label: 'Olumlu', color: colors.positive.text, bg: colors.positive.background },
  nötr: { label: 'Nötr', color: colors.text.secondary, bg: 'rgba(30,41,59,0.06)' },
  olumsuz: { label: 'Olumsuz', color: colors.negative.text, bg: colors.negative.background },
} as const;

function MonthSheet({ month, onClose }: { month: WorstMonth | null; onClose: () => void }) {
  if (!month) return null;
  const st = monthStory(month);
  const saved = st.hindsight.ret - month.ret; // daha az kayıp = pozitif
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { maxHeight: '85%' }]}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={{ gap: spacing.sm }}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.label}>O AY AI NE YAPTI?</Text>
              <Text style={styles.cardHeading}>{month.month}</Text>
              <Text style={styles.small}>{month.note}</Text>
            </View>
            <View style={styles.lossPill}>
              <Text style={styles.lossText}>−%{num(Math.abs(month.ret), 1)}</Text>
            </View>
          </View>

          {/* 1) Ajanlar ne düşündü? */}
          <Text style={styles.stepTitle}>1 · Ajanlar ne düşündü?</Text>
          {st.agents.map((a) => (
            <View key={a.key} style={styles.agentRow}>
              <View style={styles.agentIcon}>
                <Ionicons name={AGENT_ICON[a.key]} size={16} color={colors.accent.default} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.row}>
                  <Text style={styles.bodyMedium}>{a.key}</Text>
                  <View style={[styles.stance, { backgroundColor: STANCE[a.stance].bg }]}>
                    <Text style={[styles.stanceText, { color: STANCE[a.stance].color }]}>{STANCE[a.stance].label}</Text>
                  </View>
                </View>
                <Text style={styles.small}>{a.text}</Text>
              </View>
            </View>
          ))}

          {/* 2) AI ne yaptı? */}
          <Text style={styles.stepTitle}>2 · AI ne yaptı?</Text>
          <View style={styles.stack}>
            {ALLOC.map((x) => (
              <View key={x.key} style={{ width: `${month.alloc[x.key]}%`, backgroundColor: x.color }} />
            ))}
          </View>
          <Text style={styles.body}>{st.did}</Text>

          {/* 3) Sonradan bakınca */}
          <Text style={styles.stepTitle}>3 · Sonradan bakınca</Text>
          <View style={styles.hindsight}>
            <View style={{ flex: 1 }}>
              <Text style={styles.body}>{st.hindsight.text}:</Text>
              <Text style={styles.small}>kayıp yaklaşık</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.hindVal}>−%{num(Math.abs(st.hindsight.ret), 1)}</Text>
              {saved > 0.05 && <Text style={[styles.small, { color: colors.positive.text }]}>{num(saved, 1)} puan daha az</Text>}
            </View>
          </View>

          {/* Ders */}
          <View style={styles.lesson}>
            <Ionicons name="school" size={16} color={colors.accent.default} />
            <Text style={[styles.body, { flex: 1 }]}>{st.lesson}</Text>
          </View>
          <Text style={styles.small}>Bu tür aylar modelin bir sonraki eğitiminde özellikle incelenir.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  lead: { ...typography.body, color: colors.text.secondary, marginTop: -spacing.xs },
  expertPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.warning.background, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4, marginTop: -spacing.xs },
  expertText: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: colors.warning.text },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { fontSize: 12, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  finding: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },

  chipsRow: { gap: spacing.xs },
  chip: { borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  chipTextActive: { color: colors.text.inverse },
  metricInfo: { marginTop: -spacing.xs },
  infoText: { ...typography.caption, color: colors.text.secondary, backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.sm },

  card: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardFull: { borderColor: colors.accent.default, borderWidth: 1.5, backgroundColor: '#FFFFFF' },
  cardBase: { opacity: 0.8 },
  rank: { width: 22, fontSize: 18, fontWeight: '800', color: colors.text.secondary },
  cardTitle: { ...typography.bodyMedium, fontSize: 16, color: colors.text.primary },
  refPill: { backgroundColor: colors.accent.default, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  refText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: '#FFFFFF' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { backgroundColor: colors.accent.light, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  tagOff: { backgroundColor: colors.negative.background },
  tagText: { fontSize: 11, fontWeight: '700', color: colors.accent.default },

  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metricCell: { width: '48%', flexGrow: 1, backgroundColor: 'rgba(30,41,59,0.04)', borderRadius: radius.md, padding: 8, gap: 2 },
  metricOn: { backgroundColor: colors.accent.light },
  metricLabel: { fontSize: 11, fontWeight: '600', color: colors.text.secondary },
  metricVal: { fontSize: 16, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  metricSd: { fontSize: 12, fontWeight: '500', color: colors.text.secondary },

  compact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  compactVal: { fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  miniP: { borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 2 },
  miniPText: { fontSize: 10, fontWeight: '700' },
  seedMean: { position: 'absolute', width: 2, height: 14, marginLeft: -1, backgroundColor: 'rgba(30,41,59,0.35)' },
  lossPill: { backgroundColor: colors.negative.background, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  lossText: { fontSize: 16, fontWeight: '800', color: colors.negative.text },
  stepTitle: { fontSize: 13, fontWeight: '800', color: colors.text.primary, marginTop: spacing.xs },
  agentRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  agentIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  stance: { borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 1 },
  stanceText: { fontSize: 10, fontWeight: '700' },
  hindsight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.positive.background, borderRadius: radius.md, padding: spacing.sm },
  hindVal: { fontSize: 18, fontWeight: '800', color: colors.text.primary },
  lesson: { flexDirection: 'row', gap: spacing.xs, backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.sm, alignItems: 'flex-start' },
  seedLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  seedLabel: { fontSize: 10, color: colors.text.secondary },
  seedTrack: { flex: 1, height: 14, borderRadius: 7, backgroundColor: 'rgba(30,41,59,0.05)', justifyContent: 'center' },
  seedDot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, marginLeft: -5, backgroundColor: '#64748B', borderWidth: 1.5, borderColor: '#FFFFFF' },

  pRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
  pSig: { backgroundColor: colors.accent.light },
  pNs: { backgroundColor: 'rgba(30,41,59,0.05)' },
  pText: { fontSize: 12, fontWeight: '600' },

  builder: { borderColor: colors.accent.default, borderWidth: 1.5, backgroundColor: '#FFFFFF' },
  part: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  partSeg: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  partItem: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: radius.full },
  partActive: { backgroundColor: colors.accent.default },
  partText: { fontSize: 12, fontWeight: '700', color: colors.text.secondary },
  partTextActive: { color: '#FFFFFF' },
  mine: { backgroundColor: 'rgba(79,70,229,0.05)', borderRadius: radius.md, padding: spacing.sm, gap: spacing.sm },
  mineTitle: { ...typography.bodyMedium, color: colors.text.primary, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: spacing.xs },
  ghostPill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 13 },
  ghostText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3, color: colors.text.primary },
  darkPill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 13 },
  darkText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3, color: colors.text.inverse },
  loadBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.15)' },
  warnBox: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.warning.background, borderRadius: radius.md, padding: spacing.sm },
  input: { borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text.primary, outlineWidth: 0 },
  capRow: { flexDirection: 'row', gap: spacing.xs },
  capChip: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: colors.edge, borderRadius: radius.full, paddingVertical: 9 },
  capActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  doneIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.positive.background, alignItems: 'center', justifyContent: 'center' },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  worstRow: { gap: 6, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  worstNo: { width: 18, fontSize: 14, fontWeight: '800', color: colors.text.secondary },
  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  bold: { fontWeight: '700' },
  caption: { ...typography.caption, color: colors.text.secondary, marginTop: -spacing.xs },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
