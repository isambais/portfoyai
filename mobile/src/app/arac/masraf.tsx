import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, LinearGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { masrafApi, type ParaBirimi, type TurOrani, useMasraf } from '@/api/simulasyon';
import { Notice } from '@/components/notice';
import { colors, karanlik, radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';

const SEMBOL: Record<ParaBirimi, string> = { TRY: '₺', USD: '$', EUR: '€' };

// UC-33 · FR-084 / FR-085 — oranlar ve hesap backend'de (/api/v1/simulasyon/masraf)
// Düzen: Dribbble "Web3 Bridge — Order Review & Fee Breakdown" (Andrew Oliinyk):
// üstte mor ışık, ortada başlık; tek kartta zaman çizgisiyle "Yatırdığın → Eline geçen";
// iki satırlı değerleriyle döküm kartı ve içinde seçim hapları; hap ayar satırı; altta parlak hap buton.
const MOR = '#6D64F0';
const MOR_ACIK = '#CDCAFB';
const MOR_KOYU = '#31305F';
const KART = karanlik ? 'rgba(22,22,30,0.92)' : colors.background.card; // açık temada düz kart
const IKON: Record<string, IkonAdi> = {
  hisse: 'business-outline',
  altin: 'diamond-outline',
  usd: 'cash-outline',
  eur: 'cash-outline',
  mevduat: 'wallet-outline',
  fon: 'pie-chart-outline',
  tahvil: 'document-text-outline',
};
const DURATIONS = [
  { months: 3, label: '3 ay', sub: tx('kısa') },
  { months: 12, label: tx('1 yıl'), sub: 'orta' },
  { months: 36, label: tx('3 yıl'), sub: 'uzun' },
];

const num = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
const rateText = (v: number) => (v * 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
const digits = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
const ORAN_ALT: Record<string, (t: TurOrani) => string> = {
  commission: (t) => tx('%{a} alış + satış', { a: rateText(t.komisyon) }),
  spread: (t) => tx('%{a} her turda', { a: rateText(t.fark) }),
  fundFee: (t) => tx('%{a} yıllık', { a: rateText(t.ucret) }),
  stopaj: (t) => tx('%{a} kazançtan', { a: rateText(t.stopaj) }),
};

export default function FeeScreen() {
  const [oranlar, setOranlar] = useState<{ gecerlilik: string; turler: TurOrani[] } | null>(null);
  const [oranHata, setOranHata] = useState<string | null>(null);
  const [type, setType] = useState('hisse');
  const [amountText, setAmountText] = useState('10000');
  const [months, setMonths] = useState(12);
  const [grossAnnual, setGrossAnnual] = useState<number | null>(null);
  const [trades, setTrades] = useState(2);
  const [para, setPara] = useState<ParaBirimi>('TRY'); // tutar TL, dolar ya da euro girilebilir
  const [ratesOpen, setRatesOpen] = useState(false);
  const [w, setW] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const karsilastirmaY = useRef(0);

  useEffect(() => {
    masrafApi.oranlar().then(
      (o) => {
        setOranlar(o);
        setGrossAnnual((g) => g ?? o.turler.find((t) => t.kod === 'hisse')?.ornek_getiri ?? 35);
      },
      (e) => setOranHata(hataMetni(e)),
    );
  }, []);

  const amount = Number(amountText) || 0;
  const r = oranlar?.turler.find((t) => t.kod === type);
  const valid = amount > 0 && grossAnnual != null;
  const { sonuc, yukleniyor, hata } = useMasraf(type, amount, months, grossAnnual ?? 0, trades, valid, para);
  const res = sonuc?.sonuc;
  const calm = sonuc?.sakin;
  const others = sonuc?.digerleri ?? [];
  const maxGross = Math.max(1, ...others.map((o) => o.brut));
  const adi = (kod: string) => oranlar?.turler.find((t) => t.kod === kod)?.ad ?? kod;
  const sureAdi = DURATIONS.find((d) => d.months === months)!.label;
  const guncel = sonuc && sonuc.para === para; // para birimi değişince eski sonuç gösterilmesin
  const paraYaz = (v: number) => `${v < 0 ? '−' : ''}${SEMBOL[para]}${new Intl.NumberFormat(YEREL, { maximumFractionDigits: 0 }).format(Math.abs(Math.round(v)))}`;

  const pickType = (t: string) => {
    setType(t);
    const o = oranlar?.turler.find((x) => x.kod === t);
    if (o) setGrossAnnual(o.ornek_getiri); // örnek getiriyi o türe göre doldur
  };

  // ── Üst: geri · başlık · etiket (referanstaki gibi ortada) ──
  const Ust = (
    <View style={styles.ust}>
      <Pressable style={styles.geri} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
        <Ikon name="arrow-back" size={18} color={colors.text.primary} />
      </Pressable>
      <Text style={styles.ustBaslik}>{tx('Masraf hesapla')}</Text>
      <View style={styles.ustEtiket}>
        <Text style={styles.ustEtiketText}>{tx('Tahmini')}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.screen} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {/* üstteki mor ışık */}
      <Svg width={w} height={300} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="isik" cx="50%" cy="0%" rx="75%" ry="100%">
            <Stop offset="0" stopColor={MOR} stopOpacity={0.55} />
            <Stop offset="0.55" stopColor={MOR_KOYU} stopOpacity={0.25} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={w} height={300} fill="url(#isik)" />
      </Svg>

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {!oranlar ? (
          <View style={styles.content}>
            {Ust}
            {oranHata ? <Notice variant="danger" message={oranHata} /> : <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.xl }} />}
          </View>
        ) : (
          <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {Ust}
            <Text style={styles.lead}>{tx('Kazancının ne kadarı masrafa ve vergiye gider? Elinde gerçekte ne kalır?')}</Text>

            {/* ── YATIRDIĞIN → ELİNE GEÇEN (tek kart, zaman çizgisi) ── */}
            <View style={styles.kart}>
              <View style={styles.akis}>
                <View style={styles.cizgiSutun}>
                  <View style={styles.yuvar}>
                    <Text style={styles.yuvarText}>₺</Text>
                  </View>
                  <View style={styles.cizgi} />
                  <View style={styles.yuvar}>
                    <Ikon name="checkmark" size={16} color="#FFFFFF" />
                  </View>
                </View>

                <View style={{ flex: 1, gap: spacing.sm }}>
                  {/* Yatırdığın */}
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.akisEtiket}>{tx('Yatırdığın')}</Text>
                      <TextInput
                        style={styles.akisGiris}
                        value={amountText ? `${new Intl.NumberFormat(YEREL).format(amount)} ${SEMBOL[para]}` : ''}
                        onChangeText={(t) => setAmountText(digits(t))}
                        keyboardType="number-pad"
                        placeholder={`0 ${SEMBOL[para]}`}
                        placeholderTextColor={colors.text.secondary}
                        accessibilityLabel="Ne kadar?"
                      />
                      <Text style={styles.akisAlt}>{res && valid ? tx('brüt kazanç {a}', { a: paraYaz(res.brut) }) : tx('masraflardan önce')}</Text>
                    </View>
                    <View style={styles.paraSec}>
                      {(['TRY', 'USD', 'EUR'] as ParaBirimi[]).map((p) => (
                        <Pressable key={p} style={[styles.paraBtn, para === p && styles.paraBtnOn]} onPress={() => setPara(p)} accessibilityLabel={tx('Tutar {a}', { a: p })}>
                          <Text style={[styles.paraText, para === p && { color: '#FFFFFF' }]}>{SEMBOL[p]}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {/* Neye yatırım? — referanstaki "Stargate Bridge" hapları gibi */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {oranlar.turler.map((t) => {
                      const on = type === t.kod;
                      return (
                        <Pressable key={t.kod} style={[styles.turHap, on && styles.turHapOn]} onPress={() => pickType(t.kod)}>
                          <Ikon name={IKON[t.kod] ?? 'ellipse-outline'} size={13} color={on ? '#FFFFFF' : MOR_ACIK} />
                          <Text style={[styles.turHapText, on && { color: '#FFFFFF' }]}>{t.ad}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {/* Eline geçen */}
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.akisEtiket}>{tx('Eline geçen')}</Text>
                      <Text style={styles.akisDeger} numberOfLines={1} adjustsFontSizeToFit>
                        {res && valid && guncel ? paraYaz(amount + res.net) : '—'}
                      </Text>
                      {res && valid && guncel && para !== 'TRY' && (
                        <Text style={styles.akisAlt}>{tx('≈ {a} · bugünkü kurla', { a: formatTL0((amount + res.net) * sonuc.kur) })}</Text>
                      )}
                    </View>
                    <View style={styles.cerceveHap}>
                      <Text style={styles.cerceveHapText}>{r?.ad}</Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>

            {/* ayırıcı mor ışık çizgisi */}
            <Svg width={w - spacing.lg * 2} height={6}>
              <Defs>
                <LinearGradient id="cizgi" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={MOR} stopOpacity={0} />
                  <Stop offset="0.5" stopColor={MOR} stopOpacity={0.9} />
                  <Stop offset="1" stopColor={MOR} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect y={2} width={w - spacing.lg * 2} height={2} rx={1} fill="url(#cizgi)" />
            </Svg>

            {!valid ? (
              <Text style={styles.caption}>{tx('Sonucu görmek için bir tutar gir.')}</Text>
            ) : hata && !res ? (
              <Notice variant="danger" message={hata} />
            ) : !res ? (
              <ActivityIndicator color={colors.text.primary} style={{ marginVertical: spacing.lg }} />
            ) : (
              <View style={[{ gap: spacing.sm + 2 }, yukleniyor && { opacity: 0.55 }]}>
                {/* ── MASRAF DÖKÜMÜ (FR-084) ── */}
                <View style={styles.kart}>
                  <Text style={styles.dokumBaslik}>{tx('Masraf dökümü')}</Text>
                  <Satir ad={tx('Brüt kazanç')} deger={`+${paraYaz(res.brut)}`} alt={tx('%{a} yıllık · masraflardan önce', { a: grossAnnual })} altRenk={colors.positive.text} />
                  {res.kalemler.map((it) => (
                    <Satir key={it.kod} ad={it.ad} deger={`−${paraYaz(it.tl)}`} alt={r ? ORAN_ALT[it.kod](r) : it.neden} />
                  ))}
                  {res.kalemler.length === 0 && <Text style={[styles.small, { paddingVertical: spacing.sm }]}>{tx('Bu seçenekte masraf yok.')}</Text>}
                  <View style={styles.ayrac} />
                  <Satir ad={tx('Sana kalan')} deger={`${paraYaz(res.net)}`} alt={tx('net %{a} yıllık', { a: num(res.net_yillik) })} vurgu />

                  {/* Toplam masraf + süre seçimi (referanstaki Total Network Fee + Standard / Fast / Instant) */}
                  <View style={styles.toplamKutu}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.toplamAd}>{tx('Toplam masraf')}</Text>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.toplamDeger}>−{paraYaz(res.toplam_masraf)}</Text>
                        <Text style={styles.small}>{tx('kazancın %{a}\'i', { a: num(res.masraf_payi, 0) })}</Text>
                      </View>
                    </View>
                    <View style={styles.secimSira}>
                      {DURATIONS.map((d) => {
                        const on = months === d.months;
                        return (
                          <Pressable key={d.months} style={[styles.secim, on && styles.secimOn]} onPress={() => setMonths(d.months)}>
                            <Text style={[styles.secimText, on && { color: colors.text.primary }]}>{d.label}</Text>
                            <Text style={styles.secimAlt}>{d.sub}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>

                {/* ── Ayar satırları (referanstaki MEV Protection hapı gibi) ── */}
                <HapAyar
                  ikon="trending-up"
                  ad={tx('Yıllık beklenen getiri')}
                  alt={tx('Masraflardan önce · {a}', { a: r?.getiri_kaynagi ?? 'örnek değer' })}
                  deger={`%${grossAnnual ?? 0}`}
                  azalt={() => setGrossAnnual(Math.max(0, (grossAnnual ?? 0) - 5))}
                  artir={() => setGrossAnnual(Math.min(100, (grossAnnual ?? 0) + 5))}
                />
                {r?.al_sat && (
                  <HapAyar
                    ikon="repeat"
                    ad={tx('Yılda kaç kez al-sat?')}
                    alt={tx('Her al-sat turunda masraf ödersin')}
                    deger={tx('{a} kez', { a: trades })}
                    azalt={() => setTrades(Math.max(1, trades - 1))}
                    artir={() => setTrades(Math.min(24, trades + 1))}
                  />
                )}

                {/* Daha az al-sat ipucu */}
                {calm && calm.toplam_masraf < res.toplam_masraf - 0.5 && (
                  <View style={[styles.kart, styles.ipucu]}>
                    <Ikon name="bulb" size={18} color={MOR_ACIK} />
                    <Text style={[styles.body, { flex: 1 }]}>{tx('Yılda 1 kez al-sat yapsaydın masraf {a} olurdu.', { a: paraYaz(calm.toplam_masraf) })}<Text style={{ color: colors.positive.text }}>{tx('{a} cebinde kalırdı.', { a: paraYaz(res.toplam_masraf - calm.toplam_masraf) })}</Text>
                    </Text>
                  </View>
                )}

                {/* ── Alt parlak hap buton ── */}
                <Pressable style={styles.anaBtn} onPress={() => scroll.current?.scrollTo({ y: karsilastirmaY.current - spacing.md, animated: true })}>
                  <Svg width={w - spacing.lg * 2} height={54} style={StyleSheet.absoluteFill}>
                    <Defs>
                      <RadialGradient id="btn" cx="50%" cy="0%" rx="60%" ry="140%">
                        <Stop offset="0" stopColor={MOR} stopOpacity={0.9} />
                        <Stop offset="1" stopColor={MOR_KOYU} stopOpacity={0.35} />
                      </RadialGradient>
                    </Defs>
                    <Rect width={w - spacing.lg * 2} height={54} rx={27} fill="url(#btn)" />
                  </Svg>
                  <Text style={styles.anaBtnText}>{tx('Diğer seçeneklerle karşılaştır')}</Text>
                  <Ikon name="arrow-down" size={16} color="#FFFFFF" />
                </Pressable>

                {/* ── DİĞER SEÇENEKLER ── */}
                <View style={styles.kart} onLayout={(e) => (karsilastirmaY.current = e.nativeEvent.layout.y)}>
                  <Text style={styles.dokumBaslik}>{tx('Aynı parayla diğer seçenekler')}</Text>
                  <Text style={[styles.small, { marginTop: 2 }]}>{tx('{a} · {b} · her biri kendi örnek getirisiyle', { a: paraYaz(amount), b: sureAdi })}</Text>
                  {others.map((o, i) => (
                    <Pressable key={o.tur} style={[styles.digerSatir, i === others.length - 1 && { borderBottomWidth: 0 }]} onPress={() => pickType(o.tur)}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.satirAd, o.tur === type && { color: MOR_ACIK }]}>{adi(o.tur)}</Text>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.satirDeger}>{paraYaz(o.net)}</Text>
                          <Text style={styles.small}>masraf %{num(o.masraf_payi, 0)}</Text>
                        </View>
                      </View>
                      <View style={styles.digerIz}>
                        <View style={{ width: `${(Math.max(0, o.net) / maxGross) * 100}%`, backgroundColor: MOR }} />
                        <View style={{ width: `${(o.toplam_masraf / maxGross) * 100}%`, backgroundColor: colors.negative.icon, opacity: 0.7 }} />
                      </View>
                    </Pressable>
                  ))}
                  <View style={[styles.row, { marginTop: spacing.xs }]}>
                    <View style={[styles.nokta, { backgroundColor: MOR }]} />
                    <Text style={styles.small}>{tx('sana kalan')}</Text>
                    <View style={[styles.nokta, { backgroundColor: colors.negative.icon, opacity: 0.7, marginLeft: spacing.sm }]} />
                    <Text style={styles.small}>{tx('masraf + vergi')}</Text>
                  </View>
                </View>
              </View>
            )}

            {/* ── ORANLAR (FR-085) ── */}
            <Pressable style={styles.oranBtn} onPress={() => setRatesOpen(!ratesOpen)}>
              <Text style={styles.link}>{tx('Oranlar {a} itibarıyla · tahmini', { a: oranlar.gecerlilik })}</Text>
              <Ikon name={ratesOpen ? 'chevron-up' : 'chevron-down'} size={15} color={MOR_ACIK} />
            </Pressable>
            {ratesOpen && (
              <View style={styles.kart}>
                <View style={styles.oranBas}>
                  <Text style={[styles.oranHucre, styles.oranAd]} />
                  {[tx('Kom.'), tx('Fark'), tx('Ücret'), tx('Stopaj')].map((h) => (
                    <Text key={h} style={[styles.oranHucre, { color: colors.text.secondary }]}>
                      {h}
                    </Text>
                  ))}
                </View>
                {oranlar.turler.map((x) => (
                  <View key={x.kod} style={styles.oranSatir}>
                    <Text style={[styles.oranHucre, styles.oranAd, x.kod === type && { color: MOR_ACIK }]}>{x.ad}</Text>
                    {[x.komisyon, x.fark, x.ucret, x.stopaj].map((v, k) => (
                      <Text key={k} style={styles.oranHucre}>
                        {v ? `%${rateText(v)}` : '—'}
                      </Text>
                    ))}
                  </View>
                ))}
                <Text style={[styles.small, { marginTop: spacing.xs }]}>{tx('Kom.: her alım ya da satımda · Fark: her al-sat turunda · Ücret: yıllık · Stopaj: kazançtan')}</Text>
              </View>
            )}

            <Notice variant="warning" message={tx('Tahmini değerdir. Gerçek oranlar bankaya, aracı kuruma ve vergi mevzuatına göre değişir.')} />
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}

// Döküm satırı: solda ince ad, sağda iki satırlı değer (referanstaki gibi)
function Satir({ ad, deger, alt, altRenk, vurgu }: { ad: string; deger: string; alt?: string; altRenk?: string; vurgu?: boolean }) {
  return (
    <View style={styles.satir}>
      <Text style={[styles.satirAd, vurgu && { color: colors.text.primary, fontWeight: '600' }]}>{ad}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.satirDeger, vurgu && { color: colors.positive.text, fontSize: 17 }]}>{deger}</Text>
        {alt && <Text style={[styles.small, altRenk && { color: altRenk }]}>{alt}</Text>}
      </View>
    </View>
  );
}

function HapAyar({ ikon, ad, alt, deger, azalt, artir }: { ikon: IkonAdi; ad: string; alt: string; deger: string; azalt: () => void; artir: () => void }) {
  return (
    <View style={styles.hapAyar}>
      <Ikon name={ikon} size={16} color={MOR_ACIK} />
      <View style={{ flex: 1 }}>
        <Text style={styles.hapAd}>{ad}</Text>
        <Text style={styles.small} numberOfLines={1}>
          {alt}
        </Text>
      </View>
      <Pressable style={styles.adimBtn} onPress={azalt} hitSlop={6} accessibilityLabel={tx('{a} azalt', { a: ad })}>
        <Ikon name="remove" size={14} color="#FFFFFF" />
      </Pressable>
      <Text style={styles.adimDeger}>{deger}</Text>
      <Pressable style={[styles.adimBtn, { backgroundColor: MOR }]} onPress={artir} hitSlop={6} accessibilityLabel={tx('{a} artır', { a: ad })}>
        <Ikon name="add" size={14} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm + 2, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  ust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  geri: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  ustBaslik: { fontSize: 17, fontWeight: '500', color: colors.text.primary },
  ustEtiket: { borderWidth: 1, borderColor: 'rgba(205,202,251,0.35)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  ustEtiketText: { fontSize: 11, color: MOR_ACIK },
  lead: { fontSize: 13, lineHeight: 19, color: colors.text.secondary, textAlign: 'center', paddingHorizontal: spacing.md },

  kart: { backgroundColor: KART, borderRadius: 24, padding: spacing.md, borderWidth: 1, borderColor: 'rgba(205,202,251,0.08)' },

  akis: { flexDirection: 'row', gap: spacing.sm },
  cizgiSutun: { alignItems: 'center', width: 36, paddingTop: 14 },
  yuvar: { width: 36, height: 36, borderRadius: 18, backgroundColor: MOR, alignItems: 'center', justifyContent: 'center' },
  yuvarText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  cizgi: { flex: 1, width: 1.5, backgroundColor: 'rgba(205,202,251,0.35)', marginVertical: 4 },
  akisEtiket: { fontSize: 12, color: colors.text.secondary },
  akisGiris: { fontSize: 22, fontWeight: '400', color: colors.text.primary, paddingVertical: 0, fontVariant: ['tabular-nums'], outlineWidth: 0 },
  akisAlt: { fontSize: 11, color: colors.text.secondary },
  akisDeger: { fontSize: 22, fontWeight: '400', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cerceveHap: { borderWidth: 1, borderColor: 'rgba(205,202,251,0.3)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  cerceveHapText: { fontSize: 11, color: colors.text.primary },
  paraSec: { flexDirection: 'row', backgroundColor: 'rgba(205,202,251,0.08)', borderRadius: radius.full, padding: 3, gap: 2 },
  paraBtn: { width: 30, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  paraBtnOn: { backgroundColor: MOR },
  paraText: { fontSize: 13, fontWeight: '600', color: MOR_ACIK },
  turHap: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(205,202,251,0.08)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 6 },
  turHapOn: { backgroundColor: MOR },
  turHapText: { fontSize: 12, color: MOR_ACIK },

  dokumBaslik: { fontSize: 16, fontWeight: '500', color: colors.text.primary, marginBottom: spacing.xs },
  satir: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 9, gap: spacing.sm },
  satirAd: { fontSize: 14, fontWeight: '400', color: colors.text.primary, opacity: 0.85, flexShrink: 1 },
  satirDeger: { fontSize: 15, fontWeight: '500', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  ayrac: { height: 1, backgroundColor: 'rgba(205,202,251,0.1)', marginVertical: 4 },

  toplamKutu: { marginTop: spacing.sm, backgroundColor: 'rgba(205,202,251,0.05)', borderRadius: 18, padding: spacing.sm + 2, gap: spacing.sm, borderWidth: 1, borderColor: 'rgba(205,202,251,0.1)' },
  toplamAd: { fontSize: 14, color: colors.text.primary },
  toplamDeger: { fontSize: 16, fontWeight: '500', color: '#A99FFF', fontVariant: ['tabular-nums'] },
  secimSira: { flexDirection: 'row', gap: 6 },
  secim: { flex: 1, alignItems: 'center', borderRadius: radius.full, paddingVertical: 7 },
  secimOn: { backgroundColor: 'rgba(205,202,251,0.14)', borderWidth: 1, borderColor: 'rgba(205,202,251,0.25)' },
  secimText: { fontSize: 13, color: colors.text.secondary },
  secimAlt: { fontSize: 10, color: colors.text.secondary, opacity: 0.8 },

  hapAyar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: KART, borderRadius: radius.full, paddingVertical: 10, paddingLeft: spacing.md, paddingRight: 10, borderWidth: 1, borderColor: 'rgba(205,202,251,0.08)' },
  hapAd: { fontSize: 13, color: colors.text.primary },
  adimBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  adimDeger: { minWidth: 50, textAlign: 'center', fontSize: 14, fontWeight: '500', color: colors.text.primary, fontVariant: ['tabular-nums'] },

  ipucu: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  anaBtn: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(205,202,251,0.25)' },
  anaBtnText: { fontSize: 15, fontWeight: '500', color: '#FFFFFF' },

  digerSatir: { gap: 6, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: 'rgba(205,202,251,0.08)' },
  digerIz: { flexDirection: 'row', height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(205,202,251,0.08)' },

  oranBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: spacing.xs },
  link: { fontSize: 12, color: MOR_ACIK },
  oranBas: { flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(205,202,251,0.1)' },
  oranSatir: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(205,202,251,0.06)' },
  oranHucre: { flex: 1, fontSize: 12, color: colors.text.primary, textAlign: 'right', fontVariant: ['tabular-nums'] },
  oranAd: { flex: 2.2, textAlign: 'left' },

  nokta: { width: 8, height: 8, borderRadius: 4 },
  body: { fontSize: 13, lineHeight: 19, color: colors.text.primary },
  caption: { fontSize: 13, color: colors.text.secondary, textAlign: 'center' },
  small: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
});
