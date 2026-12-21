import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { emirApi, MALIYET_ORANI } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { gunYaz, type Oneri, oneriApi, yuzde } from '@/api/oneri';
import { Card } from '@/components/card';
import { Notice } from '@/components/notice';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTL } from '@/utils/format';

// FR-033: uygulamadan önce onay ekranı. FR-034: İptal → hiçbir şey değişmez. FR-035: ertesi işlem günü kapanışı.
// Rota parametresi: PORTFÖY id (güncel bekleyen öneri onaylanır).
const KOMISYON = 0.002;
const KAYMA = 0.0005;

// Bugünden sonraki ilk hafta içi gün (resmî tatiller hariç değil — kesin gün kapanış verisiyle belirlenir)
function sonrakiIsGunu(): string {
  const d = new Date();
  do d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6);
  return d.toISOString().slice(0, 10);
}

export default function ConfirmScreen() {
  const { id: pid } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<Oneri | null>(null);
  const [deger, setDeger] = useState(0);
  const [ad, setAd] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);

  useEffect(() => {
    if (!pid) return;
    Promise.all([oneriApi.guncel(pid), emirApi.pozisyonlar(pid)]).then(
      ([o, p]) => {
        setR(o);
        setDeger(p.toplam_deger);
        setAd(o?.model.ad ?? '');
      },
      (e) => setHata(hataMetni(e)),
    );
  }, [pid]);

  const islemler = r
    ? r.agirliklar
        .map((w) => ({ ...w, tutar: ((w.oneri - w.onceki) / 100) * deger }))
        .filter((t) => Math.abs(t.tutar) >= 1)
        .sort((a, b) => a.tutar - b.tutar) // önce satışlar
    : [];
  const devir = islemler.reduce((s, t) => s + Math.abs(t.tutar), 0);
  const komisyon = devir * KOMISYON;
  const kayma = devir * KAYMA;

  async function onayla() {
    if (!r || !pid) return;
    setGonderiliyor(true);
    try {
      await oneriApi.uygula(pid, r.id);
      router.back();
    } catch (e) {
      Alert.alert('Onaylanamadı', hataMetni(e));
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Öneriyi onayla</Text>
      {hata && <Notice variant="danger" message={hata} />}
      {!r && !hata && <ActivityIndicator color={colors.text.primary} />}
      {r && r.durum !== 'bekliyor' && <Notice variant="warning" message="Bu öneri artık beklemiyor; onaylanamaz." />}

      {r && r.durum === 'bekliyor' && (
        <>
          <Text style={styles.caption}>
            {ad} · {gunYaz(r.tarih)} verisiyle · portföy değeri {formatTL(deger)}
          </Text>

          {/* 1) Yapılacak işlemler (bugünkü değerle tahmini) */}
          <Card>
            <Text style={styles.h2}>Yapılacak işlemler</Text>
            {islemler.map((t) => {
              const al = t.tutar > 0;
              return (
                <View key={t.varlik} style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bodyMedium}>{t.varlik}</Text>
                    <Text style={styles.caption}>
                      {yuzde(t.onceki)} → {yuzde(t.oneri)}
                    </Text>
                  </View>
                  <Text style={[styles.bodyMedium, { color: al ? colors.positive.text : colors.negative.text }]}>
                    {al ? 'Al' : 'Sat'} ≈ {formatTL(Math.abs(t.tutar))}
                  </Text>
                </View>
              );
            })}
            <View style={styles.rowBetween}>
              <Text style={styles.caption}>Nakit</Text>
              <Text style={styles.caption}>
                {yuzde(r.nakit_onceki)} → {yuzde(r.nakit_oneri)}
              </Text>
            </View>
          </Card>

          {/* 2) Maliyet özeti */}
          <Card>
            <Text style={styles.h2}>Tahmini maliyet</Text>
            <View style={styles.rowBetween}>
              <Text style={styles.body}>Komisyon (binde {KOMISYON * 1000})</Text>
              <Text style={styles.body}>{formatTL(komisyon)}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.body}>Kayma (binde {KAYMA * 1000})</Text>
              <Text style={styles.body}>{formatTL(kayma)}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.rowBetween}>
              <Text style={styles.bodyMedium}>Toplam</Text>
              <Text style={styles.bodyMedium}>{formatTL(devir * MALIYET_ORANI)}</Text>
            </View>
          </Card>

          {/* 3) t+1 kuralı */}
          <Notice
            variant="info"
            message={`İşlemler bir sonraki işlem gününün (tahminen ${gunYaz(sonrakiIsGunu())}) kapanış fiyatlarıyla yapılır. Tutarlar o günkü fiyatlara göre biraz değişebilir; o gün fiyatı gelmeyen yatırıma dokunulmaz.`}
          />

          {/* 4) Butonlar */}
          <View style={styles.buttons}>
            <Pressable style={[styles.button, styles.secondary]} onPress={() => router.back()}>
              <Text style={[styles.buttonText, { color: colors.text.primary }]}>İptal</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.primary, gonderiliyor && { opacity: 0.6 }]} onPress={onayla} disabled={gonderiliyor}>
              <Text style={[styles.buttonText, { color: colors.text.inverse }]}>{gonderiliyor ? 'Gönderiliyor…' : 'Onayla'}</Text>
            </Pressable>
          </View>
        </>
      )}

      <Text style={styles.footer}>Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.md, gap: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  divider: { height: 1, backgroundColor: colors.text.secondary, opacity: 0.2 },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  button: { flex: 1, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: 'center' },
  primary: { backgroundColor: colors.primary.default },
  secondary: { borderWidth: 1, borderColor: colors.text.secondary },
  buttonText: { ...typography.bodyMedium },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },
  h1: { ...typography.h1, color: colors.text.primary },
  h2: { ...typography.h2, color: colors.text.primary },
  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});
