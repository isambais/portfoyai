import { t as tx, YEREL } from '@/i18n';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { type NeredeSonuc, sonApi, useNerede } from '@/api/simulasyon';
import { FocusChart } from '@/components/focus-chart';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { ActivityIndicator } from '@/components/yukleniyor';
import { colors, radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';

// UC-28 · FR-069 / FR-070 / FR-071 — gerçek aylık veriyle (backend: /api/v1/simulasyon/nerede)
// Sistem tasarımı: siyah zemin, üstten simülatör renginde (limon) ışık, ince kenarlı koyu kartlar,
// kart dışında küçük renkli bölüm başlıkları, haplar.
const R = renkler('#C6F432', '#65A30D', '#1A2400', '#D9F99D'); // simülatör: limon
const S = stiller(R);

const YEARS = [1, 3, 5] as const;
const MAX_START = 10_000_000;
const MAX_MONTHLY = 1_000_000;
const MONTHS = [tx('Oca'), tx('Şub'), tx('Mar'), tx('Nis'), tx('May'), tx('Haz'), tx('Tem'), tx('Ağu'), tx('Eyl'), tx('Eki'), tx('Kas'), tx('Ara')];
const AYLAR = [tx('Ocak'), tx('Şubat'), tx('Mart'), tx('Nisan'), tx('Mayıs'), tx('Haziran'), tx('Temmuz'), tx('Ağustos'), tx('Eylül'), tx('Ekim'), tx('Kasım'), tx('Aralık')];
// Siyah zeminde parlak görünen renkler
const RENK: Record<string, string> = {
  portfoyai: '#818CF8',
  altin: '#FBBF24',
  xu100: '#FB923C',
  mevduat: '#38BDF8',
  usd: '#34D399',
  eur: '#C084FC',
  yastik: '#94A3B8',
};

const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8);
const grouped = (t: string) => (t ? new Intl.NumberFormat(YEREL).format(Number(t)) : '');
const signedTL = (v: number) => (v >= 0 ? '+' : '−') + formatTL0(Math.abs(v));
const ayYaz = (g: string, kisa = false) => {
  const d = new Date(g);
  return `${kisa ? MONTHS[d.getMonth()] : AYLAR[d.getMonth()]} ${d.getFullYear()}`;
};

export default function WhereToKeepScreen() {
  // Hedef detayından gelinirse: şu anki birikim, aylık tutar ve hedefe en yakın süre hazır gelir
  // Simülatördeki "Son denemelerin"den gelinirse ayar JSON'u: { baslangic, aylik, yil }
  const ham = useLocalSearchParams<{ baslangic?: string; aylik?: string; yil?: string; ayar?: string }>();
  const ayar = (() => {
    try {
      return ham.ayar ? (JSON.parse(ham.ayar) as { baslangic?: number; aylik?: number; yil?: number }) : {};
    } catch {
      return {};
    }
  })();
  const p = {
    baslangic: ham.baslangic ?? (ayar.baslangic != null ? String(ayar.baslangic) : undefined),
    aylik: ham.aylik ?? (ayar.aylik != null ? String(ayar.aylik) : undefined),
    yil: ham.yil ?? (ayar.yil != null ? String(ayar.yil) : undefined),
  };
  const ilkYil = YEARS.reduce((a, b) => (Math.abs(b - Number(p.yil ?? 3)) < Math.abs(a - Number(p.yil ?? 3)) ? b : a));
  const [startText, setStartText] = useState(p.baslangic ? String(Math.round(Number(p.baslangic)) || 0) : '10000');
  const [monthlyText, setMonthlyText] = useState(p.aylik ? String(Math.round(Number(p.aylik)) || 0) : '1000');
  const [years, setYears] = useState<(typeof YEARS)[number]>(ilkYil);
  const [real, setReal] = useState(false); // false: TL · true: alım gücüyle (reel)
  const [focus, setFocus] = useState<string | null>(null); // grafikte vurgulanan seçenek
  const [howOpen, setHowOpen] = useState(false);

  const start = Number(startText) || 0;
  const monthly = Number(monthlyText) || 0;
  const startTooBig = start > MAX_START;
  const monthlyTooBig = monthly > MAX_MONTHLY;
  const valid = start + monthly > 0 && !startTooBig && !monthlyTooBig;
  const { sonuc: sim, yukleniyor, hata } = useNerede(start, monthly, years, valid);
  const guncel = sim && sim.months === years * 12 ? sim : null; // süre değişince eski süre gösterilmesin

  // Sonuç gelince (yazmayı bıraktıktan kısa süre sonra) backend'deki son denemelere yaz:
  // Simülatör sekmesindeki kart bu rakamlarla dinamik olarak güncellenir. Aynı başlık tekrar yazılırsa üstüne yazılır.
  useEffect(() => {
    if (!guncel || yukleniyor) return;
    const t = setTimeout(() => {
      const enIyi = [...guncel.results].sort((a, b) => b.nominal[guncel.months] - a.nominal[guncel.months])[0];
      sonApi.yaz(
        'nerede',
        tx('{a} + ayda {b}', { a: formatTL0(start), b: formatTL0(monthly) }),
        { baslangic: start, aylik: monthly, yil: years },
        enIyi ? enIyi.name : null,
      );
    }, 1500);
    return () => clearTimeout(t);
  }, [guncel, yukleniyor, start, monthly, years]);

  const startLabel = guncel ? ayYaz(guncel.baslangic) : '';
  const xLabel = (i: number) => {
    if (!guncel) return '';
    const d = new Date(guncel.baslangic);
    const m = d.getMonth() + i;
    return `${MONTHS[m % 12]} ${d.getFullYear() + Math.floor(m / 12)}`;
  };

  return (
    <RenkliEkran r={R} baslik={tx('Paramı nerede tutsam?')} alt={tx('Aynı para 7 farklı yerde ne olurdu?')}>
      {/* ── GİRİŞLER (FR-069) ── */}
      <Text style={S.bolum}>Ne kadar?</Text>
      <View style={S.kart}>
        <View style={st.girisSatir}>
          <MoneyInput label={tx('Başta')} value={startText} onChange={setStartText} error={startTooBig} />
          <View style={st.dikeyAyrac} />
          <MoneyInput label={tx('Her ay')} value={monthlyText} onChange={setMonthlyText} error={monthlyTooBig} />
        </View>
        {startTooBig && <Text style={S.hata}>{tx('Başta en fazla {a} olabilir.', { a: formatTL0(MAX_START) })}</Text>}
        {monthlyTooBig && <Text style={S.hata}>Her ay en fazla {formatTL0(MAX_MONTHLY)} olabilir.</Text>}

        <View style={S.segment}>
          {YEARS.map((y) => (
            <Pressable key={y} style={[S.segmentItem, years === y && S.segmentOn]} onPress={() => setYears(y)}>
              <Text style={[S.segmentText, years === y && S.segmentTextOn]}>{tx('{a} yıl önce', { a: y })}</Text>
            </Pressable>
          ))}
        </View>

        {valid && (
          <View style={st.ucKutu}>
            <View style={[S.ic, st.kucukKutu]}>
              <Text style={st.etiket}>{tx('Yatırdığın')}</Text>
              <Text style={st.kutuDeger} numberOfLines={1} adjustsFontSizeToFit>{formatTL0(start + monthly * years * 12)}</Text>
            </View>
            <View style={[S.ic, st.kucukKutu]}>
              <Text style={st.etiket}>{tx('Dönem')}</Text>
              <Text style={st.kutuDeger} numberOfLines={1} adjustsFontSizeToFit>
                {guncel ? `${ayYaz(guncel.baslangic, true)} →` : '—'}
              </Text>
            </View>
            <View style={[S.ic, st.kucukKutu]}>
              <Text style={st.etiket}>{tx('Enflasyon')}</Text>
              <Text style={st.kutuDeger} numberOfLines={1}>
                {guncel?.yillik_enflasyon != null ? `%${Math.round(guncel.yillik_enflasyon)}` : '—'}
              </Text>
              <Text style={st.kutuAlt}>{tx('yıllık')}</Text>
            </View>
          </View>
        )}
      </View>

      {!valid ? (
        <Text style={[S.caption, { textAlign: 'center' }]}>{tx('Sonucu görmek için bir tutar gir.')}</Text>
      ) : hata && !guncel ? (
        <Text style={[S.hata, { textAlign: 'center' }]}>{hata}</Text>
      ) : !guncel ? (
        <ActivityIndicator color={R.VURGU} style={{ marginVertical: spacing.xl }} />
      ) : (
        <View style={[{ gap: spacing.md }, yukleniyor && { opacity: 0.55 }]}>
          <Result sim={guncel} real={real} setReal={setReal} focus={focus} setFocus={setFocus} startLabel={startLabel} years={years} xLabel={xLabel} />
        </View>
      )}

      {/* ── NASIL HESAPLANDI? ── */}
      <Pressable style={st.howBtn} onPress={() => setHowOpen(!howOpen)}>
        <Ikon name="calculator-outline" size={16} color={R.VURGU_ACIK} />
        <Text style={st.link}>{tx('Nasıl hesaplandı?')}</Text>
        <Ikon name={howOpen ? 'chevron-up' : 'chevron-down'} size={16} color={R.VURGU_ACIK} />
      </Pressable>
      {howOpen && (
        <View style={S.kart}>
          {[
            tx('Seçtiğin dönemin gerçek aylık fiyatları kullanılır. Her ay getiri eklenir, sonra aylık eklemen yatırılır.'),
            tx('Mevduatta vergisi düşülmüş net faiz, altında alış-satış farkı, PortföyAI’de komisyon düşülür.'),
            tx('“Alım gücü” görünümü enflasyonu çıkarır: {a} fiyatlarıyla bu para ne alırdı?', { a: startLabel || 'başlangıç' }),
          ].map((t) => (
            <View key={t} style={st.madde}>
              <View style={st.maddeNokta} />
              <Text style={[S.body, { flex: 1 }]}>{t}</Text>
            </View>
          ))}
        </View>
      )}

      <Text style={[S.caption, { textAlign: 'center', fontSize: 11 }]}>{tx('Geçmiş sonuçlar geleceği garanti etmez. Yatırım tavsiyesi değildir.')}</Text>
    </RenkliEkran>
  );
}

// ── Büyük rakamlı TL girişi ──
function MoneyInput({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={st.etiket}>{label}</Text>
      <View style={st.tutarSatir}>
        <Text style={[st.tl, error && { color: colors.negative.text }]}>₺</Text>
        <TextInput
          style={[st.tutarGirdi, error && { color: colors.negative.text }]}
          value={grouped(value)}
          onChangeText={(t) => onChange(digits(t))}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.text.secondary}
          accessibilityLabel={label}
        />
      </View>
    </View>
  );
}

// ── Sonuç: en çok büyüten, iki kutu, uyarı, grafik, sıralama ──
type Sim = Omit<NeredeSonuc, 'results'> & { results: (NeredeSonuc['results'][number] & { color: string })[] };

function Result({
  sim: ham,
  real,
  setReal,
  focus,
  setFocus,
  startLabel,
  years,
  xLabel,
}: {
  sim: NeredeSonuc;
  real: boolean;
  setReal: (v: boolean) => void;
  focus: string | null;
  setFocus: (k: string) => void;
  startLabel: string;
  years: number;
  xLabel: (i: number) => string;
}) {
  const sim: Sim = { ...ham, results: ham.results.map((r) => ({ ...r, color: RENK[r.key] ?? R.VURGU })) };
  const end = sim.months;
  const vals = (r: Sim['results'][number]) => (real ? r.real : r.nominal);
  const base = real ? sim.investedReal : sim.invested;

  // Yatırdığın toplam, ay ay (grafikteki kesikli çizgi)
  const first = sim.results.find((r) => r.key === 'yastik')?.nominal[0] ?? 0;
  const perMonth = (sim.invested - first) / Math.max(1, end);
  const invested: number[] = [first];
  for (let m = 1; m <= end; m++) invested.push(invested[m - 1] + (real ? perMonth / sim.cpi[m] : perMonth));

  const ranked = [...sim.results].sort((a, b) => vals(b)[end] - vals(a)[end]);
  const best = ranked[0];
  const focusKey = focus ?? best.key;
  const max = vals(best)[end];
  const pillow = sim.results.find((r) => r.key === 'yastik')!;
  const pillowLoss = Math.round((1 - pillow.real[end] / sim.investedReal) * 100);
  const gain = vals(best)[end] - base;

  return (
    <>
      {/* ── EN ÇOK BÜYÜTEN ── */}
      <Text style={S.bolum}>{tx('Sonuç')}</Text>
      <View style={[S.kart, st.hero, { borderColor: best.color + '40' }]}>
        <View style={[st.heroIsik, { backgroundColor: best.color }]} pointerEvents="none" />
        <Text style={S.caption}>{tx('{a} yılda en çok büyüten', { a: years })}</Text>
        <View style={[st.kazananHap, { backgroundColor: best.color + '22', borderColor: best.color + '55' }]}>
          <View style={[st.nokta, { backgroundColor: best.color }]} />
          <Text style={[st.kazananYazi, { color: best.color }]}>{best.name}</Text>
        </View>
        <Text style={st.heroBuyuk} adjustsFontSizeToFit numberOfLines={1}>
          {formatTL0(vals(best)[end])}
        </Text>
        <Text style={S.caption}>{real ? tx('{a} fiyatlarıyla', { a: startLabel }) : tx('bugünkü değeri')}</Text>
        <View style={st.ikiKutu}>
          <View style={[S.ic, st.kucukKutu]}>
            <Text style={st.etiket}>{tx('Yatırdığın')}</Text>
            <Text style={st.kutuDeger}>{formatTL0(base)}</Text>
          </View>
          <View style={[S.ic, st.kucukKutu]}>
            <Text style={st.etiket}>{gain >= 0 ? tx('Kazancın') : tx('Kaybın')}</Text>
            <Text style={[st.kutuDeger, { color: gain >= 0 ? colors.positive.text : colors.negative.text }]}>{signedTL(gain)}</Text>
          </View>
        </View>
      </View>

      <View style={[S.kart, st.uyari]}>
        <View style={st.uyariIkon}>
          <Ikon name="alert-circle" size={18} color="#F87171" />
        </View>
        <Text style={[S.body, { flex: 1 }]}>
          {tx('Yastık altında tutsaydın, alım gücünün')} <Text style={{ fontWeight: '800', color: '#F87171' }}>%{pillowLoss}</Text>{tx('’i erirdi.')}
        </Text>
      </View>

      {/* ── GRAFİK ── */}
      <View style={S.rowBetween}>
        <Text style={S.bolum}>{tx('Paran nasıl büyüdü?')}</Text>
        <View style={[S.segment, { marginTop: spacing.sm }]}>
          {[
            { k: false, ad: 'TL' },
            { k: true, ad: tx('Alım gücü') },
          ].map((x) => (
            <Pressable key={x.ad} style={[st.miniItem, real === x.k && S.segmentOn]} onPress={() => setReal(x.k)}>
              <Text style={[S.segmentText, real === x.k && S.segmentTextOn]}>{x.ad}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={S.kart}>
        <Text style={S.caption}>{tx('Bir seçeneğe dokun, çizgisi öne çıksın.')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
          {sim.results.map((r) => {
            const on = r.key === focusKey;
            return (
              <Pressable key={r.key} style={[S.chip, st.chip, on && { backgroundColor: r.color + '24', borderColor: r.color }]} onPress={() => setFocus(r.key)}>
                <View style={[st.nokta, { backgroundColor: r.color }]} />
                <Text style={[S.chipText, on && { color: r.color }]}>{r.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <FocusChart
          series={sim.results.map((r) => ({ key: r.key, name: r.name, color: r.color, values: vals(r), dashed: r.key === 'yastik' }))}
          focus={focusKey}
          reference={{ name: tx('Yatırdığın'), values: invested }}
          xLabel={xLabel}
          height={230}
        />
      </View>

      {/* ── SIRALAMA ── */}
      <Text style={S.bolum}>{tx('Sıralama')}</Text>
      <View style={[S.kart, { paddingVertical: spacing.xs, gap: 0 }]}>
        {ranked.map((r, i) => {
          const v = vals(r)[end];
          const diff = v - base;
          const flat = Math.abs(diff) < 1;
          const on = r.key === focusKey;
          return (
            <Pressable key={r.key} style={[st.sira, i > 0 && S.ayrac]} onPress={() => setFocus(r.key)}>
              <View style={[st.siraNo, on && { backgroundColor: r.color + '26' }]}>
                <Text style={[st.siraNoYazi, on && { color: r.color }]}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <View style={S.rowBetween}>
                  <Text style={[st.siraAd, on && { color: r.color }]} numberOfLines={1}>{r.name}</Text>
                  <Text style={st.siraDeger}>{formatTL0(v)}</Text>
                </View>
                <View style={st.iz}>
                  <View style={[st.dolu, { width: `${Math.max(3, (v / max) * 100)}%`, backgroundColor: r.color }]} />
                </View>
                <View style={S.rowBetween}>
                  <Text style={[st.kutuAlt, { flex: 1 }]} numberOfLines={1}>{r.note}</Text>
                  <Text style={[st.fark, { color: flat ? colors.text.secondary : diff > 0 ? colors.positive.text : colors.negative.text }]}>
                    {flat ? '±₺0' : signedTL(diff)}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const st = StyleSheet.create({
  girisSatir: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  dikeyAyrac: { width: 1, backgroundColor: R.AYRAC },
  etiket: { fontSize: 12, fontWeight: '600', color: colors.text.secondary },
  tutarSatir: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tl: { fontSize: 22, fontWeight: '600', color: R.VURGU },
  tutarGirdi: { flex: 1, fontSize: 26, fontWeight: '700', color: colors.text.primary, paddingVertical: 2, letterSpacing: -0.5, fontVariant: ['tabular-nums'], outlineWidth: 0 },

  ucKutu: { flexDirection: 'row', gap: spacing.sm },
  ikiKutu: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.sm },
  kucukKutu: { flex: 1 },
  kutuDeger: { fontSize: 16, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  kutuAlt: { fontSize: 11, color: colors.text.secondary },

  hero: { alignItems: 'center', paddingVertical: spacing.lg, overflow: 'hidden', gap: 6 },
  heroIsik: { position: 'absolute', top: -90, width: 220, height: 220, borderRadius: 110, opacity: 0.13 },
  kazananHap: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 5 },
  kazananYazi: { fontSize: 14, fontWeight: '800' },
  heroBuyuk: { fontSize: 44, fontWeight: '700', color: colors.text.primary, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },

  uyari: { flexDirection: 'row', alignItems: 'center', borderColor: 'rgba(248,113,113,0.25)' },
  uyariIkon: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(248,113,113,0.14)', alignItems: 'center', justifyContent: 'center' },

  miniItem: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  nokta: { width: 8, height: 8, borderRadius: 4 },

  sira: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingVertical: spacing.sm + 2 },
  siraNo: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  siraNoYazi: { fontSize: 13, fontWeight: '800', color: colors.text.secondary },
  siraAd: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text.primary },
  siraDeger: { fontSize: 15, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  iz: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  dolu: { height: 5, borderRadius: 3 },
  fark: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },

  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: spacing.xs },
  link: { fontSize: 13, fontWeight: '700', color: R.VURGU_ACIK },
  madde: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  maddeNokta: { width: 6, height: 6, borderRadius: 3, backgroundColor: R.VURGU, marginTop: 8 },
});
