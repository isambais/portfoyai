import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari, UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { type Deneme, ikizApi, type IkizPortfoy, type IkizVarlik, useIkiz } from '@/api/simulasyon';
import { AssetLogo } from '@/components/asset-logo';
import { Notice } from '@/components/notice';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, radius, spacing } from '@/theme';

// UC-30 · FR-077 / FR-078 — portföyün KOPYASIYLA deneme; gerçek portföy değişmez.
// Veriler backend'den: başlangıç dağılımı gerçek pozisyonlar, geçmiş gerçek ay sonu fiyatlar, denemeler whatif_trials.
// Düzen: Dribbble "Fintech Mobile App UI" (Md. Atikur Rahman) — Portfolio ekranı: büyük değer + değişim hapı,
// alanlı çizgi grafik, dönem hapları, halka grafik + yüzdeli liste ve "dengele" butonu, altta varlık satırları.
type Row = { key: string; w: number };
const MAX_WEIGHT = 40;
const YEARS = [1, 3, 5] as const;
const GROUPS = [tx('Hisse senetleri'), tx('Altın ve gümüş'), tx('Döviz'), tx('Faiz ve fon'), tx('Diğer')];
// Fosfor rengi: koyu temada neon yeşil-sarı, açık temada okunur koyu ton
const MOR = karanlik ? '#C6F432' : '#5F8A00';
const GRI = '#71717A';
const MOR_ACIK = '#E2FB9A';
const MOR_YAZI = karanlik ? '#0A0A0A' : '#FFFFFF'; // fosfor zemin üstündeki yazı
const MOR_KOYU = '#2E3D0A';
// Masraf ekranıyla aynı ışık dili: mor tonlu kart, ince lila kenar (açık temada düz kart)
const KART = karanlik ? 'rgba(20,22,16,0.92)' : colors.background.card;
const KENAR = karanlik ? 'rgba(198,244,50,0.09)' : 'transparent';
const PALET = [MOR, '#6D64F0', '#F5B83D', '#34D399', '#F28B5B', '#60A5FA', '#E879F9', '#F87171', '#2DD4BF', '#FBBF24'];

const toRows = (w: Record<string, number>): Row[] =>
  Object.entries(w)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, v]) => ({ key, w: v }));
const toMap = (rows: Row[]) => Object.fromEntries(rows.filter((r) => r.w > 0).map((r) => [r.key, r.w]));
const sameRows = (a: Row[], b: Row[]) => {
  const x = toMap(a);
  const y = toMap(b);
  return Object.keys(x).length === Object.keys(y).length && Object.entries(x).every(([k, v]) => y[k] === v);
};
const tl = (v: number) => new Intl.NumberFormat(YEREL, { maximumFractionDigits: 0 }).format(Math.round(v));
const pct = (v: number) => (v < 0 ? '−%' : '%') + Math.abs(v).toLocaleString(YEREL, { maximumFractionDigits: 1 });
const riskWord = (s: number) => (s < 0 ? tx('Zayıf') : s < 0.5 ? tx('Orta') : s < 1 ? tx('İyi') : tx('Çok iyi'));

// "Kalan" yüzdeyi en düşük ağırlıklılara birer birer dağıt (%40 sınırını aşmadan)
function fillRemainder(rows: Row[]): Row[] {
  const next = rows.map((r) => ({ ...r }));
  let rest = 100 - next.reduce((s, r) => s + r.w, 0);
  while (rest > 0 && next.some((r) => r.w < MAX_WEIGHT)) {
    const low = next.filter((r) => r.w < MAX_WEIGHT).sort((a, b) => a.w - b.w)[0];
    low.w += 1;
    rest -= 1;
  }
  return next;
}

export default function WhatIfScreen() {
  // "Son denemelerin"den gelindiyse o kayıtlı denemeyi aç
  const q = useLocalSearchParams<{ ayar?: string }>();
  const gelenDeneme = (() => {
    try {
      return q.ayar ? ((JSON.parse(q.ayar) as { deneme?: string }).deneme ?? null) : null;
    } catch {
      return null;
    }
  })();
  const { secili } = usePortfoyler();
  const [evren, setEvren] = useState<Record<string, IkizVarlik>>({});
  const [port, setPort] = useState<IkizPortfoy | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [years, setYears] = useState<(typeof YEARS)[number]>(3);
  const [saved, setSaved] = useState<Deneme[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  const [w, setW] = useState(0);

  // Gerçek portföy: buna HİÇ dokunmuyoruz (FR-077). Ekrandaki her şey bunun kopyası.
  useEffect(() => {
    Promise.all([ikizApi.varliklar(), ikizApi.portfoy(secili?.id), ikizApi.denemeler()]).then(
      ([v, p, d]) => {
        setEvren(Object.fromEntries(v.map((x) => [x.kod, x])));
        setPort(p);
        const acilan = d.find((x) => x.id === gelenDeneme);
        setRows(toRows(acilan ? acilan.agirliklar : p.agirliklar));
        setSaved(d);
      },
      (e) => setYukHata(hataMetni(e)),
    );
  }, [secili?.id]);

  const ORIGINAL = useMemo(() => (port ? toRows(port.agirliklar) : []), [port]);
  const originalW = (key: string) => ORIGINAL.find((r) => r.key === key)?.w ?? 0;
  const labelOf = (key: string) => evren[key]?.ad ?? key;
  const renkOf = (key: string) => {
    const i = [...new Set([...ORIGINAL.map((r) => r.key), ...rows.map((r) => r.key)])].indexOf(key);
    return PALET[(i < 0 ? 0 : i) % PALET.length];
  };

  // ── kurallar ──
  const total = rows.reduce((s, r) => s + r.w, 0);
  const over = rows.filter((r) => r.w > MAX_WEIGHT);
  const valid = total === 100 && over.length === 0 && rows.filter((r) => r.w > 0).length >= 2;
  const changed = port != null && !sameRows(rows, ORIGINAL);
  const setWeight = (key: string, v: number) => setRows(rows.map((r) => (r.key === key ? { ...r, w: Math.max(0, Math.min(100, v)) } : r)));
  const remove = (key: string) => setRows(rows.filter((r) => r.key !== key));
  const add = (key: string) => {
    setRows([...rows, { key, w: 0 }]);
    setAddOpen(false);
  };

  // ── hızlı fikirler ──
  const STOCKS = new Set(Object.values(evren).filter((a) => a.grup === tx('Hisse senetleri')).map((a) => a.kod));
  const IDEAS: { label: string; apply: (r: Row[]) => Row[] }[] = [
    {
      label: tx('Daha çok altın'),
      apply: (rs) => {
        const next = rs.map((r) => ({ ...r }));
        let gold = next.find((r) => r.key === 'XAU_G');
        if (!gold) next.push((gold = { key: 'XAU_G', w: 0 }));
        const from = next.filter((r) => r.key !== 'XAU_G').sort((a, b) => b.w - a.w)[0];
        const take = Math.min(10, MAX_WEIGHT - gold.w, from?.w ?? 0);
        gold.w += take;
        if (from) from.w -= take;
        return next;
      },
    },
    {
      label: tx('Hisseleri azalt'),
      apply: (rs) => {
        const next = rs.map((r) => ({ ...r }));
        let freed = 0;
        for (const r of next)
          if (STOCKS.has(r.key)) {
            const cut = Math.round(r.w * 0.5);
            r.w -= cut;
            freed += cut;
          }
        for (const k of ['MEVDUAT', 'XAU_G']) {
          let t = next.find((r) => r.key === k);
          if (!t) next.push((t = { key: k, w: 0 }));
          const give = Math.min(freed, MAX_WEIGHT - t.w);
          t.w += give;
          freed -= give;
        }
        return fillRemainder(next);
      },
    },
    {
      label: tx('Hepsine eşit'),
      apply: (rs) => {
        const n = rs.length;
        const base = Math.floor(100 / n);
        return rs.map((r, i) => ({ key: r.key, w: base + (i < 100 - base * n ? 1 : 0) }));
      },
    },
  ];

  // ── kıyas (sadece kurallar tamamsa) — backend gerçek fiyatlarla hesaplar ──
  const start = port?.deger ?? 10_000;
  const { sonuc, yukleniyor, hata } = useIkiz(toMap(rows), port ? toMap(ORIGINAL) : null, years, start, valid);
  // Sonuç gerçekten SEÇİLİ dönemin mi? (değilse eski sonuç ekranda kalmasın)
  const sonucYil = sonuc ? Math.round((sonuc.aylar.length - 1) / 12) : null;
  const guncel = sonucYil === years;
  const trial = valid && guncel ? sonuc?.deneme : null;
  const now = guncel ? (sonuc?.karsilastirma ?? null) : null;
  const yokHata = hata && !yukleniyor && !guncel ? hata : null;
  const anahtarRows = JSON.stringify(toMap(rows));
  const [yok, setYok] = useState<number[]>([]); // bu dağılım için verisi olmayan dönemler
  useEffect(() => setYok([]), [anahtarRows]);
  useEffect(() => {
    if (yokHata) setYok((y) => (y.includes(years) ? y : [...y, years]));
  }, [yokHata, years]);
  const ayAdi = (d: string) => new Date(d).toLocaleDateString(YEREL, { month: 'short', year: 'numeric' });
  const end = (v: number[]) => v[v.length - 1];
  const diff = trial && now ? end(trial.degerler) - end(now.degerler) : 0;

  const save = async () => {
    try {
      const d = await ikizApi.kaydet(name.trim() || `Deneme ${saved.length + 1}`, toMap(rows));
      setSaved([d, ...saved]);
      setSaveOpen(false);
      setName('');
    } catch (e) {
      Uyari.alert(tx('Kaydedilemedi'), hataMetni(e));
    }
  };
  const deleteSaved = (d: Deneme) =>
    Uyari.alert(d.ad, 'Bu deneme silinsin mi?', [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('Sil'),
        style: 'destructive',
        onPress: () => ikizApi.sil(d.id).then(() => setSaved(saved.filter((x) => x.id !== d.id)), (e) => Uyari.alert(tx('Silinemedi'), hataMetni(e))),
      },
    ]);

  const notInMix = Object.values(evren).filter((a) => !rows.some((r) => r.key === a.kod));
  const shown = rows.filter((r) => r.w > 0);

  if (!port) {
    return (
      <View style={styles.screen}>
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <View style={styles.content}>
            <Header />
            {yukHata ? <Notice variant="danger" message={yukHata} /> : <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.xl }} />}
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const value = trial ? end(trial.degerler) : start;
  const [ana, kurus] = tl(value).split(',');
  const gain = trial ? trial.olcu.toplam : 0;

  return (
    <View style={styles.screen} onLayout={(e) => setW(e.nativeEvent.layout.width - spacing.lg * 2)}>
      {w > 0 && (
      <Svg width={w + spacing.lg * 2} height={320} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="ikizIsik" cx="50%" cy="0%" rx="75%" ry="100%">
            <Stop offset="0" stopColor={MOR} stopOpacity={karanlik ? 0.38 : 0.2} />
            <Stop offset="0.55" stopColor={MOR_KOYU} stopOpacity={karanlik ? 0.25 : 0.08} />
            <Stop offset="1" stopColor={colors.background.screen} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={w + spacing.lg * 2} height={320} fill="url(#ikizIsik)" />
      </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Header />
          <Text style={styles.lead}>{tx('Portföyünün bir kopyasıyla oyna, geçmişte nasıl giderdi gör.')}</Text>

          {/* ── KAYITLI DENEMELER (FR-078) ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Pressable style={[styles.chip, !changed && styles.chipOn]} onPress={() => setRows(ORIGINAL)}>
              <Ikon name="briefcase-outline" size={13} color={!changed ? colors.background.screen : colors.text.primary} />
              <Text style={[styles.chipText, !changed && styles.chipTextOn]}>{port.ad ? tx('Şu anki: {a}', { a: port.ad }) : tx('Şu anki portföyüm')}</Text>
            </Pressable>
            {saved.map((s) => {
              const active = sameRows(rows, toRows(s.agirliklar));
              return (
                <Pressable key={s.id} style={[styles.chip, active && styles.chipOn]} onPress={() => setRows(toRows(s.agirliklar))} onLongPress={() => deleteSaved(s)}>
                  <Ikon name="bookmark" size={12} color={active ? MOR_YAZI : MOR} />
                  <Text style={[styles.chipText, active && styles.chipTextOn]}>{s.ad}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* ── BÜYÜK DEĞER + GRAFİK + DÖNEM HAPLARI ── */}
          <View style={{ gap: 6, marginTop: spacing.xs }}>
            <Text style={styles.over}>{changed ? tx('Denemen') : tx('Şu anki portföyün')} · son {years} yılda</Text>
            <Text style={styles.big}>
              ₺{ana}
              {kurus ? <Text style={styles.bigFade}>,{kurus}</Text> : null}
            </Text>
            <View style={styles.row}>
              {trial && (
                <View style={[styles.gainPill, { backgroundColor: gain >= 0 ? colors.positive.background : colors.negative.background }]}>
                  <Ikon name={gain >= 0 ? 'caret-up' : 'caret-down'} size={11} color={gain >= 0 ? colors.positive.text : colors.negative.text} />
                  <Text style={[styles.gainText, { color: gain >= 0 ? colors.positive.text : colors.negative.text }]}>{pct(gain)}</Text>
                </View>
              )}
              <Text style={styles.small}>
                {trial && changed
                  ? Math.abs(diff) < 1
                    ? tx('şu ankiyle neredeyse aynı')
                    : tx('{a}₺{b} şu ankine göre', { a: diff > 0 ? '+' : '−', b: tl(Math.abs(diff)) })
                  : tx('₺{a} ile başlasaydın', { a: tl(start) })}
              </Text>
            </View>
          </View>

          {!valid ? (
            <View style={[styles.chartEmpty, { height: 150 }]}>
              <Text style={styles.caption}>{tx('Toplamı %100 yap, sonucu hemen görelim.')}</Text>
            </View>
          ) : yokHata ? (
            <View style={[styles.chartEmpty, { height: 150, gap: spacing.sm }]}>
              <Ikon name="calendar-outline" size={22} color={colors.text.secondary} />
              <Text style={styles.caption}>{yokHata}</Text>
            </View>
          ) : !trial || !now ? (
            <ActivityIndicator color={colors.text.primary} style={{ height: 150 }} />
          ) : (
            <View style={yukleniyor && { opacity: 0.55 }}>
              <AreaChart a={trial.degerler} b={changed ? now.degerler : null} w={w} h={150} />
            </View>
          )}

          <View style={styles.periods}>
            {YEARS.map((y) => (
              <Pressable key={y} style={[styles.period, years === y && styles.periodOn, yok.includes(y) && years !== y && { opacity: 0.4 }]} onPress={() => setYears(y)}>
                <Text style={[styles.periodText, years === y && styles.periodTextOn]}>{tx('Son {a} yıl', { a: y })}</Text>
              </Pressable>
            ))}
          </View>
          {trial && sonuc && (
            <Text style={[styles.small, { textAlign: 'center' }]}>{tx('{a} – {b} arası gerçek fiyatlarla · yıllık {c}', { a: ayAdi(sonuc.aylar[0]), b: ayAdi(sonuc.aylar[sonuc.aylar.length - 1]), c: pct(trial.olcu.yillik) })}</Text>
          )}
          {trial && !changed && (
            <View style={styles.hint}>
              <Ikon name="information-circle-outline" size={15} color={MOR} />
              <Text style={[styles.small, { flex: 1 }]}>{tx('Aşağıdan dağılımı değiştir: aynı dönemde şu anki portföyünden ne kadar farklı giderdi, burada görürsün.')}</Text>
            </View>
          )}

          {/* ışık çizgisi */}
          {w > 0 && (
          <Svg width={w} height={6}>
            <Defs>
              <LinearGradient id="ikizCizgi1" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={MOR} stopOpacity={0} />
                <Stop offset="0.5" stopColor={MOR} stopOpacity={0.9} />
                <Stop offset="1" stopColor={MOR} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect y={2} width={w} height={2} rx={1} fill="url(#ikizCizgi1)" />
          </Svg>
          )}

          {/* Şu anki / Denemen — en kötü anı ve riske göre */}
          {trial && now && changed && (
            <View style={styles.compareRow}>
              {[
                { title: tx('Şu anki'), color: GRI, r: now },
                { title: tx('Denemen'), color: MOR, r: trial },
              ].map((c) => (
                <View key={c.title} style={styles.compareBox}>
                  <View style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: c.color }]} />
                    <Text style={styles.small}>{c.title}</Text>
                  </View>
                  <Text style={styles.compareVal}>₺{tl(end(c.r.degerler))}</Text>
                  <View style={styles.compareLine}>
                    <Text style={styles.small}>{tx('Yıllık getiri')}</Text>
                    <Text style={styles.smallStrong}>{pct(c.r.olcu.yillik)}</Text>
                  </View>
                  <View style={styles.compareLine}>
                    <Text style={styles.small}>{tx('En kötü anı')}</Text>
                    <Text style={styles.smallStrong}>{pct(c.r.olcu.en_kotu)}</Text>
                  </View>
                  <View style={styles.compareLine}>
                    <Text style={styles.small}>{tx('Riske göre')}</Text>
                    <Text style={styles.smallStrong}>{riskWord(c.r.olcu.riske_gore)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* ── HALKA + YÜZDELİ LİSTE + DENGELE (KAYDET) BUTONU ── */}
          <View style={styles.card}>
            <View style={styles.donutRow}>
              <Donut parts={shown.map((r) => ({ v: r.w, c: renkOf(r.key) }))} size={112} center={`${shown.length}`} sub={tx('varlık')} />
              <View style={{ flex: 1, gap: 7 }}>
                {shown.slice(0, 6).map((r) => {
                  const d = r.w - originalW(r.key);
                  return (
                    <View key={r.key} style={styles.legendRow}>
                      <View style={[styles.dot, { backgroundColor: renkOf(r.key) }]} />
                      <Text style={styles.legendName} numberOfLines={1}>
                        {labelOf(r.key)}
                      </Text>
                      <Text style={styles.legendPct}>%{r.w}</Text>
                      <Text style={[styles.legendDiff, { color: d > 0 ? colors.positive.text : d < 0 ? colors.negative.text : colors.text.secondary }]}>
                        {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0'}
                      </Text>
                    </View>
                  );
                })}
                {shown.length > 6 && <Text style={styles.small}>{tx('+{a} varlık daha', { a: shown.length - 6 })}</Text>}
              </View>
            </View>
            {/* Toplam ve kurallar */}
            <View style={[styles.totalBox, { backgroundColor: valid ? colors.positive.background : colors.warning.background }]}>
              <Ikon name={valid ? 'checkmark-circle' : 'alert-circle'} size={16} color={valid ? colors.positive.text : colors.warning.text} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.totalText, { color: valid ? colors.positive.text : colors.warning.text }]}>
                  Toplam %{total}
                  {total < 100 ? tx(' · %{a} boşta', { a: 100 - total }) : total > 100 ? tx(' · %{a} fazla', { a: total - 100 }) : ''}
                </Text>
                {over.length > 0 && (
                  <Text style={styles.small}>
                    {over.map((o) => labelOf(o.key)).join(', ')} %{MAX_WEIGHT}'tan fazla olamaz (tek yere çok para riskli).
                  </Text>
                )}
                {shown.length < 2 && <Text style={styles.small}>{tx('En az 2 varlık olmalı.')}</Text>}
              </View>
              {total < 100 && (
                <Pressable style={styles.fixBtn} onPress={() => setRows(fillRemainder(rows))}>
                  <Text style={styles.fixText}>{tx('Dağıt')}</Text>
                </Pressable>
              )}
            </View>
            <Pressable style={[styles.mainBtn, styles.glowBtn, !(valid && changed) && { opacity: 0.45 }]} disabled={!(valid && changed)} onPress={() => setSaveOpen(true)}>
              {w > spacing.md * 2 && (
              <Svg width={w - spacing.md * 2} height={50} style={StyleSheet.absoluteFill}>
                <Defs>
                  <RadialGradient id="ikizBtn" cx="50%" cy="0%" rx="60%" ry="140%">
                    <Stop offset="0" stopColor={MOR_ACIK} stopOpacity={1} />
                    <Stop offset="1" stopColor={MOR} stopOpacity={0.9} />
                  </RadialGradient>
                </Defs>
                <Rect width={w - spacing.md * 2} height={50} rx={25} fill="url(#ikizBtn)" />
              </Svg>
              )}
              <Ikon name="bookmark-outline" size={16} color={MOR_YAZI} />
              <Text style={styles.mainBtnText}>{tx('Denemeyi kaydet')}</Text>
            </Pressable>
          </View>

          {/* ışık çizgisi */}
          {w > 0 && (
          <Svg width={w} height={6}>
            <Defs>
              <LinearGradient id="ikizCizgi2" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={MOR} stopOpacity={0} />
                <Stop offset="0.5" stopColor={MOR} stopOpacity={0.9} />
                <Stop offset="1" stopColor={MOR} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect y={2} width={w} height={2} rx={1} fill="url(#ikizCizgi2)" />
          </Svg>
          )}

          {/* ── VARLIKLAR: dağılımı değiştir (FR-077) ── */}
          <View style={styles.rowBetween}>
            <Text style={styles.section}>{tx('Dağılımı değiştir')}</Text>
            {changed && (
              <Pressable style={styles.row} onPress={() => setRows(ORIGINAL)} hitSlop={8}>
                <Ikon name="refresh" size={13} color={MOR} />
                <Text style={styles.link}>{tx('Baştan al')}</Text>
              </Pressable>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {IDEAS.map((idea) => (
              <Pressable key={idea.label} style={styles.ideaChip} onPress={() => setRows(idea.apply(rows))}>
                <Ikon name="bulb-outline" size={13} color={MOR} />
                <Text style={styles.ideaText}>{idea.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.card}>
            {rows.map((r, i) => {
              const orig = originalW(r.key);
              const isNew = !ORIGINAL.some((o) => o.key === r.key);
              const moved = r.w !== orig;
              const tooBig = r.w > MAX_WEIGHT;
              return (
                <View key={r.key} style={[styles.assetRow, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={styles.rowBetween}>
                    <AssetLogo name={r.key === 'NAKIT' ? tx('Nakit') : r.key} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.assetName}>{labelOf(r.key)}</Text>
                      <Text style={styles.small}>
                        {isNew ? tx('yeni eklendi') : tx('şu an %{a}', { a: orig })}
                        {moved && !isNew ? ` → %${r.w}` : ''}
                      </Text>
                    </View>
                    <Pressable style={styles.stepBtn} onPress={() => setWeight(r.key, r.w - 1)} hitSlop={6} accessibilityLabel={tx('{a} azalt', { a: labelOf(r.key) })}>
                      <Ikon name="remove" size={14} color={colors.text.primary} />
                    </Pressable>
                    <Text style={[styles.stepVal, moved && { color: MOR }, tooBig && { color: colors.negative.text }]}>%{r.w}</Text>
                    <Pressable style={styles.stepBtn} onPress={() => setWeight(r.key, r.w + 1)} hitSlop={6} accessibilityLabel={tx('{a} artır', { a: labelOf(r.key) })}>
                      <Ikon name="add" size={14} color={colors.text.primary} />
                    </Pressable>
                    <Pressable onPress={() => remove(r.key)} hitSlop={8} accessibilityLabel={tx('{a} çıkar', { a: labelOf(r.key) })}>
                      <Ikon name="close-circle" size={18} color={colors.text.secondary} />
                    </Pressable>
                  </View>
                  {/* çubuk: tam dolu = %40 sınırı. Çizgi = şu anki ağırlık */}
                  <View style={styles.track}>
                    <View style={[styles.bar, { width: `${Math.min(100, (r.w / MAX_WEIGHT) * 100)}%`, backgroundColor: tooBig ? colors.negative.icon : renkOf(r.key) }]} />
                    {!isNew && <View style={[styles.marker, { left: `${Math.min(100, (orig / MAX_WEIGHT) * 100)}%` }]} />}
                  </View>
                </View>
              );
            })}
            <Pressable style={styles.addBtn} onPress={() => setAddOpen(true)}>
              <Ikon name="add" size={15} color={MOR} />
              <Text style={styles.link}>{tx('Varlık ekle')}</Text>
            </Pressable>
          </View>

          <Notice variant="warning" message={tx('Geçmişte iyi gitmesi gelecekte de iyi gideceği anlamına gelmez. Bu bir yatırım tavsiyesi değildir.')} />
        </ScrollView>
      </SafeAreaView>

      {/* ── VARLIK EKLE ── */}
      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAddOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>{tx('Varlık ekle')}</Text>
          <ScrollView style={{ maxHeight: 440 }}>
            {GROUPS.map((g) => {
              const items = notInMix.filter((a) => a.grup === g);
              if (items.length === 0) return null;
              return (
                <View key={g} style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
                  <Text style={styles.groupLabel}>{g}</Text>
                  <View style={styles.chipsWrap}>
                    {items.map((a) => (
                      <Pressable key={a.kod} style={styles.chip} onPress={() => add(a.kod)}>
                        <Ikon name="add" size={13} color={MOR} />
                        <Text style={styles.chipText}>{a.ad}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              );
            })}
            {notInMix.length === 0 && <Text style={styles.caption}>{tx('Hepsi zaten eklenmiş.')}</Text>}
          </ScrollView>
        </View>
        <UyariAlani />
      </Modal>

      {/* ── KAYDET ── */}
      <Modal visible={saveOpen} transparent animationType="slide" onRequestClose={() => setSaveOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSaveOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>{tx('Denemeyi kaydet')}</Text>
          <Text style={styles.caption}>{tx('Sonra yukarıdaki denemeler listesinden açıp tekrar inceleyebilirsin. Silmek için basılı tut.')}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={tx('Deneme {a}', { a: saved.length + 1 })}
            placeholderTextColor={colors.text.secondary}
            maxLength={24}
          />
          <Pressable style={styles.mainBtn} onPress={save}>
            <Text style={styles.mainBtnText}>{tx('Kaydet')}</Text>
          </Pressable>
        </View>
        <UyariAlani />
      </Modal>
    </View>
  );
}

function Header() {
  return (
    <View style={styles.header}>
      <Pressable style={styles.circle} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
        <Ikon name="arrow-back" size={18} color={colors.text.primary} />
      </Pressable>
      <Text style={styles.title}>{tx('Ya şöyle yapsaydım?')}</Text>
      <View style={styles.copyPill}>
        <Ikon name="copy-outline" size={12} color={MOR} />
        <Text style={styles.copyText}>{tx('Kopya')}</Text>
      </View>
    </View>
  );
}

// Alanlı çizgi grafik (eksensiz): denemen dolgulu, şu anki kesikli gri
function AreaChart({ a, b, w, h }: { a: number[]; b: number[] | null; w: number; h: number }) {
  a = a.filter(Number.isFinite);
  b = b ? b.filter(Number.isFinite) : null;
  if (b && b.length < 2) b = null;
  if (w <= 0 || a.length < 2) return <View style={{ height: h }} />;
  const all = [...a, ...(b ?? [])];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const x = (i: number, n: number) => (i / (n - 1)) * w;
  const y = (v: number) => h - 6 - ((v - min) / (max - min || 1)) * (h - 16);
  const yol = (s: number[]) => s.map((v, i) => `${i ? 'L' : 'M'}${x(i, s.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="ikizAlan" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={MOR} stopOpacity={0.3} />
          <Stop offset="1" stopColor={MOR} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {b && <Path d={yol(b)} stroke={GRI} strokeWidth={1.6} strokeDasharray="4 4" fill="none" />}
      <Path d={`${yol(a)} L${w},${h} L0,${h} Z`} fill="url(#ikizAlan)" />
      <Path d={yol(a)} stroke={MOR} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={x(a.length - 1, a.length)} cy={y(a[a.length - 1])} r={4.5} fill={colors.background.screen} stroke={MOR} strokeWidth={2.5} />
    </Svg>
  );
}

// Halka grafik: ortada varlık sayısı
function Donut({ parts, size, center, sub }: { parts: { v: number; c: string }[]; size: number; center: string; sub: string }) {
  const r = size / 2 - 9;
  const cev = 2 * Math.PI * r;
  const top = parts.reduce((s, p) => s + p.v, 0) || 1;
  let acc = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={12} fill="none" />
        {parts.filter((p) => p.v > 0).map((p, i) => {
          const len = (p.v / top) * cev;
          const el = (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={p.c}
              strokeWidth={12}
              fill="none"
              strokeDasharray={`${Math.max(0, len - 3)} ${cev}`}
              strokeDashoffset={-acc}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          acc += len;
          return el;
        })}
      </Svg>
      <Text style={styles.donutNum}>{center}</Text>
      <Text style={styles.small}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm + 2, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 24, fontWeight: '700', color: colors.text.primary },
  copyPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: 'rgba(198,244,50,0.35)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  copyText: { fontSize: 11, fontWeight: '700', color: karanlik ? MOR_ACIK : MOR },
  lead: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },

  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: karanlik ? 'rgba(198,244,50,0.08)' : colors.background.card, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: MOR },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },
  chipTextOn: { color: MOR_YAZI },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  over: { fontSize: 13, color: colors.text.secondary },
  big: { fontSize: 40, fontWeight: '700', color: colors.text.primary, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  bigFade: { color: colors.text.secondary, fontWeight: '600' },
  gainPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  gainText: { fontSize: 12, fontWeight: '700' },
  chartEmpty: { alignItems: 'center', justifyContent: 'center' },

  periods: { flexDirection: 'row', backgroundColor: KART, borderRadius: radius.full, padding: 4, borderWidth: 1, borderColor: KENAR },
  period: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  periodOn: { backgroundColor: karanlik ? 'rgba(198,244,50,0.16)' : colors.text.primary, borderWidth: 1, borderColor: karanlik ? 'rgba(198,244,50,0.3)' : 'transparent' },
  periodText: { fontSize: 13, fontWeight: '600', color: colors.text.secondary },
  periodTextOn: { color: karanlik ? MOR_ACIK : colors.background.screen },

  compareRow: { flexDirection: 'row', gap: spacing.sm },
  compareBox: { flex: 1, backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 18, padding: spacing.sm + 2, gap: 4 },
  compareVal: { fontSize: 18, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  compareLine: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: karanlik ? 'rgba(198,244,50,0.07)' : colors.background.card, borderRadius: 14, padding: spacing.sm },

  card: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  donutNum: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendName: { flex: 1, fontSize: 13, color: colors.text.primary },
  legendPct: { width: 34, textAlign: 'right', fontSize: 13, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  legendDiff: { width: 30, textAlign: 'right', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  totalBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 14, padding: spacing.sm },
  totalText: { fontSize: 13, fontWeight: '700' },
  fixBtn: { backgroundColor: colors.text.primary, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  fixText: { fontSize: 12, fontWeight: '700', color: colors.background.screen },
  mainBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: MOR, borderRadius: radius.full, paddingVertical: 13 },
  glowBtn: { height: 50, paddingVertical: 0, backgroundColor: 'transparent', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(198,244,50,0.25)' },
  mainBtnText: { fontSize: 15, fontWeight: '700', color: MOR_YAZI },

  section: { fontSize: 17, fontWeight: '700', color: colors.text.primary, marginTop: spacing.xs },
  link: { fontSize: 13, fontWeight: '700', color: karanlik ? MOR_ACIK : MOR },
  ideaChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: karanlik ? 'rgba(198,244,50,0.25)' : colors.lineStrong, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  ideaText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },
  assetRow: { gap: 8, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: karanlik ? 'rgba(198,244,50,0.07)' : colors.line },
  assetName: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  stepBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.screen, alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 38, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.line, marginLeft: 44 },
  bar: { height: 4, borderRadius: 2 },
  marker: { position: 'absolute', top: -3, width: 2, height: 10, marginLeft: -1, borderRadius: 1, backgroundColor: colors.text.secondary },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingTop: spacing.xs },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: karanlik ? '#14141C' : colors.background.card, borderTopWidth: 1, borderColor: KENAR, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  groupLabel: { fontSize: 12, fontWeight: '700', color: colors.text.secondary },
  input: { backgroundColor: colors.background.screen, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 15, color: colors.text.primary },

  dot: { width: 8, height: 8, borderRadius: 4 },
  caption: { fontSize: 13, color: colors.text.secondary, textAlign: 'center' },
  small: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
