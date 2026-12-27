import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { gecmisApi, sonApi, type GecmisKod, type GecmisSonuc, ikizApi, type IkizVarlik } from '@/api/simulasyon';
import { AssetLogo } from '@/components/asset-logo';
import { Notice } from '@/components/notice';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, radius, spacing } from '@/theme';

// UC-29 · FR-071–076 — "AI geçmişte olsaydı ne yapardı?"
// Backend gerçek günlük fiyatlarla, her ayın ilk iş günü 4 yöntemi yeniden dağıtır: uygulamadaki yapay zekâ modeli,
// klasik yöntem, eşit böl, sadece borsa. AI o güne kadarki fiyatları görür, sonrasını bilmez.
// Düzen "Ya şöyle yapsaydım?" ile aynı; renk pembe.
const PEMBE = karanlik ? '#F472B6' : '#BE185D';
const PEMBE_ACIK = '#FBCFE8';
const PEMBE_KOYU = '#4A1230';
const PEMBE_YAZI = karanlik ? '#2A0716' : '#FFFFFF';
const KART = karanlik ? 'rgba(26,16,22,0.92)' : colors.background.card;
const KENAR = karanlik ? 'rgba(244,114,182,0.10)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(244,114,182,${a})` : `rgba(190,24,93,${a})`);

const RENK: Record<GecmisKod, string> = { ai: PEMBE, klasik: '#60A5FA', esit: '#34D399', xu100: '#F5B83D' };
const ACIKLAMA: Record<GecmisKod, string> = {
  ai: tx('Yapay zekâ modeli her ay yeniden dağıtır'),
  klasik: tx('Son 1 yılın fiyatlarıyla riski dengeler'),
  esit: tx('Parayı seçtiklerine eşit böler'),
  xu100: tx('Hepsini BIST 100\'e koyup bekler'),
};
const Y = new Date().getFullYear();
const DONEMLER = [
  { label: tx('Son 1 yıl'), start: Y, end: Y + 1 },
  { label: tx('Son 3 yıl'), start: Y - 2, end: Y + 1 },
  { label: tx('Son 5 yıl'), start: Y - 4, end: Y + 1 },
  { label: tx('2018 kur krizi'), start: 2018, end: 2019 },
];
const GROUPS = [tx('Hisse senetleri'), tx('Altın ve gümüş'), tx('Döviz'), tx('Faiz ve fon'), tx('Diğer')];

const tl = (v: number) => new Intl.NumberFormat(YEREL, { maximumFractionDigits: 0 }).format(Math.round(v));
const pct = (v: number, d = 0) => (v < 0 ? '−%' : '%') + Math.abs(v).toLocaleString(YEREL, { maximumFractionDigits: d, minimumFractionDigits: d });
const sPct = (v: number, d = 0) => (v > 0 ? '+' : '') + pct(v, d);
const riskWord = (v: number) => (v < 0 ? tx('Zayıf') : v < 0.5 ? tx('Orta') : v < 1 ? tx('İyi') : tx('Çok iyi'));
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const son = (v: number[]) => v[v.length - 1];

export default function BacktestScreen() {
  // "Son denemelerin"den gelindiyse aynı ayarlarla aç ve hemen çalıştır
  const q = useLocalSearchParams<{ ayar?: string }>();
  const gelen = useRef<{ baslangic?: number; bitis?: number; varliklar?: string[]; masraf?: boolean; tutar?: number } | null>(
    (() => {
      try {
        return q.ayar ? JSON.parse(q.ayar) : null;
      } catch {
        return null;
      }
    })(),
  );
  const [otomatik, setOtomatik] = useState(!!gelen.current);
  const { secili } = usePortfoyler();
  const [evren, setEvren] = useState<IkizVarlik[]>([]);
  const [benim, setBenim] = useState<string[]>([]);
  const [assets, setAssets] = useState<string[]>([]);
  const [startYear, setStartYear] = useState(Y - 2);
  const [endYear, setEndYear] = useState(Y + 1);
  const [masraf, setMasraf] = useState(true);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [res, setRes] = useState<{ key: string; data: GecmisSonuc; tutar: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [w, setW] = useState(0);
  const [tutar, setTutar] = useState(10_000);
  const [tutarYazi, setTutarYazi] = useState('10.000');
  const tutarAyarla = (v: number) => {
    setTutar(v);
    setTutarYazi(tl(v));
  };

  useEffect(() => {
    Promise.all([ikizApi.varliklar(), ikizApi.portfoy(secili?.id).catch(() => null)]).then(([v, p]) => {
      setEvren(v);
      const mine = p ? Object.keys(p.agirliklar).filter((k) => k !== 'NAKIT') : [];
      setBenim(mine);
      const g = gelen.current;
      if (g?.varliklar && g.varliklar.length >= 2) {
        setAssets(g.varliklar);
        if (g.baslangic) setStartYear(g.baslangic);
        if (g.bitis) setEndYear(g.bitis);
        if (typeof g.masraf === 'boolean') setMasraf(g.masraf);
      } else setAssets((a) => (a.length ? a : mine.length >= 2 ? mine : karmaOf(v)));
      if (gelen.current?.tutar) tutarAyarla(gelen.current.tutar);
      else if (p?.portfoy_id && p.deger > 0) tutarAyarla(Math.round(p.deger)); // varsayılan: portföyünün bugünkü değeri
    }, (e) => setHata(hataMetni(e)));
  }, [secili?.id]);

  const ad = useMemo(() => Object.fromEntries(evren.map((v) => [v.kod, v.ad])), [evren]);
  const hisseler = evren.filter((v) => v.grup === tx('Hisse senetleri')).map((v) => v.kod);
  const PRESETS = [
    ...(benim.length >= 2 ? [{ label: tx('Benim portföyüm'), keys: benim }] : []),
    { label: tx('Karma'), keys: karmaOf(evren) },
    { label: tx('Temkinli'), keys: ['XAU_G', 'USDTRY', 'EURTRY', 'MEVDUAT'].filter((k) => ad[k]) },
    { label: tx('Sadece hisse'), keys: hisseler.slice(0, 10) },
  ];

  const key = JSON.stringify([[...assets].sort(), startYear, endYear, masraf, tutar]);
  const stale = res !== null && res.key !== key;
  const errors = [
    ...(assets.length < 2 ? [tx('En az 2 yatırım seç.')] : []),
    ...(tutar < 100 ? [tx('Tutar en az ₺100 olmalı.')] : []),
    ...(endYear <= startYear ? [tx('Bitiş, başlangıçtan sonra olmalı.')] : []),
    ...(endYear - startYear > 10 ? [tx('En fazla 10 yıllık dönem seçilebilir.')] : []),
  ];

  const run = () => {
    if (errors.length || busy) return;
    setBusy(true);
    setHata(null);
    const k = key;
    const t = tutar;
    gecmisApi.calistir(assets, startYear, endYear, masraf, tutar).then(
      (d) => {
        setRes({ key: k, data: d, tutar: t });
        setBusy(false);
        // "Son denemelerin"e yaz: başlık dönemin adı, özet AI'nin (yoksa en iyinin) toplam getirisi
        const donem = DONEMLER.find((x) => x.start === startYear && x.end === endYear)?.label ?? `${startYear}–${endYear > Y ? 'bugün' : endYear}`;
        const on = d.stratejiler.find((x) => x.kod === 'ai') ?? d.stratejiler[0];
        const tp = on?.olcu.toplam ?? 0;
        sonApi.yaz('backtest', tx('{a} · {b} yatırım', { a: donem, b: assets.length }), { baslangic: startYear, bitis: endYear, varliklar: assets, masraf, tutar: t },
          `${tp > 0 ? '+' : tp < 0 ? '−' : ''}%${Math.abs(Math.round(tp))}`);
      },
      (e) => {
        setHata(hataMetni(e));
        setBusy(false);
      },
    );
  };
  useEffect(() => {
    if (otomatik && evren.length && assets.length >= 2 && !busy) {
      setOtomatik(false);
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otomatik, evren.length, assets, startYear, endYear]);
  const toggle = (k: string) => setAssets(assets.includes(k) ? assets.filter((x) => x !== k) : [...assets, k]);

  const data = res && !stale ? res.data : null;
  const ai = data?.stratejiler.find((s) => s.kod === 'ai') ?? null;
  const rivals = data?.stratejiler.filter((s) => s.kod !== 'ai') ?? [];
  const ranked = data ? [...data.stratejiler].sort((a, b) => son(b.degerler) - son(a.degerler)) : [];
  const rank = ai ? ranked.findIndex((s) => s.kod === 'ai') + 1 : 0;
  const lead = ai ?? ranked[0] ?? null; // AI yoksa en iyi yöntem öne çıkar
  const borsa = rivals.find((s) => s.kod === 'xu100');
  const verdict = !ai
    ? null
    : rank === 1
      ? { title: tx('AI kazandı'), sub: tx('3 yöntemin hepsini geçti.'), icon: 'trophy', tone: colors.positive.text }
      : rank === 4
        ? { title: tx('AI geride kaldı'), sub: tx('Bu dönemde 3 yöntem de daha iyi yaptı.'), icon: 'trending-down', tone: colors.negative.text }
        : { title: tx('AI {a}. oldu', { a: rank }), sub: tx('3 yöntemden {a} tanesini geçti.', { a: 4 - rank }), icon: 'podium', tone: colors.warning.text };
  const years = ai ? Object.keys(ai.yillar) : [];

  return (
    <View style={styles.screen} onLayout={(e) => setW(e.nativeEvent.layout.width - spacing.lg * 2)}>
      {w > 0 && (
        <Svg width={w + spacing.lg * 2} height={320} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="btIsik" cx="50%" cy="0%" rx="75%" ry="100%">
              <Stop offset="0" stopColor={PEMBE} stopOpacity={karanlik ? 0.36 : 0.18} />
              <Stop offset="0.55" stopColor={PEMBE_KOYU} stopOpacity={karanlik ? 0.28 : 0.06} />
              <Stop offset="1" stopColor={colors.background.screen} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={w + spacing.lg * 2} height={320} fill="url(#btIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Pressable style={styles.circle} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
              <Ikon name="arrow-back" size={18} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.title}>{tx('Geçmişte dene')}</Text>
            <View style={styles.tagPill}>
              <Ikon name="time" size={12} color={karanlik ? PEMBE_ACIK : PEMBE} />
              <Text style={styles.tagText}>{tx('Gerçek veri')}</Text>
            </View>
          </View>
          <Text style={styles.lead}>{tx('AI geçmişte olsaydı ne yapardı? Gerçek fiyatlarla 3 basit yöntemle yarıştır.')}</Text>
          <View style={styles.card}>
            {[
              ['wallet', tx('Tutarı ve yatırımları sen seçersin.')],
              ['calendar', tx('Her ayın başında her yöntem paranı seçtiklerine kendi kuralıyla dağıtır.')],
              ['eye-off', tx('AI o güne kadarki fiyatları görür, sonrasını bilmez.')],
            ].map(([i, t]) => (
              <View key={t} style={styles.row}>
                <Ikon name={i as IkonAdi} size={15} color={PEMBE} />
                <Text style={[styles.small, { flex: 1, fontSize: 12 }]}>{t}</Text>
              </View>
            ))}
          </View>

          {/* ── BÜYÜK SONUÇ ── */}
          {data && lead && (
            <View style={{ gap: 6 }}>
              <Text style={styles.over}>
                {lead.ad} ile · ₺{tl(res?.tutar ?? tutar)} → {new Date(data.bitis).toLocaleDateString(YEREL, { month: 'short', year: 'numeric' })}
              </Text>
              <Text style={styles.big}>₺{tl(son(lead.degerler))}</Text>
              <View style={styles.row}>
                <View style={[styles.gainPill, { backgroundColor: lead.olcu.toplam >= 0 ? colors.positive.background : colors.negative.background }]}>
                  <Ikon name={lead.olcu.toplam >= 0 ? 'caret-up' : 'caret-down'} size={11} color={lead.olcu.toplam >= 0 ? colors.positive.text : colors.negative.text} />
                  <Text style={[styles.gainText, { color: lead.olcu.toplam >= 0 ? colors.positive.text : colors.negative.text }]}>{pct(lead.olcu.toplam, 1)}</Text>
                </View>
                {borsa && lead.kod !== 'xu100' && (
                  <Text style={styles.small}>
                    {son(lead.degerler) >= son(borsa.degerler) ? '+' : '−'}₺{tl(Math.abs(son(lead.degerler) - son(borsa.degerler)))} sadece borsaya göre
                  </Text>
                )}
              </View>
            </View>
          )}
          {verdict && (
            <View style={styles.row}>
              <View style={[styles.sevIcon, { backgroundColor: ince(0.14) }]}>
                <Ikon name={verdict.icon as IkonAdi} size={18} color={verdict.tone} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sevText}>{verdict.title}</Text>
                <Text style={styles.small}>{verdict.sub}</Text>
              </View>
            </View>
          )}
          {data && <MultiChart data={data} w={w} h={170} />}
          {data && (
            <View style={styles.legend}>
              {data.stratejiler.map((s) => (
                <View key={s.kod} style={styles.row}>
                  <View style={[styles.dot, { backgroundColor: RENK[s.kod] }]} />
                  <Text style={styles.small}>{s.ad}</Text>
                </View>
              ))}
            </View>
          )}
          {data?.ai_not && <Notice variant="info" message={data.ai_not} />}

          {/* ── TUTAR ── */}
          <View style={styles.card}>
            <Text style={styles.small}>{tx('Ne kadarla başlasaydın?')}</Text>
            <View style={styles.row}>
              <Text style={styles.tutarTL}>₺</Text>
              <TextInput
                style={styles.tutarInput}
                value={tutarYazi}
                onChangeText={(t) => {
                  const n = parseInt(t.replace(/\D/g, '').slice(0, 10) || '0', 10);
                  setTutar(n);
                  setTutarYazi(n ? tl(n) : '');
                }}
                keyboardType="number-pad"
                selectTextOnFocus
                placeholder="10.000"
                placeholderTextColor={colors.text.secondary}
              />
            </View>
          </View>

          {/* ── DÖNEM ── */}
          <View style={styles.periods}>
            {DONEMLER.map((p) => {
              const on = p.start === startYear && p.end === endYear;
              return (
                <Pressable
                  key={p.label}
                  style={[styles.period, on && styles.periodOn]}
                  onPress={() => {
                    setStartYear(p.start);
                    setEndYear(p.end);
                  }}
                >
                  <Text style={[styles.periodText, on && styles.periodTextOn]} numberOfLines={1}>
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.yearRow}>
            <YearStepper label={tx('Başlangıç')} value={startYear} text={tx('Ocak {a}', { a: startYear })} onChange={(v) => setStartYear(Math.max(2010, Math.min(Y, v)))} />
            <Ikon name="arrow-forward" size={16} color={colors.text.secondary} style={{ marginTop: 16 }} />
            <YearStepper label={tx('Bitiş')} value={endYear} text={endYear > Y ? tx('Bugün') : tx('Ocak {a}', { a: endYear })} onChange={(v) => setEndYear(Math.max(2011, Math.min(Y + 1, v)))} />
          </View>

          {/* ── ÇALIŞTIR ── */}
          {errors.map((e) => (
            <Notice key={e} variant="danger" message={e} />
          ))}
          {hata && <Notice variant="danger" message={hata} />}
          {stale && <Notice variant="info" message={tx('Ayarları değiştirdin. Yeni sonuç için tekrar dene.')} />}
          <Pressable style={[styles.mainBtn, (errors.length > 0 || busy) && { opacity: 0.45 }]} onPress={run} disabled={errors.length > 0 || busy}>
            {w > spacing.md && (
              <Svg width={w} height={50} style={StyleSheet.absoluteFill}>
                <Defs>
                  <RadialGradient id="btBtn" cx="50%" cy="0%" rx="60%" ry="140%">
                    <Stop offset="0" stopColor={PEMBE_ACIK} stopOpacity={1} />
                    <Stop offset="1" stopColor={PEMBE} stopOpacity={0.95} />
                  </RadialGradient>
                </Defs>
                <Rect width={w} height={50} rx={25} fill="url(#btBtn)" />
              </Svg>
            )}
            {busy ? <ActivityIndicator color={PEMBE_YAZI} /> : <Ikon name="play" size={16} color={PEMBE_YAZI} weight="fill" />}
            <Text style={styles.mainBtnText}>{busy ? tx('Gerçek fiyatlarla hesaplanıyor…') : tx('Geçmişte dene')}</Text>
          </Pressable>

          {data && (
            <>
              {w > 0 && <Streak id="btCizgi1" w={w} />}

              {/* ── RAKİPLER ── */}
              <Text style={styles.section}>{tx('Kim ne kadar kazandırdı?')}</Text>
              <View style={styles.card}>
                {ranked.map((s, i) => {
                  const fark = ai && s.kod !== 'ai' ? son(ai.degerler) - son(s.degerler) : null;
                  return (
                    <View key={s.kod} style={[styles.vsRow, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}>
                      <Text style={styles.rank}>{i + 1}</Text>
                      <View style={[styles.dot, { backgroundColor: RENK[s.kod], width: 10, height: 10, borderRadius: 5 }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.assetName}>{s.ad}</Text>
                        <Text style={styles.small}>{ACIKLAMA[s.kod]}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.assetName}>₺{tl(son(s.degerler))}</Text>
                        {fark != null ? (
                          <Text style={[styles.small, { color: fark >= 0 ? colors.positive.text : colors.negative.text }]}>
                            AI {fark >= 0 ? tx('₺{a} önde', { a: tl(fark) }) : tx('₺{a} geride', { a: tl(-fark) })}
                          </Text>
                        ) : (
                          <Text style={styles.small}>{sPct(s.olcu.toplam, 0)}</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* ── ÜÇ KUTU ── */}
              {lead && (
                <View style={styles.statRow}>
                  {[
                    { icon: 'pulse', v: pct(lead.olcu.en_kotu, 0), l: tx('En kötü anı'), h: tx('tepeden en çok düşüş') },
                    { icon: 'shield-checkmark', v: riskWord(lead.olcu.riske_gore), l: tx('Riske göre'), h: tx('riske değdi mi?') },
                    { icon: 'swap-horizontal', v: String(lead.olcu.islem), l: tx('Al-sat'), h: masraf ? tx('masraf düşüldü') : tx('masrafsız') },
                  ].map((t) => (
                    <View key={t.l} style={styles.statTile}>
                      <Ikon name={t.icon as IkonAdi} size={16} color={PEMBE} />
                      <Text style={styles.statValue}>{t.v}</Text>
                      <Text style={styles.statLabel}>{t.l}</Text>
                      <Text style={styles.small}>{t.h}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* ── YIL YIL ── */}
              {ai && years.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardHeading}>{tx('Yıl yıl')}</Text>
                  {years.map((y) => {
                    const a = ai.yillar[y];
                    const enIyiRakip = Math.max(...rivals.map((r) => r.yillar[y] ?? -Infinity));
                    const onde = a >= enIyiRakip;
                    return (
                      <View key={y} style={styles.yearLine}>
                        <Text style={[styles.assetName, { width: 48 }]}>{y}</Text>
                        <Text style={[styles.yearVal, { color: a >= 0 ? colors.positive.text : colors.negative.text }]}>{sPct(a, 0)}</Text>
                        <Text style={[styles.small, { flex: 1 }]}>en iyi rakip {sPct(enIyiRakip, 0)}</Text>
                        <View style={[styles.yearChip, { backgroundColor: onde ? ince(0.16) : 'transparent', borderColor: onde ? 'transparent' : ince(0.25) }]}>
                          <Text style={[styles.yearChipText, { color: onde ? (karanlik ? PEMBE_ACIK : PEMBE) : colors.text.secondary }]}>{onde ? tx('AI önde') : tx('Geride')}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* ── AI PARAYI NEREYE KOYDU ── */}
              {data.ai_dagilim.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardHeading}>{tx('AI parayı nereye koydu?')}</Text>
                  <Text style={styles.small}>{tx('Dönem boyunca ortalama pay · son kararı')}</Text>
                  {data.ai_dagilim.slice(0, 8).map((p) => (
                    <View key={p.kod} style={{ gap: 6 }}>
                      <View style={styles.rowBetween}>
                        <AssetLogo name={p.kod} size={30} />
                        <Text style={[styles.assetName, { flex: 1 }]}>{p.ad}</Text>
                        <Text style={styles.smallStrong}>%{p.ortalama.toLocaleString(YEREL)}</Text>
                        <Text style={[styles.small, { width: 52, textAlign: 'right' }]}>son %{p.son.toLocaleString(YEREL)}</Text>
                      </View>
                      <View style={styles.track}>
                        <View style={[styles.bar, { width: `${Math.min(100, (p.ortalama / 40) * 100)}%` }]} />
                      </View>
                    </View>
                  ))}
                  {data.ai_disi.length > 0 && <Text style={styles.small}>{tx('AI şunları tanımıyor, onlara para koymadı: {a}.', { a: data.ai_disi.join(', ') })}</Text>}
                </View>
              )}

              {/* ── DETAY TABLOSU ── */}
              <Pressable style={styles.howBtn} onPress={() => setDetails(!details)}>
                <Ikon name="grid" size={15} color={PEMBE} />
                <Text style={styles.link}>{details ? tx('Detayları gizle') : tx('Detaylı karşılaştırma')}</Text>
                <Ikon name={details ? 'chevron-up' : 'chevron-down'} size={15} color={PEMBE} />
              </Pressable>
              {details && (
                <View style={styles.card}>
                  <View style={styles.tRow}>
                    <View style={{ flex: 1.4 }} />
                    {data.stratejiler.map((s) => (
                      <Text key={s.kod} style={[styles.tHead, { color: RENK[s.kod] }]} numberOfLines={1}>
                        {s.ad.split(' ')[0]}
                      </Text>
                    ))}
                  </View>
                  {(
                    [
                      [tx('Toplam'), (s) => pct(s.olcu.toplam, 0)],
                      [tx('Yılda ort.'), (s) => pct(s.olcu.yillik, 1)],
                      [tx('En kötü anı'), (s) => pct(s.olcu.en_kotu, 0)],
                      [tx('Riske göre'), (s) => riskWord(s.olcu.riske_gore)],
                      [tx('Al-sat'), (s) => String(s.olcu.islem)],
                    ] as [string, (s: GecmisSonuc['stratejiler'][number]) => string][]
                  ).map(([l, f]) => (
                    <View key={l} style={styles.tRow}>
                      <Text style={[styles.small, { flex: 1.4 }]}>{l}</Text>
                      {data.stratejiler.map((s) => (
                        <Text key={s.kod} style={styles.tCell}>
                          {f(s)}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </>
          )}

          {w > 0 && <Streak id="btCizgi2" w={w} />}

          {/* ── NELERE YATIRIM ── */}
          <View style={styles.rowBetween}>
            <Text style={styles.section}>{tx('Nelere yatırım yapılsın?')}</Text>
            <Text style={styles.small}>{tx('{a} seçili', { a: assets.length })}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {PRESETS.filter((p) => p.keys.length >= 2).map((p) => {
              const on = sameSet(assets, p.keys);
              return (
                <Pressable key={p.label} style={[styles.chip, on && styles.chipOn]} onPress={() => setAssets(p.keys)}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{p.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.card}>
            {GROUPS.map((g, gi) => {
              const items = evren.filter((v) => v.grup === g);
              if (!items.length) return null;
              const chosen = items.filter((v) => assets.includes(v.kod));
              const open = openGroup === g;
              return (
                <View key={g} style={[styles.group, gi === 0 && { borderTopWidth: 0, paddingTop: 0 }]}>
                  <Pressable style={styles.rowBetween} onPress={() => setOpenGroup(open ? null : g)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.assetName}>{g}</Text>
                      <Text style={styles.small} numberOfLines={1}>
                        {chosen.length ? chosen.map((v) => v.ad).join(', ') : tx('Seçilmedi')}
                      </Text>
                    </View>
                    <Text style={styles.smallStrong}>
                      {chosen.length}/{items.length}
                    </Text>
                    <Ikon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.text.secondary} />
                  </Pressable>
                  {open && (
                    <View style={styles.chipsWrap}>
                      {items.map((v) => {
                        const on = assets.includes(v.kod);
                        return (
                          <Pressable key={v.kod} style={[styles.chip, on && styles.chipOn]} onPress={() => toggle(v.kod)}>
                            {on && <Ikon name="checkmark" size={13} color={PEMBE_YAZI} />}
                            <Text style={[styles.chipText, on && styles.chipTextOn]}>{v.ad}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
            <View style={[styles.group, styles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.assetName}>{tx('Masrafları hesaba kat')}</Text>
                <Text style={styles.small}>{tx('Her alım-satımda komisyon ödenir. Kapatırsan sonuç olduğundan iyi görünür.')}</Text>
              </View>
              <Switch value={masraf} onValueChange={setMasraf} trackColor={{ true: PEMBE }} />
            </View>
          </View>

          <Notice variant="warning" message={tx('Geçmişte iyi gitmesi gelecekte de iyi gideceği anlamına gelmez. Yatırım tavsiyesi değildir.')} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function karmaOf(v: IkizVarlik[]) {
  const var_ = new Set(v.map((x) => x.kod));
  const hisse = v.filter((x) => x.grup === tx('Hisse senetleri')).slice(0, 4).map((x) => x.kod);
  return [...['XAU_G', 'USDTRY', 'MEVDUAT'].filter((k) => var_.has(k)), ...hisse];
}

function YearStepper({ label, value, text, onChange }: { label: string; value: number; text: string; onChange: (v: number) => void }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={styles.small}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable style={styles.stepBtn} onPress={() => onChange(value - 1)} hitSlop={6} accessibilityLabel={tx('{a} azalt', { a: label })}>
          <Ikon name="remove" size={14} color={colors.text.primary} />
        </Pressable>
        <Text style={styles.stepValue}>{text}</Text>
        <Pressable style={styles.stepBtn} onPress={() => onChange(value + 1)} hitSlop={6} accessibilityLabel={tx('{a} artır', { a: label })}>
          <Ikon name="add" size={14} color={colors.text.primary} />
        </Pressable>
      </View>
    </View>
  );
}

function Streak({ id, w }: { id: string; w: number }) {
  return (
    <Svg width={w} height={6}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={PEMBE} stopOpacity={0} />
          <Stop offset="0.5" stopColor={PEMBE} stopOpacity={0.9} />
          <Stop offset="1" stopColor={PEMBE} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect y={2} width={w} height={2} rx={1} fill={`url(#${id})`} />
    </Svg>
  );
}

// Eksensiz çok çizgili grafik: AI (ya da öndeki) dolgulu pembe, diğerleri ince renkli çizgi
function MultiChart({ data, w, h }: { data: GecmisSonuc; w: number; h: number }) {
  const seri = data.stratejiler.map((s) => ({ kod: s.kod, v: s.degerler.filter(Number.isFinite) })).filter((s) => s.v.length >= 2);
  if (w <= 0 || seri.length === 0) return <View style={{ height: h }} />;
  const all = seri.flatMap((s) => s.v);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const x = (i: number, n: number) => (i / (n - 1)) * w;
  const y = (v: number) => h - 6 - ((v - min) / (max - min || 1)) * (h - 16);
  const yol = (s: number[]) => s.map((v, i) => `${i ? 'L' : 'M'}${x(i, s.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const on = seri.find((s) => s.kod === 'ai') ?? seri[0];
  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="btAlan" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={RENK[on.kod]} stopOpacity={0.3} />
          <Stop offset="1" stopColor={RENK[on.kod]} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {seri
        .filter((s) => s !== on)
        .map((s) => (
          <Path key={s.kod} d={yol(s.v)} stroke={RENK[s.kod]} strokeWidth={1.4} strokeOpacity={0.8} fill="none" />
        ))}
      <Path d={`${yol(on.v)} L${w},${h} L0,${h} Z`} fill="url(#btAlan)" />
      <Path d={yol(on.v)} stroke={RENK[on.kod]} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={w} cy={y(on.v[on.v.length - 1])} r={4.5} fill={colors.background.screen} stroke={RENK[on.kod]} strokeWidth={2.5} />
    </Svg>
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
  tagPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: ince(0.4), borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  tagText: { fontSize: 11, fontWeight: '700', color: karanlik ? PEMBE_ACIK : PEMBE },
  lead: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },

  over: { fontSize: 13, color: colors.text.secondary },
  big: { fontSize: 40, fontWeight: '700', color: colors.text.primary, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  gainPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  gainText: { fontSize: 12, fontWeight: '700' },
  sevIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sevText: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },

  periods: { flexDirection: 'row', backgroundColor: KART, borderRadius: radius.full, padding: 4, borderWidth: 1, borderColor: KENAR },
  period: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  periodOn: { backgroundColor: karanlik ? ince(0.18) : colors.text.primary, borderWidth: 1, borderColor: karanlik ? ince(0.35) : 'transparent' },
  periodText: { fontSize: 12, fontWeight: '600', color: colors.text.secondary },
  periodTextOn: { color: karanlik ? PEMBE_ACIK : colors.background.screen },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: radius.full, padding: 4 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.screen, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 14, fontWeight: '700', color: colors.text.primary },

  tutarTL: { fontSize: 28, fontWeight: '700', color: colors.text.secondary },
  tutarInput: { flex: 1, fontSize: 30, fontWeight: '700', color: colors.text.primary, paddingVertical: 2, fontVariant: ['tabular-nums'] },
  mainBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, overflow: 'hidden', backgroundColor: PEMBE, borderWidth: 1, borderColor: ince(0.3) },
  mainBtnText: { fontSize: 15, fontWeight: '700', color: PEMBE_YAZI },

  section: { fontSize: 17, fontWeight: '700', color: colors.text.primary, marginTop: spacing.xs },
  card: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  cardHeading: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  vsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  rank: { width: 16, fontSize: 13, fontWeight: '700', color: colors.text.secondary },
  assetName: { fontSize: 14, fontWeight: '600', color: colors.text.primary },

  statRow: { flexDirection: 'row', gap: spacing.sm },
  statTile: { flex: 1, backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 18, padding: spacing.sm + 2, gap: 2 },
  statValue: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginTop: 4 },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.text.primary },

  yearLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  yearVal: { width: 56, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  yearChip: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  yearChipText: { fontSize: 11, fontWeight: '700' },

  track: { height: 4, borderRadius: 2, backgroundColor: ince(0.1), marginLeft: 38 },
  bar: { height: 4, borderRadius: 2, backgroundColor: PEMBE },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  link: { fontSize: 13, fontWeight: '700', color: karanlik ? PEMBE_ACIK : PEMBE },
  tRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tHead: { flex: 1, fontSize: 11, fontWeight: '700', textAlign: 'right' },
  tCell: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.text.primary, textAlign: 'right', fontVariant: ['tabular-nums'] },

  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: ince(0.08), borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: PEMBE },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },
  chipTextOn: { color: PEMBE_YAZI },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  group: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },

  dot: { width: 8, height: 8, borderRadius: 4 },
  small: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
  smallStrong: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
});
