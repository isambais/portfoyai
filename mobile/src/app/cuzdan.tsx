import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hataMetni } from '@/api/istemci';
import { EN_FAZLA_KART, kartApi, type SanalKart } from '@/api/kart';
import { type NakitHareketi, portfoyApi } from '@/api/portfoy';
import { PressScale } from '@/components/motion';
import { KartEkle, KartGorunum } from '@/components/sanal-kart';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { portfoyGuncelle, usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, spacing, typography } from '@/theme';
import { formatTL0, formatTLK, splitMoney, tutarGoster, tutarHam, tutarSayi, tutarTemizle } from '@/utils/format';

// Cüzdan (UC-13 · FR-031, FR-032) — sistem tasarımı, şeftali rengi: bakiye + para ekle kartı, otomatik ekleme, kartlarım, hareketler.
// Hepsi backend'den: portföyün nakdi, /para-ekle, /otomatik-para, /nakit-hareketleri.

type IconName = IkonAdi;
const AMOUNTS = [1000, 5000, 10000, 25000];
const R = renkler('#FDBA74', '#EA580C', '#2B1505', '#FFEDD5');
const S = stiller(R);
const YES = karanlik ? '#4ADE80' : colors.positive.text;
const KIR = karanlik ? '#F87171' : colors.negative.text;
const SON = 3; // Cüzdan'da gösterilen son hareket sayısı; kalanı "Tümü" sayfasında
const MAX_AMOUNT = 1_000_000; // backend sınırıyla aynı (EN_FAZLA_EKLEME)
const HAREKET: Record<NakitHareketi['tur'], { ad: string; icon: IconName }> = {
  baslangic: { ad: tx('Başlangıç parası'), icon: 'flag-outline' },
  ekleme: { ad: tx('Para ekleme'), icon: 'add' },
  otomatik_ekleme: { ad: tx('Otomatik ekleme'), icon: 'repeat' },
  aktarim_gelen: { ad: tx('Portföyden gelen'), icon: 'arrow-down' },
  aktarim_giden: { ad: tx('Portföye aktarılan'), icon: 'arrow-up' },
};
const tarih = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });

export default function WalletScreen() {
  const { secili } = usePortfoyler();
  const [history, setHistory] = useState<NakitHareketi[] | null>(null); // null: yükleniyor
  const [amountText, setAmountText] = useState('5000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false); // otomatik ekleme düzenleme sayfası
  const [kartlar, setKartlar] = useState<SanalKart[]>([]); // Kartlarım (v1.4)
  const [kartHata, setKartHata] = useState<string | null>(null);

  useEffect(() => {
    if (!secili) return setHistory([]);
    portfoyApi.hareketler(secili.id).then(setHistory, (e) => {
      setHistory([]);
      setError(hataMetni(e));
    });
  }, [secili?.id, secili?.nakit, secili?.otomatik_para?.tutar]);
  // Kartlar başka ekranlarda değişebilir (detay, tasarım) → ekrana her dönüşte yenile
  useFocusEffect(
    useCallback(() => {
      if (!secili || secili.tur === 'gerçek') return setKartlar([]);
      kartApi.listele(secili.id).then(
        (l) => {
          setKartlar(l);
          setKartHata(null);
        },
        (e) => {
          setKartlar([]);
          setKartHata(hataMetni(e));
        },
      );
    }, [secili?.id, secili?.nakit]),
  );

  const amount = tutarSayi(amountText); // kuruşlu olabilir: "1234,50"
  const tooBig = amount > MAX_AMOUNT;
  const valid = amount > 0 && !tooBig;
  const b = splitMoney(secili?.nakit ?? 0);
  const toplam = (history ?? []).reduce((s, h) => s + h.tutar, 0);
  const oto = secili?.otomatik_para ?? null;
  const sanal = secili?.tur !== 'gerçek';

  // FR-031: tek seferlik sanal para ekle → bakiyeye yansır ve geçmişe yazılır
  const addVirtual = async () => {
    if (!valid || !secili || busy) return;
    setBusy(true);
    setError(null);
    try {
      portfoyGuncelle(await portfoyApi.paraEkle(secili.id, amount));
    } catch (e) {
      setError(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <RenkliEkran r={R} baslik={tx('Cüzdan')} alt={secili?.ad ?? tx('Portföy yok')}>
        {/* ── Bakiye + para ekle (tek kart) ── */}
        <View style={[S.kart, { gap: spacing.sm + 4 }]}>
          <View style={S.rowBetween}>
            <View style={S.hap}>
              <Text style={S.hapText}>{tx('YATIRIMA HAZIR PARA')}</Text>
            </View>
            <View style={[styles.tag, { borderColor: R.HAFIF(0.3) }]}>
              <Text style={[styles.tagText, { color: R.VURGU_ACIK }]}>{sanal ? 'SANAL' : tx('GERÇEK')}</Text>
            </View>
          </View>
          <View style={styles.valueRow}>
            <Text style={styles.big}>{b.main}</Text>
            <Text style={styles.cents}>{b.cents}</Text>
          </View>
          {history && history.length > 0 && <Text style={[S.caption, { marginTop: -6 }]}>Toplam eklenen {formatTLK(toplam)}</Text>}

          {sanal && secili && (
            <>
              <View style={S.ayrac} />
              <View style={[styles.input, { borderColor: tooBig ? KIR : R.HAFIF(0.25), backgroundColor: R.IC }]}>
                <Text style={styles.prefix}>₺</Text>
                <TextInput
                  style={styles.inputText}
                  value={tutarGoster(amountText)}
                  onChangeText={(t) => setAmountText(tutarTemizle(t, 7))}
                  keyboardType="decimal-pad"
                  placeholder={tx('Tutar yaz')}
                  placeholderTextColor={colors.text.secondary}
                  maxLength={13}
                  accessibilityLabel={tx('Eklenecek tutar')}
                />
                {amountText !== '' && (
                  <Pressable onPress={() => setAmountText('')} hitSlop={10} accessibilityLabel={tx('Tutarı sil')}>
                    <Ikon name="close-circle" size={20} color={colors.text.secondary} />
                  </Pressable>
                )}
              </View>
              <View style={styles.chips}>
                {AMOUNTS.map((a) => (
                  <Pressable key={a} onPress={() => setAmountText(String(a))} style={[S.chip, { flex: 1, alignItems: 'center', paddingHorizontal: 0 }, amount === a && S.chipOn]}>
                    <Text style={[S.chipText, amount === a && S.chipTextOn]}>{formatTL0(a)}</Text>
                  </Pressable>
                ))}
              </View>
              {tooBig && <Text style={S.hata}>Tek seferde en fazla {formatTL0(MAX_AMOUNT)} ekleyebilirsin.</Text>}
              <PressScale style={[S.anaBtn, (!valid || busy) && S.pasif]} onPress={addVirtual} disabled={!valid || busy}>
                {busy ? <ActivityIndicator color={R.VURGU_YAZI} /> : <Ikon name="add" size={18} color={R.VURGU_YAZI} />}
                <Text style={S.anaBtnText}>{busy ? tx('Ekleniyor…') : valid ? tx('{a} ekle', { a: formatTLK(amount) }) : tooBig ? tx('Tutar çok büyük') : tx('Tutar gir')}</Text>
              </PressScale>
              {error && <Text style={S.hata}>{error}</Text>}
              <Text style={[S.caption, { textAlign: 'center' }]}>{tx('Eklenen para bir sonraki öneride portföyüne dağıtılır.')}</Text>
            </>
          )}
        </View>

        {/* ── Otomatik ekleme (FR-032) ── */}
        {sanal && secili && (
          <Pressable style={[S.kart, styles.list]} onPress={() => setSheet(true)}>
            <View style={styles.listRow}>
              <View style={[S.ikonDaire, KUTUSUZ]}>
                <Ikon name="repeat" size={18} color={R.VURGU_ACIK} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={S.bodyMedium}>{oto ? tx('Her ayın {a}\'inde {b}', { a: oto.gun, b: formatTLK(oto.tutar) }) : tx('Otomatik ekleme kapalı')}</Text>
                <Text style={S.caption}>{oto ? tx('Sonraki: {a}', { a: tarih(oto.sonraki) }) : tx('Her ay kendiliğinden para eklensin')}</Text>
              </View>
              <View style={S.hap}>
                <Text style={S.hapText}>{oto ? tx('Düzenle') : tx('Kur')}</Text>
              </View>
            </View>
          </Pressable>
        )}

        {/* ── Kartlarım (v1.4): sanal parayı ceplere ayır; gerçek kart değil ── */}
        {sanal && secili && (
          <>
            <View style={S.rowBetween}>
              <Text style={S.bolum}>{tx('Kartlarım')}</Text>
              <Text style={[S.caption, { marginTop: spacing.sm }]}>
                {kartlar.length}/{EN_FAZLA_KART}
              </Text>
            </View>
            {kartHata && <Text style={S.hata}>{tx('Kartlar yüklenemedi: {a}', { a: kartHata })}</Text>}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kartlar} style={styles.kartlarDis}>
              {kartlar.map((k) => (
                <PressScale
                  key={k.id}
                  scaleTo={0.97}
                  onPress={() => router.push({ pathname: '/kart/[id]', params: { id: k.id } })}
                  accessibilityLabel={tx('{a} kartı, yüklenen {b}{c}', { a: k.ad, b: formatTL0(k.yuklenen), c: k.aktif ? '' : ', kullanıma kapalı' })}
                >
                  <KartGorunum ad={k.ad} renk={k.renk} tasarim={k.tasarim} ag={k.ag} son4={k.son4} yuklenen={k.yuklenen} kapali={!k.aktif} />
                </PressScale>
              ))}
              {kartlar.length < EN_FAZLA_KART && <KartEkle onPress={() => router.push('/kart/yeni')} />}
            </ScrollView>
          </>
        )}

        {/* ── Hareketler ── */}
        <View style={S.rowBetween}>
          <Text style={S.bolum}>{tx('Hareketler')}</Text>
          {history && history.length > SON && (
            <Pressable onPress={() => router.push('/cuzdan-hareketler')} hitSlop={10} accessibilityLabel={tx('Bütün hareketler')} style={{ marginTop: spacing.sm }}>
              <Text style={[S.caption, { color: R.VURGU_ACIK, fontWeight: '700' }]}>{tx('Tümü ({a})', { a: history.length })}</Text>
            </Pressable>
          )}
        </View>
        <View style={[S.kart, styles.list]}>
          {history === null ? (
            <ActivityIndicator style={{ margin: spacing.lg }} color={R.VURGU} />
          ) : history.length === 0 ? (
            <Text style={[S.caption, { padding: spacing.md }]}>{tx('Henüz hareket yok.')}</Text>
          ) : (
            history.slice(0, SON).map((h, i, son) => {
              const eksi = h.tutar < 0;
              return (
                <View key={h.zaman + i} style={[styles.listRow, i < son.length - 1 && styles.divider]}>
                  <View style={[S.ikonDaire, KUTUSUZ, { backgroundColor: (eksi ? KIR : YES) + '1F' }]}>
                    <Ikon name={HAREKET[h.tur]?.icon ?? 'add'} size={18} color={eksi ? KIR : YES} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={S.bodyMedium}>{HAREKET[h.tur]?.ad ?? h.tur}</Text>
                    <Text style={S.caption}>
                      {tarih(h.zaman)}
                      {h.kart ? tx(' · {a} kartı', { a: h.kart }) : ''}
                    </Text>
                  </View>
                  <Text style={[S.bodyMedium, { fontWeight: '700', color: eksi ? KIR : YES }]}>
                    {eksi ? '−' : '+'}
                    {formatTLK(Math.abs(h.tutar))}
                  </Text>
                </View>
              );
            })
          )}
        </View>
        <Text style={[S.caption, { textAlign: 'center' }]}>Bu para gerçek değildir; yalnız öğrenmek ve denemek içindir.</Text>
      </RenkliEkran>

      {secili && <OtoSheet visible={sheet} onClose={() => setSheet(false)} pid={secili.id} oto={oto} />}
    </>
  );
}

// ── Otomatik ekleme: tutar + ayın günü (1–28); kaydet ya da durdur ──
function OtoSheet({ visible, onClose, pid, oto }: { visible: boolean; onClose: () => void; pid: string; oto: { tutar: number; gun: number } | null }) {
  const [tutar, setTutar] = useState('2000');
  const [gun, setGun] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setTutar(tutarHam(oto?.tutar ?? 2000));
    setGun(oto?.gun ?? 1);
    setError(null);
  }, [visible]);
  const n = tutarSayi(tutar);
  const valid = n > 0 && n <= MAX_AMOUNT;

  const calis = async (fn: () => Promise<Parameters<typeof portfoyGuncelle>[0]>) => {
    setBusy(true);
    setError(null);
    try {
      portfoyGuncelle(await fn());
      onClose();
    } catch (e) {
      setError(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>{tx('Otomatik ekleme')}</Text>
        <Text style={styles.small}>{tx('Seçtiğin gün her ay bu tutar sanal bakiyene eklenir.')}</Text>

        <Text style={styles.label}>Her ay ne kadar?</Text>
        <View style={styles.amountBox}>
          <Text style={styles.amountPrefix}>₺</Text>
          <TextInput
            style={styles.amountInput}
            value={tutarGoster(tutar)}
            onChangeText={(t) => setTutar(tutarTemizle(t, 7))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.text.secondary}
            accessibilityLabel={tx('Aylık tutar')}
          />
        </View>

        <Text style={styles.label}>{tx('Ayın kaçında?')}</Text>
        <View style={styles.stepper}>
          <PressScale style={styles.stepBtn} onPress={() => setGun(Math.max(1, gun - 1))} accessibilityLabel={tx('Bir gün önce')}>
            <Ikon name="remove" size={20} color={colors.text.primary} />
          </PressScale>
          <Text style={styles.stepVal}>{gun}</Text>
          <PressScale style={styles.stepBtn} onPress={() => setGun(Math.min(28, gun + 1))} accessibilityLabel={tx('Bir gün sonra')}>
            <Ikon name="add" size={20} color={colors.text.primary} />
          </PressScale>
        </View>
        <Text style={styles.small}>{tx('1 ile 28 arası: her ayda olan günler.')}</Text>

        {error && <Text style={styles.error}>{error}</Text>}
        <PressScale style={[S.anaBtn, (!valid || busy) && S.pasif]} disabled={!valid || busy} onPress={() => calis(() => portfoyApi.otomatikPara(pid, n, gun))}>
          {busy ? <ActivityIndicator color={R.VURGU_YAZI} /> : <Ikon name="checkmark" size={18} color={R.VURGU_YAZI} />}
          <Text style={S.anaBtnText}>{oto ? tx('Planı güncelle') : tx('Planı kur')}</Text>
        </PressScale>
        {oto && (
          <Pressable style={styles.stopBtn} disabled={busy} onPress={() => calis(() => portfoyApi.otomatikDurdur(pid))}>
            <Text style={[styles.link, { color: KIR }]}>{tx('Otomatik eklemeyi durdur')}</Text>
          </Pressable>
        )}
      </View>
      <UyariAlani />
      </Modal>
  );
}

const styles = StyleSheet.create({
  kartlarDis: { marginHorizontal: -spacing.lg },
  kartlar: { gap: spacing.sm + 2, paddingHorizontal: spacing.lg },

  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  big: { fontSize: 44, lineHeight: 50, fontWeight: '800', letterSpacing: -1, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  cents: { fontSize: 18, lineHeight: 26, color: colors.text.secondary, marginLeft: 2 },
  input: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: spacing.md },
  prefix: { fontSize: 20, color: colors.text.secondary },
  inputText: { flex: 1, fontSize: 22, fontWeight: '600', color: colors.text.primary, paddingVertical: 0 },
  chips: { flexDirection: 'row', gap: spacing.sm },

  small: { ...typography.caption, color: colors.text.secondary },
  error: { ...typography.caption, color: KIR },
  link: { fontSize: 14, fontWeight: '700', color: R.VURGU_ACIK },

  amountBox: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, borderRadius: 16, borderWidth: 1, borderColor: R.HAFIF(0.25), paddingHorizontal: spacing.md, backgroundColor: R.IC },
  amountPrefix: { fontSize: 22, color: colors.text.secondary },
  amountInput: { flex: 1, fontSize: 24, fontWeight: '600', color: colors.text.primary, paddingVertical: 0 },

  list: { padding: 0, gap: 0, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.md, paddingVertical: 13 },
  divider: { borderBottomWidth: 1, borderBottomColor: R.AYRAC },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: karanlik ? '#0C0C0E' : colors.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderColor: R.KENAR,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm + 2,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)' },
  sheetTitle: { ...typography.h2, color: colors.text.primary },
  label: { fontSize: 14, fontWeight: '600', color: colors.text.primary, marginTop: spacing.xs },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: R.HAFIF(0.14), alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 40, textAlign: 'center', fontSize: 24, fontWeight: '700', color: colors.text.primary },
  stopBtn: { alignSelf: 'center', paddingVertical: spacing.sm },
});
