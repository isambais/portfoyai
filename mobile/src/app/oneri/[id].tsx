import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { gunYaz, type ModelBilgisi, type Oneri, type OneriDurumu, oneriApi, retNedeni, yuzde } from '@/api/oneri';
import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { RejectSheet } from '@/components/reject-sheet';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL, splitMoney } from '@/utils/format';

// FR-043 + NFR-053: korelasyon sayısı → sade cümle
const korelasyonCumlesi = (v: number) =>
  v >= 0.5
    ? 'Son bir yılda çoğu zaman benzer yönde hareket etmiş.'
    : v >= 0.2
      ? 'Zaman zaman benzer yönde hareket etmiş.'
      : v > -0.2
        ? 'Birbirinden büyük ölçüde bağımsız hareket etmiş.'
        : 'Çoğu zaman ters yönde hareket etmiş.';
const pct = (v: number) => `%${(v * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;

// Öneri detayı (UC-20, FR-053 – FR-057, FR-130). Rota parametresi: PORTFÖY id — her portföyün tek güncel önerisi var.
const MAX_WEIGHT = 40; // FR-053
const ESIK = 0.05; // bu kadar puandan az değişen "değişmeyen" sayılır

const DURUM: Record<Exclude<OneriDurumu, 'bekliyor'>, { icon: React.ComponentProps<typeof Ionicons>['name']; fg: string; bg: string; text: string }> = {
  onaylandı: { icon: 'checkmark-circle', fg: colors.positive.text, bg: colors.positive.background, text: 'Bu öneriyi onayladın.' },
  düzenlendi: { icon: 'options', fg: colors.warning.text, bg: colors.warning.background, text: 'Bu öneriyi düzenleyerek uyguladın.' },
  reddedildi: { icon: 'close-circle', fg: colors.negative.text, bg: colors.negative.background, text: 'Bu öneriyi reddettin. Portföyün değişmedi.' },
  'süresi doldu': { icon: 'time', fg: colors.text.secondary, bg: colors.background.card, text: 'Yeni öneri geldiği ya da model değiştiği için bu önerinin süresi doldu.' },
};

function baslik(r: Oneri): string {
  const al = r.agirliklar.filter((w) => w.oneri - w.onceki > ESIK).length;
  if (r.nakit_onceki >= 50) return `Nakdini ${al} yatırıma dağıt`;
  const en = [...r.agirliklar].sort((a, b) => Math.abs(b.oneri - b.onceki) - Math.abs(a.oneri - a.onceki))[0];
  if (!en) return 'Dağılımını güncelle';
  return `${en.varlik} payını ${en.oneri > en.onceki ? 'artır' : 'azalt'}: ${yuzde(en.onceki)} → ${yuzde(en.oneri)}`;
}

export default function RecommendationDetailScreen() {
  const { id: pid } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<Oneri | null>(null);
  const [model, setModel] = useState<ModelBilgisi | null>(null);
  const [modeller, setModeller] = useState<ModelBilgisi[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [mesgul, setMesgul] = useState(false);

  const yukle = useCallback(() => {
    if (!pid) return;
    setHata(null);
    Promise.all([oneriApi.guncel(pid), oneriApi.model(pid), oneriApi.modeller(pid)]).then(
      ([o, m, ms]) => {
        setR(o);
        setModel(m);
        setModeller(ms);
        setYukleniyor(false);
      },
      (e) => {
        setHata(hataMetni(e));
        setYukleniyor(false);
      },
    );
  }, [pid]);
  useFocusEffect(yukle);

  async function reject(etiket: string | null) {
    if (!r || !pid) return;
    setRejectOpen(false);
    const { neden, not } = retNedeni(etiket);
    try {
      setR(await oneriApi.reddet(pid, r.id, neden, not));
    } catch (e) {
      Alert.alert('Reddedilemedi', hataMetni(e));
    }
  }

  function modelDegistir(m: ModelBilgisi) {
    if (!pid || m.kod === model?.kod) return;
    const uyari = [
      m.yayinda ? null : `${m.ad} deneysel: doğrulamada klasik modelleri geçemedi.`,
      m.hazir ? null : 'Bu model uygulamada henüz öneri üretmiyor.',
      r?.durum === 'bekliyor' ? 'Bekleyen önerinin süresi dolacak.' : null,
    ].filter(Boolean).join('\n');
    Alert.alert(`${m.ad} modeline geç?`, uyari || 'Bundan sonraki öneriler bu modelden gelecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Geç',
        onPress: async () => {
          setMesgul(true);
          try {
            setModel(await oneriApi.modelSec(pid, m.kod));
            yukle();
          } catch (e) {
            Alert.alert('Model değiştirilemedi', hataMetni(e));
          } finally {
            setMesgul(false);
          }
        },
      },
    ]);
  }

  const changed = r ? r.agirliklar.filter((w) => Math.abs(w.oneri - w.onceki) > ESIK) : [];
  const unchanged = r ? r.agirliklar.filter((w) => Math.abs(w.oneri - w.onceki) <= ESIK && w.oneri > 0) : [];
  const devir = r ? (r.agirliklar.reduce((s, w) => s + Math.abs(w.oneri - w.onceki), 0) + Math.abs(r.nakit_oneri - r.nakit_onceki)) / 2 : 0;
  const masraf = splitMoney(r?.tahmini_maliyet ?? 0);
  const total = r ? r.agirliklar.reduce((s, w) => s + w.oneri, 0) : 0;
  const maxWeight = r ? Math.max(0, ...r.agirliklar.map((w) => w.oneri)) : 0;
  const durum = r && r.durum !== 'bekliyor' ? DURUM[r.durum] : null;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* ── ÜST SATIR: geri + model durumu ─────────────── */}
          <View style={styles.topBar}>
            <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel="Geri">
              <Ionicons name="arrow-back" size={20} color={colors.text.primary} />
            </Pressable>
            {model && (
              <View style={[styles.pillTag, { backgroundColor: model.yayinda ? colors.positive.background : colors.warning.background }]}>
                <Text style={[styles.pillTagText, { color: model.yayinda ? colors.positive.text : colors.warning.text }]}>
                  {model.yayinda ? 'Demo modeli' : 'Deneysel model'}
                </Text>
              </View>
            )}
          </View>

          {yukleniyor && <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.xl }} />}
          {hata && <Notice variant="danger" message={hata} />}

          {/* ── ÖNERİ YOK ─────────────────────────────── */}
          {!yukleniyor && !hata && !r && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Henüz öneri yok</Text>
              <Text style={styles.body}>
                Model, her işlem gününün fiyatları güncellendikten sonra yeni bir dağılım hesaplar.
              </Text>
              <Notice variant="info" message="Öneri için portföyünde fiyatı olan en az 3 yatırım olmalı: bir yatırıma en fazla %40 ayrılabilir." />
              <Pressable style={styles.ghostPill} onPress={() => router.push({ pathname: '/portfoy-varliklar', params: { id: pid } })}>
                <Text style={styles.ghostPillText}>VARLIKLARI DÜZENLE</Text>
                <Ionicons name="options-outline" size={18} color={colors.text.primary} />
              </Pressable>
              <Text style={styles.caption}>Değişiklikten sonra öneri, bir sonraki günlük güncellemede üretilir.</Text>
            </View>
          )}

          {r && (
            <>
              {/* ── BÜYÜK CÜMLE + NEDEN (FR-057) ─────────── */}
              <Text style={styles.overline}>ÖNERİ · {gunYaz(r.tarih).toUpperCase()} VERİSİYLE</Text>
              <Text style={styles.headline}>{baslik(r)}</Text>
              <Text style={styles.lead}>{r.aciklama}</Text>
              {!r.model.yayinda && <Notice variant="warning" message="Bu öneri deneysel bir modelden geliyor." />}
              {r.model.yayinda && r.model.dogrulama_usd_sharpe === null && r.model.not && (
                <Notice variant="info" message={r.model.not} />
              )}
              {r.kucuk_degisiklik && <Notice variant="info" message="Önerilen dağılım mevcut dağılımına yakın. İşlem maliyetini kontrol et." />}
              {r.varsayilan_profil && (
                <Pressable onPress={() => router.push('/risk')}>
                  <Notice variant="info" message="Varsayılan Dengeli profil kullanıldı. Profilini belirlemek için risk testini çöz." />
                </Pressable>
              )}

              {/* ── MASRAF (FR-060) ───────────────────────── */}
              <View style={styles.hero}>
                <Text style={styles.label}>Uygularsan tahmini masraf · komisyon + kayma</Text>
                <View style={styles.valueRow}>
                  <Text style={styles.bigNumber}>{masraf.main}</Text>
                  <Text style={styles.cents}>{masraf.cents}</Text>
                </View>
                <View style={styles.row}>
                  <View style={styles.outlinePill}>
                    <Text style={styles.outlinePillText}>Portföyün {yuzde(devir)}'i yer değiştirir</Text>
                  </View>
                  <View style={styles.outlinePill}>
                    <Text style={styles.outlinePillText}>Nakit {yuzde(r.nakit_onceki)} → {yuzde(r.nakit_oneri)}</Text>
                  </View>
                </View>
                <Text style={styles.caption}>Model getiri vaat etmez; geçmiş sonuçlar geleceği garanti etmez. Zarar da edebilirsin.</Text>
              </View>

              {/* ── DEĞİŞENLER (FR-056) ─────────────────────── */}
              {changed.length > 0 && <Text style={styles.sectionTitle}>Değişenler</Text>}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
                {changed.map((w) => {
                  const up = w.oneri > w.onceki;
                  return (
                    <View key={w.varlik} style={styles.card}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{w.varlik}</Text>
                      <Text style={styles.caption} numberOfLines={1}>{w.ad}</Text>
                      <View style={[styles.tag, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                        <Text style={[styles.tagText, { color: up ? colors.positive.text : colors.negative.text }]}>
                          {up ? '↑ +' : '↓ −'}
                          {Math.abs(w.oneri - w.onceki).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} puan
                        </Text>
                      </View>
                      <Text style={styles.cardBig}>{yuzde(w.oneri)}</Text>
                      <Text style={styles.caption}>şu an {yuzde(w.onceki)}</Text>
                    </View>
                  );
                })}
              </ScrollView>

              {unchanged.length > 0 && (
                <View style={styles.glass}>
                  <Text style={styles.label}>Değişmeyenler</Text>
                  <View style={styles.chips}>
                    {unchanged.map((w) => (
                      <View key={w.varlik} style={styles.chip}>
                        <Text style={styles.chipText}>{w.varlik} {yuzde(w.oneri)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* ── NEDEN BU DAĞILIM? (FR-057, gerçek veri) ── */}
              {r.ayrinti?.varliklar && r.ayrinti.portfoy && (
                <View style={styles.glass}>
                  <Text style={styles.cardHeading}>Neden bu dağılım?</Text>
                  <Text style={styles.caption}>
                    Son 1 yılın verisiyle: her yatırımın yıllık getirisi ve dalgalanması. Çubuk, portföyün toplam riskinin ne kadarının o
                    yatırımdan geldiğini gösterir. Model, aldığın risk başına getiriyi en yüksek yapan karışımı seçer.
                  </Text>
                  {r.ayrinti.varliklar.map((v) => (
                    <View key={v.varlik} style={{ gap: 4 }}>
                      <View style={styles.row}>
                        <Text style={[styles.bodyMedium, { flex: 1 }]}>
                          {v.varlik} · {pct(v.agirlik)}
                        </Text>
                        <Text style={[styles.caption, { color: v.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>
                          getiri {v.getiri >= 0 ? '+' : ''}
                          {pct(v.getiri)}
                        </Text>
                        <Text style={styles.caption}>dalga {pct(v.oynaklik)}</Text>
                      </View>
                      <View style={styles.bar}>
                        <View style={[styles.barFill, { width: `${Math.min(100, Math.max(2, v.risk_katkisi * 100))}%` }]} />
                      </View>
                      <Text style={styles.caption}>riskin {pct(v.risk_katkisi)}'i</Text>
                    </View>
                  ))}
                  <View style={styles.row}>
                    <View style={styles.outlinePill}>
                      <Text style={styles.outlinePillText}>Portföy: yıllık getiri {pct(r.ayrinti.portfoy.getiri)}</Text>
                    </View>
                    <View style={styles.outlinePill}>
                      <Text style={styles.outlinePillText}>dalgalanma {pct(r.ayrinti.portfoy.oynaklik)}</Text>
                    </View>
                  </View>
                  <Text style={styles.caption}>Bunlar geçmiş 1 yılın ortalamalarıdır, gelecek için tahmin değildir.</Text>
                </View>
              )}
              {r.ayrinti?.korelasyon && r.ayrinti.korelasyon.length > 0 && (
                <View style={styles.glass}>
                  <Text style={styles.cardHeading}>Yatırımların birbirini nasıl etkiliyor?</Text>
                  <Text style={styles.caption}>Farklı yönde hareket eden yatırımlara sahip olmak riskini dağıtır.</Text>
                  {r.ayrinti.korelasyon.map((c) => (
                    <View key={c.a + c.b} style={styles.pair}>
                      <Text style={styles.bodyMedium}>
                        {c.a} · {c.b}
                      </Text>
                      <Text style={styles.body}>{korelasyonCumlesi(c.r)}</Text>
                    </View>
                  ))}
                </View>
              )}
              {r.ayrinti && r.ayrinti.yontem !== 'optimizasyon' && (
                <Notice variant="info" message={r.ayrinti.yontem === 'risk_yakinsamadi'
                  ? 'Düşük oynaklık hesabı yakınsamadı. Öneride temel dağılım kullanıldı.'
                  : 'Yeterli veri ya da geçerli optimizasyon sonucu olmadığı için eşit ağırlık kullanıldı.'} />
              )}

              {/* ── DETAYLAR ─────────────────────────────── */}
              <Pressable style={styles.ghostPill} onPress={() => setShowDetails(!showDetails)}>
                <Text style={styles.ghostPillText}>DETAYLARI İNCELE</Text>
                <Ionicons name={showDetails ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.primary} />
              </Pressable>
              {showDetails && (
                <View style={styles.glass}>
                  <Text style={styles.cardHeading}>Teknik bilgiler</Text>
                  <Text style={styles.caption}>
                    Model {r.model.ad} ({r.model.kod}) · Ağırlık toplamı {yuzde(total)} · En yüksek {yuzde(maxWeight)} (sınır %{MAX_WEIGHT})
                  </Text>
                  <Text style={styles.caption}>
                    Yöntem: son 252 işlem gününün günlük getirileri; Ledoit-Wolf kovaryansı; risk başına getiriyi (Sharpe) en yüksek yapan,
                    tek varlığı en fazla %40 olan dağılım. Masraf: komisyon %0,2 + kayma %0,05.
                  </Text>
                  <Text style={styles.caption}>Öneri no: {r.id}</Text>
                </View>
              )}

              {/* ── BUTONLAR (FR-033, FR-130) / DURUM (FR-131) ─ */}
              {r.durum === 'bekliyor' ? (
                <>
                  <Pressable style={styles.primaryPill} onPress={() => router.push({ pathname: '/onay/[id]', params: { id: pid } })}>
                    <Text style={styles.primaryPillText}>ÖNERİYİ UYGULA</Text>
                  </Pressable>
                  <Pressable style={styles.rejectBtn} onPress={() => setRejectOpen(true)}>
                    <Ionicons name="close-circle-outline" size={18} color={colors.negative.text} />
                    <Text style={styles.rejectText}>Bu öneriyi reddet</Text>
                  </Pressable>
                </>
              ) : (
                durum && (
                  <View style={[styles.banner, { backgroundColor: durum.bg }]}>
                    <View style={styles.row}>
                      <Ionicons name={durum.icon} size={22} color={durum.fg} />
                      <Text style={[styles.bodyMedium, { color: durum.fg, flex: 1 }]}>{durum.text}</Text>
                    </View>
                    {r.durum === 'onaylandı' && (
                      <Text style={styles.body}>
                        {r.gerceklesme_gunu
                          ? `${gunYaz(r.gerceklesme_gunu)} kapanış fiyatlarıyla uygulandı.`
                          : 'Bir sonraki işlem gününün kapanış fiyatlarıyla uygulanacak.'}
                      </Text>
                    )}
                  </View>
                )
              )}
            </>
          )}

          {/* ── MODEL SEÇİMİ (FR-028, NFR-032) ─────────── */}
          {modeller.length > 0 && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Öneriyi hangi model yapsın?</Text>
              {modeller.map((m) => {
                const on = m.kod === model?.kod;
                return (
                  <Pressable key={m.kod} style={[styles.modelRow, on && styles.modelRowOn]} onPress={() => modelDegistir(m)} disabled={mesgul}>
                    <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={colors.text.primary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.bodyMedium}>
                        {m.ad} {m.yayinda ? '· Yayında' : '· Deneysel'}
                      </Text>
                      <Text style={styles.caption}>
                        {m.dogrulama_usd_sharpe != null ? `Doğrulama dönemi Sharpe (USD): ${m.dogrulama_usd_sharpe.toLocaleString('tr-TR')}` : ''}
                        {m.not ? `\n${m.not}` : ''}
                        {!m.hazir ? '\nHenüz öneri üretmiyor.' : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <Text style={styles.footer}>Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
      <RejectSheet visible={rejectOpen} onClose={() => setRejectOpen(false)} onReject={reject} />
    </View>
  );
}

const GLASS = 'rgba(255,255,255,0.75)';
const EDGE = 'rgba(30,41,59,0.06)';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  circleBtn: { width: 40, height: 40, borderRadius: radius.full, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pillTag: { borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 6 },
  pillTagText: { ...typography.caption, fontWeight: '700' },
  overline: { ...typography.caption, letterSpacing: 0.8, color: colors.text.secondary, marginTop: spacing.sm },
  headline: { fontSize: 28, lineHeight: 34, fontWeight: '500', color: colors.text.primary },
  lead: { ...typography.body, color: colors.text.secondary },
  hero: { gap: spacing.sm, marginTop: spacing.sm },
  label: { ...typography.caption, color: colors.text.secondary },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: { fontSize: 46, lineHeight: 52, fontWeight: '300', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 24, color: colors.text.secondary, marginLeft: 2 },
  outlinePill: { borderWidth: 1, borderColor: colors.text.secondary, borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  outlinePillText: { ...typography.caption, fontWeight: '600', color: colors.text.primary },
  sectionTitle: { ...typography.h2, color: colors.text.primary, marginTop: spacing.sm },
  cards: { gap: spacing.sm, paddingRight: spacing.lg },
  card: { width: 150, backgroundColor: GLASS, borderWidth: 1, borderColor: EDGE, borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  cardTitle: { ...typography.bodyMedium, color: colors.text.primary },
  tag: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { ...typography.caption, fontWeight: '600' },
  cardBig: { fontSize: 32, lineHeight: 38, fontWeight: '300', color: colors.text.primary },
  glass: { backgroundColor: GLASS, borderWidth: 1, borderColor: EDGE, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.h2, color: colors.text.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { backgroundColor: colors.background.card, borderRadius: radius.full, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
  chipText: { ...typography.caption, color: colors.text.primary },
  bar: { height: 8, borderRadius: radius.full, backgroundColor: 'rgba(30,41,59,0.08)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: radius.full, backgroundColor: colors.accent.default },
  pair: { backgroundColor: colors.background.card, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  modelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md },
  modelRowOn: { backgroundColor: colors.background.card },
  banner: { borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  primaryPill: { backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: spacing.md + 2, alignItems: 'center', marginTop: spacing.sm },
  primaryPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.inverse },
  ghostPill: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: 'rgba(30,41,59,0.08)', borderRadius: radius.full, paddingVertical: spacing.md },
  ghostPillText: { ...typography.bodyMedium, letterSpacing: 0.5, color: colors.text.primary },
  rejectBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: spacing.sm + 2 },
  rejectText: { ...typography.bodyMedium, color: colors.negative.text },
  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
});
