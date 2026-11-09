import Ionicons from '@expo/vector-icons/Ionicons';
import { useId, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GradientBg } from '@/components/gradient-bg';
import { AddPayCard, PayCard } from '@/components/pay-card';
import { ScreenHeader } from '@/components/screen-header';
import { mockAutoDeposit, mockPortfolio, mockSavedCards, mockWalletHistory } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL0, splitMoney } from '@/utils/format';

const AMOUNTS = [1000, 5000, 10000, 25000];
const MAX_AMOUNT = 1_000_000; // tek seferde en fazla ₺1.000.000 (gerçekçi sınır)

// UC-13: sanal cüzdan (FR-031, FR-032) + Kartlarım (gelecek özellik demosu)
export default function WalletScreen() {
  const [balance, setBalance] = useState(mockPortfolio.totalValue);
  const [history, setHistory] = useState(mockWalletHistory);
  // Tutarı yazı olarak tutuyoruz (kullanıcı yazıyor), sayıyı ondan türetiyoruz
  const [amountText, setAmountText] = useState('5000');
  const amount = Number(amountText) || 0;
  const tooBig = amount > MAX_AMOUNT;
  const valid = amount > 0 && !tooBig;
  const [cards, setCards] = useState(mockSavedCards);
  const [cardSheet, setCardSheet] = useState(false);
  // Android'de SVG'nin "100%" boyutu güvenilir değil → kartın gerçek boyutunu ölçüp veriyoruz
  const [cardSize, setCardSize] = useState({ w: 0, h: 0 });
  const gradId = 'vcard' + useId().replace(/:/g, '');

  const b = splitMoney(balance);

  // FR-031: tek seferlik sanal para ekle → bakiyeye yansır ve geçmişe yazılır
  const addVirtual = () => {
    if (!valid) return;
    setBalance(balance + amount);
    setHistory([{ date: 'Bugün', amount, note: 'Tek seferlik ekleme' }, ...history]);
  };

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Cüzdan" />

          {/* ── SANAL KART ─────────────────────────────── */}
          <View
            style={styles.vcard}
            onLayout={(e) => setCardSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          >
            <Svg width={cardSize.w} height={cardSize.h} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#1E1B4B" />
                  <Stop offset="1" stopColor="#4F46E5" />
                </LinearGradient>
              </Defs>
              <Rect width={cardSize.w} height={cardSize.h} rx={20} fill={`url(#${gradId})`} />
            </Svg>
            <View style={styles.rowBetween}>
              <Text style={styles.vcardBrand}>PortföyAI</Text>
              <View style={styles.vcardTag}>
                <Text style={styles.vcardTagText}>SANAL</Text>
              </View>
            </View>
            <Text style={styles.vcardLabel}>Sanal bakiye</Text>
            <View style={styles.valueRow}>
              <Text style={styles.vcardNumber}>{b.main}</Text>
              <Text style={styles.vcardCents}>{b.cents}</Text>
            </View>
            <Text style={styles.vcardNote}>Gerçek para değildir · Sadece öğrenme ve deneme içindir</Text>
          </View>

          {/* ── SANAL PARA EKLE (FR-031) ───────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Sanal para ekle</Text>
            {/* İstediğin tutarı yaz: sadece rakam kabul edilir, binlik nokta otomatik */}
            <View style={[styles.amountBox, tooBig && { borderColor: colors.negative.text }]}>
              <Text style={styles.amountPrefix}>₺</Text>
              <TextInput
                style={styles.amountInput}
                value={amountText ? new Intl.NumberFormat('tr-TR').format(amount) : ''}
                onChangeText={(t) => setAmountText(t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.text.secondary}
                maxLength={11}
              />
              {amountText !== '' && (
                <Pressable onPress={() => setAmountText('')} hitSlop={10}>
                  <Ionicons name="close-circle" size={22} color={colors.text.secondary} />
                </Pressable>
              )}
            </View>
            {tooBig && <Text style={styles.error}>Tek seferde en fazla {formatTL0(MAX_AMOUNT)} ekleyebilirsin.</Text>}
            <Text style={styles.caption}>ya da hızlı seç:</Text>
            <View style={styles.chips}>
              {AMOUNTS.map((a) => (
                <Pressable key={a} onPress={() => setAmountText(String(a))} style={[styles.chip, amount === a && styles.chipActive]}>
                  <Text style={[styles.chipText, amount === a && { color: colors.text.inverse }]}>{formatTL0(a)}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={[styles.primaryPill, !valid && styles.disabled]} onPress={addVirtual} disabled={!valid}>
              <Text style={styles.primaryPillText}>{valid ? `${formatTL0(amount)} SANAL PARA EKLE` : tooBig ? 'TUTAR ÇOK BÜYÜK' : 'TUTAR GİR'}</Text>
            </Pressable>
            <Text style={styles.caption}>Eklenen para bir sonraki öneride portföyüne dağıtılır.</Text>
          </View>

          {/* ── OTOMATİK PLAN (FR-032) ─────────────────── */}
          <View style={[styles.glass, styles.rowCard]}>
            <View style={styles.iconCircle}>
              <Ionicons name="repeat" size={18} color={colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>
                Her ayın {mockAutoDeposit.day}'inde {formatTL0(mockAutoDeposit.amount)}
              </Text>
              <Text style={styles.caption}>Sonraki: {mockAutoDeposit.next}</Text>
            </View>
            <Text style={styles.link}>Düzenle</Text>
          </View>

          {/* ── KARTLARIM (GELECEK ÖZELLİK · DEMO) ─────── */}
          <View style={styles.glass}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>Kartlarım</Text>
              <View style={styles.demoTag}>
                <Text style={styles.demoTagText}>GELECEK ÖZELLİK · DEMO</Text>
              </View>
            </View>
            <Text style={styles.caption}>
              Uygulama gerçekten yayınlansaydı kartla para yükleme böyle çalışırdı. Şu an gerçek ödeme yapılmaz.
            </Text>
            {/* yatay kart şeridi: kartlar + sonda "Kart ekle" */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cardStrip}
              style={styles.cardStripOuter}
            >
              {cards.map((c, i) => (
                <PayCard key={c.id} index={i} label={c.label} last4={c.last4} expiry={c.expiry} loaded={c.loaded} />
              ))}
              <Pressable onPress={() => setCardSheet(true)}>
                <AddPayCard />
              </Pressable>
            </ScrollView>
            <Text style={styles.caption}>Kartın banka bakiyesini göremeyiz; kartta yazan, o kartla yüklediğin toplam.</Text>
            <View style={[styles.ghostPill, styles.disabled]}>
              <Ionicons name="card-outline" size={16} color={colors.text.primary} />
              <Text style={styles.ghostPillText}>KARTLA YÜKLE</Text>
            </View>
          </View>

          {/* ── GEÇMİŞ ─────────────────────────────────── */}
          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Eklenen paralar</Text>
            {history.map((h, i) => (
              <View key={i} style={styles.rowBetween}>
                <View>
                  <Text style={styles.body}>{h.note}</Text>
                  <Text style={styles.caption}>{h.date}</Text>
                </View>
                <Text style={[styles.bodyMedium, { color: colors.positive.text }]}>+{formatTL0(h.amount)}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>

      {/* ── KART EKLE: gerçek dünyadaki doğru akış (tokenizasyon) ── */}
      <Modal visible={cardSheet} transparent animationType="slide" onRequestClose={() => setCardSheet(false)}>
        <Pressable style={styles.overlay} onPress={() => setCardSheet(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.cardHeading}>Kart nasıl eklenir?</Text>
          {[
            ['lock-closed-outline', 'Lisanslı ödeme kuruluşunun güvenli sayfası açılır.'],
            ['card-outline', 'Kart bilgilerini o sayfaya girersin. PortföyAI kart numaranı hiç görmez.'],
            ['key-outline', 'Bize sadece son 4 hane ve bir "token" döner. Ödemeler bu token ile yapılır.'],
            ['business-outline', 'Para, lisanslı aracı kurumdaki hesabına gider. PortföyAI parayı tutmaz.'],
          ].map(([icon, text], i) => (
            <View key={i} style={styles.step}>
              <View style={styles.iconCircle}>
                <Ionicons name={icon as 'key-outline'} size={18} color={colors.accent.default} />
              </View>
              <Text style={[styles.body, { flex: 1 }]}>{text}</Text>
            </View>
          ))}
          <Pressable
            style={styles.primaryPill}
            onPress={() => {
              setCards([...cards, { id: `tok_demo_${cards.length + 1}`, label: 'Kredi kartı', last4: '1881', expiry: '11/30', loaded: 0 }]);
              setCardSheet(false);
            }}
          >
            <Text style={styles.primaryPillText}>DEMO KART EKLE</Text>
          </Pressable>
          <Text style={styles.caption}>Demo: gerçek kart bilgisi istenmez, örnek bir kart eklenir.</Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  vcard: { height: 190, borderRadius: 20, backgroundColor: '#312E81', padding: spacing.lg, justifyContent: 'space-between', overflow: 'hidden' },
  vcardBrand: { ...typography.bodyMedium, color: colors.text.inverse, letterSpacing: 0.5 },
  vcardTag: { flexShrink: 0, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  vcardTagText: { ...typography.caption, fontWeight: '700', color: colors.text.inverse, letterSpacing: 1 },
  vcardLabel: { ...typography.caption, color: 'rgba(255,255,255,0.7)' },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  vcardNumber: { fontSize: 36, lineHeight: 42, fontWeight: '300', color: colors.text.inverse },
  vcardCents: { fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.7)', marginLeft: 2 },
  vcardNote: { fontSize: 11, color: 'rgba(255,255,255,0.7)' },

  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  amountPrefix: { fontSize: 28, fontWeight: '300', color: colors.text.secondary },
  amountInput: { flex: 1, fontSize: 32, fontWeight: '300', color: colors.text.primary, paddingVertical: 4, outlineWidth: 0 },
  error: { ...typography.caption, color: colors.negative.text },
  chips: { flexDirection: 'row', gap: spacing.xs },
  chip: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: colors.edge, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 8 },
  chipActive: { backgroundColor: colors.primary.pressed, borderColor: colors.primary.pressed },
  chipText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  primaryPill: { backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: spacing.md, alignItems: 'center' },
  primaryPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.inverse },
  ghostPill: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(30,41,59,0.08)',
    borderRadius: radius.full,
    paddingVertical: spacing.sm + 4,
  },
  ghostPillText: { ...typography.caption, fontWeight: '700', letterSpacing: 0.5, color: colors.text.primary },
  disabled: { opacity: 0.4 },
  iconCircle: { width: 36, height: 36, borderRadius: radius.full, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  demoTag: { backgroundColor: colors.warning.background, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  demoTagText: { fontSize: 10, fontWeight: '700', color: colors.warning.text, letterSpacing: 0.5 },
  cardStripOuter: { marginHorizontal: -spacing.md },
  cardStrip: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 4 },
  savedCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.md },

  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: radius.lg + 8, borderTopRightRadius: radius.lg + 8, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.background.card },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
