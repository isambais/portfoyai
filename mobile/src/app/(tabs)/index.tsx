import { t as tx, YEREL } from '@/i18n';
import { HizliMenu } from '@/components/hizli-menu';
import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type Ben, kimlikApi } from '@/api/kimlik';
import { Uyari, UyariAlani } from '@/components/uyari';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { bildirimApi } from '@/api/bildirim';
import { emirApi, type IslemKaydi, type Pozisyonlar } from '@/api/emir';
import { type PiyasaOzeti, piyasaApi } from '@/api/piyasa';
import { Appear, PressScale } from '@/components/motion';
import { AssetLogo } from '@/components/asset-logo';
import { TakipPaneli } from '@/components/takip-paneli';
import { Notice } from '@/components/notice';
import { Sparkline } from '@/components/sparkline';
import {
  mockUser,
} from '@/data/mock';
import { favoriler, useFavoriler } from '@/hooks/use-favoriler';
import { kartBicimi, usePiyasa } from '@/hooks/use-piyasa';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { useTabBosluk } from '@/components/tab-bar';
import { useSekmeBasi } from '@/hooks/use-sekme-basi';
import { useDikeyKaydirma } from '@/hooks/use-swipe-lock';
import { colors, karanlik, radius, spacing, tint, typography } from '@/theme';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

type IconName = IkonAdi;

// Ana sekmelerin ortak dili: tam siyah zemin, üstten ışık, ince kenarlı koyu kartlar. Ana sayfanın rengi: indigo (marka rengi).
const VURGU = karanlik ? '#818CF8' : '#4F46E5';
const VURGU_ACIK = '#C7D2FE';
const VURGU_YAZI = karanlik ? '#0B0D2A' : '#FFFFFF';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(129,140,248,0.12)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(129,140,248,${a})` : `rgba(79,70,229,${a})`);
const hexA = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Her yatırım türünün simgesi (marka logosu yok, kendi simgelerimiz)
const TYPE_ICONS: Record<string, IconName> = {
  'Hisse (BIST)': 'chart-line',
  [tx('Mevduat / Fon')]: 'business',
  [tx('Altın')]: 'coins',
  [tx('Döviz')]: 'cash',
  [tx('Nakit')]: 'wallet',
  [tx('Gümüş')]: 'diamond-outline',
  [tx('Emtia')]: 'flame',
  [tx('Kripto')]: 'logo-bitcoin',
  [tx('Yurt dışı endeks')]: 'globe',
  [tx('Diğer')]: 'ellipsis-horizontal',
};
const TUR_ETIKET: Record<string, string> = {
  stock: 'Hisse (BIST)', gold: tx('Altın'), silver: tx('Gümüş'), fx: tx('Döviz'), commodity: tx('Emtia'), crypto: tx('Kripto'), index: tx('Yurt dışı endeks'),
};
const TL_KUR = { kod: 'TRY', etiket: 'TL', ad: tx('Türk lirası'), deger: 1, gun: null };

// Her yatırım türünün rengi (zemin, simge). Koyu temada: kendi renginde yarı saydam zemin + parlak simge.
const TYPE_COLORS_KOYU: Record<string, string> = {
  'Hisse (BIST)': '#818CF8', [tx('Mevduat / Fon')]: '#38BDF8', [tx('Altın')]: '#FBBF24', [tx('Döviz')]: '#34D399', [tx('Nakit')]: '#A1A1AA',
  [tx('Gümüş')]: '#CBD5E1', [tx('Emtia')]: '#FB923C', [tx('Kripto')]: '#FACC15', [tx('Yurt dışı endeks')]: '#A5B4FC', [tx('Diğer')]: '#A1A1AA',
};
const TYPE_COLORS_ACIK: Record<string, [string, string]> = {
  'Hisse (BIST)': ['#EEF2FF', '#4F46E5'],
  [tx('Mevduat / Fon')]: ['#E0F2FE', '#0369A1'],
  [tx('Altın')]: ['#FEF3C7', '#B45309'],
  [tx('Döviz')]: ['#DCFCE7', '#15803D'],
  [tx('Nakit')]: ['#F1F5F9', '#334155'],
  [tx('Gümüş')]: ['#F1F5F9', '#64748B'],
  [tx('Emtia')]: ['#FFEDD5', '#C2410C'],
  [tx('Kripto')]: ['#FEF9C3', '#A16207'],
  [tx('Yurt dışı endeks')]: ['#E0E7FF', '#4338CA'],
  [tx('Diğer')]: ['#F1F5F9', '#475569'],
};
const TYPE_COLORS: Record<string, [string, string]> = karanlik
  ? Object.fromEntries(Object.entries(TYPE_COLORS_KOYU).map(([k, c]) => [k, [hexA(c, 0.16), c] as [string, string]]))
  : TYPE_COLORS_ACIK;

// Son hareketler satırı: işlem kaydını sade bir cümleye çevir
function hareketMetni(k: IslemKaydi): { varlik: string; baslik: string; alt: string; sag: string; renk: string; tur: 'al' | 'sat' | 'ai' } {
  const ilk = k.islemler[0];
  const gun = new Date(k.gun).toLocaleDateString(YEREL, { day: 'numeric', month: 'short' });
  const varlik = ilk?.varlik ?? 'TL';
  if (k.tur === 'manuel' && ilk) {
    const tutar = ilk.miktar * ilk.fiyat;
    return { varlik, baslik: `${varlik.replace(/\.IS$/i, '')} ${ilk.yon === 'al' ? 'alındı' : 'satıldı'}`, alt: tx('{a} · kendi işlemin', { a: gun }), sag: `${ilk.yon === 'al' ? '−' : '+'}${formatTL(tutar)}`, renk: ilk.yon === 'al' ? colors.text.primary : colors.positive.text, tur: ilk.yon };
  }
  const adet = k.islemler.length;
  return { varlik, baslik: k.tur === 'düzenlendi' ? tx('Düzenlenen öneri uygulandı') : tx('AI önerisi uygulandı'), alt: tx('{a} · {b} işlem', { a: gun, b: adet }), sag: tx('Uygulandı'), renk: colors.positive.text, tur: 'ai' };
}

// İlk açılış turu: 4 kısa adım, bir kez gösterilir (cihazda hatırlanır)
const TUR_ANAHTAR = 'pai_ana_tur_v1';
const TUR: { baslik: string; metin: string }[] = [
  { baslik: tx('Paran burada'), metin: tx('Toplam değerin solda. Sağdaki baloncuklar paranın nerede durduğunu gösterir; birine dokun, öne çıksın.') },
  { baslik: tx('Her gün bir öneri'), metin: tx('"Öneriyi incele" ile AI\'ın önerisini gör; uygula, düzenle ya da reddet. Yanındaki "Günün kartı" 1 dakikada bir finans bilgisi öğretir.') },
  { baslik: tx('Her şey burada'), metin: tx('Raporların, cüzdanın, hedeflerin ve alarmların kısayollarda. + ile para ekler, para birimini değiştirirsin.') },
  { baslik: tx('Bölümler arasında geç'), metin: tx('Alttaki menüden Portföy, AI, Simülatör ve Piyasa bölümlerine geçebilirsin.') },
];

// Gerçek dağılım: yatırım türlerine göre + nakit; en fazla 4 dilim (kalanlar "Diğer")
function dagilim(poz: Pozisyonlar | null): { label: string; pct: number }[] {
  if (!poz || poz.toplam_deger <= 0) return [{ label: tx('Nakit'), pct: 100 }];
  const t: Record<string, number> = { [tx('Nakit')]: poz.nakit };
  for (const x of poz.pozisyonlar) t[TUR_ETIKET[x.tur] ?? x.tur] = (t[TUR_ETIKET[x.tur] ?? x.tur] ?? 0) + (x.deger ?? 0);
  const l = Object.entries(t).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const ilk = l.slice(0, 3), kalan = l.slice(3).reduce((s, [, v]) => s + v, 0);
  const son = kalan > 0 ? [...ilk, [tx('Diğer'), kalan] as [string, number]] : ilk;
  return son.map(([label, v]) => ({ label, pct: Math.round((v / poz.toplam_deger) * 100) }));
}

// Kısayollar: alttaki sekmelerde OLMAYAN işler
const SHORTCUTS: { label: string; icon: IconName; href: string; renk: string }[] = [
  { label: tx('Raporlarım'), icon: 'document-text-outline', href: '/raporlar', renk: '#2F6FD6' }, // FR-051/052/117 (AI Asistan → AI sekmesinde)
  { label: tx('Cüzdan'), icon: 'wallet-outline', href: '/cuzdan', renk: '#6D4AE0' }, // UC-13: sanal para + kartlar (demo)
  { label: tx('Risk profilim'), icon: 'shield-checkmark', href: '/risk', renk: '#2E9E6B' }, // UC-07 (İçgörüler Portföy'de)
  { label: tx('Hedeflerim'), icon: 'target', href: '/hedefler', renk: '#F28C28' }, // UC-08
  { label: tx('Alarmlarım'), icon: 'alarm-outline', href: '/alarmlar', renk: '#E0457B' }, // UC-37, UC-38
  { label: tx('Gerçek hesaplarım'), icon: 'business-outline', href: '/hesaplar', renk: '#0E8C8C' }, // UC-15: sadece takip
];

// + menüsü: Ana Sayfa'dan hızlıca yapılacak "ekle / değiştir" işleri
const ADD_MENU: { key: string; label: string; hint: string; icon: IconName; href?: string; grup: 'hesap' | 'otomatik' }[] = [
  { key: 'currency', label: tx('Para birimi'), hint: tx('Değeri TL, $, € ya da reel TL ile gör'), icon: 'swap-horizontal', grup: 'hesap' }, // FR-041
  // v1.16 — virman (bankalar, Revolut), piyasa takvimi (Midas, İş Yatırım), paylaşım kartı (eToro), hediye (Garanti, Robinhood)
  { key: 'transfer', label: tx('Portföyler arası aktar'), hint: tx('Nakdini başka portföyüne taşı'), icon: 'arrow-forward', href: '/aktar', grup: 'hesap' },
  { key: 'calendar', label: tx('Piyasa takvimi'), hint: tx('Faiz kararı, enflasyon, temettü günleri'), icon: 'calendar', href: '/takvim', grup: 'hesap' },
  { key: 'share', label: tx('Performansını paylaş'), hint: tx('Tutarsız, yalnız yüzdeli kart'), icon: 'share', href: '/paylas', grup: 'hesap' },
  { key: 'gift', label: tx('Hediye gönder'), hint: tx('Arkadaşına hisse ya da altın hediye et'), icon: 'send', href: '/hediye', grup: 'hesap' },
  // v1.15 — gerçek yatırım uygulamalarından: Robinhood / Revolut / Trade Republic, Midas, Robinhood DRIP
  { key: 'recurring', label: tx('Düzenli yatırım'), hint: tx('Her ay ya da hafta otomatik alım'), icon: 'repeat', href: '/talimat', grup: 'otomatik' },
  { key: 'limit', label: tx('Şartlı emir'), hint: tx('Fiyat gelince al ya da sat'), icon: 'flag', href: '/emir-kurali?tur=limit', grup: 'otomatik' },
  { key: 'protect', label: tx('Zarar durdur · Kâr al'), hint: tx('Düşerse ya da kazandırırsa otomatik sat'), icon: 'shield-checkmark', href: '/emir-kurali?tur=koruma', grup: 'otomatik' },
  { key: 'dividend', label: tx('Temettüyü yeniden yatır'), hint: tx('Temettü nakde eklensin ya da aynı hisseye'), icon: 'cash', href: '/temettu', grup: 'otomatik' },
];
const MENU_GRUP = [
  { k: 'hesap', ad: tx('Hesabın') },
  { k: 'otomatik', ad: tx('Otomatik işlemler') },
] as const;

// ── Baloncuklar bakiyenin etrafındaki bir ÇEMBERİN üzerine dizilir ──
// Çemberin merkezi: ekranın sağ kenarından CX, kartın üstünden CY uzakta. Yarıçap R.
const CX = 132;
const CY = 130;
const R = 110;
const PILL_W = 128; // koyu hapın genişliği
const BUBBLE = 46; // yuvarlak baloncuğun çapı

// Açı (derece) → konum. 0° = sağ, 90° = aşağı, −90° = yukarı.
// Elemanın MERKEZİ çemberin üzerine gelsin diye genişliğin/yüksekliğin yarısı çıkarılır.
const onCircle = (deg: number, w: number, h: number) => {
  const a = (deg * Math.PI) / 180;
  return {
    right: CX - R * Math.cos(a) - w / 2,
    top: CY + R * Math.sin(a) - h / 2,
  };
};

// Hap en üstte, sonra baloncuklar saat yönünde eşit aralıkla, en sonda +
const PILL_ANGLE = -78;
const BUBBLE_ANGLES = [-30, 10, 50];
const PLUS_ANGLE = 90;

export default function HomeScreen() {
  const altBosluk = useTabBosluk(); // alt sekme çubuğunun altında içerik kalmasın
  const dikey = useDikeyKaydirma(); // dikey kaydırırken yana sekme geçişi kilitli
  const sekmeBasi = useSekmeBasi(); // alttaki çubuktan basınca sayfa en baştan açılır

  // ── State: ekranın hafızası ──
  const { liste, secili, sec } = usePortfoyler(); // FR-030: portföyler backend'den
  const [okunmamis, setOkunmamis] = useState(0); // FR-101: gerçek okunmamış bildirim sayısı
  const [piyasa, setPiyasa] = useState<PiyasaOzeti | null>(null); // kurlar, kriz, veri güncelliği
  const [poz, setPoz] = useState<Pozisyonlar | null>(null); // gerçek toplam değer ve dağılım
  const [hareketler, setHareketler] = useState<IslemKaydi[]>([]); // son işlemler (en yeni 3)
  const [tur, setTur] = useState(-1); // ilk açılış turu: -1 kapalı, 0..3 adım
  const favKeys = useFavoriler(); // FR-048: Piyasa ile ortak favoriler
  const piyasaListe = usePiyasa().liste;
  const mockMarket = useMemo(() => piyasaListe.filter((f) => f.fiyat != null && f.tur !== 'index').map(kartBicimi), [piyasaListe]); // gerçek fiyatlar
  const favs = favKeys.map((k) => mockMarket.find((m) => m.key === k)).filter((m) => m !== undefined);
  const [favOpen, setFavOpen] = useState(false); // "+ Ekle" listesi açık mı
  const favCikar = (key: string, ad: string) =>
    Uyari.alert(ad, tx('Favorilerinden çıkarılsın mı?'), [
      { text: tx('Vazgeç'), style: 'cancel' },
      { text: tx('Çıkar'), style: 'destructive', onPress: () => favoriler.cikar(key) },
    ]);
  useEffect(() => {
    SecureStore.getItemAsync(TUR_ANAHTAR).then((v) => { if (!v) setTur(0); }, () => {});
  }, []);
  const turuKapat = () => {
    setTur(-1);
    SecureStore.setItemAsync(TUR_ANAHTAR, '1').catch(() => {});
  };
  // Sağ üstteki profil yuvarlağı: profil görseli (yoksa baş harf) — Profil'den dönünce yenilenir
  const [profil, setProfil] = useState<Ben | null>(null);
  useFocusEffect(
    useCallback(() => {
      kimlikApi.ben().then(setProfil, () => {});
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      bildirimApi.listele().then((l) => setOkunmamis(l.okunmamis), () => setOkunmamis(0));
      piyasaApi.ozet().then(setPiyasa, () => setPiyasa(null));
      if (secili) {
        emirApi.pozisyonlar(secili.id).then(setPoz, () => setPoz(null));
        emirApi.islemler(secili.id).then(
          (l) => setHareketler([...l].sort((a, b) => b.gun.localeCompare(a.gun)).slice(0, 3)),
          () => setHareketler([]),
        );
      } else {
        setPoz(null);
        setHareketler([]);
      }
    }, [secili?.id]),
  );
  const kurlar = piyasa?.kurlar ?? [TL_KUR];
  const [sheetOpen, setSheetOpen] = useState(false); // portföy seçici açık mı
  const [hidden, setHidden] = useState(false); // bakiyeyi gizle
  const [currency, setCurrency] = useState('TRY'); // seçili para birimi (FR-041)
  const [menuOpen, setMenuOpen] = useState(false); // + menüsü açık mı
  const [menuPage, setMenuPage] = useState<'main' | 'currency'>('main'); // menünün hangi sayfası

  // Al/sat gelene kadar portföy değeri = nakit, günlük değişim = 0 (sahte rakam gösterilmez)
  const pf = { name: secili?.ad ?? tx('Portföy yok'), type: secili?.tur === 'gerçek' ? tx('Gerçek') : tx('Sanal'), totalValue: poz?.toplam_deger ?? secili?.nakit ?? 0, dailyChange: 0 };
  const isUp = pf.dailyChange >= 0;
  const cur = kurlar.find((c) => c.kod === currency) ?? TL_KUR;

  // Seçili para birimine çevir. Reel TL: TL ÷ enflasyon katsayısı, yine ₺ ile yazılır.
  const shown = splitMoney(pf.totalValue / cur.deger, cur.kod === 'REEL' ? 'TRY' : cur.kod);
  const total = hidden ? { main: '•••••', cents: '' } : shown;

  const openMenu = () => {
    setMenuPage('main');
    setMenuOpen(true);
  };

  // Hangi yatırım türü öne çıkmış (koyu hap)? Diğerleri baloncuk.
  const allocation = dagilim(poz);
  const [selected, setSelected] = useState(tx('Nakit'));
  const [en, setEn] = useState(0);
  const sel = allocation.find((a) => a.label === selected) ?? allocation[0];
  const others = allocation.filter((a) => a.label !== sel.label);

  const today = new Date().toLocaleDateString(YEREL, { day: 'numeric', month: 'long' }).toUpperCase();

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={460} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="anaIsik" cx="30%" cy="8%" rx="80%" ry="85%">
              <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.36 : 0.15} />
              <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.08 : 0.03} />
              <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={460} fill="url(#anaIsik)" />
        </Svg>
      )}

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={sekmeBasi} {...dikey} contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]}>
          {/* ── 1) ÜST SATIR: tarih + yuvarlak butonlar ── */}
          <View style={styles.topBar}>
            <Text style={styles.date}>{today}</Text>
            <View style={styles.row}>
              {/* Geçmiş · bildirim tek hap içinde */}
              <View style={styles.ikonHap}>
                <Pressable style={styles.hapBtn} onPress={() => router.navigate('/islemler')} accessibilityLabel={tx('İşlem geçmişi')} hitSlop={4}>
                  <Ikon name="history" size={20} color={colors.text.primary} />
                </Pressable>
                <Pressable style={styles.hapBtn} onPress={() => router.push('/bildirimler')} accessibilityLabel={tx('Bildirimler')} hitSlop={4}>
                  <Ikon name="notifications-outline" size={20} color={colors.text.primary} />
                  {okunmamis > 0 && <View style={styles.hapNokta} />}
                </Pressable>
              </View>
              <Pressable style={[styles.circleBtn, styles.avatar]} onPress={() => router.navigate('/profil')}>
                {profil?.foto ? (
                  <Image source={{ uri: profil.foto }} style={styles.avatarFoto} />
                ) : (
                  <Text style={styles.avatarText}>{(profil?.ad_soyad ?? mockUser.firstName).charAt(0)}</Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* FR-115: kriz varsa başlığın altında küçük kırmızı hap */}
          {piyasa?.kriz && (
            <Pressable style={styles.crisis} onPress={() => router.navigate('/piyasa')}>
              <Ikon name="alert-circle" size={16} color={colors.negative.text} />
              <Text style={styles.crisisText} numberOfLines={2}>
                {piyasa.kriz}
              </Text>
              <Ikon name="chevron-forward" size={16} color={colors.negative.text} />
            </Pressable>
          )}

          {/* ── 3) DEĞER + BALONCUKLAR ──────────────────── */}
          <View style={styles.hero}>
            {/* Koyu hap: seçili tür */}
            <Pressable style={[styles.pill, onCircle(PILL_ANGLE, PILL_W, BUBBLE)]} onPress={() => router.navigate('/portfoy')}>
              <View style={styles.pillIcon}>
                <Ikon name={TYPE_ICONS[sel.label]} size={16} color="#FFFFFF" />
              </View>
              <View>
                <Text style={styles.pillText}>%{sel.pct}</Text>
                <Text style={styles.pillSub}>{sel.label}</Text>
              </View>
            </Pressable>

            {/* Diğer türler: yay üzerinde beyaz baloncuklar */}
            {others.map((a, i) => {
              const pos = onCircle(BUBBLE_ANGLES[i], BUBBLE, BUBBLE);
              const [bg, fg] = TYPE_COLORS[a.label] ?? TYPE_COLORS.Diğer;
              return (
                <View key={a.label} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                  <PressScale
                    style={[styles.bubble, pos, { backgroundColor: bg, borderColor: 'transparent' }]}
                    onPress={() => setSelected(a.label)}
                    accessibilityLabel={tx('{a} %{b}, öne çıkar', { a: a.label, b: a.pct })}
                  >
                    <Ikon name={TYPE_ICONS[a.label] ?? 'ellipsis-horizontal'} size={19} color={fg} />
                  </PressScale>
                  <Text style={[styles.bubbleLabel, { right: pos.right - 25, top: pos.top + BUBBLE + 3 }]} numberOfLines={1}>
                    {a.label.replace(' (BIST)', '').replace(' / Fon', '')} %{a.pct}
                  </Text>
                </View>
              );
            })}
            {/* + : sanal para ekle (FR-031) */}
            <Pressable style={[styles.bubble, styles.plus, onCircle(PLUS_ANGLE, BUBBLE, BUBBLE)]} onPress={openMenu} accessibilityLabel={tx('Ekle ve değiştir')}>
              <Ikon name="add" size={22} color={colors.text.primary} />
            </Pressable>

            {/* Sol: toplam değer */}
            <View style={styles.valueBlock}>
              <View style={styles.row}>
                <Pressable style={styles.pfPill} onPress={() => setSheetOpen(true)} hitSlop={6}>
                  <Text style={styles.pfPillText}>{pf.name} ▾</Text>
                </Pressable>
                <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
                  <Ikon name={hidden ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.text.secondary} />
                </Pressable>
              </View>
              <Text style={styles.valueLabel}>
                Toplam değer ·{' '}
                <Text style={{ color: pf.type === tx('Gerçek') ? colors.warning.text : colors.accent.default, fontWeight: '700' }}>
                  {pf.type}
                </Text>
              </Text>
              <View style={styles.valueRow}>
                <Text style={styles.bigNumber}>{total.main}</Text>
                <Text style={styles.cents}>{total.cents}</Text>
              </View>
              {currency === 'TRY' ? (
                <View style={[styles.changePill, { backgroundColor: isUp ? colors.positive.background : colors.negative.background }]}>
                  <Text style={[styles.changeText, { color: isUp ? colors.positive.text : colors.negative.text }]}>{tx('{a} {b} bugün', { a: isUp ? '+' : '−', b: hidden ? '₺•••' : formatTL(Math.abs(pf.dailyChange)) })}</Text>
                </View>
              ) : (
                <Pressable onPress={() => setCurrency('TRY')} hitSlop={6}>
                  <Text style={styles.valueLabel}>
                    {currency === 'REEL' ? tx('{a} fiyatlarıyla', { a: piyasa?.reel_baz ?? '' }) : `1 ${cur.kod} = ${formatTL(cur.deger)}`}
                    {'  ·  '}
                    <Text style={styles.backToTL}>{tx('TL\'ye dön')}</Text>
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* ── 4) HAP BUTON (FR-033: önce detay/onay) ─── */}
          {/* Ortada, düz lacivert; basınca hafifçe küçülür. Renk geçişi yok. */}
          <Appear index={3}>
            <View style={styles.ctaRow}>
              <PressScale
                style={styles.cta}
                accessibilityRole="button"
                accessibilityLabel={tx('Öneriyi incele')}
                onPress={() => secili && router.push({ pathname: '/oneri/[id]', params: { id: secili.id } })}
              >
                <Text style={styles.ctaText} numberOfLines={1}>{tx('ÖNERİYİ İNCELE')}</Text>
                <View style={styles.ctaBadge}>
                  <Ikon name="sparkles" size={12} color={VURGU} weight="fill" />
                </View>
              </PressScale>
              {/* GÜNÜN KARTI (UC-34): Öğren buradan açılır */}
              <PressScale style={styles.cta2} accessibilityRole="button" accessibilityLabel={tx('Günün kartı')} onPress={() => router.push('/ogren')}>
                <Ikon name="bulb" size={18} color={VURGU} />
                <Text style={styles.cta2Text} numberOfLines={1}>{tx('Günün kartı')}</Text>
              </PressScale>
            </View>
          </Appear>

          {/* ── 5) YANA KAYAN KARTLAR (FR-048 favoriler) ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
            {favs.map((m) => {
              const up = m.changePct >= 0;
              const price = m.unit === '₺' ? splitMoney(m.price) : { main: m.price.toLocaleString(YEREL), cents: ' ' + m.unit };
              return (
                <PressScale
                  key={m.key}
                  style={styles.card}
                  scaleTo={0.97}
                  onPress={() => router.push({ pathname: '/varlik/[name]', params: { name: m.key } })}
                  onLongPress={() => favCikar(m.key, m.name)}
                  accessibilityLabel={tx('{a}, {b}{c}. Çıkarmak için basılı tut.', { a: m.name, b: up ? 'yüzde ' : 'eksi yüzde ', c: Math.abs(m.changePct) })}
                >
                  <View style={styles.row}>
                    <AssetLogo name={m.key} size={36} />
                    <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={1}>{m.name}</Text>
                    <Ikon name="chevron-forward" size={16} color={colors.text.secondary} />
                  </View>
                  {/* Küçük grafik: Piyasa ekranıyla aynı veri (son 30 gün) */}
                  <Sparkline values={m.spark} width={152} height={34} color={up ? colors.positive.text : colors.negative.icon} />
                  <View style={styles.rowBetween}>
                    <View style={styles.valueRow}>
                      <Text style={styles.cardPrice}>{price.main}</Text>
                      <Text style={styles.cardCents}>{price.cents}</Text>
                    </View>
                    <View style={[styles.changeTag, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                      <Text style={[styles.changeTagText, { color: up ? colors.positive.text : colors.negative.text }]}>
                        {up ? '↑' : '↓'} {formatPct(Math.abs(m.changePct))}
                      </Text>
                    </View>
                  </View>
                </PressScale>
              );
            })}
            {/* + Ekle: takip etmek istediği varlığı kendisi seçsin */}
            <PressScale style={styles.addCard} scaleTo={0.97} onPress={() => setFavOpen(true)} accessibilityLabel={tx('Favori varlık ekle')}>
              <View style={styles.addCircle}>
                <Ikon name="add" size={24} color={VURGU} />
              </View>
              <Text style={styles.cardTitle}>{tx('Ekle')}</Text>
              <Text style={[styles.valueLabel, { textAlign: 'center' }]}>
                {favs.length === 0 ? tx('Takip etmek istediğin varlığı seç') : tx('Başka bir varlık takip et')}
              </Text>
            </PressScale>
          </ScrollView>


          {/* Diğer uyarılar (FR-092, FR-017): sadece gerekirse */}
          {piyasa?.veri_eski && <Notice variant="warning" message={tx('Veriler güncel değil: son fiyat günü eski. Günlük güncellemeyi çalıştır.')} />}

          {/* ── 6) KISAYOLLAR ───────────────────────────── */}
          {/* Yuvarlak butonlar (banka uygulamalarındaki gibi): beyaz daire + altında yazı */}
          <Text style={styles.listTitle}>{tx('Kısayollar')}</Text>
          <View style={styles.grid}>
            {SHORTCUTS.map((sc) => (
              <View key={sc.label} style={styles.tile}>
                <PressScale style={styles.tilePress} scaleTo={0.92} onPress={() => router.navigate(sc.href as never)} accessibilityLabel={sc.label}>
                  <View style={[styles.tileCircle, KUTUSUZ]}>
                    <Ikon name={sc.icon} size={23} color={VURGU} />
                  </View>
                  <Text style={styles.tileText} numberOfLines={2}>
                    {sc.label}
                  </Text>
                </PressScale>
              </View>
            ))}
          </View>

          {/* ── SON HAREKETLER: gerçek işlem kayıtları (en yeni 3) ── */}
          <View style={styles.bolumSatir}>
            <Text style={styles.bolumBaslik}>{tx('Son hareketler')}</Text>
            {hareketler.length > 0 && (
              <Pressable onPress={() => router.push('/islemler')} hitSlop={8} style={styles.tumuHap} accessibilityLabel={tx('Tüm işlemler')}>
                <Text style={styles.tumuHapText}>{tx('Tümü')}</Text>
                <Ikon name="chevron-forward" size={12} color={VURGU_ACIK} />
              </Pressable>
            )}
          </View>
          <View style={[styles.listCard, { paddingVertical: 0 }]}>
            {hareketler.length === 0 ? (
              <View style={styles.hBos}>
                <View style={styles.hBosDaire}>
                  <Ikon name="receipt-outline" size={20} color={VURGU_ACIK} />
                </View>
                <Text style={styles.cardTitle}>{tx('Henüz işlem yok')}</Text>
                <Text style={[styles.valueLabel, { textAlign: 'center' }]}>{tx('İlk öneriyi uyguladığında burada görünür.')}</Text>
              </View>
            ) : (
              hareketler.map((k, i) => {
                const h = hareketMetni(k);
                const rozet = h.tur === 'ai' ? { ikon: 'sparkles' as const, renk: VURGU } : h.tur === 'al' ? { ikon: 'arrow-down' as const, renk: '#4ADE80' } : { ikon: 'arrow-up' as const, renk: '#F87171' };
                return (
                  <Pressable key={k.id} style={({ pressed }) => [styles.listRow, styles.hSatir, i > 0 && styles.hAyrac, pressed && { opacity: 0.6 }]} onPress={() => router.push('/islemler')}>
                    <View>
                      <AssetLogo name={h.varlik} size={40} />
                      <View style={[styles.hRozet, { backgroundColor: rozet.renk }]}>
                        <Ikon name={rozet.ikon} size={9} color="#000000" />
                      </View>
                    </View>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{h.baslik}</Text>
                      <Text style={styles.valueLabel}>{h.alt}</Text>
                    </View>
                    {h.tur === 'ai' ? (
                      <View style={[styles.hHap, { backgroundColor: hexA(VURGU, 0.14) }]}>
                        <Text style={[styles.hHapText, { color: VURGU_ACIK }]}>{h.sag}</Text>
                      </View>
                    ) : (
                      <Text style={[styles.hTutar, { color: h.tur === 'sat' ? '#4ADE80' : colors.text.primary }]}>{h.sag}</Text>
                    )}
                  </Pressable>
                );
              })
            )}
          </View>

          {/* ── 7) ALT BİLGİ: FR-091, FR-094, NFR-058 ──── */}
          <Text style={styles.footer}>
            Fiyatlar gün sonu kapanışıdır
            {piyasa?.son_guncelleme ? tx(' · {a} güncellendi', { a: new Date(piyasa.son_guncelleme).toLocaleString(YEREL, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : ''}
            {'\n'}Bu bir simülasyondur, yatırım tavsiyesi değildir.
          </Text>
        </ScrollView>
      </SafeAreaView>

      {/* + menüsü: buzlu cam panel, sırayla beliren satırlar (ana liste / para birimleri) */}
      <HizliMenu
        acik={menuOpen}
        kapat={() => setMenuOpen(false)}
        sayfa={menuPage}
        geri={menuPage === 'currency' ? () => setMenuPage('main') : undefined}
        baslik={menuPage === 'main' ? 'Ne yapmak istersin?' : tx('Para birimi')}
        alt={menuPage === 'main' ? secili?.ad : tx('Değerin hangi birimde görünsün?')}
        gruplar={
          menuPage === 'main'
            ? MENU_GRUP.map((g) => ({
                ad: g.ad,
                ogeler: ADD_MENU.filter((m) => m.grup === g.k).map((m) => ({
                  key: m.key,
                  ad: m.label,
                  alt: m.key === 'currency' ? tx('Şu an: {a}', { a: cur.ad }) : m.hint,
                  ikon: m.icon,
                  sag: m.key === 'currency' ? cur.etiket : undefined,
                  onPress: () => {
                    if (m.key === 'currency') return setMenuPage('currency');
                    setMenuOpen(false);
                    if (m.href) router.navigate(m.href as never);
                  },
                })),
              }))
            : [
                {
                  ogeler: kurlar.map((c) => ({
                    key: c.kod,
                    ad: c.ad,
                    alt: c.etiket,
                    sembol: c.etiket,
                    secili: currency === c.kod,
                    onPress: () => {
                      setCurrency(c.kod);
                      setMenuOpen(false);
                    },
                  })),
                },
              ]
        }
      />

      {/* FR-030: portföy seçici, alttan açılan sayfa */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setSheetOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{tx('Portföylerin')}</Text>
          {liste.map((x) => (
            <Pressable
              key={x.id}
              style={styles.sheetRow}
              onPress={() => {
                sec(x.id);
                setSheetOpen(false);
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetName}>{x.ad}</Text>
                <Text style={styles.valueLabel}>
                  {x.tur === 'gerçek' ? tx('Gerçek') : tx('Sanal')} · {hidden ? '₺•••••' : formatTL(x.nakit)}
                </Text>
              </View>
              {x.id === secili?.id && <Ikon name="checkmark-circle" size={22} color={VURGU} />}
            </Pressable>
          ))}
          <Pressable
            style={styles.sheetRow}
            onPress={() => {
              setSheetOpen(false);
              router.push('/portfoy-yeni');
            }}
          >
            <Ikon name="add-circle-outline" size={22} color={VURGU} />
            <Text style={[styles.sheetName, { color: VURGU }]}>{tx('Yeni portföy oluştur')}</Text>
          </Pressable>
        </View>
        <UyariAlani />
      </Modal>

      {/* Favori seçme paneli: kendi bileşeni (hızlı açılır, dokunuşlar anında) */}
      <TakipPaneli acik={favOpen} onKapat={() => setFavOpen(false)} liste={mockMarket} vurgu={VURGU} vurguAcik={VURGU_ACIK} vurguYazi={VURGU_YAZI} />

      {/* İlk açılış turu: kullanıcı ne yapacağını bilsin diye 4 kısa adım */}
      <Modal visible={tur >= 0} transparent animationType="fade" onRequestClose={turuKapat}>
        <View style={styles.tourOverlay}>
          {tur >= 0 && (
            <View style={styles.tourCard}>
              <Text style={styles.tourStep}>{tur + 1} / {TUR.length}</Text>
              <Text style={styles.tourTitle}>{TUR[tur].baslik}</Text>
              <Text style={styles.tourText}>{TUR[tur].metin}</Text>
              <View style={[styles.rowBetween, { marginTop: spacing.sm }]}>
                {tur < TUR.length - 1 ? (
                  <Pressable onPress={turuKapat} hitSlop={10}>
                    <Text style={styles.tourSkip}>{tx('Atla')}</Text>
                  </Pressable>
                ) : <View />}
                <PressScale style={styles.tourNext} onPress={() => (tur < TUR.length - 1 ? setTur(tur + 1) : turuKapat())}>
                  <Text style={styles.tourNextText}>{tur < TUR.length - 1 ? tx('İleri') : tx('Tamam')}</Text>
                </PressScale>
              </View>
            </View>
          )}
        </View>
        <UyariAlani />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 20, elevation: 20 },
  date: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ikonHap: { flexDirection: 'row', alignItems: 'center', height: 40, borderRadius: radius.full, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.surface, paddingHorizontal: 6 },
  hapBtn: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  hapNokta: { position: 'absolute', top: 9, right: 7, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.negative.icon },
  redDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.negative.icon,
  },
  avatar: { backgroundColor: VURGU, overflow: 'hidden' },
  avatarFoto: { width: '100%', height: '100%' },
  avatarText: { ...typography.bodyMedium, fontWeight: '800', color: VURGU_YAZI },

  headline: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary, marginTop: spacing.md },

  hero: { height: CY + R + BUBBLE / 2 + 12, marginTop: spacing.sm },
  pill: {
    position: 'absolute',
    width: PILL_W,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: karanlik ? '#24224F' : colors.primary.pressed,
    borderWidth: 1,
    borderColor: ince(0.45),
    borderRadius: radius.full,
    paddingLeft: 6,
    paddingRight: spacing.md,
    height: BUBBLE,
  },
  pillIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 17, lineHeight: 20, fontWeight: '700', color: '#FFFFFF' },
  pillSub: { fontSize: 11, lineHeight: 13, color: 'rgba(255,255,255,0.7)' },
  bubble: {
    position: 'absolute',
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: tint(0.06),
    alignItems: 'center',
    justifyContent: 'center',
  },
  pfPill: { backgroundColor: ince(0.14), borderWidth: 1, borderColor: ince(0.3), borderRadius: radius.full, paddingHorizontal: spacing.sm + 4, paddingVertical: 4 },
  pfPillText: { ...typography.caption, fontWeight: '700', color: karanlik ? VURGU_ACIK : VURGU },


  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: ince(0.14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  backToTL: { color: VURGU, fontWeight: '700' },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: karanlik ? '#111114' : colors.surface,
    borderTopWidth: 1,
    borderColor: KENAR,
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: karanlik ? 'rgba(255,255,255,0.15)' : colors.background.card },
  sheetTitle: { ...typography.h2, color: colors.text.primary, marginBottom: spacing.xs },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.background.card,
  },
  sheetName: { ...typography.bodyMedium, color: colors.text.primary },

  crisis: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.negative.background,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
  },
  crisisText: { ...typography.caption, fontWeight: '600', color: colors.negative.text, flex: 1 },
  plus: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: ince(0.6) },

  valueBlock: { position: 'absolute', left: 0, top: CY - 90, gap: spacing.sm }, // sayı çemberin ortasına hizalı
  valueLabel: { ...typography.caption, color: colors.text.secondary },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'], letterSpacing: -1.2 },
  cents: { fontSize: 18, lineHeight: 24, fontWeight: '400', color: colors.text.secondary, marginLeft: 2 },
  changePill: {
    alignSelf: 'flex-start',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 4,
  },
  changeText: { ...typography.caption, fontWeight: '600' },

  ctaRow: { flexDirection: 'row', gap: spacing.sm },
  cta: {
    flex: 1.35,
    justifyContent: 'center',
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: VURGU,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.45 : 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  ctaText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.8, color: VURGU_YAZI },
  cta2: {
    flex: 1,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: KART,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: ince(0.3),
  },
  cta2Text: { ...typography.bodyMedium, fontWeight: '600', color: colors.text.primary },
  ctaBadge: { width: 24, height: 24, borderRadius: 12, backgroundColor: VURGU_YAZI, alignItems: 'center', justifyContent: 'center' },
  bubbleLabel: { position: 'absolute', width: BUBBLE + 50, textAlign: 'center', fontSize: 11, fontWeight: '600', color: colors.text.primary },

  listCard: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 2 },
  listTitle: { ...typography.bodyMedium, fontWeight: '700', color: colors.text.primary, paddingTop: spacing.xs },
  listLink: { ...typography.caption, fontWeight: '700', color: VURGU },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  bolumSatir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, marginHorizontal: 4 },
  bolumBaslik: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: VURGU_ACIK },
  tumuHap: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: hexA(VURGU, 0.12), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tumuHapText: { fontSize: 12, fontWeight: '700', color: VURGU_ACIK },
  hSatir: { gap: spacing.sm + 4, paddingVertical: 13 },
  hAyrac: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  hRozet: { position: 'absolute', right: -2, bottom: -2, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: KART },
  hHap: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  hHapText: { fontSize: 12, fontWeight: '800' },
  hTutar: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hBos: { alignItems: 'center', gap: 6, paddingVertical: spacing.lg },
  hBosDaire: { width: 44, height: 44, borderRadius: 22, backgroundColor: hexA(VURGU, 0.14), alignItems: 'center', justifyContent: 'center' },

  tourOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'flex-end', padding: spacing.lg, paddingBottom: 120 },
  tourCard: { backgroundColor: '#0F172A', borderRadius: 20, padding: spacing.lg, gap: spacing.sm },
  tourStep: { fontSize: 12, fontWeight: '600', color: '#94A3B8' },
  tourTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  tourText: { fontSize: 14, lineHeight: 20, color: '#CBD5E1' },
  tourSkip: { fontSize: 14, color: '#94A3B8' },
  tourNext: { height: 40, paddingHorizontal: 20, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tourNextText: { fontSize: 14, fontWeight: '700', color: colors.text.primary },

  cards: { gap: spacing.sm, paddingRight: spacing.lg },
  card: {
    width: 184,
    backgroundColor: KART,
    borderWidth: 1,
    borderColor: KENAR,
    borderRadius: 22,
    padding: spacing.md,
    gap: spacing.md,
  },
  addCard: {
    width: 150,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ince(0.35),
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: spacing.md,
  },
  addCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: ince(0.14), alignItems: 'center', justifyContent: 'center' },
  cardTitle: { ...typography.bodyMedium, color: colors.text.primary },
  changeTag: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  changeTagText: { ...typography.caption, fontWeight: '600' },
  cardPrice: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text.primary, letterSpacing: -0.4 },
  cardCents: { fontSize: 13, lineHeight: 18, color: colors.text.secondary, marginLeft: 1 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md + 2 },
  tile: { width: '33.33%' },
  tilePress: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: 4 },
  tileCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: karanlik ? ince(0.08) : colors.surface,
    borderWidth: 1,
    borderColor: ince(0.2),
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { fontSize: 12, lineHeight: 15, color: colors.text.primary, textAlign: 'center' },

  lessonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  lessonIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  lessonOver: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: VURGU },
  lessonTitle: { ...typography.bodyMedium, color: colors.text.primary, marginTop: 2 },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center', marginTop: spacing.sm },
});
