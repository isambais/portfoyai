import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { type ComponentProps, useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { bildirimApi } from '@/api/bildirim';
import { emirApi, type Pozisyonlar } from '@/api/emir';
import { type PiyasaOzeti, piyasaApi } from '@/api/piyasa';
import { GradientBg } from '@/components/gradient-bg';
import { Appear, GradientButton, Pulse } from '@/components/motion';
import { Notice } from '@/components/notice';
import {
  mockFavorites,
  mockLessons,
  mockUser,
} from '@/data/mock';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, radius, spacing, typography } from '@/theme';
import { formatPct, formatTL, splitMoney } from '@/utils/format';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Her yatırım türünün simgesi (marka logosu yok, kendi simgelerimiz)
const TYPE_ICONS: Record<string, IconName> = {
  'Hisse (BIST)': 'stats-chart',
  'Mevduat / Fon': 'business',
  Altın: 'diamond',
  Döviz: 'cash',
  Nakit: 'wallet',
  Gümüş: 'diamond-outline',
  Emtia: 'flame',
  Kripto: 'logo-bitcoin',
  'Yurt dışı endeks': 'globe',
  Diğer: 'ellipsis-horizontal',
};
const TUR_ETIKET: Record<string, string> = {
  stock: 'Hisse (BIST)', gold: 'Altın', silver: 'Gümüş', fx: 'Döviz', commodity: 'Emtia', crypto: 'Kripto', index: 'Yurt dışı endeks',
};
const TL_KUR = { kod: 'TRY', etiket: 'TL', ad: 'Türk lirası', deger: 1, gun: null };

// Gerçek dağılım: yatırım türlerine göre + nakit; en fazla 4 dilim (kalanlar "Diğer")
function dagilim(poz: Pozisyonlar | null): { label: string; pct: number }[] {
  if (!poz || poz.toplam_deger <= 0) return [{ label: 'Nakit', pct: 100 }];
  const t: Record<string, number> = { Nakit: poz.nakit };
  for (const x of poz.pozisyonlar) t[TUR_ETIKET[x.tur] ?? x.tur] = (t[TUR_ETIKET[x.tur] ?? x.tur] ?? 0) + (x.deger ?? 0);
  const l = Object.entries(t).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const ilk = l.slice(0, 3), kalan = l.slice(3).reduce((s, [, v]) => s + v, 0);
  const son = kalan > 0 ? [...ilk, ['Diğer', kalan] as [string, number]] : ilk;
  return son.map(([label, v]) => ({ label, pct: Math.round((v / poz.toplam_deger) * 100) }));
}

// Kısayollar: alttaki sekmelerde OLMAYAN işler
const SHORTCUTS: { label: string; icon: IconName; href: string }[] = [
  { label: 'Raporlarım', icon: 'document-text-outline', href: '/raporlar' }, // FR-051/052/117 (AI Asistan → AI sekmesinde)
  { label: 'Cüzdan', icon: 'wallet-outline', href: '/cuzdan' }, // UC-13: sanal para + kartlar (demo)
  { label: 'Risk profilim', icon: 'shield-half-outline', href: '/risk' }, // UC-07 (İçgörüler Portföy'de)
  { label: 'Hedeflerim', icon: 'flag-outline', href: '/hedefler' }, // UC-08
  { label: 'Alarmlarım', icon: 'alarm-outline', href: '/alarmlar' }, // UC-37, UC-38
  { label: 'Gerçek hesaplarım', icon: 'business-outline', href: '/hesaplar' }, // UC-15: sadece takip
];

// + menüsü: Ana Sayfa'dan hızlıca yapılacak "ekle / değiştir" işleri
const ADD_MENU: { key: string; label: string; hint: string; icon: IconName; href?: string }[] = [
  { key: 'currency', label: 'Para birimi', hint: 'Değeri TL, $, € ya da reel TL ile gör', icon: 'swap-horizontal' }, // FR-041
  { key: 'deposit', label: 'Sanal para ekle', hint: 'Sanal bakiyene para yatır', icon: 'wallet-outline', href: '/cuzdan' }, // FR-031
  { key: 'trade', label: 'Al / sat işlemi yap', hint: 'Öneriden bağımsız kendi işlemin', icon: 'repeat-outline', href: '/portfoy' }, // UC-54
  { key: 'real', label: 'Gerçek varlık ekle', hint: 'Elindeki altını, dövizi, hisseyi kaydet', icon: 'cube-outline', href: '/portfoy' }, // UC-15
  { key: 'portfolio', label: 'Yeni portföy oluştur', hint: 'Emeklilik, birikim gibi ayrı bir portföy', icon: 'albums-outline', href: '/portfoy-yeni' }, // FR-030
  { key: 'alarm', label: 'Fiyat alarmı kur', hint: 'Bir fiyat eşiği geçince haber ver', icon: 'alarm-outline', href: '/alarmlar' }, // UC-38
];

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

  // ── State: ekranın hafızası ──
  const { liste, secili, sec } = usePortfoyler(); // FR-030: portföyler backend'den
  const [okunmamis, setOkunmamis] = useState(0); // FR-101: gerçek okunmamış bildirim sayısı
  const [piyasa, setPiyasa] = useState<PiyasaOzeti | null>(null); // kurlar, kriz, veri güncelliği
  const [poz, setPoz] = useState<Pozisyonlar | null>(null); // gerçek toplam değer ve dağılım
  useFocusEffect(
    useCallback(() => {
      bildirimApi.listele().then((l) => setOkunmamis(l.okunmamis), () => setOkunmamis(0));
      piyasaApi.ozet().then(setPiyasa, () => setPiyasa(null));
      if (secili) emirApi.pozisyonlar(secili.id).then(setPoz, () => setPoz(null));
      else setPoz(null);
    }, [secili?.id]),
  );
  const kurlar = piyasa?.kurlar ?? [TL_KUR];
  const [sheetOpen, setSheetOpen] = useState(false); // portföy seçici açık mı
  const [hidden, setHidden] = useState(false); // bakiyeyi gizle
  const [currency, setCurrency] = useState('TRY'); // seçili para birimi (FR-041)
  const [menuOpen, setMenuOpen] = useState(false); // + menüsü açık mı
  const [menuPage, setMenuPage] = useState<'main' | 'currency'>('main'); // menünün hangi sayfası

  // Al/sat gelene kadar portföy değeri = nakit, günlük değişim = 0 (sahte rakam gösterilmez)
  const pf = { name: secili?.ad ?? 'Portföy yok', type: secili?.tur === 'gerçek' ? 'Gerçek' : 'Sanal', totalValue: poz?.toplam_deger ?? secili?.nakit ?? 0, dailyChange: 0 };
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
  const [selected, setSelected] = useState('Nakit');
  const sel = allocation.find((a) => a.label === selected) ?? allocation[0];
  const others = allocation.filter((a) => a.label !== sel.label);

  const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }).toUpperCase();

  return (
    <View style={styles.screen}>
      <GradientBg />

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── 1) ÜST SATIR: tarih + yuvarlak butonlar ── */}
          <View style={styles.topBar}>
            <Text style={styles.date}>{today}</Text>
            <View style={styles.row}>
              <Pressable style={styles.circleBtn} onPress={() => router.navigate('/portfoy')}>
                <Ionicons name="time-outline" size={20} color={colors.text.primary} />
              </Pressable>
              <Pressable style={styles.circleBtn} onPress={() => router.push('/bildirimler')} accessibilityLabel="Bildirimler">
                <Ionicons name="notifications-outline" size={20} color={colors.text.primary} />
                {okunmamis > 0 && <View style={styles.redDot} />}
              </Pressable>
              <Pressable style={[styles.circleBtn, styles.avatar]} onPress={() => router.navigate('/profil')}>
                <Text style={styles.avatarText}>{mockUser.firstName[0]}</Text>
              </Pressable>
            </View>
          </View>

          {/* FR-115: kriz varsa başlığın altında küçük kırmızı hap */}
          {piyasa?.kriz && (
            <Pressable style={styles.crisis} onPress={() => router.navigate('/piyasa')}>
              <Ionicons name="alert-circle" size={16} color={colors.negative.text} />
              <Text style={styles.crisisText} numberOfLines={1}>
                {piyasa.kriz}
              </Text>
            </Pressable>
          )}

          {/* ── 3) DEĞER + BALONCUKLAR ──────────────────── */}
          <View style={styles.hero}>
            {/* Koyu hap: seçili tür */}
            <Pressable style={[styles.pill, onCircle(PILL_ANGLE, PILL_W, BUBBLE)]} onPress={() => router.navigate('/portfoy')}>
              <View style={styles.pillIcon}>
                <Ionicons name={TYPE_ICONS[sel.label]} size={16} color={colors.text.inverse} />
              </View>
              <View>
                <Text style={styles.pillText}>%{sel.pct}</Text>
                <Text style={styles.pillSub}>{sel.label}</Text>
              </View>
            </Pressable>

            {/* Diğer türler: yay üzerinde beyaz baloncuklar */}
            {others.map((a, i) => (
              <Pressable
                key={a.label}
                style={[styles.bubble, onCircle(BUBBLE_ANGLES[i], BUBBLE, BUBBLE)]}
                onPress={() => setSelected(a.label)}
                accessibilityLabel={`${a.label} %${a.pct}`}
              >
                <Ionicons name={TYPE_ICONS[a.label]} size={18} color={colors.text.primary} />
              </Pressable>
            ))}
            {/* + : sanal para ekle (FR-031) */}
            <Pressable style={[styles.bubble, styles.plus, onCircle(PLUS_ANGLE, BUBBLE, BUBBLE)]} onPress={openMenu} accessibilityLabel="Ekle ve değiştir">
              <Ionicons name="add" size={22} color={colors.text.primary} />
            </Pressable>

            {/* Sol: toplam değer */}
            <View style={styles.valueBlock}>
              <View style={styles.row}>
                <Pressable style={styles.pfPill} onPress={() => setSheetOpen(true)} hitSlop={6}>
                  <Text style={styles.pfPillText}>{pf.name} ▾</Text>
                </Pressable>
                <Pressable onPress={() => setHidden(!hidden)} hitSlop={10}>
                  <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.text.secondary} />
                </Pressable>
              </View>
              <Text style={styles.valueLabel}>
                Toplam değer ·{' '}
                <Text style={{ color: pf.type === 'Gerçek' ? colors.warning.text : colors.accent.default, fontWeight: '700' }}>
                  {pf.type}
                </Text>
              </Text>
              <View style={styles.valueRow}>
                <Text style={styles.bigNumber}>{total.main}</Text>
                <Text style={styles.cents}>{total.cents}</Text>
              </View>
              {currency === 'TRY' ? (
                <View style={styles.changePill}>
                  <Text style={[styles.changeText, { color: isUp ? colors.positive.text : colors.negative.text }]}>
                    {isUp ? '+' : '−'}
                    {hidden ? '₺•••' : formatTL(Math.abs(pf.dailyChange))} bugün
                  </Text>
                </View>
              ) : (
                <Pressable onPress={() => setCurrency('TRY')} hitSlop={6}>
                  <Text style={styles.valueLabel}>
                    {currency === 'REEL' ? `${piyasa?.reel_baz ?? ''} fiyatlarıyla` : `1 ${cur.kod} = ${formatTL(cur.deger)}`}
                    {'  ·  '}
                    <Text style={styles.backToTL}>TL'ye dön</Text>
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* ── 4) HAP BUTON (FR-033: önce detay/onay) ─── */}
          {/* Renk geçişli, ışık süzülen, gölgesi nefes alan buton; sağ üstte "yeni öneri" noktası atar */}
          <Appear index={3} style={{ alignSelf: 'flex-start' }}>
            <GradientButton
              label="ÖNERİYİ İNCELE"
              breathe
              style={{ minWidth: 220 }}
              icon={<Ionicons name="sparkles" size={18} color="#FFFFFF" />}
              onPress={() => secili && router.push({ pathname: '/oneri/[id]', params: { id: secili.id } })}
            />
            <View style={{ position: 'absolute', top: 6, right: 14 }} pointerEvents="none">
              <Pulse color="#FDE68A" />
            </View>
          </Appear>

          {/* ── 5) YANA KAYAN KARTLAR (FR-048 favoriler) ── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
            {mockFavorites.map((f) => {
              const up = f.changePct >= 0;
              const price = splitMoney(f.price);
              return (
                <View key={f.asset} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{f.asset}</Text>
                    <Ionicons name="arrow-forward" size={18} color={colors.text.primary} />
                  </View>
                  <View style={[styles.changeTag, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                    <Text style={[styles.changeTagText, { color: up ? colors.positive.text : colors.negative.text }]}>
                      {up ? '↑' : '↓'} {formatPct(Math.abs(f.changePct))}
                    </Text>
                  </View>
                  <View style={styles.valueRow}>
                    <Text style={styles.cardPrice}>{price.main}</Text>
                    <Text style={styles.cardCents}>{price.cents}</Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {/* ── GÜNÜN KARTI (UC-34): Öğren artık buradan açılıyor ── */}
          <Pressable style={styles.lessonCard} onPress={() => router.push('/ogren')}>
            <View style={styles.lessonIcon}>
              <Ionicons name="bulb" size={20} color={colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lessonOver}>GÜNÜN KARTI · 1 DK</Text>
              <Text style={styles.lessonTitle}>{mockLessons[0].title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
          </Pressable>

          {/* Diğer uyarılar (FR-092, FR-017): sadece gerekirse */}
          {piyasa?.veri_eski && <Notice variant="warning" message="Veriler güncel değil: son fiyat günü eski. Günlük güncellemeyi çalıştır." />}

          {/* ── 6) KISAYOLLAR ───────────────────────────── */}
          <View style={styles.grid}>
            {SHORTCUTS.map((sc) => (
              <Pressable key={sc.label} style={styles.tile} onPress={() => router.navigate(sc.href as never)}>
                {/* FR-017: test çözülmediyse hatırlatma artık kısayolun üstünde küçük bir rozet */}
                {sc.href === '/risk' && !mockUser.riskTestCompleted && (
                  <View style={styles.tileBadge}>
                    <Text style={styles.tileBadgeText}>Çöz</Text>
                  </View>
                )}
                <Ionicons name={sc.icon} size={22} color={colors.accent.default} />
                <Text style={styles.tileText} numberOfLines={2}>
                  {sc.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* ── 7) ALT BİLGİ: FR-091, FR-094, NFR-058 ──── */}
          <Text style={styles.footer}>
            Gün sonu fiyatlarıdır, anlık değildir.{'\n'}
            Son güncelleme: {piyasa?.son_guncelleme ? new Date(piyasa.son_guncelleme).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
            {piyasa?.son_fiyat_gunu ? ` · son fiyat günü ${new Date(piyasa.son_fiyat_gunu).toLocaleDateString('tr-TR')}` : ''} · Kaynak: Yahoo Finance, TCMB EVDS
            {'\n'}Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.
          </Text>
        </ScrollView>
      </SafeAreaView>

      {/* + menüsü: iki sayfalı (ana liste / para birimleri) */}
      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setMenuOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />

          {menuPage === 'main' ? (
            <>
              <Text style={styles.sheetTitle}>Ne yapmak istersin?</Text>
              {ADD_MENU.map((m) => (
                <Pressable
                  key={m.key}
                  style={styles.sheetRow}
                  onPress={() => {
                    if (m.key === 'currency') return setMenuPage('currency');
                    setMenuOpen(false);
                    if (m.href) router.navigate(m.href as never);
                  }}
                >
                  <View style={styles.menuIcon}>
                    <Ionicons name={m.icon} size={20} color={colors.accent.default} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetName}>{m.label}</Text>
                    <Text style={styles.valueLabel}>{m.key === 'currency' ? `Şu an: ${cur.ad}` : m.hint}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
                </Pressable>
              ))}
            </>
          ) : (
            <>
              <Pressable style={styles.row} onPress={() => setMenuPage('main')} hitSlop={8}>
                <Ionicons name="arrow-back" size={20} color={colors.text.primary} />
                <Text style={styles.sheetTitle}>Para birimi</Text>
              </Pressable>
              {kurlar.map((c) => (
                <Pressable
                  key={c.kod}
                  style={styles.sheetRow}
                  onPress={() => {
                    setCurrency(c.kod);
                    setMenuOpen(false);
                  }}
                >
                  <Text style={[styles.sheetName, { width: 64 }]}>{c.etiket}</Text>
                  <Text style={[styles.valueLabel, { flex: 1 }]}>{c.ad}</Text>
                  {currency === c.kod && <Ionicons name="checkmark-circle" size={22} color={colors.accent.default} />}
                </Pressable>
              ))}
            </>
          )}
        </View>
      </Modal>

      {/* FR-030: portföy seçici, alttan açılan sayfa */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setSheetOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Portföylerin</Text>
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
                  {x.tur === 'gerçek' ? 'Gerçek' : 'Sanal'} · {hidden ? '₺•••••' : formatTL(x.nakit)}
                </Text>
              </View>
              {x.id === secili?.id && <Ionicons name="checkmark-circle" size={22} color={colors.accent.default} />}
            </Pressable>
          ))}
          <Pressable
            style={styles.sheetRow}
            onPress={() => {
              setSheetOpen(false);
              router.push('/portfoy-yeni');
            }}
          >
            <Ionicons name="add-circle-outline" size={22} color={colors.accent.default} />
            <Text style={[styles.sheetName, { color: colors.accent.default }]}>Yeni portföy oluştur</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  redDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.negative.icon,
  },
  avatar: { backgroundColor: colors.primary.default },
  avatarText: { ...typography.bodyMedium, color: colors.text.inverse },

  headline: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary, marginTop: spacing.md },

  hero: { height: CY + R + BUBBLE / 2 + 8, marginTop: spacing.sm },
  pill: {
    position: 'absolute',
    width: PILL_W,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary.pressed,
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
  pillText: { fontSize: 17, lineHeight: 20, fontWeight: '600', fontStyle: 'italic', color: colors.text.inverse },
  pillSub: { fontSize: 11, lineHeight: 13, color: 'rgba(255,255,255,0.7)' },
  bubble: {
    position: 'absolute',
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(30,41,59,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pfPill: { backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: spacing.sm + 4, paddingVertical: 4 },
  pfPillText: { ...typography.caption, fontWeight: '700', color: colors.text.primary },


  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.accent.light,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backToTL: { color: colors.accent.default, fontWeight: '700' },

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
  sheetTitle: { ...typography.h2, color: colors.text.primary, marginBottom: spacing.xs },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.card,
  },
  sheetName: { ...typography.bodyMedium, color: colors.text.primary },

  crisis: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.negative.background,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  crisisText: { ...typography.caption, fontWeight: '600', color: colors.negative.text, flexShrink: 1 },
  plus: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.text.secondary },

  valueBlock: { position: 'absolute', left: 0, top: CY - 90, gap: spacing.sm }, // sayı çemberin ortasına hizalı
  valueLabel: { ...typography.caption, color: colors.text.secondary },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, fontWeight: '400', color: colors.text.secondary, marginLeft: 2 },
  changePill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.text.secondary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  changeText: { ...typography.caption, fontWeight: '600' },

  cta: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(30,41,59,0.08)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  ctaText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },

  cards: { gap: spacing.sm, paddingRight: spacing.lg },
  card: {
    width: 160,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardTitle: { ...typography.bodyMedium, color: colors.text.primary },
  changeTag: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  changeTagText: { ...typography.caption, fontWeight: '600' },
  cardPrice: { fontSize: 26, lineHeight: 30, fontWeight: '300', color: colors.text.primary },
  cardCents: { fontSize: 13, lineHeight: 18, color: colors.text.secondary, marginLeft: 1 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    width: '31.5%',
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    gap: spacing.sm,
  },
  tileBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: colors.negative.icon, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  tileBadgeText: { fontSize: 9, fontWeight: '800', color: '#FFFFFF' },
  tileText: { ...typography.caption, fontWeight: '600', color: colors.text.primary, textAlign: 'center' },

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
  lessonOver: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: colors.accent.default },
  lessonTitle: { ...typography.bodyMedium, color: colors.text.primary, marginTop: 2 },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center', marginTop: spacing.sm },
});
