import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { type Deneme, type Faktor, ikizApi, sonApi, type IkizPortfoy, type IkizVarlik, type Sok, stresApi, type StresSenaryo, type StresVarlik, useStres } from '@/api/simulasyon';
import { AssetLogo } from '@/components/asset-logo';
import { Notice } from '@/components/notice';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, radius, spacing } from '@/theme';

// UC-31 · FR-079 / FR-080 — "Piyasada sert bir şey olursa portföyüm ne olur?"
// Portföy gerçek pozisyonlardan, her varlığın duyarlılığı son 3 yılın gerçek aylık fiyatlarından (backend).
// Geçmiş krizler veriden okunur; seçilirse o dönemde portföyün GERÇEKTE ne olacağı da gösterilir.
// Düzen "Ya şöyle yapsaydım?" ile aynı; renk sarı.
const SARI = karanlik ? '#FACC15' : '#A16207';
const SARI_ACIK = '#FDE68A';
const SARI_KOYU = '#3D3205';
const SARI_YAZI = karanlik ? '#1A1400' : '#FFFFFF'; // sarı zemin üstündeki yazı
const KART = karanlik ? 'rgba(24,22,14,0.92)' : colors.background.card;
const KENAR = karanlik ? 'rgba(250,204,21,0.10)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(250,204,21,${a})` : `rgba(161,98,7,${a})`);

const FACTORS: { key: Faktor; label: string; unit: '%' | 'puan'; min: number; max: number; step: number }[] = [
  { key: 'usd', label: tx('Dolar kuru'), unit: '%', min: -30, max: 80, step: 5 },
  { key: 'gold', label: tx('Altın (ons, $)'), unit: '%', min: -40, max: 40, step: 5 },
  { key: 'bist', label: 'Borsa (BIST 100)', unit: '%', min: -50, max: 40, step: 5 },
  { key: 'rate', label: tx('Faiz'), unit: 'puan', min: -15, max: 15, step: 1 },
];
const ZERO: Sok = { usd: 0, gold: 0, bist: 0, rate: 0 };

const tl = (v: number) => new Intl.NumberFormat(YEREL, { maximumFractionDigits: 0 }).format(Math.round(v));
const signed = (v: number, d = 0) => (v > 0 ? '+%' : v < 0 ? '−%' : '%') + Math.abs(v).toLocaleString(YEREL, { maximumFractionDigits: d, minimumFractionDigits: d });
const signedTL = (v: number) => (v > 0 ? '+₺' : v < 0 ? '−₺' : '₺') + tl(Math.abs(v));
const factorText = (v: number, unit: '%' | 'puan') => (unit === '%' ? signed(v) : tx('{a}{b} puan', { a: v > 0 ? '+' : v < 0 ? '−' : '', b: Math.abs(v) }));
const sameSok = (a: Sok, b: Sok) => FACTORS.every((f) => a[f.key] === b[f.key]);

function severity(pct: number) {
  if (pct >= 0) return { label: tx('Kazançlı çıkarsın'), icon: 'shield-checkmark' as const, tone: colors.positive.text };
  if (pct > -3) return { label: tx('Hafif etkilenirsin'), icon: 'shield-checkmark' as const, tone: colors.positive.text };
  if (pct > -10) return { label: tx('Orta derecede etkilenirsin'), icon: 'shield-half' as const, tone: colors.warning.text };
  return { label: tx('Ağır etkilenirsin'), icon: 'warning' as const, tone: colors.negative.text };
}

// Duyarlılığı sade dille anlat: "Borsa %10 düşünce bu %9 düştü"
function sensText(v: StresVarlik) {
  if (v.kaynak === 'tanim') {
    if (v.kod === 'USDTRY') return tx('Dolar kuruyla birebir aynı hareket eder.');
    if (v.kod === 'XAU_G') return tx('Gram altın = ons altın × dolar. İkisine de birebir bağlı.');
    if (v.kod === 'XU100') return tx('Borsanın kendisi.');
    return tx('TL olarak sabit kalır.');
  }
  const parts = FACTORS.filter((f) => Math.abs(v.duyarlilik[f.key]) >= 0.1).map((f) => {
    const b = v.duyarlilik[f.key];
    return f.unit === 'puan'
      ? tx('faiz 1 puan artınca {a}', { a: signed(b, 1) })
      : tx('{a} %10 artınca {b}', { a: f.label.split(' ')[0].toLocaleLowerCase(YEREL), b: signed(b * 10, 0) });
  });
  const lead = v.kaynak === 'gecmis' ? tx('Geçmiş 3 yılda') : tx('Yeterli geçmiş yok, benzerlerine göre varsayıldı:');
  return parts.length ? `${lead} ${parts.join(', ')}.` : tx('{a} bu şoklarla belirgin bir bağı yok.', { a: lead });
}

export default function StressScreen() {
  // "Son denemelerin"den gelindiyse aynı senaryo ve dağılımla aç
  const q = useLocalSearchParams<{ ayar?: string }>();
  const gelen = (() => {
    try {
      return q.ayar ? (JSON.parse(q.ayar) as { senaryo?: string; secim?: string }) : {};
    } catch {
      return {};
    }
  })();
  const { secili } = usePortfoyler();
  const [port, setPort] = useState<IkizPortfoy | null>(null);
  const [senaryolar, setSenaryolar] = useState<StresSenaryo[]>([]);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [shock, setShock] = useState<Sok>({ ...ZERO, usd: 20 });
  const [baseId, setBaseId] = useState<string | null>('usd');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [w, setW] = useState(0);
  const [saved, setSaved] = useState<Deneme[]>([]);
  const [ornek, setOrnek] = useState<Record<string, number>>({ XAU_G: 30, USDTRY: 30, MEVDUAT: 40 });
  const [secim, setSecim] = useState<string>('portfoy'); // 'portfoy' | 'ornek' | deneme id

  useEffect(() => {
    Promise.all([ikizApi.portfoy(secili?.id), stresApi.senaryolar(), ikizApi.denemeler().catch(() => []), ikizApi.varliklar().catch(() => [] as IkizVarlik[])]).then(
      ([p, s, d, v]) => {
        setPort(p);
        setSenaryolar(s);
        setSaved(d);
        // Örnek dağılım: altın, dolar, mevduat + iki hisse (borsa şoku da görünsün)
        const hisse = v.filter((x) => x.grup === tx('Hisse senetleri')).slice(0, 2).map((x) => x.kod);
        const o: Record<string, number> = hisse.length === 2 ? { XAU_G: 25, USDTRY: 20, MEVDUAT: 25, [hisse[0]]: 15, [hisse[1]]: 15 } : { XAU_G: 30, USDTRY: 30, MEVDUAT: 40 };
        setOrnek(o);
        // Portföy neredeyse tamamen nakitse şoklar onu etkilemez: denemeyi ya da örneği aç
        if ((p.agirliklar.NAKIT ?? 0) + (p.agirliklar.MEVDUAT ?? 0) >= 90) setSecim(d[0]?.id ?? 'ornek');
        if (gelen.secim && (gelen.secim === 'portfoy' || gelen.secim === 'ornek' || d.some((x) => x.id === gelen.secim))) setSecim(gelen.secim);
        const ilk = s.find((x) => x.id === gelen.senaryo) ?? s[0];
        if (ilk) {
          setBaseId(ilk.id);
          setShock(ilk.sok);
        }
      },
      (e) => setYukHata(hataMetni(e)),
    );
  }, [secili?.id]);

  const base = senaryolar.find((s) => s.id === baseId);
  const edited = !base || !sameSok(base.sok, shock);
  const scenario = edited ? undefined : base;
  const donem = scenario?.gecmis ? scenario.id : null;
  const nakitPort = port ? (port.agirliklar.NAKIT ?? 0) + (port.agirliklar.MEVDUAT ?? 0) >= 90 : false;
  const dagilim = !port ? null : secim === 'portfoy' ? port.agirliklar : secim === 'ornek' ? ornek : (saved.find((d) => d.id === secim)?.agirliklar ?? port.agirliklar);
  const { sonuc: son, yukleniyor, hata } = useStres(dagilim, port?.deger ?? 10_000, shock, donem);
  const res = hata && !yukleniyor ? null : son; // hata varsa eski sonuç ekranda kalmasın
  // Hazır senaryonun sonucu gelince "Son denemelerin"e yaz (aynı senaryo tekrar yazılmaz, yalnız zamanı güncellenir)
  const yazilan = useRef('');
  const secildi = useRef(false);
  useEffect(() => {
    if (!res || yukleniyor || !scenario || !secildi.current) return;
    const k = `${scenario.id}|${secim}`;
    if (yazilan.current === k) return;
    yazilan.current = k;
    const p = res.toplam_yuzde;
    sonApi.yaz('stres', scenario.baslik, { senaryo: scenario.id, secim }, `${p > 0 ? '+' : p < 0 ? '−' : ''}%${Math.abs(p).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`);
  }, [res, yukleniyor, scenario, secim]);

  const pick = (s: StresSenaryo) => {
    secildi.current = true; // yalnız kullanıcı bir senaryo seçince son denemelere yazılır
    setBaseId(s.id);
    setShock(s.sok);
  };
  const setFactor = (key: Faktor, v: number) => {
    const f = FACTORS.find((x) => x.key === key)!;
    setShock({ ...shock, [key]: Math.max(f.min, Math.min(f.max, v)) });
  };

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

  const total = port.deger;
  const sev = res ? severity(res.toplam_yuzde) : null;
  const items = res?.varliklar ?? [];
  const sorted = [...items].sort((a, b) => Math.abs(b.tl) - Math.abs(a.tl));
  const maxAbs = Math.max(1, ...items.map((i) => Math.abs(i.tl)));
  const worst = [...items].sort((a, b) => a.tl - b.tl)[0];
  const best = [...items].sort((a, b) => b.tl - a.tl)[0];
  const [ana] = tl(res?.sonra ?? total).split(',');
  const hazir = senaryolar.filter((s) => !s.gecmis);
  const gecmis = senaryolar.filter((s) => s.gecmis);

  return (
    <View style={styles.screen} onLayout={(e) => setW(e.nativeEvent.layout.width - spacing.lg * 2)}>
      {w > 0 && (
        <Svg width={w + spacing.lg * 2} height={320} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="stresIsik" cx="50%" cy="0%" rx="75%" ry="100%">
              <Stop offset="0" stopColor={SARI} stopOpacity={karanlik ? 0.34 : 0.18} />
              <Stop offset="0.55" stopColor={SARI_KOYU} stopOpacity={karanlik ? 0.25 : 0.06} />
              <Stop offset="1" stopColor={colors.background.screen} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={w + spacing.lg * 2} height={320} fill="url(#stresIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Header />
          <Text style={styles.lead}>{tx('Piyasada sert bir şey olursa portföyün ne olur? Senaryo seç, etkisini hemen gör.')}</Text>
          {/* Hangi dağılım test edilsin? */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {[
              { id: 'portfoy', ad: port.ad ? tx('Şu anki: {a}', { a: port.ad }) : tx('Şu anki portföyüm'), ikon: 'briefcase-outline' },
              ...saved.map((d) => ({ id: d.id, ad: d.ad, ikon: 'bookmark' })),
              { id: 'ornek', ad: tx('Örnek dağılım'), ikon: 'sparkles' },
            ].map((c) => {
              const on = secim === c.id;
              return (
                <Pressable key={c.id} style={[styles.pfPill, on && { backgroundColor: SARI }]} onPress={() => setSecim(c.id)}>
                  <Ikon name={c.ikon as IkonAdi} size={13} color={on ? SARI_YAZI : colors.text.primary} />
                  <Text style={[styles.pfText, on && { color: SARI_YAZI }]}>{c.ad}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {nakitPort && secim === 'portfoy' && (
            <View style={styles.hint}>
              <Ikon name="information-circle-outline" size={15} color={SARI} />
              <Text style={[styles.small, { flex: 1 }]}>
                {tx('Portföyün şu an neredeyse tamamen nakit. Nakit bu şoklardan etkilenmez, o yüzden sonuç değişmez. Bir denemeni ya da örnek dağılımı seç.')}
              </Text>
            </View>
          )}
          {secim !== 'portfoy' && <Text style={styles.small}>{tx('₺{a} bu dağılımla yatırılmış gibi hesaplanır.', { a: tl(total) })}</Text>}

          {/* ── BÜYÜK SONUÇ ── */}
          <View style={{ gap: 6, marginTop: spacing.xs }}>
            <Text style={styles.over}>Bu olursa · {scenario?.baslik ?? tx('Senin senaryon')}</Text>
            <Text style={[styles.big, yukleniyor && { opacity: 0.55 }]}>₺{ana}</Text>
            {res && sev && (
              <View style={styles.row}>
                <View style={[styles.gainPill, { backgroundColor: res.toplam_tl >= 0 ? colors.positive.background : colors.negative.background }]}>
                  <Ikon name={res.toplam_tl >= 0 ? 'caret-up' : 'caret-down'} size={11} color={res.toplam_tl >= 0 ? colors.positive.text : colors.negative.text} />
                  <Text style={[styles.gainText, { color: res.toplam_tl >= 0 ? colors.positive.text : colors.negative.text }]}>{signed(res.toplam_yuzde, 1)}</Text>
                </View>
                <Text style={styles.small}>{tx('{a} · şimdi ₺{b}', { a: signedTL(res.toplam_tl), b: tl(total) })}</Text>
              </View>
            )}
          </View>
          {hata && <Notice variant="danger" message={hata} />}
          {sev && (
            <View style={styles.sevRow}>
              <View style={[styles.sevIcon, { backgroundColor: ince(0.14) }]}>
                <Ikon name={sev.icon} size={18} color={sev.tone} />
              </View>
              <Text style={styles.sevText}>{sev.label}</Text>
            </View>
          )}

          {/* Geçmiş dönem seçiliyse: tahmin ve gerçek yan yana */}
          {res && donem && (
            <View style={styles.compareRow}>
              <View style={styles.compareBox}>
                <Text style={styles.small}>{tx('Tahmin')}</Text>
                <Text style={styles.compareVal}>{signed(res.toplam_yuzde, 1)}</Text>
                <Text style={styles.small}>{tx('duyarlılıklarla')}</Text>
              </View>
              <View style={[styles.compareBox, { borderColor: ince(0.35) }]}>
                <Text style={styles.small}>{tx('O dönem gerçekte')}</Text>
                {res.gercek_yuzde != null ? (
                  <>
                    <Text style={[styles.compareVal, { color: SARI }]}>{signed(res.gercek_yuzde, 1)}</Text>
                    <Text style={styles.small}>{tx('{a} gerçek fiyatlarla', { a: signedTL(res.gercek_tl ?? 0) })}</Text>
                  </>
                ) : (
                  <Text style={styles.small}>{tx('{a} için o dönemin fiyatı yok.', { a: res.gercek_eksik.join(', ') })}</Text>
                )}
              </View>
            </View>
          )}

          {w > 0 && <Streak id="stresCizgi1" w={w} />}

          {/* ── SENARYOLAR (FR-079) ── */}
          <Text style={styles.section}>Ne olursa?</Text>
          <View style={styles.grid}>
            {hazir.map((s) => (
              <ScenarioCard key={s.id} s={s} active={!edited && baseId === s.id} onPress={() => pick(s)} half />
            ))}
          </View>
          {gecmis.length > 0 && <Text style={styles.label}>{tx('GERÇEKTE YAŞANDI')}</Text>}
          {gecmis.map((s) => (
            <ScenarioCard key={s.id} s={s} active={!edited && baseId === s.id} onPress={() => pick(s)} />
          ))}

          {/* ── DEĞERLER ── */}
          <View style={[styles.card, edited && { borderColor: ince(0.45) }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeading}>{tx('Değerleri sen belirle')}</Text>
                <Text style={styles.small}>{edited ? tx('Kendi senaryon.') : tx('Seçtiğin senaryonun değerleri.')}</Text>
              </View>
              {!sameSok(shock, ZERO) && (
                <Pressable
                  onPress={() => {
                    setShock(ZERO);
                    setBaseId(null);
                  }}
                  hitSlop={8}
                  style={styles.row}
                >
                  <Ikon name="refresh" size={13} color={SARI} />
                  <Text style={styles.link}>{tx('Sıfırla')}</Text>
                </Pressable>
              )}
            </View>
            {FACTORS.map((f) => (
              <View key={f.key} style={styles.factorRow}>
                <Text style={[styles.body, { flex: 1 }]}>{f.label}</Text>
                <View style={styles.stepper}>
                  <Pressable style={styles.stepBtn} onPress={() => setFactor(f.key, shock[f.key] - f.step)} hitSlop={6} accessibilityLabel={tx('{a} azalt', { a: f.label })}>
                    <Ikon name="remove" size={14} color={colors.text.primary} />
                  </Pressable>
                  <FactorInput value={shock[f.key]} unit={f.unit} onCommit={(v) => setFactor(f.key, v)} />
                  <Pressable style={styles.stepBtn} onPress={() => setFactor(f.key, shock[f.key] + f.step)} hitSlop={6} accessibilityLabel={tx('{a} artır', { a: f.label })}>
                    <Ikon name="add" size={14} color={colors.text.primary} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          {/* En çok zarar gören / koruyan */}
          {res && worst && best && (
            <View style={styles.compareRow}>
              <View style={styles.compareBox}>
                <Ikon name="arrow-down-circle" size={18} color={colors.negative.icon} />
                <Text style={styles.small}>{tx('En çok zarar gören')}</Text>
                <Text style={styles.tileName}>{worst.tl < 0 ? worst.ad : '—'}</Text>
                {worst.tl < 0 && <Text style={[styles.smallStrong, { color: colors.negative.text }]}>{signedTL(worst.tl)}</Text>}
              </View>
              <View style={styles.compareBox}>
                <Ikon name="shield-checkmark" size={18} color={colors.positive.text} />
                <Text style={styles.small}>{tx('Seni en çok koruyan')}</Text>
                <Text style={styles.tileName}>{best.tl > 0 ? best.ad : tx('Yok')}</Text>
                {best.tl > 0 && <Text style={[styles.smallStrong, { color: colors.positive.text }]}>{signedTL(best.tl)}</Text>}
              </View>
            </View>
          )}

          {w > 0 && <Streak id="stresCizgi2" w={w} />}

          {/* ── VARLIK BAZINDA ETKİ (FR-080) ── */}
          <View style={styles.rowBetween}>
            <Text style={styles.section}>{tx('Her yatırımın ne olur?')}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.small}>{tx('Bir satıra dokun: etkinin nereden geldiğini gör.')}</Text>
            {!res && !hata && <ActivityIndicator color={colors.text.primary} />}
            {sorted.map((i, n) => {
              const neg = i.tl < 0;
              const bw = (Math.abs(i.tl) / maxAbs) * 50;
              const open = openRow === i.kod;
              return (
                <Pressable key={i.kod} style={[styles.impactRow, n === 0 && { borderTopWidth: 0 }]} onPress={() => setOpenRow(open ? null : i.kod)}>
                  <View style={styles.rowBetween}>
                    <AssetLogo name={i.kod === 'NAKIT' ? tx('Nakit') : i.kod} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.assetName}>{i.ad}</Text>
                      <Text style={styles.small}>₺{tl(i.deger)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.assetName, { color: i.tl === 0 ? colors.text.secondary : neg ? colors.negative.text : colors.positive.text }]}>
                        {Math.abs(i.tl) < 1 ? tx('Değişmez') : signedTL(i.tl)}
                      </Text>
                      {Math.abs(i.tl) >= 1 && <Text style={styles.small}>{signed(i.yuzde, 1)}</Text>}
                    </View>
                  </View>
                  {/* ortadan iki yana: sol kayıp, sağ kazanç */}
                  <View style={styles.divTrack}>
                    <View style={styles.divMid} />
                    {Math.abs(i.tl) >= 1 && (
                      <View
                        style={[
                          styles.divBar,
                          neg ? { right: '50%', width: `${bw}%`, backgroundColor: colors.negative.icon } : { left: '50%', width: `${bw}%`, backgroundColor: colors.positive.text },
                        ]}
                      />
                    )}
                  </View>
                  {open && (
                    <View style={styles.parts}>
                      {FACTORS.filter((f) => Math.abs(i.parcalar[f.key]) >= 0.05).map((f) => (
                        <View key={f.key} style={styles.rowBetween}>
                          <Text style={styles.small}>
                            {f.label} {factorText(shock[f.key], f.unit)} etkisi
                          </Text>
                          <Text style={styles.smallStrong}>{signed(i.parcalar[f.key], 1)}</Text>
                        </View>
                      ))}
                      {i.gercek != null && donem && (
                        <View style={styles.rowBetween}>
                          <Text style={styles.small}>{tx('O dönem gerçekte')}</Text>
                          <Text style={[styles.smallStrong, { color: SARI }]}>{signed(i.gercek, 1)}</Text>
                        </View>
                      )}
                      <Text style={styles.small}>{sensText(i)}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          {/* ── YÖNTEM ── */}
          <Pressable style={styles.howBtn} onPress={() => setHowOpen(!howOpen)}>
            <Ikon name="calculator-outline" size={15} color={SARI} />
            <Text style={styles.link}>{tx('Nasıl hesaplandı?')}</Text>
            <Ikon name={howOpen ? 'chevron-up' : 'chevron-down'} size={15} color={SARI} />
          </Pressable>
          {howOpen && (
            <View style={styles.card}>
              <Text style={styles.body}>
                {tx('Her yatırımın her şoka karşı bir')} <Text style={styles.bold}>{tx('duyarlılığı')}</Text>{tx('var. Bunu son {a} ayın gerçek fiyatlarına bakarak buluyoruz.', { a: res?.ay ?? 36 })}</Text>
              <View style={styles.formula}>
                <Text style={styles.formulaText}>değişim = duyarlılık × şok</Text>
              </View>
              <Text style={styles.small}>
                Birden fazla şok varsa etkiler toplanır. Gram altın hem dolara hem ons fiyatına bağlıdır. Mevduat ve nakit TL olarak sabit kalır. Geçmiş krizlerde
                tx('gerçekte') yazan rakam o dönemin gerçek fiyatlarıdır.
              </Text>
            </View>
          )}

          {/* Korunma yolu → Ya şöyle yapsaydım? */}
          <Pressable style={[styles.card, styles.ctaRow]} onPress={() => router.push('/arac/ikiz')}>
            <View style={styles.ctaIcon}>
              <Ikon name="git-branch-outline" size={18} color={SARI_YAZI} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.assetName}>{tx('Kendini nasıl korursun?')}</Text>
              <Text style={styles.small}>tx('Ya şöyle yapsaydım?') ile farklı bir dağılım dene</Text>
            </View>
            <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
          </Pressable>

          <Notice variant="warning" message={tx('Bu bir tahmindir. Gerçek bir krizde sonuç farklı olabilir. Yatırım tavsiyesi değildir.')} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Header() {
  return (
    <View style={styles.header}>
      <Pressable style={styles.circle} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
        <Ikon name="arrow-back" size={18} color={colors.text.primary} />
      </Pressable>
      <Text style={styles.title}>{tx('Stres testi')}</Text>
      <View style={styles.tagPill}>
        <Ikon name="flash-outline" size={12} color={karanlik ? SARI_ACIK : SARI} />
        <Text style={styles.tagText}>{tx('Senaryo')}</Text>
      </View>
    </View>
  );
}

function Streak({ id, w }: { id: string; w: number }) {
  return (
    <Svg width={w} height={6}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={SARI} stopOpacity={0} />
          <Stop offset="0.5" stopColor={SARI} stopOpacity={0.9} />
          <Stop offset="1" stopColor={SARI} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect y={2} width={w} height={2} rx={1} fill={`url(#${id})`} />
    </Svg>
  );
}

// Elle yazılabilen değer kutusu: yarım değerleri ("−", boş) kendisi tutar
function FactorInput({ value, unit, onCommit }: { value: number; unit: '%' | 'puan'; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const color = value > 0 ? SARI : value < 0 ? colors.negative.text : colors.text.primary;
  return (
    <View style={styles.valueBox}>
      <TextInput
        style={[styles.valueInput, { color }]}
        value={text}
        onChangeText={(t) => {
          const clean = t.replace(/[^0-9-]/g, '').replace(/(?!^)-/g, '').slice(0, 4);
          setText(clean);
          const n = parseInt(clean, 10);
          if (!Number.isNaN(n)) onCommit(n);
        }}
        onBlur={() => setText(String(value))}
        keyboardType="numbers-and-punctuation"
        selectTextOnFocus
      />
      <Text style={[styles.valueUnit, { color }]}>{unit === '%' ? '%' : 'pn'}</Text>
    </View>
  );
}

function ScenarioCard({ s, active, onPress, half }: { s: StresSenaryo; active: boolean; onPress: () => void; half?: boolean }) {
  return (
    <Pressable style={[styles.scCard, half && styles.half, active && styles.scCardOn]} onPress={onPress}>
      <View style={styles.rowBetween}>
        <View style={[styles.scIcon, active && { backgroundColor: SARI }]}>
          <Ikon name={s.ikon as IkonAdi} size={17} color={active ? SARI_YAZI : SARI} />
        </View>
        {!half && s.gecmis && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{tx('GERÇEK VERİ')}</Text>
          </View>
        )}
        {half && <Ikon name={active ? 'radio-button-on' : 'radio-button-off'} size={17} color={SARI} />}
      </View>
      <Text style={styles.scTitle}>{s.baslik}</Text>
      <Text style={styles.small}>{s.aciklama}</Text>
    </Pressable>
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
  tagText: { fontSize: 11, fontWeight: '700', color: karanlik ? SARI_ACIK : SARI },
  lead: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },
  pfPill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: ince(0.09), borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: ince(0.08), borderRadius: 14, padding: spacing.sm },
  pfText: { fontSize: 12, fontWeight: '600', color: colors.text.primary },

  over: { fontSize: 13, color: colors.text.secondary },
  big: { fontSize: 40, fontWeight: '700', color: colors.text.primary, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  gainPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  gainText: { fontSize: 12, fontWeight: '700' },
  sevRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sevIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sevText: { fontSize: 17, fontWeight: '700', color: colors.text.primary },

  compareRow: { flexDirection: 'row', gap: spacing.sm },
  compareBox: { flex: 1, backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 18, padding: spacing.sm + 2, gap: 3 },
  compareVal: { fontSize: 20, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  tileName: { fontSize: 15, fontWeight: '700', color: colors.text.primary },

  section: { fontSize: 17, fontWeight: '700', color: colors.text.primary, marginTop: spacing.xs },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginTop: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  scCard: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 18, padding: spacing.sm + 4, gap: 5 },
  scCardOn: { borderColor: SARI, backgroundColor: ince(0.08) },
  half: { width: '48%', flexGrow: 1 },
  scIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: ince(0.12), alignItems: 'center', justifyContent: 'center' },
  scTitle: { fontSize: 14, fontWeight: '700', color: colors.text.primary },
  badge: { backgroundColor: ince(0.14), borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6, color: karanlik ? SARI_ACIK : SARI },

  card: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  cardHeading: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  link: { fontSize: 13, fontWeight: '700', color: karanlik ? SARI_ACIK : SARI },
  factorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.screen, alignItems: 'center', justifyContent: 'center' },
  valueBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: 72, backgroundColor: ince(0.07), borderRadius: radius.md, paddingHorizontal: 6 },
  valueInput: { width: 38, textAlign: 'right', fontSize: 15, fontWeight: '700', paddingVertical: 6 },
  valueUnit: { fontSize: 12, fontWeight: '700', marginLeft: 2 },

  impactRow: { gap: 8, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  assetName: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  divTrack: { height: 6, borderRadius: 3, backgroundColor: ince(0.08), marginLeft: 42 },
  divMid: { position: 'absolute', left: '50%', top: -2, width: 1, height: 10, backgroundColor: ince(0.4) },
  divBar: { position: 'absolute', top: 0, height: 6, borderRadius: 3 },
  parts: { backgroundColor: ince(0.06), borderRadius: radius.md, padding: spacing.sm, gap: 5, marginLeft: 42 },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  formula: { backgroundColor: ince(0.1), borderRadius: radius.md, padding: spacing.sm, alignItems: 'center' },
  formulaText: { fontSize: 15, fontWeight: '700', color: SARI },
  ctaRow: { flexDirection: 'row', alignItems: 'center' },
  ctaIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: SARI, alignItems: 'center', justifyContent: 'center' },

  body: { fontSize: 14, lineHeight: 20, color: colors.text.primary },
  bold: { fontWeight: '700' },
  small: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
  smallStrong: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
});
