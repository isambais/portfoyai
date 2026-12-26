import { t as tx, YEREL } from '@/i18n';
import { AssetLogo } from '@/components/asset-logo';
import { PerformansGrafik } from '@/components/performans-grafik';
import { KaydirmaKilidiSaglayici } from '@/components/renkli-ekran';
import { CamPanel } from '@/components/cam-panel';
import { Ikon } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari, UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { type Donem, type Emir, emirApi, formatMiktar, type Performans, type Pozisyonlar } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { type Bulgu, type Durum, durumApi } from '@/api/durum';
import { type Gunler, karneApi, type Masraflar, type RiskKatkisi, type Takvim } from '@/api/karne';
import { type Karne, oneriApi } from '@/api/oneri';
import { type Karsilastirma, piyasaApi, type PiyasaOzeti } from '@/api/piyasa';
import { portfoyApi } from '@/api/portfoy';
import { Donut } from '@/components/donut';
import { PERIODS } from '@/data/mock';
import { portfoyGuncelle, portfoyleriYenile, usePortfoyler } from '@/hooks/use-portfoyler';
import { useTabBosluk } from '@/components/tab-bar';
import { useSekmeBasi } from '@/hooks/use-sekme-basi';
import { useDikeyKaydirma } from '@/hooks/use-swipe-lock';
import { colors, karanlik, radius, spacing, tint, typography } from '@/theme';
import { formatTL, splitMoney } from '@/utils/format';

// Portföy sekmesinin rengi: zümrüt yeşili (siyah zemin, üstten ışık, ince kenarlı koyu kartlar)
const VURGU = karanlik ? '#34D399' : '#059669';
const VURGU_ACIK = karanlik ? '#A7F3D0' : '#047857';
const VURGU_YAZI = karanlik ? '#022C1E' : '#FFFFFF';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(52,211,153,0.12)' : 'transparent';
const ZEMIN = karanlik ? '#000000' : colors.background.screen;
const HAFIF = (o: number) => `rgba(52,211,153,${o})`;
const KARS_B = '#38BDF8'; // karşılaştırmada ikinci yatırımın rengi

// Renk YATIRIM TÜRÜNE bağlı, sıraya değil
const ASSET_CLASS_COLORS: Record<string, string> = {
  'Hisse (BIST)': colors.chart[0],
  [tx('Nakit')]: colors.chart[1],
  [tx('Altın')]: colors.chart[2],
  [tx('Döviz')]: colors.chart[3],
  [tx('Gümüş')]: '#94A3B8',
  [tx('Emtia')]: '#A16207',
  [tx('Kripto')]: '#DB2777',
  [tx('Yurt dışı endeks')]: '#0891B2',
};
const TUR_ETIKET: Record<string, string> = {
  stock: 'Hisse (BIST)', gold: tx('Altın'), silver: tx('Gümüş'), fx: tx('Döviz'), commodity: tx('Emtia'), crypto: tx('Kripto'), index: tx('Yurt dışı endeks'),
};


// FR-049: karşılaştırılabilecek yatırımlar
const COMPARE_ASSETS = [
  { kod: 'XAU_G', ad: tx('Gram altın') },
  { kod: 'USDTRY', ad: tx('Dolar') },
  { kod: 'EURTRY', ad: tx('Euro') },
  { kod: 'XU100', ad: 'BIST 100' },
  { kod: 'THYAO', ad: 'THYAO' },
  { kod: 'GARAN', ad: 'GARAN' },
  { kod: 'ASELS', ad: 'ASELS' },
  { kod: 'BIMAS', ad: 'BIMAS' },
];
const yuzde = (x: number | null | undefined) =>
  x == null ? '—' : `${x < 0 ? '−' : '+'}%${Math.abs(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;

// Üstten yeşil ışık (ölçülen genişlik > 0 olmadan çizilmez)
function Isik({ en }: { en: number }) {
  if (!(en > 0)) return null;
  return (
    <Svg width={en} height={460} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="pfIsik" cx="70%" cy="6%" rx="85%" ry="85%">
          <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.32 : 0.14} />
          <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.07 : 0.03} />
          <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={en} height={460} fill="url(#pfIsik)" />
    </Svg>
  );
}

// FR-043 + FR-044: risk ölçüleri ve sade açıklamaları (backend: GET /portfoyler/{id}/performans)
const oran = (x: number) => `%${Math.abs(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;
const VERI_AZ = (m: Performans) => tx('{a} gün veri gerekir', { a: m.en_az_gun });
// Risk kutuları — her biri backend'deki gerçek performans verisinden; seviye: 0 iyi · 1 orta · 2 dikkat · null veri yok
const SEVIYE = [
  { ad: tx('Düşük'), renk: '#34D399' },
  { ad: tx('Orta'), renk: '#FBBF24' },
  { ad: tx('Yüksek'), renk: '#F87171' },
] as const;
const RISK_KUTULARI = (m: Performans, toplam: number) => {
  const varOran = m.riskteki_deger_95 !== null && toplam > 0 ? Math.abs(m.riskteki_deger_95) / toplam : null;
  return [
    {
      key: 'vol',
      label: tx('Dalgalanma'),
      value: m.oynaklik !== null ? oran(m.oynaklik) : '—',
      alt: m.oynaklik === null ? VERI_AZ(m) : tx('yıllık'),
      seviye: m.oynaklik === null ? null : m.oynaklik < 0.15 ? 0 : m.oynaklik < 0.3 ? 1 : 2,
      info: tx('Paran bir yılda ne kadar inip çıkıyor. Yüksekse daha dalgalı.'),
    },
    {
      key: 'mdd',
      label: tx('En büyük düşüş'),
      value: m.en_buyuk_dusus !== null ? '−' + oran(m.en_buyuk_dusus) : '—',
      alt: m.en_buyuk_dusus === null ? VERI_AZ(m) : 'zirveden',
      seviye: m.en_buyuk_dusus === null ? null : m.en_buyuk_dusus < 0.1 ? 0 : m.en_buyuk_dusus < 0.25 ? 1 : 2,
      info: tx('Bu dönemde en yüksek noktadan en fazla ne kadar düştün.'),
    },
    {
      key: 'var',
      label: tx('Kötü bir günde'),
      value: m.riskteki_deger_95 !== null ? '−' + formatTL(Math.abs(m.riskteki_deger_95)) : '—',
      alt: m.riskteki_deger_95 === null ? VERI_AZ(m) : tx('olası kayıp'),
      seviye: varOran === null ? null : varOran < 0.01 ? 0 : varOran < 0.025 ? 1 : 2,
      info: tx('100 günün 95\'inde bir günlük kaybın bu tutarı geçmez.'),
    },
    {
      key: 'sharpe',
      label: tx('Riske değdi mi?'),
      value: m.sharpe !== null ? m.sharpe.toLocaleString(YEREL, { maximumFractionDigits: 2 }) : '—',
      alt: m.sharpe === null ? VERI_AZ(m) : m.sharpe >= 1 ? tx('Değdi') : m.sharpe >= 0 ? tx('Az değdi') : tx('Değmedi'),
      seviye: m.sharpe === null ? null : m.sharpe >= 1 ? 0 : m.sharpe >= 0 ? 1 : 2,
      ters: true, // burada seviye 'iyi/orta/zayıf' anlamında
      info: tx('Aldığın riske karşılık faizden fazla kazandın mı? 1\'in üstü iyi.'),
    },
  ];
};

// Durum bulgularının görünümü
const BULGU_GORUNUM: Record<Bulgu['tur'], { ikon: 'warning' | 'checkmark-circle' | 'information-circle'; renk: string }> = {
  uyari: { ikon: 'warning', renk: colors.warning.text },
  bilgi: { ikon: 'information-circle', renk: '#93C5FD' },
  iyi: { ikon: 'checkmark-circle', renk: '#34D399' },
};

// Boş günleri bir önceki değerle doldur (çizgi kopmasın); başta değer yoksa 100
const doldur = (a: (number | null)[]) => a.map((v, i) => v ?? a.slice(0, i).reverse().find((x) => x !== null) ?? 100);
const DONEM: Record<(typeof PERIODS)[number]['key'], Donem> = { '1H': '1H', '1A': '1A', '3A': '3A', '1Y': '1Y', ALL: 'tumu' };

export default function PortfoyScreen() {
  const altBosluk = useTabBosluk(); // alt sekme çubuğunun altında içerik kalmasın
  const dikey = useDikeyKaydirma(); // dikey kaydırırken yana sekme geçişi kilitli
  const [kaydir, setKaydir] = useState(true); // grafikte gezinirken sayfa kaymasın
  const sekmeBasi = useSekmeBasi(); // alttaki çubuktan basınca sayfa en baştan açılır
  const [en, setEn] = useState(0);

  // FR-028–031: portföy listesi, seçili portföy ve nakit backend'den (hooks/use-portfoyler.ts)
  const { liste, secili, sec, yuklendi, yukleniyor, hata } = usePortfoyler();
  const [sheet, setSheet] = useState<null | 'portfolio' | 'yonet' | 'takvim' | 'masraf' | 'gunler' | 'risk'>(null); // hangi alt sayfa açık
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
  const [compareA, setCompareA] = useState('XAU_G'); // FR-049
  const [compareB, setCompareB] = useState('USDTRY');

  // FR-129: pozisyonlar ve bekleyen emirler backend'den; ekrana her dönüşte (ör. al/sat sonrası) yenilenir
  const [poz, setPoz] = useState<Pozisyonlar | null>(null);
  const [bekleyen, setBekleyen] = useState<Emir[]>([]);
  const [evrenSayisi, setEvrenSayisi] = useState<number | null>(null); // Yapay zeka varlıkları sayısı (Varlıkları düzenle)
  const pozYenile = useCallback(() => {
    if (!secili || secili.tur !== 'sanal') return;
    emirApi.pozisyonlar(secili.id).then(setPoz, () => setPoz(null));
    portfoyApi.detay(secili.id).then((d) => setEvrenSayisi(d.varliklar.length), () => setEvrenSayisi(null));
    emirApi.listele(secili.id, 'bekliyor').then(setBekleyen, () => setBekleyen([]));
  }, [secili?.id, secili?.nakit]);
  useFocusEffect(pozYenile);

  function emirIptal(e: Emir) {
    if (!secili) return;
    Uyari.alert('Emir iptal edilsin mi?', tx('{a} {b} emri', { a: e.varlik, b: e.yon === 'al' ? tx('alış') : tx('satış') }), [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('İptal et'),
        style: 'destructive',
        onPress: async () => {
          try {
            await emirApi.iptal(secili.id, e.id);
            pozYenile();
            durumYenile(); // "emrin bekliyor" hemen kalksın
          } catch (err) {
            Uyari.alert(tx('İptal edilemedi'), hataMetni(err));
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

  async function adlandir() {
    if (!secili || !yeniAd.trim()) return;
    try {
      portfoyGuncelle(await portfoyApi.adlandir(secili.id, yeniAd.trim()));
      setSheet(null);
    } catch (e) {
      Uyari.alert(tx('Adlandırılamadı'), hataMetni(e));
    }
  }

  function sil() {
    if (!secili) return;
    Uyari.alert(tx('"{a}" silinsin mi?', { a: secili.ad }), tx('Portföy listeden kalkar. Geçmiş öneriler ve işlemler saklanır.'), [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('Sil'),
        style: 'destructive',
        onPress: async () => {
          try {
            await portfoyApi.sil(secili.id);
            setSheet(null);
            await portfoyleriYenile();
          } catch (e) {
            Uyari.alert(tx('Silinemedi'), hataMetni(e));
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

  // FR-047: "Modeli dinleseydin?" — bu ayki kararların gerçek sonucu (karar karnesi)
  const [karne, setKarne] = useState<Karne | null | 'yok'>(null);
  useFocusEffect(
    useCallback(() => {
      if (!secili) return;
      oneriApi.karne(secili.id).then(setKarne, () => setKarne('yok'));
    }, [secili?.id]),
  );

  // UC-18: portföyünün durumu (backend bulguları)
  const [durum, setDurum] = useState<Durum | null | 'yok'>(null);
  // Durum her açılışta (ve emir iptal edince) yeniden hesaplanır: son yaptıkların hemen yansır
  const durumYenile = useCallback(() => {
    if (!secili) return;
    durumApi.getir(secili.id).then(setDurum, () => setDurum('yok'));
  }, [secili?.id, secili?.nakit]);
  useFocusEffect(durumYenile);
  // Durumun: her bulgu kendi işini yapan sayfayı açar
  function eylemAc(b: Bulgu) {
    switch (b.eylem) {
      case 'al':
        return router.push({ pathname: '/al-sat', params: { yon: 'al' } });
      case 'sat':
        return router.push({ pathname: '/al-sat', params: { yon: 'sat', ...(b.varlik ? { varlik: b.varlik } : {}) } });
      case 'varlik':
        return b.varlik && router.push({ pathname: '/varlik/[name]', params: { name: b.varlik } });
      case 'oneri':
        return secili && router.push({ pathname: '/oneri/[id]', params: { id: secili.id } });
      case 'risk':
        return router.push('/risk');
      case 'risk_katki':
        return setSheet('risk');
      case 'nerede':
        return router.push('/arac/nerede');
      case 'para':
        return router.push('/cuzdan');
      case 'islemler':
        return router.push('/islemler');
    }
  }

  // Portföy karnesi: alt sayfa açılınca backend'den yüklenir
  const [takvim, setTakvim] = useState<Takvim | null>(null);
  const [masraf, setMasraf] = useState<Masraflar | null>(null);
  const [gunler, setGunler] = useState<Gunler | null>(null);
  const [riskV, setRiskV] = useState<RiskKatkisi | null>(null);
  const [karneHata, setKarneHata] = useState<string | null>(null);
  useEffect(() => {
    if (!secili || !sheet || !['takvim', 'masraf', 'gunler', 'risk'].includes(sheet)) return;
    setKarneHata(null);
    const h = (e: unknown) => setKarneHata(hataMetni(e));
    if (sheet === 'takvim') karneApi.takvim(secili.id).then(setTakvim, h);
    if (sheet === 'masraf') karneApi.masraflar(secili.id).then(setMasraf, h);
    if (sheet === 'gunler') karneApi.gunler(secili.id).then(setGunler, h);
    if (sheet === 'risk') karneApi.riskKatki(secili.id).then(setRiskV, h);
  }, [sheet, secili?.id, secili?.nakit]);
  const ayAdi = (a: string, uzun = false) =>
    new Date(a + '-15T12:00:00').toLocaleDateString(YEREL, uzun ? { month: 'long', year: 'numeric' } : { month: 'short' });
  const gunAdi = (g: string) => new Date(g + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });

  // FR-049: iki yatırımın gerçek fiyatları
  const [kars, setKars] = useState<Karsilastirma | null>(null);
  const [karsHata, setKarsHata] = useState<string | null>(null);
  useEffect(() => {
    setKars(null);
    setKarsHata(null);
    piyasaApi.karsilastir(compareA, compareB, days).then(setKars, (e) => setKarsHata(hataMetni(e)));
  }, [compareA, compareB, days]);
  const karsListe = [
    ...COMPARE_ASSETS,
    ...(poz?.pozisyonlar ?? []).filter((x) => !COMPARE_ASSETS.some((c) => c.kod === x.varlik)).map((x) => ({ kod: x.varlik, ad: x.varlik })),
  ];
  const karsAd = (k: string) => karsListe.find((x) => x.kod === k)?.ad ?? k;

  // FR-091, FR-094: veri güncelliği
  const [ozet, setOzet] = useState<PiyasaOzeti | null>(null);
  useEffect(() => {
    piyasaApi.ozet().then(setOzet, () => setOzet(null));
  }, []);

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

  if (!secili) {
    return (
      <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
        <Isik en={en} />
        <SafeAreaView style={[{ flex: 1 }, styles.bos]} edges={['top']}>
          {yukleniyor || (!yuklendi && !hata) ? (
            <ActivityIndicator color={VURGU} />
          ) : hata ? (
            <>
              <Text style={styles.bodyMedium}>{hata}</Text>
              <Pressable style={styles.bosBtn} onPress={portfoyleriYenile}>
                <Text style={styles.bosBtnText}>{tx('Tekrar dene')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Ikon name="albums-outline" size={40} color={VURGU} />
              <Text style={styles.cardHeading}>{tx('Henüz portföyün yok')}</Text>
              <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('Bir sanal portföy oluştur: sermayeni ve AI\'ın seçeceği varlıkları belirle. Gerçek para kullanılmaz.')}</Text>
              <Pressable style={styles.bosBtn} onPress={() => router.push('/portfoy-yeni')}>
                <Text style={styles.bosBtnText}>{tx('Portföy oluştur')}</Text>
              </Pressable>
            </>
          )}
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      <Isik en={en} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <KaydirmaKilidiSaglayici value={(k) => setKaydir(!k)}>
        <ScrollView ref={sekmeBasi} {...dikey} scrollEnabled={kaydir} contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]}>
          {/* ── 1) ÜST SATIR: başlık + portföy seçici ── */}
          <View style={styles.topBar}>
            <Text style={styles.title}>{tx('Portföy')}</Text>
            <Pressable style={styles.pfPill} onPress={() => setSheet('portfolio')} accessibilityLabel={tx('Portföy seç')}>
              <Text style={styles.pfPillText} numberOfLines={1}>{secili.ad}</Text>
              <Ikon name="chevron-down" size={14} color={VURGU_ACIK} />
            </Pressable>
          </View>

          {/* ── 2) DEĞER ── */}
          <View style={[styles.glass, { alignItems: 'center', paddingVertical: spacing.lg, gap: 8 }]}>
            <View style={styles.hap}>
              <View style={[styles.typeDot, { backgroundColor: isReal ? colors.warning.text : VURGU }]} />
              <Text style={styles.hapText}>TOPLAM DEĞER · {isReal ? tx('GERÇEK') : tx('SANAL PARA')}</Text>
            </View>
            <View style={styles.valueRow}>
              <Text style={styles.bigNumber}>{total.main}</Text>
              <Text style={styles.cents}>{total.cents}</Text>
            </View>
            {!isReal && yatirilan !== null && (
              <View style={[styles.row, { justifyContent: 'center' }]}>
                <View style={[styles.kazancPill, { backgroundColor: gain >= 0 ? 'rgba(52,211,153,0.14)' : 'rgba(248,113,113,0.14)' }]}>
                  <Ikon name={gain >= 0 ? 'trending-up' : 'trending-down'} size={14} color={gain >= 0 ? colors.positive.text : colors.negative.text} />
                  <Text style={[styles.kazancText, { color: gain >= 0 ? colors.positive.text : colors.negative.text }]}>
                    {gain >= 0 ? '+' : '−'}
                    {formatTL(Math.abs(gain))} ({oran(gainPct / 100)})
                  </Text>
                </View>
                <Text style={styles.caption}>{tx('yatırdığın {a} üstüne', { a: formatTL(yatirilan) })}</Text>
              </View>
            )}
          </View>

          {/* ── HIZLI İŞLEMLER ── */}
          <View style={[styles.glass, styles.eylemSatir]}>
            {[
              { ad: tx('Aylık getiri'), ikon: 'calendar-outline' as const, git: () => setSheet('takvim'), ana: false, nokta: false },
              { ad: tx('Masraflarım'), ikon: 'receipt-outline' as const, git: () => setSheet('masraf'), ana: false, nokta: false },
              { ad: tx('İyi / kötü günler'), ikon: 'pulse-outline' as const, git: () => setSheet('gunler'), ana: false, nokta: false },
              { ad: tx('Riskini ne artırıyor?'), ikon: 'shield-half-outline' as const, git: () => setSheet('risk'), ana: false, nokta: false },
            ].map((x) => (
              <Pressable key={x.ad} style={styles.eylem} onPress={x.git} accessibilityLabel={x.ad}>
                <View style={[styles.eylemDaire, x.ana && styles.eylemAna]}>
                  <Ikon name={x.ikon} size={22} color={x.ana ? VURGU_YAZI : VURGU} />
                  {x.nokta && <View style={styles.eylemNokta} />}
                </View>
                <Text style={styles.eylemYazi} numberOfLines={2}>{x.ad}</Text>
              </Pressable>
            ))}
          </View>

          {/* ── VARLIKLARIN VE EMİRLERİN (FR-129) ── */}
          {!isReal && (
            <View style={styles.bolumSatir}>
              <Text style={styles.bolum}>{tx('Elindeki varlıklar')}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
                <Pressable
                  style={styles.duzenleBtn}
                  onPress={() => router.push({ pathname: '/portfoy-varliklar', params: { id: secili.id } })}
                  accessibilityLabel={tx('Yapay zeka varlıklarını düzenle')}
                  hitSlop={6}
                >
                  <Ikon name="options-outline" size={16} color={VURGU_ACIK} />
                </Pressable>
                <Pressable style={styles.alSatBtn} onPress={() => router.push('/al-sat')} accessibilityLabel={tx('Al / Sat')}>
                  <Ikon name="swap-horizontal" size={15} color={VURGU_YAZI} />
                  <Text style={styles.alSatText}>{tx('Al / Sat')}</Text>
                </Pressable>
              </View>
            </View>
          )}
          {!isReal && (
            <View style={[styles.glass, { paddingVertical: spacing.sm }]}>
              {/* Özet: kaç varlık, ne kadar nakit */}
              <View style={styles.vOzet}>
                <View style={styles.vOzetKutu}>
                  <Text style={styles.vOzetEtiket}>{tx('Elinde')}</Text>
                  <Text style={styles.vOzetDeger}>{poz ? tx('{a} varlık', { a: poz.pozisyonlar.length }) : '—'}</Text>
                </View>
                <View style={styles.vOzetAyrac} />
                <Pressable style={styles.vOzetKutu} onPress={() => router.push({ pathname: '/portfoy-varliklar', params: { id: secili.id } })}>
                  <Text style={styles.vOzetEtiket}>{tx('Yapay zeka varlıkları')}</Text>
                  <Text style={styles.vOzetDeger}>{evrenSayisi ?? '—'} {tx('varlık')}</Text>
                </Pressable>
                <View style={styles.vOzetAyrac} />
                <View style={styles.vOzetKutu}>
                  <Text style={styles.vOzetEtiket}>{tx('Nakit')}</Text>
                  <Text style={styles.vOzetDeger} numberOfLines={1}>{formatTL(poz?.nakit ?? secili.nakit)}</Text>
                </View>
              </View>
              {poz === null ? (
                <ActivityIndicator />
              ) : poz.pozisyonlar.length === 0 ? (
                <View style={styles.bosKutu}>
                  <Ikon name="albums-outline" size={22} color={VURGU} />
                  <Text style={[styles.caption, { flex: 1 }]}>{tx('Henüz varlığın yok. Al / Sat ile ilk alımını yap.')}</Text>
                </View>
              ) : (
                poz.pozisyonlar.map((x) => {
                  const up = (x.kar_zarar ?? 0) >= 0;
                  return (
                    <Pressable
                      key={x.varlik}
                      style={({ pressed }) => [styles.holding, styles.ayrac, pressed && { opacity: 0.6 }]}
                      onPress={() => router.push({ pathname: '/al-sat', params: { varlik: x.varlik, yon: 'sat' } })}
                      accessibilityLabel={tx('{a}, {b} adet', { a: x.varlik, b: formatMiktar(x.miktar) })}
                    >
                      <View>
                        <AssetLogo name={x.varlik} size={40} />
                        {x.kar_zarar !== null && (
                          <View style={[styles.rozet, { backgroundColor: up ? '#4ADE80' : '#F87171' }]}>
                            <Ikon name={up ? 'trending-up' : 'trending-down'} size={9} color="#000000" />
                          </View>
                        )}
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.bodyMedium} numberOfLines={1}>{x.varlik.replace(/\.IS$/i, '')}</Text>
                        <Text style={styles.caption} numberOfLines={1}>
                          {formatMiktar(x.miktar)} adet{x.agirlik !== null ? ` · %${Math.round(x.agirlik * 100)}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 3 }}>
                        <Text style={[styles.bodyMedium, { fontWeight: '700' }]}>{x.deger !== null ? formatTL(x.deger) : '—'}</Text>
                        {x.kar_zarar !== null && (
                          <View style={[styles.kzHap, { backgroundColor: up ? 'rgba(74,222,128,0.13)' : 'rgba(248,113,113,0.13)' }]}>
                            <Text style={[styles.kzHapText, { color: up ? '#4ADE80' : '#F87171' }]}>
                              {up ? '+' : '−'}
                              {formatTL(Math.abs(x.kar_zarar))} · {oran(Math.abs(x.kar_zarar_yuzde ?? 0) / 100)}
                            </Text>
                          </View>
                        )}
                      </View>
                    </Pressable>
                  );
                })
              )}
              {bekleyen.length > 0 && (
                <View style={[styles.inner, { marginTop: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.row}>
                      <Ikon name="time-outline" size={16} color={VURGU} />
                      <Text style={styles.bodyMedium}>{tx('Bekleyen emirler')}</Text>
                    </View>
                    <Text style={styles.caption}>{tx('Yarın kapanışta')}</Text>
                  </View>
                  {bekleyen.map((e) => {
                    const al = e.yon === 'al';
                    return (
                      <View key={e.id} style={styles.bekleyenSatir}>
                        <View style={[styles.yonHap, { backgroundColor: al ? 'rgba(74,222,128,0.14)' : 'rgba(248,113,113,0.14)' }]}>
                          <Text style={[styles.yonHapText, { color: al ? '#4ADE80' : '#F87171' }]}>{al ? 'Al' : tx('Sat')}</Text>
                        </View>
                        <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>
                          {e.varlik.replace(/\.IS$/i, '')} · {al ? formatTL(e.tutar ?? 0) : tx('{a} adet', { a: formatMiktar(e.miktar ?? 0) })}
                        </Text>
                        <Pressable style={styles.iptalBtn} onPress={() => emirIptal(e)} hitSlop={6}>
                          <Text style={styles.iptalText}>{tx('İptal')}</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* ── UC-18: PORTFÖYÜNÜN DURUMU (backend bulguları) ── */}
          <Text style={styles.bolum}>{tx('Durumun')}</Text>
          <View style={styles.glass}>
            {durum === null ? (
              <ActivityIndicator color={VURGU} />
            ) : durum === 'yok' ? (
              <Text style={styles.caption}>{tx('Şu an yüklenemedi.')}</Text>
            ) : (
              durum.bulgular.map((b, i) => {
                const g = BULGU_GORUNUM[b.tur];
                return (
                  <Pressable
                    key={b.baslik}
                    style={({ pressed }) => [styles.bulgu, i > 0 && styles.ayrac, pressed && b.eylem && { opacity: 0.6 }]}
                    disabled={!b.eylem}
                    onPress={() => eylemAc(b)}
                    accessibilityLabel={b.eylem_ad ? `${b.baslik}. ${b.eylem_ad}` : b.baslik}
                  >
                    <View style={[styles.bulguIkon, { backgroundColor: g.renk + '22' }]}>
                      <Ikon name={g.ikon} size={16} color={g.renk} weight="fill" />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.bodyMedium}>{b.baslik}</Text>
                      <Text style={styles.caption}>{b.metin}</Text>
                      {b.eylem && b.eylem_ad && (
                        <View style={[styles.bulguBtn, { backgroundColor: g.renk + '1F', borderColor: g.renk + '55' }]}>
                          <Text style={[styles.bulguBtnText, { color: g.renk }]}>{b.eylem_ad}</Text>
                          <Ikon name="chevron-forward" size={12} color={g.renk} />
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>

          {/* ── 3) DEĞER GRAFİĞİ (FR-040, FR-042) ── */}
          <Text style={styles.bolum}>{tx('Nasıl gidiyor?')}</Text>
          <View style={styles.glass}>
            <View style={styles.segment}>
              {PERIODS.map((x) => (
                <Pressable key={x.key} style={[styles.segmentItem, period === x.key && styles.segmentActive]} onPress={() => setPeriod(x.key)}>
                  <Text style={[styles.segmentText, period === x.key && styles.segmentTextActive]}>{x.label}</Text>
                </Pressable>
              ))}
            </View>
            {perf === null ? (
              <ActivityIndicator style={{ marginVertical: spacing.lg }} />
            ) : perf.gun_sayisi < 2 ? (
              <View style={styles.bosKutu}>
                <Ikon name="stats-chart" size={20} color={VURGU} />
                <Text style={[styles.caption, { flex: 1 }]}>{tx('Grafik 2 iş günü sonra çıkar.')}</Text>
              </View>
            ) : (
              <>
                <PerformansGrafik
                  gunler={perf.gunler}
                  seriler={[
                    { ad: tx('Sen'), degerler: perf.portfoy, renk: VURGU },
                    { ad: 'BIST 100', degerler: doldur(perf.xu100), renk: colors.chart[1] },
                    ...(perf.enflasyon.some((x) => x !== null) ? [{ ad: tx('Enflasyon'), degerler: doldur(perf.enflasyon), renk: '#A1A1AA', kesikli: true }] : []),
                  ]}
                />
                <View style={styles.kutuSatir}>
                  {[
                    { ad: tx('Sen'), v: perf.getiri, c: VURGU },
                    { ad: 'BIST 100', v: perf.xu100_getiri, c: colors.chart[1] },
                    { ad: tx('Enflasyon'), v: perf.enflasyon_getiri, c: '#A1A1AA' },
                  ].map((x) => (
                    <View key={x.ad} style={[styles.kutu, x.ad === tx('Sen') && { borderColor: HAFIF(0.35), backgroundColor: HAFIF(0.06) }]}>
                      <View style={styles.kutuBaslik}>
                        <View style={[styles.dot, { backgroundColor: x.c }]} />
                        <Text style={styles.kutuEtiket} numberOfLines={1}>{x.ad}</Text>
                      </View>
                      <Text style={[styles.kutuDeger, x.v !== null && { color: x.v >= 0 ? colors.positive.text : colors.negative.text }]}>{yuzde(x.v)}</Text>
                    </View>
                  ))}
                </View>
                {perf.reel_getiri !== null && (
                  <View style={[styles.bosKutu, { backgroundColor: perf.reel_getiri >= 0 ? 'rgba(74,222,128,0.07)' : 'rgba(248,113,113,0.07)' }]}>
                    <Ikon name={perf.reel_getiri >= 0 ? 'trending-up' : 'trending-down'} size={18} color={perf.reel_getiri >= 0 ? colors.positive.text : colors.negative.text} />
                    <Text style={[styles.caption, { flex: 1 }]}>
                      Enflasyon düşülünce{' '}
                      <Text style={{ fontWeight: '800', color: perf.reel_getiri >= 0 ? colors.positive.text : colors.negative.text }}>{yuzde(perf.reel_getiri)}</Text>
                      {perf.reel_getiri >= 0 ? ' kazandın.' : ' kaybettin.'} Eklediğin para sayılmaz.
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>

          {/* ── 4) PARAN NEREDE? ── */}
          <Text style={styles.bolum}>Paran nerede?</Text>
          <View style={styles.glass}>
            {dagilim.length === 0 ? (
              <Text style={styles.caption}>{tx('Henüz dağılım yok.')}</Text>
            ) : (
              <Donut
                data={dagilim.map((x) => ({ label: x.label, pct: x.pct, deger: x.deger, color: ASSET_CLASS_COLORS[x.label] ?? colors.text.secondary }))}
                selected={selectedType}
                onSelect={setSelectedType}
                toplam={toplamDeger}
              />
            )}
            {selectedType ? (
              <View style={[styles.inner, { gap: 0, paddingVertical: spacing.xs }]}>
                {typeHoldings.length === 0 ? (
                  <Text style={[styles.caption, { paddingVertical: spacing.sm }]}>{selectedType === tx('Nakit') ? tx('Yatırılmayı bekleyen paran.') : tx('Bu türde varlık yok.')}</Text>
                ) : (
                  typeHoldings.map((h, i) => (
                    <View key={h.asset} style={[styles.dilimSatir, i > 0 && styles.ayrac]}>
                      <AssetLogo name={h.asset} size={30} />
                      <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>{h.asset.replace(/\.IS$/i, '')}</Text>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.bodyMedium, { fontWeight: '700' }]}>{formatTL(h.deger)}</Text>
                        <Text style={styles.caption}>%{h.pct}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            ) : (
              dagilim.length > 0 && <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('İçini görmek için bir dilime dokun.')}</Text>
            )}
          </View>

          {/* ── 5) RİSK (FR-043, FR-044) — gerçek performans verisi, seçili döneme göre ── */}
          {perf && (
            <View style={styles.bolumSatir}>
              <Text style={styles.bolum}>{tx('Riskin')}</Text>
              <Pressable onPress={() => router.push('/risk')} hitSlop={8}>
                <Text style={[styles.bolum, { opacity: 0.7 }]}>{tx('Risk profilim')}</Text>
              </Pressable>
            </View>
          )}
          {perf && (
            <View style={styles.glass}>
              <View style={styles.izgara}>
                {RISK_KUTULARI(perf, toplamDeger).map((m) => {
                  const sv = m.seviye === null ? null : SEVIYE[m.seviye];
                  const svAd = sv && m.key === 'sharpe' ? ([tx('İyi'), tx('Orta'), tx('Zayıf')] as const)[m.seviye!] : sv?.ad;
                  const acik = openInfo === m.key;
                  return (
                    <Pressable
                      key={m.key}
                      style={[styles.riskKutu, sv && { borderColor: acik ? sv.renk + '88' : sv.renk + '33' }]}
                      onPress={() => setOpenInfo(acik ? null : m.key)}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={styles.kutuEtiket}>{m.label}</Text>
                        {sv ? (
                          <Text style={[styles.riskPillYazi, { color: sv.renk }]}>{svAd}</Text>
                        ) : (
                          <Ikon name="information-circle-outline" size={14} color={colors.text.secondary} />
                        )}
                      </View>
                      <Text style={styles.kutuDeger} numberOfLines={1} adjustsFontSizeToFit>{m.value}</Text>
                      <View style={styles.riskOlcek}>
                        {[0, 1, 2].map((i) => (
                          <View
                            key={i}
                            style={[
                              styles.riskParca,
                              { backgroundColor: sv && m.seviye !== null && i <= m.seviye ? sv.renk : 'rgba(255,255,255,0.08)' },
                            ]}
                          />
                        ))}
                      </View>
                      <Text style={styles.kutuAlt}>{acik ? m.info : m.alt}</Text>
                    </Pressable>
                  );
                })}
                {/* tek ışık (kutuların üstünde, dokunmayı engellemez): 4 kutunun tam ortasında; rengi en yüksek risk seviyesine göre */}
                {(() => {
                  const sv = RISK_KUTULARI(perf, toplamDeger).filter((m) => m.key !== 'sharpe' && m.seviye !== null);
                  if (!sv.length) return null;
                  const renk = SEVIYE[Math.max(...sv.map((m) => m.seviye as number))].renk;
                  return <View style={[styles.riskIsik, { backgroundColor: renk }]} pointerEvents="none" />;
                })()}
              </View>
            </View>
          )}

          {/* ── FR-047: ÖNERİYİ DİNLESEYDİN? — backend /karne: bu ayki kararların öneri gününden bugüne gerçek sonucu ── */}
          <View style={styles.bolumSatir}>
            <Text style={styles.bolum}>{tx('Öneriyi dinleseydin?')}</Text>
            {karne && karne !== 'yok' && (
              <Text style={[styles.bolum, { opacity: 0.7 }]}>
                {new Date(karne.ay + '-01T12:00:00').toLocaleDateString(YEREL, { month: 'long' })}
              </Text>
            )}
          </View>
          <View style={styles.glass}>
            {karne === null ? (
              <ActivityIndicator color={VURGU} />
            ) : karne === 'yok' ? (
              <Text style={styles.caption}>{tx('Şu an yüklenemedi.')}</Text>
            ) : karne.uygulanan.adet + karne.duzenlenen.adet + karne.reddedilen.adet === 0 ? (
              <>
                <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('Bu ay henüz bir öneriye karar vermedin.')}</Text>
                <Pressable style={styles.anaBtn} onPress={() => router.navigate('/ai')}>
                  <Ikon name="sparkles" size={16} color={VURGU_YAZI} />
                  <Text style={styles.anaBtnText}>{tx('Bugünün önerisine bak')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                {(karne.dinleyince_tl !== null || karne.reddedince_tl !== null) && (
                  <View style={styles.karneHero}>
                    {karne.dinleyince_tl !== null && (
                      <View style={styles.karneHeroKol}>
                        <Text style={styles.kutuEtiket}>{tx('Dinleyince')}</Text>
                        <Text style={[styles.karneHeroDeger, { color: karne.dinleyince_tl >= 0 ? '#34D399' : '#F87171' }]} numberOfLines={1} adjustsFontSizeToFit>
                          {karne.dinleyince_tl >= 0 ? '+' : '−'}
                          {formatTL(Math.abs(karne.dinleyince_tl))}
                        </Text>
                        <Text style={styles.kutuAlt}>{karne.dinleyince_tl >= 0 ? tx('kazandın') : 'kaybettin'}</Text>
                      </View>
                    )}
                    {karne.dinleyince_tl !== null && karne.reddedince_tl !== null && <View style={styles.karneAyrac} />}
                    {karne.reddedince_tl !== null && (
                      <View style={styles.karneHeroKol}>
                        <Text style={styles.kutuEtiket}>{tx('Reddedince')}</Text>
                        <Text style={[styles.karneHeroDeger, { color: karne.reddedince_tl > 0 ? '#F87171' : '#34D399' }]} numberOfLines={1} adjustsFontSizeToFit>
                          {formatTL(Math.abs(karne.reddedince_tl))}
                        </Text>
                        <Text style={styles.kutuAlt}>{karne.reddedince_tl > 0 ? tx('kaçırdın') : tx('kurtardın')}</Text>
                      </View>
                    )}
                  </View>
                )}
                <View style={styles.kutuSatir}>
                  {(
                    [
                      { ad: tx('Uyguladın'), r: karne.uygulanan, ikon: 'checkmark-circle', renk: '#34D399' },
                      { ad: tx('Düzenledin'), r: karne.duzenlenen, ikon: 'create', renk: '#38BDF8' },
                      { ad: tx('Reddettin'), r: karne.reddedilen, ikon: 'close-circle', renk: '#F87171' },
                    ] as const
                  ).map((x) => {
                    const g = x.r.ortalama_getiri;
                    return (
                      <View key={x.ad} style={[styles.kutu, { borderColor: x.r.adet ? x.renk + '40' : undefined }]}>
                        <View style={[styles.oneriIkon, { backgroundColor: x.renk + '1F' }]}>
                          <Ikon name={x.ikon} size={15} color={x.renk} />
                        </View>
                        <Text style={styles.kutuEtiket}>{x.ad}</Text>
                        <Text
                          style={[styles.kutuDeger, g !== null && { color: g >= 0 ? '#34D399' : '#F87171' }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                        >
                          {yuzde(g)}
                        </Text>
                        <Text style={styles.kutuAlt}>{tx('{a} öneri', { a: x.r.adet })}</Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={[styles.caption, { textAlign: 'center' }]}>{tx('Öneri gününden bugüne ortalama getiri.')}</Text>
              </>
            )}
          </View>

          {/* ── FR-049: İKİ YATIRIMI KARŞILAŞTIR — backend /piyasa/karsilastir, seçili döneme göre ── */}
          <View style={styles.bolumSatir}>
            <Text style={styles.bolum}>{tx('İki yatırımı karşılaştır')}</Text>
            <Text style={[styles.bolum, { opacity: 0.7 }]}>{PERIODS.find((x) => x.key === period)!.label}</Text>
          </View>
          <View style={styles.glass}>
            {[
              { value: compareA, set: setCompareA, other: compareB, color: VURGU },
              { value: compareB, set: setCompareB, other: compareA, color: KARS_B },
            ].map((row, ri) => (
              <View key={ri} style={styles.karsSecim}>
                <View style={[styles.karsNokta, { backgroundColor: row.color, shadowColor: row.color }]} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ flex: 1 }}>
                  {karsListe.filter((a) => a.kod !== row.other).map((a) => {
                    const on = row.value === a.kod;
                    return (
                      <Pressable
                        key={a.kod}
                        onPress={() => row.set(a.kod)}
                        style={[styles.chip, on && { backgroundColor: row.color + '26', borderColor: row.color }]}
                      >
                        <Text style={[styles.chipText, on && { color: row.color, fontWeight: '700' }]}>{a.ad}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ))}
            {karsHata ? (
              <Text style={styles.caption}>{karsHata}</Text>
            ) : kars === null ? (
              <ActivityIndicator color={VURGU} />
            ) : (
              (() => {
                const aKazandi = kars.a.getiri >= kars.b.getiri;
                const kazanan = aKazandi ? kars.a : kars.b;
                const kaybeden = aKazandi ? kars.b : kars.a;
                const fark = (kazanan.getiri - kaybeden.getiri) * 100;
                return (
                  <>
                    <PerformansGrafik
                      gunler={kars.tarihler}
                      seriler={[
                        { ad: karsAd(compareA), degerler: kars.a.seri, renk: VURGU },
                        { ad: karsAd(compareB), degerler: kars.b.seri, renk: KARS_B },
                      ]}
                    />
                    <View style={styles.kutuSatir}>
                      {[
                        { x: kars.a, c: VURGU },
                        { x: kars.b, c: KARS_B },
                      ].map(({ x, c }) => {
                        const birinci = x.kod === kazanan.kod && fark > 0;
                        return (
                          <View key={x.kod} style={[styles.kutu, { borderColor: birinci ? c + '66' : undefined, backgroundColor: birinci ? c + '12' : undefined }]}>
                            <View style={styles.kutuBaslik}>
                              <View style={[styles.dot, { backgroundColor: c }]} />
                              <Text style={[styles.kutuEtiket, { flex: 1 }]} numberOfLines={1}>{karsAd(x.kod)}</Text>
                              {birinci && <Ikon name="trophy" size={13} color={c} />}
                            </View>
                            <Text style={[styles.kutuDeger, { color: x.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>{yuzde(x.getiri)}</Text>
                            <Text style={styles.kutuAlt}>100 TL → {(100 * (1 + x.getiri)).toLocaleString(YEREL, { maximumFractionDigits: 0 })} TL</Text>
                          </View>
                        );
                      })}
                    </View>
                    <Text style={[styles.caption, { textAlign: 'center' }]}>
                      {fark > 0.05
                        ? tx('{a}, {b} puan daha çok kazandırdı.', { a: karsAd(kazanan.kod), b: fark.toLocaleString(YEREL, { maximumFractionDigits: 1 }) })
                        : tx('İkisi aynı kazandırdı.')}
                    </Text>
                  </>
                );
              })()
            )}
          </View>

          {/* ── 7) ALT BİLGİ: FR-091, FR-094 ── */}
          <View style={styles.altBilgi}>
            <View style={[styles.altNokta, { backgroundColor: ozet?.veri_eski ? colors.warning.text : VURGU }]} />
            <Text style={styles.footer}>
              {ozet?.veri_eski ? tx('Fiyatlar güncel değil') : tx('Gün sonu fiyatları')}
              {ozet?.son_fiyat_gunu ? ` · ${new Date(ozet.son_fiyat_gunu + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'long' })}` : ''}
            </Text>
          </View>
        </ScrollView>
        </KaydirmaKilidiSaglayici>
      </SafeAreaView>

      {/* Alt sayfa: portföy seçici (FR-030) ya da portföyü düzenle */}
      <CamPanel acik={sheet !== null} sabit={sheet === 'takvim' || sheet === 'masraf' || sheet === 'gunler' || sheet === 'risk'} onKapat={() => setSheet(null)}>
          {sheet === 'takvim' ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }} showsVerticalScrollIndicator={false}>
              <Text style={styles.panelBaslik}>{tx('Aylık getiri')}</Text>
              <Text style={styles.caption}>{tx('Her ay ne kazandın, ne kaybettin. Eklediğin para kazanç sayılmaz.')}</Text>
              {karneHata ? (
                <Text style={styles.caption}>{karneHata}</Text>
              ) : takvim === null ? (
                <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.lg }} />
              ) : takvim.aylar.length === 0 ? (
                <Text style={styles.caption}>{tx('Henüz tam bir gün bile geçmedi. Portföyün her iş günü kapanışında yeni bir değer kazanır.')}</Text>
              ) : (
                <>
                  <View style={styles.kutuSatir}>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('En iyi ay')}</Text>
                      <Text style={[styles.kutuDeger, { color: colors.positive.text }]}>{takvim.en_iyi ? yuzde(takvim.en_iyi.getiri) : '—'}</Text>
                      <Text style={styles.kutuAlt}>{takvim.en_iyi ? ayAdi(takvim.en_iyi.ay, true) : ''}</Text>
                    </View>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('En kötü ay')}</Text>
                      <Text style={[styles.kutuDeger, { color: (takvim.en_kotu?.getiri ?? 0) < 0 ? colors.negative.text : colors.text.primary }]}>
                        {takvim.en_kotu ? yuzde(takvim.en_kotu.getiri) : '—'}
                      </Text>
                      <Text style={styles.kutuAlt}>{takvim.en_kotu ? ayAdi(takvim.en_kotu.ay, true) : ''}</Text>
                    </View>
                  </View>
                  <Text style={styles.caption}>{tx('{a} ayın {b} tanesi artıda kapandı.', { a: takvim.aylar.length, b: takvim.artida_ay })}</Text>
                  {takvim.yillar
                    .slice()
                    .reverse()
                    .map((y) => (
                      <View key={y.yil} style={{ gap: 6 }}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.bodyMedium}>{y.yil}</Text>
                          <Text style={[styles.bodyMedium, { color: y.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>{yuzde(y.getiri)}</Text>
                        </View>
                        <View style={styles.takvimIzgara}>
                          {Array.from({ length: 12 }, (_, i) => {
                            const ay = `${y.yil}-${String(i + 1).padStart(2, '0')}`;
                            const a = takvim.aylar.find((x) => x.ay === ay);
                            const g = a?.getiri ?? 0;
                            const yog = a ? Math.min(0.85, 0.18 + Math.abs(g) * 8) : 0;
                            return (
                              <View
                                key={ay}
                                style={[
                                  styles.takvimHucre,
                                  a && { backgroundColor: g >= 0 ? `rgba(52,211,153,${yog})` : `rgba(248,113,113,${yog})`, borderColor: 'transparent' },
                                  a?.eksik && { borderStyle: 'dashed', borderColor: colors.text.secondary },
                                ]}
                              >
                                <Text style={styles.takvimAy}>{ayAdi(ay)}</Text>
                                <Text style={[styles.takvimDeger, !a && { color: colors.text.secondary }]}>{a ? yuzde(g) : '·'}</Text>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    ))}
                  <Text style={styles.caption}>{tx('Kesikli çerçeve: ay tam değil (portföy ay ortasında açıldı ya da ay sürüyor).')}</Text>
                </>
              )}
            </ScrollView>
          ) : sheet === 'masraf' ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }} showsVerticalScrollIndicator={false}>
              <Text style={styles.panelBaslik}>{tx('Masraflarım')}</Text>
              <Text style={styles.caption}>{tx('Al-satlarda şimdiye kadar ödediğin komisyon ve fiyat kayması.')}</Text>
              {karneHata ? (
                <Text style={styles.caption}>{karneHata}</Text>
              ) : masraf === null ? (
                <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.lg }} />
              ) : masraf.islem_sayisi === 0 ? (
                <Text style={styles.caption}>{tx('Henüz al-sat yapmadın, masraf yok.')}</Text>
              ) : (
                <>
                  <View style={styles.satHero}>
                    <Text style={styles.kutuEtiket}>{tx('Toplam ödediğin')}</Text>
                    <Text style={styles.satBuyuk}>{formatTL(masraf.toplam)}</Text>
                    <Text style={styles.caption}>
                      {masraf.islem_sayisi} işlemde · {formatTL(masraf.hacim)} al-sat
                      {masraf.hacim > 0 ? ` (%${((masraf.toplam / masraf.hacim) * 100).toLocaleString(YEREL, { maximumFractionDigits: 2 })})` : ''}
                    </Text>
                  </View>
                  {masraf.kazanc !== null && masraf.kazanc + masraf.toplam > 0 && (
                    <View style={styles.karneOzet}>
                      <Text style={styles.body}>
                        Masraf olmasaydı kazancın{' '}
                        <Text style={{ fontWeight: '800', color: colors.positive.text }}>{formatTL(masraf.kazanc + masraf.toplam)}</Text> olurdu; masraflar bunun{' '}
                        <Text style={{ fontWeight: '800' }}>{oran(masraf.toplam / (masraf.kazanc + masraf.toplam))}</Text>{tx('\'ini yedi.')}
                      </Text>
                    </View>
                  )}
                  <View style={styles.kutuSatir}>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('Komisyon')}</Text>
                      <Text style={[styles.kutuDeger, { fontSize: 15 }]}>{formatTL(masraf.komisyon)}</Text>
                    </View>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('Kayma')}</Text>
                      <Text style={[styles.kutuDeger, { fontSize: 15 }]}>{formatTL(masraf.kayma)}</Text>
                    </View>
                  </View>
                  <View style={styles.kutuSatir}>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('Kendi işlemlerin')}</Text>
                      <Text style={[styles.kutuDeger, { fontSize: 15 }]}>{formatTL(masraf.kendi)}</Text>
                    </View>
                    <View style={styles.kutu}>
                      <Text style={styles.kutuEtiket}>{tx('AI önerileri')}</Text>
                      <Text style={[styles.kutuDeger, { fontSize: 15 }]}>{formatTL(masraf.oneri)}</Text>
                    </View>
                  </View>
                  <Text style={styles.bodyMedium}>{tx('Son işlemler')}</Text>
                  {masraf.son_islemler.map((x, i) => (
                    <View key={i} style={[styles.rowBetween, styles.masrafSatir, i > 0 && styles.ayrac]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.body}>
                          {x.varlik} {x.yon === 'al' ? tx('alış') : tx('satış')} <Text style={styles.caption}>· {x.kaynak === 'kendi' ? tx('kendi işlemin') : tx('AI önerisi')}</Text>
                        </Text>
                        <Text style={styles.caption}>
                          {gunAdi(x.gun)} · {formatTL(x.tutar)}
                        </Text>
                      </View>
                      <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>−{formatTL(x.masraf)}</Text>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          ) : sheet === 'gunler' ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }} showsVerticalScrollIndicator={false}>
              <Text style={styles.cardHeading}>{tx('İyi ve kötü günlerin')}</Text>
              <Text style={styles.caption}>{tx('Portföyünün en çok kazandığı ve kaybettiği günler, ve o gün en çok etkileyen yatırım.')}</Text>
              {karneHata ? (
                <Text style={styles.caption}>{karneHata}</Text>
              ) : gunler === null ? (
                <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.lg }} />
              ) : gunler.en_iyi.length + gunler.en_kotu.length === 0 ? (
                <Text style={styles.caption}>{tx('Henüz değeri değişen bir gün yok. Bir yatırım aldıktan sonra burada görünür.')}</Text>
              ) : (
                [
                  { baslik: tx('En iyi günler'), liste: gunler.en_iyi, renk: colors.positive.text, ikon: 'trending-up' as const },
                  { baslik: tx('En kötü günler'), liste: gunler.en_kotu, renk: colors.negative.text, ikon: 'trending-down' as const },
                ].map((b) =>
                  b.liste.length === 0 ? null : (
                    <View key={b.baslik} style={{ gap: 4 }}>
                      <View style={styles.row}>
                        <Ikon name={b.ikon} size={16} color={b.renk} />
                        <Text style={styles.bodyMedium}>{b.baslik}</Text>
                      </View>
                      {b.liste.map((x, i) => (
                        <View key={x.gun} style={[styles.rowBetween, styles.masrafSatir, i > 0 && styles.ayrac]}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.body}>{gunAdi(x.gun)}</Text>
                            <Text style={styles.caption}>
                              {x.etkileyen ? tx('Etkileyen: {a} {b}', { a: x.etkileyen, b: yuzde(x.etkileyen_getiri) }) : tx('Nakit dışında etkisi yok')}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={[styles.bodyMedium, { color: b.renk }]}>{yuzde(x.getiri)}</Text>
                            <Text style={styles.caption}>
                              {x.tl >= 0 ? '+' : '−'}
                              {formatTL(Math.abs(x.tl))}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  ),
                )
              )}
            </ScrollView>
          ) : sheet === 'risk' ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }} showsVerticalScrollIndicator={false}>
              <Text style={styles.panelBaslik}>{tx('Riskini ne artırıyor?')}</Text>
              <Text style={styles.caption}>{tx('Portföyünün iniş-çıkışının ne kadarı hangi varlıktan geliyor. Son 1 yılın günlük fiyatlarıyla.')}</Text>
              {karneHata ? (
                <Text style={styles.caption}>{karneHata}</Text>
              ) : riskV === null ? (
                <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.lg }} />
              ) : riskV.varliklar.length === 0 ? (
                <Text style={styles.caption}>
                  {riskV.gun_sayisi > 0 ? tx('Hesap için en az 20 ortak işlem günü gerekiyor.') : tx('Portföyünde henüz varlık yok. Al / Sat ile başladığında burada görünür.')}
                </Text>
              ) : (
                <>
                  <View style={styles.satHero}>
                    <Text style={styles.kutuEtiket}>{tx('Yıllık dalgalanma')}</Text>
                    <Text style={styles.satBuyuk}>%{((riskV.oynaklik ?? 0) * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}</Text>
                    <Text style={styles.caption}>Bir yılda değerin tipik olarak bu kadar inip çıkabilir · {riskV.gun_sayisi} {tx('gün')}</Text>
                  </View>
                  {riskV.varliklar.map((x) => {
                    const fazla = x.risk_payi - x.agirlik > 0.1; // parasından çok daha fazla risk taşıyor
                    const renk = fazla ? colors.negative.text : VURGU;
                    return (
                      <View key={x.varlik} style={styles.katkiSatir}>
                        <AssetLogo name={x.varlik} size={34} />
                        <View style={{ flex: 1, gap: 4 }}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.bodyMedium} numberOfLines={1}>{x.varlik.replace(/\.IS$/i, '')}</Text>
                            <Text style={[styles.bodyMedium, { fontWeight: '800', color: renk }]}>riskin %{Math.round(x.risk_payi * 100)}</Text>
                          </View>
                          <View style={styles.payIz}>
                            <View style={[styles.payDolu, { width: `${Math.max(2, Math.min(100, x.risk_payi * 100))}%`, backgroundColor: renk }]} />
                          </View>
                          <Text style={styles.caption}>{tx('Paranın %{a}\'i · kendi dalgalanması %{b} {c}', { a: Math.round(x.agirlik * 100), b: Math.round(x.oynaklik * 100), c: fazla ? ' · payından fazla risk taşıyor' : '' })}</Text>
                        </View>
                      </View>
                    );
                  })}
                  {riskV.dagiticilar.length > 0 && (
                    <>
                      <Text style={[styles.bolum, { marginBottom: 0 }]}>{tx('Riski dağıtabilecekler')}</Text>
                      <Text style={styles.caption}>{tx('Elindekilerle en az birlikte hareket eden varlıklar. Portföyün düşerken bunlar genelde aynı yöne gitmedi.')}</Text>
                      {riskV.dagiticilar.map((d) => (
                        <Pressable
                          key={d.varlik}
                          style={[styles.katkiSatir, styles.dagiticiSatir]}
                          onPress={() => {
                            setSheet(null);
                            router.push({ pathname: '/varlik/[name]', params: { name: d.varlik } });
                          }}
                        >
                          <AssetLogo name={d.varlik} size={34} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.bodyMedium} numberOfLines={1}>{d.ad || d.varlik}</Text>
                            <Text style={styles.caption}>
                              Birlikte hareket: {d.korelasyon < 0 ? tx('ters yönde') : d.korelasyon < 0.3 ? tx('zayıf') : 'orta'} ({d.korelasyon.toLocaleString(YEREL, { maximumFractionDigits: 2 })})
                            </Text>
                          </View>
                          <Ikon name="chevron-forward" size={16} color={colors.text.secondary} />
                        </Pressable>
                      ))}
                    </>
                  )}
                  <Text style={styles.caption}>Geçmiş hareketlerden hesaplanır; gelecekte de böyle olacağı kesin değildir. Yatırım tavsiyesi değildir.</Text>
                </>
              )}
            </ScrollView>
          ) : sheet === 'portfolio' ? (
            <>
              <Text style={styles.panelBaslik}>{tx('Portföylerin')}</Text>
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
                      {x.tur === 'gerçek' ? tx('Gerçek') : tx('Sanal para')} · nakit {formatTL(x.nakit)}
                    </Text>
                  </View>
                  {x.id === secili.id && <Ikon name="checkmark-circle" size={22} color={VURGU} />}
                  <Pressable
                    hitSlop={10}
                    accessibilityLabel={tx('{a} ayarları', { a: x.ad })}
                    onPress={() => {
                      sec(x.id);
                      setYeniAd(x.ad);
                      setSheet('yonet');
                    }}
                  >
                    <Ikon name="ellipsis-horizontal" size={20} color={colors.text.secondary} />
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
                <Ikon name="add-circle-outline" size={22} color={VURGU} />
                <Text style={[styles.bodyMedium, { color: VURGU }]}>{tx('Yeni portföy oluştur')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.panelBaslik}>{tx('Portföyü düzenle')}</Text>
              <TextInput style={styles.adInput} value={yeniAd} onChangeText={setYeniAd} maxLength={40} placeholder={tx('Portföy adı')} placeholderTextColor={colors.text.secondary} />
              <Pressable style={styles.bosBtn} onPress={adlandir}>
                <Text style={styles.bosBtnText}>{tx('Adı kaydet')}</Text>
              </Pressable>
              <Pressable style={styles.sheetRow} onPress={sil}>
                <Ikon name="trash-outline" size={20} color={colors.negative.text} />
                <Text style={[styles.bodyMedium, { color: colors.negative.text }]}>{tx('Portföyü sil')}</Text>
              </Pressable>
            </>
          )}
      </CamPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ZEMIN },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  bos: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  bosBtn: {
    backgroundColor: VURGU,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: spacing.sm,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.55 : 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  bosBtnText: { color: VURGU_YAZI, fontWeight: '800' },
  adInput: {
    backgroundColor: karanlik ? '#16161A' : colors.background.card,
    borderWidth: 1,
    borderColor: KENAR,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text.primary,
  },
  pfPill: {
    maxWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HAFIF(karanlik ? 0.12 : 0.1),
    borderWidth: 1,
    borderColor: HAFIF(0.25),
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 5,
  },
  pfPillText: { ...typography.caption, fontWeight: '700', color: VURGU_ACIK },
  typeTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  typeDot: { width: 7, height: 7, borderRadius: 4 },
  typeTagText: { ...typography.caption, fontWeight: '700' },

  valueRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: spacing.xs },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },

  glass: {
    backgroundColor: KART,
    borderWidth: 1,
    borderColor: KENAR,
    borderRadius: 22,
    padding: spacing.md,
    gap: spacing.sm,
  },
  inner: { backgroundColor: karanlik ? '#141417' : colors.surface, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  panelBaslik: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text.primary, letterSpacing: -0.3 },
  bolum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: VURGU_ACIK, marginTop: spacing.sm, marginLeft: 4, marginBottom: -4 },
  bolumSatir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, marginHorizontal: 4, marginBottom: -4 },
  hap: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: HAFIF(0.12), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  hapText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: VURGU_ACIK },
  rozet: { position: 'absolute', right: -2, bottom: -2, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: KART },

  segment: { flexDirection: 'row', backgroundColor: karanlik ? 'rgba(255,255,255,0.06)' : tint(0.08), borderRadius: radius.full, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.full },
  segmentActive: { backgroundColor: VURGU },
  segmentText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segmentTextActive: { color: VURGU_YAZI, fontWeight: '800' },

  info: { ...typography.caption, color: colors.text.secondary, backgroundColor: HAFIF(0.06), borderRadius: radius.sm, padding: spacing.sm },

  holding: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: 11 },
  dot: { width: 10, height: 10, borderRadius: radius.full },


  link: { ...typography.caption, fontWeight: '700', color: VURGU },
  duzenleBtn: { width: 32, height: 32, borderRadius: radius.full, backgroundColor: HAFIF(0.12), alignItems: 'center', justifyContent: 'center' },
  vOzet: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs },
  dilimSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 9 },
  bulguBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 3, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 },
  bulguBtnText: { fontSize: 12, fontWeight: '800' },
  vOzetKutu: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 4 },
  vOzetEtiket: { fontSize: 12, color: colors.text.secondary, textAlign: 'center' },
  vOzetAyrac: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.06)' },
  vOzetDeger: { fontSize: 18, fontWeight: '800', color: colors.text.primary, textAlign: 'center' },
  kzHap: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  kzHapText: { fontSize: 11, fontWeight: '800' },
  bekleyenSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  yonHap: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, minWidth: 34, alignItems: 'center' },
  yonHapText: { fontSize: 11, fontWeight: '800' },

  anaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: VURGU,
    borderRadius: radius.full,
    paddingVertical: 12,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.5 : 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  anaBtnText: { fontWeight: '800', color: VURGU_YAZI },
  ayPill: {
    ...typography.caption,
    fontWeight: '700',
    color: VURGU_ACIK,
    backgroundColor: HAFIF(0.12),
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  karneOzet: { backgroundColor: HAFIF(0.07), borderWidth: 1, borderColor: HAFIF(0.18), borderRadius: radius.md, padding: spacing.sm + 2, gap: 4, overflow: 'hidden' },
  karneSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  karneIkon: { width: 30, height: 30, borderRadius: 15, backgroundColor: HAFIF(0.12), alignItems: 'center', justifyContent: 'center' },

  ustYazi: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  kazancPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
  kazancText: { ...typography.caption, fontWeight: '800', fontVariant: ['tabular-nums'] },
  eylemSatir: { flexDirection: 'row', gap: spacing.xs },
  alSatBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: VURGU, borderRadius: radius.full, paddingHorizontal: spacing.sm + 4, paddingVertical: 6, shadowColor: VURGU, shadowOpacity: karanlik ? 0.5 : 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  alSatText: { ...typography.caption, fontWeight: '800', color: VURGU_YAZI },
  eylem: { alignItems: 'center', gap: 6, flex: 1 },
  takvimIzgara: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  takvimHucre: { width: '23%', flexGrow: 1, borderRadius: radius.sm, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, paddingVertical: 6, alignItems: 'center', gap: 1 },
  takvimAy: { fontSize: 10, fontWeight: '600', color: colors.text.secondary, textTransform: 'capitalize' },
  takvimDeger: { fontSize: 12, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  masrafSatir: { paddingVertical: 8 },
  katkiSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: 6 },
  dagiticiSatir: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: HAFIF(0.18), backgroundColor: HAFIF(0.05) },
  eylemNokta: { position: 'absolute', top: 4, right: 4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.negative.icon, borderWidth: 2, borderColor: ZEMIN },
  satHero: { alignItems: 'center', gap: 2, backgroundColor: HAFIF(0.07), borderWidth: 1, borderColor: HAFIF(0.2), borderRadius: radius.md, padding: spacing.md },
  satBuyuk: { fontSize: 30, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  payIz: { height: 6, borderRadius: 3, backgroundColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, overflow: 'hidden' },
  payDolu: { height: 6, borderRadius: 3 },
  eylemDaire: { width: 54, height: 54, borderRadius: 27, backgroundColor: KART, borderWidth: 1, borderColor: HAFIF(0.22), alignItems: 'center', justifyContent: 'center' },
  eylemAna: {
    backgroundColor: VURGU,
    borderColor: VURGU,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.6 : 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  eylemYazi: { ...typography.caption, fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.text.primary, textAlign: 'center' },
  ayrac: { borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.edge },
  bosKutu: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: HAFIF(0.06), borderRadius: radius.md, padding: spacing.sm + 2 },
  iptalBtn: { borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  iptalText: { ...typography.caption, fontWeight: '700', color: colors.negative.text },
  bulgu: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  bulguIkon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  kutuSatir: { flexDirection: 'row', gap: spacing.sm },
  kutu: { flex: 1, backgroundColor: karanlik ? '#121215' : colors.surface, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, borderRadius: radius.md, padding: spacing.sm + 2, gap: 4 },
  kutuBaslik: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kutuEtiket: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  kutuDeger: { fontSize: 18, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  kutuAlt: { ...typography.caption, fontSize: 11, color: colors.text.secondary },
  karneHero: { flexDirection: 'row', alignItems: 'center', backgroundColor: HAFIF(0.07), borderWidth: 1, borderColor: HAFIF(0.22), borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm },
  karneHeroKol: { flex: 1, alignItems: 'center', gap: 2 },
  karneHeroDeger: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  karneAyrac: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.08)' },
  oneriIkon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  karsSecim: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  karsNokta: { width: 10, height: 10, borderRadius: 5, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  izgara: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, position: 'relative' },
  riskIsik: { position: 'absolute', top: '50%', left: '50%', width: 110, height: 110, marginTop: -55, marginLeft: -55, borderRadius: 55, opacity: 0.16 },
  riskPillYazi: { fontSize: 10, fontWeight: '800' },
  riskOlcek: { flexDirection: 'row', gap: 3, marginTop: 2 },
  riskParca: { flex: 1, height: 4, borderRadius: 2 },
  riskKutu: { width: '48%', flexGrow: 1, backgroundColor: karanlik ? '#121215' : colors.surface, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, borderRadius: radius.md, padding: spacing.sm + 2, gap: 4 },
  altBilgi: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: spacing.sm },
  altNokta: { width: 6, height: 6, borderRadius: 3 },
  chips: { gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.1)' : colors.edge,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
  },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: karanlik ? '#0E0E11' : colors.surface,
    borderTopWidth: 1,
    borderColor: KENAR,
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: HAFIF(0.35) },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.background.card,
  },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
