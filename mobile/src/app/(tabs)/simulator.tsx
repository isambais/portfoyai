import { t as tx, YEREL as DIL_YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { type ReactNode, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { type SonArac, sonApi, type SonDeneme, useNerede } from '@/api/simulasyon';
import { useTabBosluk } from '@/components/tab-bar';
import { useSekmeBasi } from '@/hooks/use-sekme-basi';
import { useDikeyKaydirma } from '@/hooks/use-swipe-lock';
import { colors, karanlik, radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { simulateKeep } from '@/utils/simulate';

// Simülatör (araç merkezi) — alt sayfalarla aynı dil: tam siyah zemin, üstten ışık, ince kenarlı tonlu kartlar.
// Ana ekran "renk haritası": her kart kendi sayfasının rengiyle parlar (alt sayfalar tek renk, burada hepsi buluşur).
type ToolId = 'nerede' | 'masraf' | 'ikiz' | 'stres' | 'backtest' | 'lab';
const ROUTES = {
  nerede: '/arac/nerede',
  masraf: '/arac/masraf',
  ikiz: '/arac/ikiz',
  stres: '/arac/stres',
  backtest: '/arac/backtest',
  lab: '/arac/lab',
} as const;
const open = (id: ToolId) => router.push(ROUTES[id]);

// Her aracın rengi = kendi sayfasının rengi (açık temada okunur koyu tonu)
const RENK: Record<ToolId, string> = karanlik
  ? { nerede: '#818CF8', masraf: '#A78BFA', ikiz: '#C6F432', stres: '#FACC15', backtest: '#F472B6', lab: '#7DD3FC' }
  : { nerede: '#4F46E5', masraf: '#6D28D9', ikiz: '#5F8A00', stres: '#A16207', backtest: '#BE185D', lab: '#0369A1' };
const hex = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const KART = karanlik ? '#0C0C0E' : colors.background.card;

// Son denemeler: backend'den (stres testi, geçmişte dene çalıştırmaları + kayıtlı "Ya şöyle yapsaydım?" denemeleri)
const ARAC: Record<SonArac, { ad: string; icon: IkonAdi }> = {
  ikiz: { ad: tx('Ya şöyle yapsaydım'), icon: 'git-branch-outline' },
  stres: { ad: tx('Stres testi'), icon: 'flash-outline' },
  backtest: { ad: tx('Geçmişte dene'), icon: 'time-outline' },
  nerede: { ad: tx('Paramı nerede tutsam'), icon: 'wallet-outline' },
  masraf: { ad: tx('Masraf hesapla'), icon: 'calculator-outline' },
};
// Denemeyi aynı ayarlarla aç: ayarlar ekrana JSON olarak gider
const ac = (d: SonDeneme) => router.push({ pathname: ROUTES[d.arac], params: { ayar: JSON.stringify(d.ayar) } });
const neZaman = (t: string) => {
  const dk = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
  if (dk < 1) return tx('şimdi');
  if (dk < 60) return tx('{a} dk önce', { a: dk });
  if (dk < 60 * 24) return tx('{a} sa önce', { a: Math.round(dk / 60) });
  const gun = Math.round(dk / 1440);
  return gun === 1 ? tx('dün') : gun < 7 ? tx('{a} gün önce', { a: gun }) : new Date(t).toLocaleDateString(DIL_YEREL, { day: 'numeric', month: 'short' });
};

// Hızlı bakış: ₺10.000 + ayda ₺1.000, 3 yıl. Gerçek veri (/simulasyon/nerede) gelene kadar yerel tahmin gösterilir.
const YEREL = simulateKeep(10000, 1000, 3);
function ozet(sim: { results: { key: string; name: string; nominal: number[]; real: number[] }[]; investedReal: number; months: number }) {
  const son = sim.months;
  const sirali = [...sim.results].sort((a, b) => b.nominal[son] - a.nominal[son]);
  const yastik = sim.results.find((r) => r.key === 'yastik')!;
  return { son, sirali, yastik, enIyi: sirali[0], ikinci: sirali[1], erime: Math.round((1 - yastik.real[son] / sim.investedReal) * 100) };
}

// "Paramı nerede tutsam" sayfasındaki seçenek renkleri: kart, son denemedeki kazananın rengini alır
const SECENEK_RENK: Record<string, string> = {
  portfoyai: '#818CF8',
  altin: '#FBBF24',
  xu100: '#FB923C',
  mevduat: '#38BDF8',
  usd: '#34D399',
  eur: '#C084FC',
  yastik: '#94A3B8',
};

// Kartın grafiği: kazananın çizgisi (ışıklı, alanı dolgulu) + ikincinin soluk çizgisi + yatırdığın para (kesikli)
function NeredeEgri({ ana, ikinci, taban, w, h }: { ana: { seri: number[]; renk: string }; ikinci?: { seri: number[]; renk: string }; taban: number[]; w: number; h: number }) {
  const n = ana.seri.length;
  if (w <= 0 || n < 2) return <View style={{ height: h }} />;
  const hepsi = [...ana.seri, ...(ikinci?.seri ?? []), ...taban].filter(Number.isFinite);
  const min = Math.min(...hepsi);
  const max = Math.max(...hepsi);
  const x = (i: number) => (i / (n - 1)) * (w - 6);
  const y = (v: number) => h - 4 - ((v - min) / (max - min || 1)) * (h - 12);
  const yol = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const d = yol(ana.seri);
  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="egriNereDin" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ana.renk} stopOpacity={0.35} />
          <Stop offset="1" stopColor={ana.renk} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={`${d} L${x(n - 1)},${h} L0,${h} Z`} fill="url(#egriNereDin)" />
      {ikinci && <Path d={yol(ikinci.seri)} stroke={ikinci.renk} strokeOpacity={0.45} strokeWidth={1.4} fill="none" />}
      <Path d={yol(taban)} stroke="rgba(255,255,255,0.45)" strokeWidth={1.3} strokeDasharray="3 5" fill="none" />
      <Path d={d} stroke={ana.renk} strokeOpacity={0.2} strokeWidth={9} fill="none" strokeLinecap="round" />
      <Path d={d} stroke={ana.renk} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={x(n - 1)} cy={y(ana.seri[n - 1])} r={9} fill={ana.renk} opacity={0.25} />
      <Circle cx={x(n - 1)} cy={y(ana.seri[n - 1])} r={4} fill="#000" stroke={ana.renk} strokeWidth={2.4} />
    </Svg>
  );
}

// ── Kart: koyu zemin + ince renkli kenar + sağ üstte kendi renginde ışık ──
function Kart({ id, onPress, style, children, buyuk }: { id: ToolId; onPress: () => void; style?: object; children: ReactNode; buyuk?: boolean }) {
  const r = RENK[id];
  const g = buyuk ? 320 : 220;
  return (
    <Pressable
      style={({ pressed }) => [styles.kart, { borderColor: hex(r, karanlik ? 0.16 : 0.25) }, pressed && { transform: [{ scale: 0.985 }] }, style]}
      onPress={onPress}
    >
      <Svg width={g} height={g} style={[styles.kartIsik, { top: -g * 0.45, right: -g * 0.4 }]} pointerEvents="none">
        <Defs>
          <RadialGradient id={`k${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={r} stopOpacity={karanlik ? (buyuk ? 0.32 : 0.26) : 0.14} />
            <Stop offset="1" stopColor={r} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={g} height={g} fill={`url(#k${id})`} />
      </Svg>
      {children}
    </Pressable>
  );
}

// Kartın üst satırı: renkli ikon dairesi + araç adı + (rozet ya da ok)
function KartUst({ id, ikon, ad, rozet }: { id: ToolId; ikon: IkonAdi; ad: string; rozet?: string }) {
  const r = RENK[id];
  return (
    <View style={styles.kartUst}>
      <View style={[styles.row, { flex: 1 }]}>
        <View style={[styles.ikonDaire, { backgroundColor: hex(r, 0.14) }]}>
          <Ikon name={ikon} size={14} color={r} />
        </View>
        <Text style={styles.kartAd} numberOfLines={1}>
          {ad}
        </Text>
      </View>
      {rozet ? (
        <View style={[styles.rozet, { borderColor: hex(r, 0.4) }]}>
          <Text style={[styles.rozetText, { color: r }]}>{rozet}</Text>
        </View>
      ) : (
        <View style={styles.ok}>
          <Ikon name="arrow-forward" size={13} color={colors.text.secondary} />
        </View>
      )}
    </View>
  );
}

// Çizgi önizleme (alanı dolgulu)
function Egri({ seri, w, h, renk, id }: { seri: number[]; w: number; h: number; renk: string; id: string }) {
  const s = seri.filter(Number.isFinite);
  if (w <= 0 || s.length < 2) return <View style={{ height: h }} />;
  const min = Math.min(...s);
  const max = Math.max(...s);
  const x = (i: number) => (i / (s.length - 1)) * w;
  const y = (v: number) => h - 3 - ((v - min) / (max - min || 1)) * (h - 8);
  const d = s.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={renk} stopOpacity={0.32} />
          <Stop offset="1" stopColor={renk} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <Path d={d} stroke={renk} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={x(s.length - 1)} cy={y(s[s.length - 1])} r={4} fill={colors.background.screen} stroke={renk} strokeWidth={2.2} />
    </Svg>
  );
}

// Yarım daire gösterge (stres testi kartı)
function Gosterge({ w, renk }: { w: number; renk: string }) {
  if (w <= 30) return <View style={{ height: 40 }} />;
  const r = w / 2 - 8;
  const cx = w / 2;
  const cy = r + 6;
  const nokta = (aci: number, rr = r) => [cx + rr * Math.cos(Math.PI - aci), cy - rr * Math.sin(Math.PI - aci)];
  const yay = (a0: number, a1: number) => {
    const [x0, y0] = nokta(a0);
    const [x1, y1] = nokta(a1);
    return `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`;
  };
  const ibre = 0.68 * Math.PI;
  const [ix, iy] = nokta(ibre, r - 14);
  return (
    <Svg width={w} height={cy + 8}>
      {Array.from({ length: 21 }, (_, i) => {
        const a = (i / 20) * Math.PI;
        const [x0, y0] = nokta(a, r);
        const [x1, y1] = nokta(a, r - (i % 5 === 0 ? 10 : 6));
        return <Line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={renk} strokeOpacity={0.45} strokeWidth={1.3} />;
      })}
      <Path d={yay(0, Math.PI)} stroke={renk} strokeOpacity={0.15} strokeWidth={6} fill="none" strokeLinecap="round" />
      <Path d={yay(0, ibre)} stroke={renk} strokeWidth={6} fill="none" strokeLinecap="round" />
      <Line x1={cx} y1={cy} x2={ix} y2={iy} stroke={colors.text.primary} strokeWidth={2.5} strokeLinecap="round" />
      <Circle cx={cx} cy={cy} r={5} fill={renk} />
    </Svg>
  );
}

function Bolum({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>;
}

export default function SimulatorScreen() {
  const altBosluk = useTabBosluk(); // alt sekme çubuğunun altında içerik kalmasın
  const dikey = useDikeyKaydirma(); // dikey kaydırırken yana sekme geçişi kilitli
  const sekmeBasi = useSekmeBasi(); // alttaki çubuktan basınca sayfa en baştan açılır
  const [w, setW] = useState(0); // içerik genişliği
  const yarim = (w - spacing.sm) / 2;
  const [son, setSon] = useState<SonDeneme[] | null>(null);
  // "Paramı nerede tutsam" kartı: kullanıcının son denediği rakamlar (backend: son denemeler); yoksa örnek
  const sonNerede = son?.find((d) => d.arac === 'nerede');
  const nA = sonNerede?.ayar as { baslangic?: number; aylik?: number; yil?: number } | undefined;
  const nBas = Number(nA?.baslangic ?? 10000) || 0;
  const nAylik = Number(nA?.aylik ?? 1000) || 0;
  const nYil = [1, 3, 5].includes(Number(nA?.yil)) ? Number(nA?.yil) : 3;
  const { sonuc } = useNerede(nBas, nAylik, nYil, nBas + nAylik > 0);
  const guncelNerede = sonuc && sonuc.months === nYil * 12 ? sonuc : null;
  const { son: SON, enIyi: EN_IYI, ikinci: IKINCI, erime: ERIME, sirali: SIRALI, yastik: YASTIK } = ozet(guncelNerede ?? YEREL);
  const renkOf = (k: string) => SECENEK_RENK[k] ?? RENK.nerede;
  // Bir araçtan dönünce liste yenilensin
  useFocusEffect(
    useCallback(() => {
      sonApi.liste(30).then(setSon, () => setSon((s) => s ?? []));
    }, []),
  );
  const tam = w + spacing.lg * 2;

  return (
    <View style={styles.screen}>
      {/* Üstten iki renkli ışık: indigo solda, pembe sağda (renk haritasının girişi) */}
      {w > 0 && (
        <Svg width={tam} height={360} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="simSol" cx="20%" cy="0%" rx="70%" ry="90%">
              <Stop offset="0" stopColor={RENK.nerede} stopOpacity={karanlik ? 0.34 : 0.14} />
              <Stop offset="1" stopColor={RENK.nerede} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="simSag" cx="90%" cy="0%" rx="60%" ry="80%">
              <Stop offset="0" stopColor={RENK.backtest} stopOpacity={karanlik ? 0.22 : 0.1} />
              <Stop offset="1" stopColor={RENK.backtest} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={tam} height={360} fill="url(#simSol)" />
          <Rect width={tam} height={360} fill="url(#simSag)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={sekmeBasi} {...dikey} contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]} onLayout={(e) => setW(e.nativeEvent.layout.width - spacing.lg * 2)}>
          {/* ── Üst ── */}
          <View style={{ gap: 4 }}>
            <Text style={styles.title}>{tx('Simülatör')}</Text>
            <Text style={styles.sub}>{tx('Gerçek paranla değil, sanal parayla dene.')}</Text>
          </View>
          {/* ── PARAN İÇİN ── */}
          <Bolum>{tx('Paran için')}</Bolum>
          <Kart id="nerede" onPress={() => (sonNerede ? ac(sonNerede) : open('nerede'))} buyuk>
            <KartUst id="nerede" ikon="trending-up" ad={tx('Paramı nerede tutsam')} />
            <Text style={styles.soruBuyuk}>{tx('Param en çok nerede büyürdü?')}</Text>
            <View style={styles.rowBetween}>
              <View style={{ gap: 4 }}>
                <Text style={styles.buyukRakam}>{formatTL0(EN_IYI.nominal[SON])}</Text>
                <View style={styles.row}>
                  <View style={[styles.kazananHap, { backgroundColor: hex(renkOf(EN_IYI.key), 0.16) }]}>
                    <View style={[styles.kazananNokta, { backgroundColor: renkOf(EN_IYI.key) }]} />
                    <Text style={[styles.kazananYazi, { color: renkOf(EN_IYI.key) }]}>{EN_IYI.name}</Text>
                  </View>
                  <Text style={styles.kucuk}>{tx('{a} yılda', { a: guncelNerede ? nYil : 3 })}</Text>
                </View>
              </View>
              <View style={[styles.hap, { backgroundColor: colors.negative.background }]}>
                <Ikon name="alert-circle" size={13} color={colors.negative.text} />
                <Text style={[styles.hapText, { color: colors.negative.text }]}>{tx('Yastık altı %{a} erir', { a: ERIME })}</Text>
              </View>
            </View>
            <NeredeEgri
              ana={{ seri: EN_IYI.nominal, renk: renkOf(EN_IYI.key) }}
              ikinci={IKINCI ? { seri: IKINCI.nominal, renk: renkOf(IKINCI.key) } : undefined}
              taban={YASTIK.nominal}
              w={w - spacing.md * 2}
              h={76}
            />
            {/* İlk üç: son denemene göre sıralama, çubuklar en iyiye göre */}
            <View style={{ gap: 7 }}>
              {SIRALI.slice(0, 3).map((x, i) => (
                <View key={x.key} style={styles.ilkUcSatir}>
                  <Text style={[styles.ilkUcNo, i === 0 && { color: renkOf(x.key) }]}>{i + 1}</Text>
                  <Text style={styles.ilkUcAd} numberOfLines={1}>{x.name}</Text>
                  <View style={styles.ilkUcIz}>
                    <View style={[styles.ilkUcDolu, { width: `${Math.max(4, (x.nominal[SON] / EN_IYI.nominal[SON]) * 100)}%`, backgroundColor: renkOf(x.key), opacity: i === 0 ? 1 : 0.6 }]} />
                  </View>
                  <Text style={styles.ilkUcDeger}>{formatTL0(x.nominal[SON])}</Text>
                </View>
              ))}
            </View>
          </Kart>

          <Kart id="masraf" onPress={() => open('masraf')}>
            <KartUst id="masraf" ikon="receipt-outline" ad={tx('Masraf hesapla')} />
            <Text style={styles.soru}>{tx('Kazancımın ne kadarı masrafa gider?')}</Text>
            <View style={styles.serit}>
              <View style={[styles.seritParca, { flex: 7, backgroundColor: RENK.masraf }]} />
              <View style={[styles.seritParca, { flex: 1.4, backgroundColor: hex(RENK.masraf, 0.45) }]} />
              <View style={[styles.seritParca, { flex: 0.8, backgroundColor: colors.negative.icon }]} />
            </View>
            <View style={[styles.row, { gap: spacing.md }]}>
              {[
                [tx('Eline geçen'), RENK.masraf],
                [tx('İşlem ücreti'), hex(RENK.masraf, 0.45)],
                [tx('Vergi'), colors.negative.icon],
              ].map(([ad, r]) => (
                <View key={ad} style={styles.row}>
                  <View style={[styles.nokta, { backgroundColor: r }]} />
                  <Text style={styles.kucuk}>{ad}</Text>
                </View>
              ))}
            </View>
          </Kart>

          {/* ── PORTFÖYÜN İÇİN ── */}
          <Bolum>{tx('Portföyün için')}</Bolum>
          <View style={styles.ikili}>
            <Kart id="ikiz" onPress={() => open('ikiz')} style={{ width: yarim }}>
              <KartUst id="ikiz" ikon="git-branch-outline" ad={tx('Ya şöyle')} />
              <Text style={styles.soruKucuk}>{tx('Portföyümü değiştirsem ne olurdu?')}</Text>
              <View style={styles.cubuklar}>
                {[0.95, 0.6, 0.4, 0.22].map((oran, i) => (
                  <View key={i} style={[styles.cubuk, { height: 68 * oran, backgroundColor: hex(RENK.ikiz, 1 - i * 0.22) }]} />
                ))}
              </View>
              <View style={styles.cubukAdlar}>
                {[tx('Hisse'), tx('Altın'), tx('Döviz'), tx('Nakit')].map((a) => (
                  <Text key={a} style={[styles.kucuk, { flex: 1, textAlign: 'center', fontSize: 10 }]}>
                    {a}
                  </Text>
                ))}
              </View>
            </Kart>

            <Kart id="stres" onPress={() => open('stres')} style={{ width: yarim }}>
              <KartUst id="stres" ikon="flash-outline" ad={tx('Stres testi')} rozet={tx('Kriz')} />
              <Text style={styles.soruKucuk}>{tx('Kriz çıksa ne kaybederim?')}</Text>
              <View style={{ alignItems: 'center' }}>
                <Gosterge w={yarim - spacing.md * 2} renk={RENK.stres} />
              </View>
              <Text style={[styles.kucuk, { textAlign: 'center' }]}>{tx('Gerçek krizlerle dene')}</Text>
            </Kart>
          </View>

          {/* ── AI'Yİ TANI ── */}
          <Bolum>{tx('AI’yi tanı')}</Bolum>
          <View style={styles.ikili}>
            <Kart id="backtest" onPress={() => open('backtest')} style={{ flex: 1.45 }}>
              <KartUst id="backtest" ikon="time-outline" ad={tx('Geçmişte dene')} />
              <Text style={styles.soruKucuk}>{tx('AI geçmişte işe yarar mıydı?')}</Text>
              <Egri seri={IKINCI.nominal} w={(w - spacing.sm) * 0.59 - spacing.md * 2} h={58} renk={RENK.backtest} id="egriBacktest" />
              <View style={styles.row}>
                {['1Y', '3Y', '5Y'].map((d, i) => (
                  <View key={d} style={[styles.donem, i === 1 && { backgroundColor: hex(RENK.backtest, 0.18) }]}>
                    <Text style={[styles.kucuk, { fontSize: 10 }, i === 1 && { color: RENK.backtest, fontWeight: '700' }]}>{d}</Text>
                  </View>
                ))}
              </View>
            </Kart>
            <Kart id="lab" onPress={() => open('lab')} style={{ flex: 1 }}>
              <KartUst id="lab" ikon="flask-outline" ad={tx('Lab')} rozet={tx('Uzman')} />
              <Text style={styles.soruKucuk}>{tx('Model nasıl seçildi?')}</Text>
              <View style={[styles.labIkon, { backgroundColor: hex(RENK.lab, 0.12), borderColor: hex(RENK.lab, 0.3) }]}>
                <Ikon name="flask" size={30} color={RENK.lab} weight="duotone" />
              </View>
              <Text style={[styles.kucuk, { textAlign: 'center' }]}>{tx('Gerçek deneyler')}</Text>
            </Kart>
          </View>

          {/* ── SON DENEMELERİN ── */}
          <Bolum>{tx('Son denemelerin')}</Bolum>
          {son && son.length === 0 && (
            <View style={styles.recentBos}>
              <Ikon name="sparkles" size={16} color={colors.text.secondary} />
              <Text style={[styles.kucuk, { flex: 1 }]}>{tx('Henüz deneme yok. Yukarıdaki araçlardan birini dene, burada görünsün.')}</Text>
            </View>
          )}
          {son && son.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
              {son.slice(0, 8).map((r) => {
                const c = RENK[r.arac];
                return (
                  <Pressable key={r.id} style={[styles.recent, { borderColor: hex(c, 0.18) }]} onPress={() => ac(r)}>
                    <View style={[styles.ikonDaire, { width: 32, height: 32, borderRadius: 16, backgroundColor: hex(c, 0.14) }]}>
                      <Ikon name={ARAC[r.arac].icon} size={15} color={c} />
                    </View>
                    <View style={{ maxWidth: 170 }}>
                      <View style={styles.row}>
                        <Text style={styles.recentTitle} numberOfLines={1}>
                          {r.baslik}
                        </Text>
                        {r.ozet ? <Text style={[styles.recentOzet, { color: c }]}>{r.ozet}</Text> : null}
                      </View>
                      <Text style={styles.kucuk} numberOfLines={1}>
                        {ARAC[r.arac].ad} · {neZaman(r.tarih)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.footerRow}>
            <Ikon name="lock-closed" size={14} color={colors.text.secondary} />
            <Text style={styles.footer}>{tx('Burada yaptığın hiçbir şey gerçek portföyünü değiştirmez. Sonuçlar geçmişe dayanır, geleceği garanti etmez.')}</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  kazananHap: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  kazananNokta: { width: 7, height: 7, borderRadius: 4 },
  kazananYazi: { fontSize: 12, fontWeight: '800' },
  ilkUcSatir: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ilkUcNo: { width: 12, fontSize: 12, fontWeight: '800', color: colors.text.secondary, textAlign: 'center' },
  ilkUcAd: { width: 78, fontSize: 12, color: colors.text.primary },
  ilkUcIz: { flex: 1, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  ilkUcDolu: { height: 5, borderRadius: 3 },
  ilkUcDeger: { width: 74, fontSize: 12, fontWeight: '700', color: colors.text.primary, textAlign: 'right', fontVariant: ['tabular-nums'] },
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  title: { fontSize: 32, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.8 },
  sub: { fontSize: 14, color: colors.text.secondary },
  section: { fontSize: 13, fontWeight: '700', color: colors.text.secondary, marginTop: spacing.md, letterSpacing: 0.3 },

  kart: { backgroundColor: KART, borderRadius: 24, borderWidth: 1, padding: spacing.md, gap: spacing.sm, overflow: 'hidden' },
  kartIsik: { position: 'absolute' },
  kartUst: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  ikonDaire: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  kartAd: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: colors.text.secondary },
  ok: { width: 26, height: 26, borderRadius: 13, backgroundColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.background.screen, alignItems: 'center', justifyContent: 'center' },
  rozet: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  rozetText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },

  soruBuyuk: { fontSize: 20, fontWeight: '700', color: colors.text.primary, letterSpacing: -0.3 },
  soru: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  soruKucuk: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.text.primary },
  buyukRakam: { fontSize: 34, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'], letterSpacing: -0.8 },
  hap: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 5 },
  hapText: { fontSize: 11, fontWeight: '700' },

  serit: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 3 },
  seritParca: { borderRadius: 4 },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  kucuk: { fontSize: 12, color: colors.text.secondary },

  ikili: { flexDirection: 'row', gap: spacing.sm },
  cubuklar: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 70 },
  cubuk: { flex: 1, borderRadius: 6 },
  cubukAdlar: { flexDirection: 'row', gap: 6, marginTop: -4 },
  donem: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.full },
  labIkon: { width: 62, height: 62, borderRadius: 31, borderWidth: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginVertical: 4 },

  recent: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: KART, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.sm },
  recentTitle: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.text.primary },
  recentOzet: { fontSize: 12, fontWeight: '700' },
  recentBos: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: KART, borderRadius: radius.lg, padding: spacing.sm + 2 },

  footerRow: { flexDirection: 'row', gap: 6, marginTop: spacing.sm },
  footer: { flex: 1, fontSize: 11, lineHeight: 16, color: colors.text.secondary },
});
