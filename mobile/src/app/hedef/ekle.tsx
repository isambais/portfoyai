// Hedefe para ekle / çek: hedef seçimi + büyük tutar + rakam tuş takımı (GOALIE "Add Savings" düzeni)
import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { hedefApi } from '@/api/hedef';
import { hataMetni } from '@/api/istemci';
import { H, useHedefZemini } from '@/components/hedef-renk';
import { Notice } from '@/components/notice';
import type { Goal } from '@/data/mock';
import { radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { goalStats } from '@/utils/goals';

const TUSLAR = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'sil'] as const;
const EN_FAZLA = 999_999_999;

export default function HedefeParaEkle() {
  useHedefZemini();
  const p = useLocalSearchParams<{ id?: string; tur?: string }>();
  const cek = p.tur === 'cek';
  const [hedefler, setHedefler] = useState<Goal[] | null>(null);
  const [secili, setSecili] = useState<string | null>(p.id ?? null);
  const [tutar, setTutar] = useState('');
  const [secimAcik, setSecimAcik] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    hedefApi.listele().then(
      (l) => {
        const uygun = l.filter((g) => !g.portfolio && (cek ? g.saved > 0 : !goalStats(g).done));
        setHedefler(uygun);
        setSecili((s) => (s && uygun.some((g) => g.id === s) ? s : (uygun[0]?.id ?? null)));
      },
      (e) => setHata(hataMetni(e)),
    );
  }, []);

  const g = hedefler?.find((x) => x.id === secili) ?? null;
  const n = Number(tutar) || 0;
  const gecerli = !!g && n > 0 && (!cek || n <= g.saved);
  const bas = (t: (typeof TUSLAR)[number]) => {
    if (t === 'sil') return setTutar(tutar.slice(0, -1));
    const yeni = (tutar + t).replace(/^0+/, '');
    if (Number(yeni) <= EN_FAZLA) setTutar(yeni);
  };
  const kaydet = async () => {
    if (!g || !gecerli) return;
    setBusy(true);
    setHata(null);
    try {
      await hedefApi.biriktir(g.id, cek ? -n : n);
      router.back();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style={H.durum} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.ust}>
          <Pressable style={styles.geri} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
            <Ikon name="arrow-back" size={20} color={H.yazi} />
          </Pressable>
          <Text style={styles.baslik}>{cek ? tx('Para çek') : tx('Para ekle')}</Text>
          <View style={{ width: 44 }} />
        </View>

        <View style={styles.govde}>
          <Text style={styles.etiket}>{tx('Hedef')}</Text>
          {!hedefler ? (
            <ActivityIndicator color={H.turuncu} />
          ) : g ? (
            <Pressable style={styles.hedefSec} onPress={() => setSecimAcik(true)}>
              <View style={styles.simge}>
                <Ikon name={g.icon} size={20} color={H.yazi} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ad}>{g.name}</Text>
                <Text style={styles.etiket}>{tx('Birikim')} {formatTL0(g.saved)}</Text>
              </View>
              <Ikon name="chevron-forward" size={18} color={H.ikinci} />
            </Pressable>
          ) : (
            <Text style={styles.etiket}>{cek ? tx('Çekilebilecek birikim yok.') : tx('Para eklenebilecek hedef yok.')}</Text>
          )}

          <Text style={[styles.etiket, { marginTop: spacing.lg }]}>{tx('Tutar')}</Text>
          <Text style={[styles.tutar, !n && { color: H.ikinci }]}>
            {n ? new Intl.NumberFormat(YEREL).format(n) : '0'} TL
          </Text>
          {cek && g && n > g.saved && <Text style={[styles.etiket, { color: H.kirmizi }]}>{tx('En fazla {a} çekebilirsin.', { a: formatTL0(g.saved) })}</Text>}
          {hata && <Notice variant="danger" message={hata} />}
        </View>

        <View style={styles.tusTakimi}>
          {TUSLAR.map((t) => (
            <Pressable key={t} style={({ pressed }) => [styles.tus, pressed && { opacity: 0.6 }]} onPress={() => bas(t)} accessibilityLabel={t === 'sil' ? tx('Sil') : t}>
              {t === 'sil' ? <Ikon name="backspace-outline" size={24} color={H.yazi} /> : <Text style={styles.tusText}>{t}</Text>}
            </Pressable>
          ))}
          <Pressable style={[styles.siyahBtn, (!gecerli || busy) && { opacity: 0.4 }]} disabled={!gecerli || busy} onPress={kaydet}>
            {busy ? <ActivityIndicator color={H.siyahUstu} /> : <Text style={styles.siyahBtnText}>{cek ? tx('Para çek') : tx('Para ekle')}</Text>}
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Hedef seçimi */}
      <Modal visible={secimAcik} transparent animationType="slide" onRequestClose={() => setSecimAcik(false)}>
        <Pressable style={styles.perde} onPress={() => setSecimAcik(false)} />
        <View style={styles.sheet}>
          <Text style={styles.baslik}>{tx('Hedef seç')}</Text>
          <ScrollView style={{ maxHeight: 360 }}>
            {(hedefler ?? []).map((x) => (
              <Pressable
                key={x.id}
                style={[styles.hedefSec, { marginBottom: spacing.xs }, x.id === secili && { borderColor: H.turuncu }]}
                onPress={() => {
                  setSecili(x.id);
                  setSecimAcik(false);
                }}
              >
                <View style={styles.simge}>
                  <Ikon name={x.icon} size={20} color={H.yazi} />
                </View>
                <Text style={styles.ad}>{x.name}</Text>
                {x.id === secili && <Ikon name="checkmark" size={20} color={H.turuncu} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
        <UyariAlani />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: H.zemin },
  ust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  geri: { width: 44, height: 44, borderRadius: 22, backgroundColor: H.kart, alignItems: 'center', justifyContent: 'center' },
  baslik: { fontSize: 18, fontWeight: '500', color: H.yazi },
  govde: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.xs },
  etiket: { fontSize: 13, color: H.ikinci },
  hedefSec: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: H.kart, borderRadius: 16, padding: spacing.sm + 4, borderWidth: 1, borderColor: H.kenar },
  simge: { width: 40, height: 40, borderRadius: 20, backgroundColor: H.simgeZemin, alignItems: 'center', justifyContent: 'center' },
  ad: { flex: 1, fontSize: 15, fontWeight: '500', color: H.yazi },
  tutar: { fontSize: 36, fontWeight: '500', color: H.yazi, letterSpacing: -0.5 },
  tusTakimi: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm, padding: spacing.lg, paddingTop: spacing.sm, backgroundColor: H.kart, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  tus: { width: '31.5%', height: 58, borderRadius: 14, backgroundColor: H.tus, alignItems: 'center', justifyContent: 'center' },
  tusText: { fontSize: 24, color: H.yazi },
  siyahBtn: { width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: H.siyah, borderRadius: radius.full, height: 54, marginTop: spacing.xs },
  siyahBtnText: { color: H.siyahUstu, fontWeight: '600', fontSize: 16 },
  perde: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: { backgroundColor: H.zemin, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
});
