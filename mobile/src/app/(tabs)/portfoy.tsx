import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Donem, type Emir, emirApi, formatMiktar, type Performans, type Pozisyonlar } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { portfoyApi } from '@/api/portfoy';
import { Donut } from '@/components/donut';
import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import {
  mockAssetSeries,
  mockComparison,
  mockDataStatus,
  mockPortfolio,
  mockRealHoldings,
  PERIODS,
} from '@/data/mock';
import { portfoyGuncelle, portfoyleriYenile, usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

// Renk YATIRIM TÜRÜNE bağlı, sıraya değil
const ASSET_CLASS_COLORS: Record<string, string> = {
  'Hisse (BIST)': colors.chart[0],
  Nakit: colors.chart[1],
  Altın: colors.chart[2],
  Döviz: colors.chart[3],
  Gümüş: '#94A3B8',
  Emtia: '#A16207',
  Kripto: '#DB2777',
  'Yurt dışı endeks': '#0891B2',
};
const TUR_ETIKET: Record<string, string> = {
  stock: 'Hisse (BIST)', gold: 'Altın', silver: 'Gümüş', fx: 'Döviz', commodity: 'Emtia', crypto: 'Kripto', index: 'Yurt dışı endeks',
};

const MAX_WEIGHT = 40; // FR-045: tek yatırım sınırı

// FR-049: karşılaştırılabilecek yatırımlar
const COMPARE_ASSETS = ['Gram altın', 'USD', 'THYAO', 'GARAN', 'ASELS', 'BIMAS'];

// FR-051 / FR-052: rapor türleri
const REPORTS = [
  { key: 'csv', label: 'İşlem geçmişi (CSV)', icon: 'document-outline' as const },
  { key: 'xlsx', label: 'İşlem geçmişi (Excel)', icon: 'grid-outline' as const },
  { key: 'pdf', label: 'Portföy raporu (PDF)', icon: 'document-text-outline' as const },
];

// FR-043 + FR-044: risk ölçüleri ve sade açıklamaları (backend: GET /portfoyler/{id}/performans)
const AZ_VERI = (m: Performans) => `en az ${m.en_az_gun} işlem günü gerekir (şimdi ${m.gun_sayisi})`;
const RISK_ROWS = (m: Performans) => [
  {
    key: 'vol',
    label: 'Oynaklık (yıllık)',
    value: m.oynaklik !== null ? formatPct(Number((m.oynaklik * 100).toFixed(1))) : '—',
    info:
      'Portföyünün değerinin bir yılda ne kadar inip çıktığını gösterir. Yüksekse daha dalgalı demektir.' +
      (m.oynaklik === null ? ` Hesaplamak için ${AZ_VERI(m)}.` : ''),
  },
  {
    key: 'mdd',
    label: 'En büyük düşüş',
    value: m.en_buyuk_dusus !== null ? '−' + formatPct(Math.abs(Number((m.en_buyuk_dusus * 100).toFixed(2)))) : '—',
    info: 'Seçili dönemde en yüksek noktadan yaşanan en büyük kayıp. Kötü bir dönemde ne kadar düşebileceğine dair fikir verir.',
  },
  {
    key: 'sharpe',
    label: 'Sharpe',
    value: m.sharpe !== null ? m.sharpe.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '—',
    info:
      "Aldığın her birim riske karşılık, faizin üstünde ne kadar getiri elde ettiğini ölçer; 1'in üstü iyidir. Faiz olarak TCMB fonlama maliyeti kullanılır." +
      (m.sharpe === null ? ` Hesaplamak için ${AZ_VERI(m)}.` : ''),
  },
  {
    key: 'sortino',
    label: 'Sortino',
    value: m.sortino !== null ? m.sortino.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '—',
    info:
      'Sharpe gibidir ama sadece aşağı yönlü dalgalanmayı risk sayar; yükselişler "risk" sayılmaz.' +
      (m.sortino === null ? ` Hesaplamak için ${AZ_VERI(m)}.` : ''),
  },
  {
    key: 'var',
    label: 'Riskteki değer (%95)',
    value: m.riskteki_deger_95 !== null ? formatTL(m.riskteki_deger_95) : '—',
    info:
      "100 günün 95'inde bir günlük kaybın bu tutarı aşmaması beklenir (geçmiş günlere göre). Kötü bir gün için kaba bir sınırdır." +
      (m.riskteki_deger_95 === null ? ` Hesaplamak için ${AZ_VERI(m)}.` : ''),
  },
];
// Boş günleri bir önceki değerle doldur (çizgi kopmasın); başta değer yoksa 100
const doldur = (a: (number | null)[]) => a.map((v, i) => v ?? a.slice(0, i).reverse().find((x) => x !== null) ?? 100);
const DONEM: Record<(typeof PERIODS)[number]['key'], Donem> = { '1H': '1H', '1A': '1A', '3A': '3A', '1Y': '1Y', ALL: 'tumu' };

export default function PortfoyScreen() {
  const p = mockPortfolio; // dağılım / performans / risk kartları: al-sat gelene kadar ÖRNEK veri

  // FR-028–031: portföy listesi, seçili portföy ve nakit backend'den (hooks/use-portfoyler.ts)
  const { liste, secili, sec, yuklendi, yukleniyor, hata } = usePortfoyler();
  const [sheet, setSheet] = useState<null | 'portfolio' | 'report' | 'yonet' | 'oto'>(null); // hangi alt sayfa açık
  const [otoTutar, setOtoTutar] = useState('2000'); // FR-032
  const [otoGun, setOtoGun] = useState('1');
  const [yeniAd, setYeniAd] = useState('');
  const [yatirilan, setYatirilan] = useState<number | null>(null); // nakit hareketlerinin toplamı

  // Seçili portföy ya da nakdi değişince "yatırdığın" toplamını yeniden hesapla
  useEffect(() => {
    if (!secili) return;
    portfoyApi.hareketler(secili.id).then(
      (h) => setYatirilan(h.reduce((t, x) => t + x.tutar, 0)),
      () => setYatirilan(null),
    );
  }, [secili?.id, secili?.nakit]);
  const [compareA, setCompareA] = useState('Gram altın'); // FR-049
  const [compareB, setCompareB] = useState('USD');

  // FR-129: pozisyonlar ve bekleyen emirler backend'den; ekrana her dönüşte (ör. al/sat sonrası) yenilenir
  const [poz, setPoz] = useState<Pozisyonlar | null>(null);
  const [bekleyen, setBekleyen] = useState<Emir[]>([]);
  const pozYenile = useCallback(() => {
    if (!secili || secili.tur !== 'sanal') return;
    emirApi.pozisyonlar(secili.id).then(setPoz, () => setPoz(null));
    emirApi.listele(secili.id, 'bekliyor').then(setBekleyen, () => setBekleyen([]));
  }, [secili?.id, secili?.nakit]);
  useFocusEffect(pozYenile);

  function emirIptal(e: Emir) {
    if (!secili) return;
    Alert.alert('Emir iptal edilsin mi?', `${e.varlik} ${e.yon === 'al' ? 'alış' : 'satış'} emri`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'İptal et',
        style: 'destructive',
        onPress: async () => {
          try {
            await emirApi.iptal(secili.id, e.id);
            pozYenile();
          } catch (err) {
            Alert.alert('İptal edilemedi', hataMetni(err));
          }
        },
      },
    ]);
  }

  const isReal = secili?.tur === 'gerçek'; // FR-038: gerçek portföyde kâr/zarar listesi
  const deger = poz?.toplam_deger ?? secili?.nakit ?? 0; // nakit + pozisyonların son kapanışla değeri
  const total = splitMoney(deger);

  // Toplam kazanç: şimdiki değer − eklenen para
  const gain = yatirilan === null ? 0 : deger - yatirilan;
  const gainPct = yatirilan ? (gain / yatirilan) * 100 : 0;

  // FR-032: otomatik para ekleme planı
  function otoAc() {
    if (!secili) return;
    setOtoTutar(String(secili.otomatik_para?.tutar ?? 2000));
    setOtoGun(String(secili.otomatik_para?.gun ?? 1));
    setSheet('oto');
  }
  async function otoKaydet() {
    if (!secili) return;
    const tutar = Number(otoTutar);
    const gun = Number(otoGun);
    if (!(tutar > 0 && tutar <= 1_000_000) || !(gun >= 1 && gun <= 28)) {
      Alert.alert('Plan kaydedilemedi', 'Tutar 0 ile 1.000.000 TL arasında, gün 1 ile 28 arasında olmalı.');
      return;
    }
    try {
      portfoyGuncelle(await portfoyApi.otomatikPara(secili.id, tutar, gun));
      setSheet(null);
    } catch (e) {
      Alert.alert('Plan kaydedilemedi', hataMetni(e));
    }
  }
  async function otoDurdur() {
    if (!secili) return;
    try {
      portfoyGuncelle(await portfoyApi.otomatikDurdur(secili.id));
      setSheet(null);
    } catch (e) {
      Alert.alert('Durdurulamadı', hataMetni(e));
    }
  }

  async function adlandir() {
    if (!secili || !yeniAd.trim()) return;
    try {
      portfoyGuncelle(await portfoyApi.adlandir(secili.id, yeniAd.trim()));
      setSheet(null);
    } catch (e) {
      Alert.alert('Adlandırılamadı', hataMetni(e));
    }
  }

  function sil() {
    if (!secili) return;
    Alert.alert(`"${secili.ad}" silinsin mi?`, 'Portföy listeden kalkar. Geçmiş öneriler ve işlemler saklanır.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          try {
            await portfoyApi.sil(secili.id);
            setSheet(null);
            await portfoyleriYenile();
          } catch (e) {
            Alert.alert('Silinemedi', hataMetni(e));
          }
        },
      },
    ]);
  }

  const [period, setPeriod] = useState<(typeof PERIODS)[number]['key']>('3A'); // FR-040
  const [selectedType, setSelectedType] = useState<string | null>(null); // donut seçimi
  const [openInfo, setOpenInfo] = useState<string | null>(null); // hangi ⓘ açık

  const days = PERIODS.find((x) => x.key === period)!.days;
  // FR-040, FR-042, FR-043: gerçek değer grafiği ve risk ölçüleri; ekrana dönünce ve dönem değişince yenilenir
  const [perf, setPerf] = useState<Performans | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!secili || secili.tur !== 'sanal') return;
      emirApi.performans(secili.id, DONEM[period]).then(setPerf, () => setPerf(null));
    }, [secili?.id, secili?.nakit, period]),
  );
  const youVsAi = mockComparison[1].ret - mockComparison[0].ret; // AI − sen

  // "Paran nerede?": gerçek pozisyonlar türe göre + nakit (yüzdeler toplam değere göre)
  const toplamDeger = poz?.toplam_deger ?? secili?.nakit ?? 0;
  const dagilim = (() => {
    const t: Record<string, number> = {};
    for (const x of poz?.pozisyonlar ?? []) {
      const k = TUR_ETIKET[x.tur] ?? x.tur;
      t[k] = (t[k] ?? 0) + (x.deger ?? 0);
    }
    if ((poz?.nakit ?? secili?.nakit ?? 0) > 0) t.Nakit = poz?.nakit ?? secili?.nakit ?? 0;
    return Object.entries(t)
      .map(([label, v]) => ({ label, pct: toplamDeger > 0 ? Number(((v / toplamDeger) * 100).toFixed(1)) : 0, deger: v }))
      .sort((a, b) => b.pct - a.pct);
  })();
  const typeHoldings = (poz?.pozisyonlar ?? [])
    .filter((x) => (TUR_ETIKET[x.tur] ?? x.tur) === selectedType)
    .map((x) => ({ asset: x.varlik, deger: x.deger ?? 0, pct: toplamDeger > 0 ? Number((((x.deger ?? 0) / toplamDeger) * 100).toFixed(1)) : 0 }));
  const secilenDilim = dagilim.find((d) => d.label === selectedType);

  // FR-045: yoğunlaşma (gerçek ağırlıklardan)
  const yg = perf?.yogunlasma;
  const concentrated = !!yg?.uyari;
  const enBuyukPay = yg ? Number((yg.en_buyuk_pay * 100).toFixed(1)) : 0;

  if (!secili) {
    return (
      <View style={styles.screen}>
        <GradientBg />
        <SafeAreaView style={[{ flex: 1 }, styles.bos]} edges={['top']}>
          {yukleniyor || (!yuklendi && !hata) ? (
            <ActivityIndicator color={colors.accent.default} />
          ) : hata ? (
            <>
              <Text style={styles.bodyMedium}>{hata}</Text>
              <Pressable style={styles.bosBtn} onPress={portfoyleriYenile}>
                <Text style={styles.bosBtnText}>Tekrar dene</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Ionicons name="albums-outline" size={40} color={colors.accent.default} />
              <Text style={styles.cardHeading}>Henüz portföyün yok</Text>
              <Text style={[styles.caption, { textAlign: 'center' }]}>Bir sanal portföy oluştur: sermayeni ve AI'ın seçeceği varlıkları belirle. Gerçek para kullanılmaz.</Text>
              <Pressable style={styles.bosBtn} onPress={() => router.push('/portfoy-yeni')}>
                <Text style={styles.bosBtnText}>Portföy oluştur</Text>
              </Pressable>
            </>
          )}
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── 1) ÜST SATIR ─────────────────────────── */}
          <View style={styles.topBar}>
            <Text style={styles.title}>Portföy</Text>
            <View style={styles.row}>
              <Pressable style={styles.circleBtn} accessibilityLabel="İşlem geçmişi" onPress={() => router.push('/islemler')}>
                <Ionicons name="time-outline" size={20} color={colors.text.primary} />
              </Pressable>
              <Pressable style={styles.circleBtn} accessibilityLabel="Rapor indir" onPress={() => setSheet('report')}>
                <Ionicons name="download-outline" size={20} color={colors.text.primary} />
              </Pressable>
            </View>
          </View>

          {/* ── 2) DEĞER ─────────────────────────────── */}
          <View style={styles.row}>
            <Pressable style={styles.pfPill} onPress={() => setSheet('portfolio')}>
              <Text style={styles.pfPillText}>{secili.ad} ▾</Text>
            </Pressable>
            <Text style={[styles.typeTag, { color: isReal ? colors.warning.text : colors.accent.default }]}>{isReal ? 'Gerçek' : 'Sanal'}</Text>
          </View>
          <View style={styles.valueRow}>
            <Text style={styles.bigNumber}>{total.main}</Text>
            <Text style={styles.cents}>{total.cents}</Text>
          </View>
          <View style={styles.row}>
            <View style={styles.outlinePill}>
              <Text style={styles.outlinePillText}>
                {poz && poz.pozisyonlar.length > 0
                  ? `${poz.pozisyonlar.length} varlık · nakit ${formatTL(poz.nakit)}`
                  : bekleyen.length > 0
                    ? `Tümü nakit · ${bekleyen.length} bekleyen emir`
                    : 'Tümü nakit · henüz işlem yok'}
              </Text>
            </View>
          </View>

          {/* Toplam kazanç: eklediğin para → şimdiki değer */}
          {!isReal && yatirilan !== null && (
            <Text style={styles.gainLine}>
              Yatırdığın {formatTL(yatirilan)} → şimdi {formatTL(deger)} ·{' '}
              <Text style={{ color: gain >= 0 ? colors.positive.text : colors.negative.text, fontWeight: '700' }}>
                {gain >= 0 ? '+' : '−'}
                {formatTL(Math.abs(gain))} ({formatPct(Math.abs(Number(gainPct.toFixed(1))))})
              </Text>
            </Text>
          )}

          {/* ── VARLIKLARIN VE EMİRLERİN (FR-129, gerçek veri) ── */}
          {!isReal && (
            <View style={styles.glass}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>Varlıkların</Text>
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  <Pressable
                    style={styles.duzenleBtn}
                    onPress={() => secili && router.push({ pathname: '/portfoy-varliklar', params: { id: secili.id } })}
                    accessibilityLabel="Varlıkları düzenle"
                  >
                    <Ionicons name="options-outline" size={16} color={colors.text.primary} />
                  </Pressable>
                  <Pressable style={styles.alSatBtn} onPress={() => router.push('/al-sat')} accessibilityLabel="Al / Sat">
                    <Ionicons name="swap-horizontal" size={16} color={colors.text.inverse} />
                    <Text style={styles.alSatText}>Al / Sat</Text>
                  </Pressable>
                </View>
              </View>
              {poz === null ? (
                <ActivityIndicator color={colors.accent.default} />
              ) : poz.pozisyonlar.length === 0 ? (
                <Text style={styles.caption}>Henüz varlığın yok. "Al / Sat" ile ilk emrini ver; ertesi işlem günü kapanışında gerçekleşir.</Text>
              ) : (
                poz.pozisyonlar.map((x) => {
                  const up = (x.kar_zarar ?? 0) >= 0;
                  return (
                    <Pressable
                      key={x.varlik}
                      style={styles.holding}
                      onPress={() => router.push({ pathname: '/al-sat', params: { varlik: x.varlik, yon: 'sat' } })}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.bodyMedium} numberOfLines={1}>
                          {x.varlik} <Text style={styles.caption}>{x.ad}</Text>
                        </Text>
                        <Text style={styles.caption}>
                          {formatMiktar(x.miktar)} · {x.agirlik !== null ? `%${(x.agirlik * 100).toFixed(1)}` : '—'}
                          {x.son_fiyat !== null ? ` · ${formatTL(x.son_fiyat)}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.bodyMedium}>{x.deger !== null ? formatTL(x.deger) : '—'}</Text>
                        {x.kar_zarar !== null && (
                          <Text style={[styles.caption, { color: up ? colors.positive.text : colors.negative.text, fontWeight: '700' }]}>
                            {up ? '+' : '−'}
                            {formatTL(Math.abs(x.kar_zarar))} ({formatPct(Math.abs(x.kar_zarar_yuzde ?? 0))})
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })
              )}
              {bekleyen.length > 0 && (
                <View style={styles.inner}>
                  <Text style={styles.bodyMedium}>Bekleyen emirler · ertesi işlem günü kapanışında</Text>
                  {bekleyen.map((e) => (
                    <View key={e.id} style={styles.rowBetween}>
                      <Text style={[styles.body, { flex: 1 }]}>
                        {e.yon === 'al' ? 'Al' : 'Sat'} {e.varlik} · {e.yon === 'al' ? formatTL(e.tutar ?? 0) : formatMiktar(e.miktar ?? 0)}
                      </Text>
                      <Text style={styles.link} onPress={() => emirIptal(e)}>
                        İptal
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Dürüstlük: aşağıdaki kartlar henüz gerçek pozisyonlardan hesaplanmıyor */}
          <View style={[styles.glass, styles.ornek]}>
            <Ionicons name="flask-outline" size={16} color={colors.warning.text} />
            <Text style={[styles.caption, { flex: 1, color: colors.warning.text }]}>
              Varlıkların, emirlerin, otomatik para planın, değer grafiği, dağılım ve risk kartları gerçektir. "Modeli dinleseydin?" ve karşılaştırma kartları henüz örnek veridir.
            </Text>
          </View>

          {/* FR-032: otomatik para ekleme planı (gerçek) */}
          {!isReal && (
            <Pressable style={[styles.glass, styles.rowCard]} onPress={otoAc}>
              <View style={styles.iconCircle}>
                <Ionicons name="repeat" size={18} color={colors.accent.default} />
              </View>
              <View style={{ flex: 1 }}>
                {secili.otomatik_para ? (
                  <>
                    <Text style={styles.bodyMedium}>
                      Her ayın {secili.otomatik_para.gun}'inde {formatTL(secili.otomatik_para.tutar)} ekleniyor
                    </Text>
                    <Text style={styles.caption}>Sonraki: {new Date(secili.otomatik_para.sonraki + 'T12:00:00').toLocaleDateString('tr-TR')}</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.bodyMedium}>Otomatik para ekle</Text>
                    <Text style={styles.caption}>Her ay belirlediğin gün sanal bakiyene para eklensin</Text>
                  </>
                )}
              </View>
              <Text style={styles.link}>{secili.otomatik_para ? 'Düzenle' : 'Kur'}</Text>
            </Pressable>
          )}

          {/* FR-038: gerçek varlıklar, kâr/zarar */}
          {isReal && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Gerçek varlıkların</Text>
              <Text style={styles.caption}>Güncel fiyatla değeri ve aldığın fiyata göre kâr/zararın.</Text>
              {mockRealHoldings.map((h) => {
                const now = h.qty * h.price;
                const pl = (h.price - h.buyPrice) * h.qty;
                const plPct = ((h.price - h.buyPrice) / h.buyPrice) * 100;
                const up = pl >= 0;
                return (
                  <View key={h.asset} style={styles.holding}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bodyMedium}>{h.asset}</Text>
                      <Text style={styles.caption}>
                        {h.qty.toLocaleString('tr-TR')} {h.unit} · alış {formatTL(h.buyPrice)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.bodyMedium}>{formatTL(now)}</Text>
                      <Text style={[styles.caption, { color: up ? colors.positive.text : colors.negative.text, fontWeight: '700' }]}>
                        {up ? '+' : '−'}
                        {formatTL(Math.abs(pl))} ({formatPct(Math.abs(Number(plPct.toFixed(1))))})
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* ── 3) PERFORMANS GRAFİĞİ (FR-040, FR-042) ── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Nasıl gidiyor?</Text>
            </View>
            <View style={styles.segment}>
              {PERIODS.map((x) => (
                <Pressable
                  key={x.key}
                  style={[styles.segmentItem, period === x.key && styles.segmentActive]}
                  onPress={() => setPeriod(x.key)}
                >
                  <Text style={[styles.segmentText, period === x.key && styles.segmentTextActive]}>{x.label}</Text>
                </Pressable>
              ))}
            </View>
            {perf === null ? (
              <ActivityIndicator color={colors.accent.default} />
            ) : perf.gun_sayisi < 2 ? (
              <Text style={styles.caption}>Grafik için en az 2 işlem günü gerekir. Portföyün her işlem günü kapanışında bir değer kazanır.</Text>
            ) : (
              <>
                <LineChart
                  series={[
                    { name: 'Portföyün', values: perf.portfoy, color: colors.chart[0] },
                    { name: 'BIST 100', values: doldur(perf.xu100), color: colors.chart[1] },
                    ...(perf.enflasyon.some((x) => x !== null)
                      ? [{ name: 'Enflasyon', values: doldur(perf.enflasyon), color: colors.text.secondary, dashed: true }]
                      : []),
                  ]}
                />
                <Text style={styles.caption}>
                  Bu dönem: portföyün {formatPct(Number(((perf.getiri ?? 0) * 100).toFixed(2)))}
                  {perf.xu100_getiri !== null ? ` · BIST 100 ${formatPct(Number((perf.xu100_getiri * 100).toFixed(2)))}` : ''}
                  {perf.enflasyon_getiri !== null ? ` · enflasyon ${formatPct(Number((perf.enflasyon_getiri * 100).toFixed(2)))}` : ''}
                  {perf.reel_getiri !== null ? ` · reel (enflasyondan arındırılmış) ${perf.reel_getiri < 0 ? '−' : ''}${formatPct(Math.abs(Number((perf.reel_getiri * 100).toFixed(2))))}` : ''}.
                  Eklediğin para getiri sayılmaz. TÜFE aylık açıklandığı için enflasyon çizgisi basamaklıdır.
                </Text>
              </>
            )}
          </View>

          {/* ── 4) PARAN NEREDE? ──────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Paran nerede?</Text>
            <Donut
              data={dagilim.map((x) => ({ label: x.label, pct: x.pct, color: ASSET_CLASS_COLORS[x.label] ?? colors.text.secondary }))}
              selected={selectedType}
              onSelect={setSelectedType}
            />
            {selectedType ? (
              <View style={styles.inner}>
                <View style={styles.rowBetween}>
                  <Text style={styles.bodyMedium}>{selectedType}</Text>
                  <Text style={styles.bodyMedium}>{formatTL(secilenDilim?.deger ?? 0)}</Text>
                </View>
                {typeHoldings.map((h) => (
                  <View key={h.asset} style={styles.rowBetween}>
                    <Text style={styles.body}>{h.asset}</Text>
                    <Text style={styles.body}>
                      %{h.pct} · {formatTL(h.deger)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.caption}>Ayrıntı için bir dilime ya da satıra dokun.</Text>
            )}
          </View>

          {/* ── 5) RİSK (FR-043, FR-044, FR-045) ───────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Riskin</Text>
            {/* FR-045 yoğunlaşma */}
            <View style={[styles.statusPill, { backgroundColor: concentrated ? colors.warning.background : colors.positive.background }]}>
              <Ionicons
                name={concentrated ? 'warning-outline' : 'checkmark-circle-outline'}
                size={16}
                color={concentrated ? colors.warning.text : colors.positive.text}
              />
              <Text style={[styles.statusText, { color: concentrated ? colors.warning.text : colors.positive.text }]}>
                {!yg?.en_buyuk_varlik
                  ? 'Henüz varlık yok · tümü nakit'
                  : concentrated
                    ? yg.en_buyuk_pay > MAX_WEIGHT / 100
                      ? `${yg.en_buyuk_varlik} %${enBuyukPay} ile çok ağır (sınır %${MAX_WEIGHT})`
                      : `${yg.en_buyuk_sektor} sektörü %${Number((yg.sektor_payi * 100).toFixed(1))} (sınır %50)`
                    : `Yoğunlaşma yok · en büyük pay %${enBuyukPay} (sınır %${MAX_WEIGHT})`}
              </Text>
            </View>

            {perf && RISK_ROWS(perf).map((m) => (
              <View key={m.key} style={styles.metric}>
                <View style={styles.rowBetween}>
                  <Pressable style={styles.row} onPress={() => setOpenInfo(openInfo === m.key ? null : m.key)} hitSlop={6}>
                    <Text style={styles.body}>{m.label}</Text>
                    <Ionicons name="information-circle-outline" size={16} color={colors.text.secondary} />
                  </Pressable>
                  <Text style={styles.metricValue}>{m.value}</Text>
                </View>
                {openInfo === m.key && <Text style={styles.info}>{m.info}</Text>}
              </View>
            ))}
          </View>

          {/* ── FR-047: MODELİ DİNLESEYDİN? ─────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Modeli dinleseydin?</Text>
            <Text style={styles.body}>
              Son bir yılda AI portföyü senden{' '}
              <Text style={{ fontWeight: '700', color: youVsAi >= 0 ? colors.positive.text : colors.text.primary }}>
                {formatPct(Math.abs(Number(youVsAi.toFixed(1))))} {youVsAi >= 0 ? 'daha fazla' : 'daha az'}
              </Text>{' '}
              kazandırdı.
            </Text>
            <View style={styles.tableRow}>
              <Text style={[styles.th, { flex: 1 }]} />
              <Text style={styles.th}>Getiri</Text>
              <Text style={styles.th}>En büyük düşüş</Text>
              <Text style={styles.th}>Sharpe</Text>
            </View>
            {mockComparison.map((c, i) => (
              <View key={c.name} style={[styles.tableRow, i === 0 && styles.tableRowYou]}>
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.td}>{formatPct(c.ret)}</Text>
                <Text style={styles.td}>−{formatPct(Math.abs(c.mdd))}</Text>
                <Text style={styles.td}>{c.sharpe.toLocaleString('tr-TR')}</Text>
              </View>
            ))}
            <Text style={styles.caption}>Geçmiş sonuçlar geleceği garanti etmez.</Text>
          </View>

          {/* ── FR-049: İKİ YATIRIMI KARŞILAŞTIR ──────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>{compareA} mı, {compareB} mı?</Text>
            <Text style={styles.caption}>İki yatırım seç; ikisi de 100'den başlar ({PERIODS.find((x) => x.key === period)!.label}).</Text>
            {[
              { value: compareA, set: setCompareA, other: compareB, color: colors.chart[0] },
              { value: compareB, set: setCompareB, other: compareA, color: colors.chart[1] },
            ].map((row, ri) => (
              <ScrollView key={ri} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {COMPARE_ASSETS.filter((a) => a !== row.other).map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => row.set(a)}
                    style={[styles.chip, row.value === a && { backgroundColor: row.color, borderColor: row.color }]}
                  >
                    <Text style={[styles.chipText, row.value === a && { color: colors.text.inverse }]}>{a}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ))}
            <LineChart
              height={140}
              series={[
                { name: compareA, values: mockAssetSeries(compareA, days), color: colors.chart[0] },
                { name: compareB, values: mockAssetSeries(compareB, days), color: colors.chart[1] },
              ]}
            />
          </View>

          <Pressable style={styles.ghostPill} onPress={() => router.navigate('/icgoruler')}>
            <Ionicons name="bulb-outline" size={18} color={colors.text.primary} />
            <Text style={styles.ghostPillText}>İÇGÖRÜLERİ GÖR</Text>
          </Pressable>

          {/* ── 7) ALT BİLGİ: FR-091, FR-094 ─────────── */}
          <Text style={styles.footer}>
            Gün sonu fiyatlarıdır, anlık değildir.{'\n'}
            Son güncelleme: {mockDataStatus.updatedAt} · Kaynak: {mockDataStatus.source}
          </Text>
        </ScrollView>
      </SafeAreaView>

      {/* Alt sayfa: portföy seçici (FR-030) ya da rapor (FR-051, FR-052) */}
      <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.overlay} onPress={() => setSheet(null)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          {sheet === 'portfolio' ? (
            <>
              <Text style={styles.cardHeading}>Portföylerin</Text>
              {liste.map((x) => (
                <Pressable
                  key={x.id}
                  style={styles.sheetRow}
                  onPress={() => {
                    sec(x.id);
                    setSheet(null);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{x.ad}</Text>
                    <Text style={styles.caption}>
                      {x.tur === 'gerçek' ? 'Gerçek' : 'Sanal'} · {formatTL(x.nakit)}
                    </Text>
                  </View>
                  {x.id === secili.id && <Ionicons name="checkmark-circle" size={22} color={colors.accent.default} />}
                  <Pressable
                    hitSlop={10}
                    accessibilityLabel={`${x.ad} ayarları`}
                    onPress={() => {
                      sec(x.id);
                      setYeniAd(x.ad);
                      setSheet('yonet');
                    }}
                  >
                    <Ionicons name="ellipsis-horizontal" size={20} color={colors.text.secondary} />
                  </Pressable>
                </Pressable>
              ))}
              <Pressable
                style={styles.sheetRow}
                onPress={() => {
                  setSheet(null);
                  router.push('/portfoy-yeni');
                }}
              >
                <Ionicons name="add-circle-outline" size={22} color={colors.accent.default} />
                <Text style={[styles.bodyMedium, { color: colors.accent.default }]}>Yeni portföy oluştur</Text>
              </Pressable>
            </>
          ) : sheet === 'oto' ? (
            <>
              <Text style={styles.cardHeading}>Otomatik para ekleme</Text>
              <Text style={styles.caption}>Her ay seçtiğin günde bu tutar sanal bakiyene eklenir (gerçek para değildir). İlk ekleme, bugünden sonraki ilk o gündür.</Text>
              <Text style={styles.bodyMedium}>Tutar (₺)</Text>
              <TextInput style={styles.adInput} value={otoTutar} onChangeText={(t) => setOtoTutar(t.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" placeholder="2000" placeholderTextColor={colors.text.secondary} />
              <Text style={styles.bodyMedium}>Ayın kaçında? (1–28)</Text>
              <TextInput style={styles.adInput} value={otoGun} onChangeText={(t) => setOtoGun(t.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="1" placeholderTextColor={colors.text.secondary} />
              <Pressable style={styles.bosBtn} onPress={otoKaydet}>
                <Text style={styles.bosBtnText}>{secili?.otomatik_para ? 'Planı güncelle' : 'Planı kur'}</Text>
              </Pressable>
              {secili?.otomatik_para && (
                <Pressable style={styles.sheetRow} onPress={otoDurdur}>
                  <Ionicons name="stop-circle-outline" size={20} color={colors.negative.text} />
                  <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>Otomatik eklemeyi durdur</Text>
                </Pressable>
              )}
            </>
          ) : sheet === 'yonet' ? (
            <>
              <Text style={styles.cardHeading}>Portföyü düzenle</Text>
              <TextInput style={styles.adInput} value={yeniAd} onChangeText={setYeniAd} maxLength={40} placeholder="Portföy adı" placeholderTextColor={colors.text.secondary} />
              <Pressable style={styles.bosBtn} onPress={adlandir}>
                <Text style={styles.bosBtnText}>Adı kaydet</Text>
              </Pressable>
              <Pressable style={styles.sheetRow} onPress={sil}>
                <Ionicons name="trash-outline" size={20} color={colors.negative.text} />
                <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>Portföyü sil</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.cardHeading}>Rapor indir</Text>
              {REPORTS.map((r) => (
                <Pressable key={r.key} style={styles.sheetRow} onPress={() => setSheet(null)}>
                  <View style={styles.iconCircle}>
                    <Ionicons name={r.icon} size={18} color={colors.accent.default} />
                  </View>
                  <Text style={[styles.bodyMedium, { flex: 1 }]}>{r.label}</Text>
                  <Ionicons name="download-outline" size={18} color={colors.text.secondary} />
                </Pressable>
              ))}
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  bos: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  bosBtn: { backgroundColor: colors.text.primary, borderRadius: radius.full, paddingHorizontal: spacing.lg, paddingVertical: 12, alignItems: 'center', marginTop: spacing.sm },
  bosBtnText: { color: colors.text.inverse, fontWeight: '700' },
  ornek: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  adInput: { backgroundColor: '#FFFFFF', borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text.primary },
  pfPill: { backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.sm + 4, paddingVertical: 4 },
  pfPillText: { ...typography.caption, fontWeight: '700', color: colors.text.primary },
  typeTag: { ...typography.caption, fontWeight: '700' },

  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },
  outlinePill: {
    borderWidth: 1,
    borderColor: colors.text.secondary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  outlinePillText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  inner: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.h2, color: colors.text.primary },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.08)', borderRadius: radius.full, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.full },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segmentTextActive: { color: colors.text.primary },

  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
  },
  statusText: { ...typography.caption, fontWeight: '600', flexShrink: 1 },
  metric: { paddingVertical: spacing.xs, gap: 4 },
  metricValue: { ...typography.bodyMedium, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  info: { ...typography.caption, color: colors.text.secondary, backgroundColor: colors.background.card, borderRadius: radius.sm, padding: spacing.sm },

  holding: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  dot: { width: 10, height: 10, borderRadius: radius.full },

  ghostPill: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(30,41,59,0.08)',
    borderRadius: radius.full,
    paddingVertical: spacing.md,
  },
  ghostPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },

  gainLine: { ...typography.caption, color: colors.text.secondary },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.accent.light,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },
  alSatBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.text.primary, borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 8 },
  duzenleBtn: { width: 34, height: 34, borderRadius: radius.full, backgroundColor: 'rgba(30,41,59,0.08)', alignItems: 'center', justifyContent: 'center' },
  alSatText: { ...typography.caption, fontWeight: '700', color: colors.text.inverse },

  tableRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 6, paddingHorizontal: spacing.xs },
  tableRowYou: { backgroundColor: colors.accent.light, borderRadius: radius.sm },
  th: { ...typography.caption, fontSize: 11, color: colors.text.secondary, width: 62, textAlign: 'right' },
  td: { ...typography.caption, fontWeight: '600', color: colors.text.primary, width: 62, textAlign: 'right', fontVariant: ['tabular-nums'] },

  chips: { gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
  },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.background.card },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.card,
  },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
