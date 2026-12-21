import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { type ModelIzleme, type SistemDurumu, sistemApi } from '@/api/sistem';
import { GradientBg } from '@/components/gradient-bg';
import { LineChart } from '@/components/line-chart';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { colors, radius, spacing, typography } from '@/theme';

// UC-36: Veri güncelliği ve kaynağı · İP8 canlı izleme. NFR-025: günlük veri tamlığı ≥ %98
const tarih = (s: string | null) => (s ? new Date(s).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const pct = (v: number) => `${v >= 0 ? '+' : '−'}%${Math.abs(v * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
const RENK = ['#4338CA', '#0F766E', '#64748B'];

export default function DataScreen() {
  const [d, setD] = useState<SistemDurumu | null>(null);
  const [iz, setIz] = useState<ModelIzleme | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      sistemApi.durum().then(setD, (e) => setHata(hataMetni(e)));
      sistemApi.modelIzleme().then(setIz, () => setIz(null));
    }, []),
  );
  const eski = d?.kaynaklar.filter((k) => k.durum === 'failed' || k.durum === 'yok') ?? [];
  const z = d?.zamanlayici.son;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Veri ve model" />
          <Text style={styles.lead}>AI'nin kullandığı veriler nereden geliyor, en son ne zaman güncellendi, model canlıda nasıl gidiyor?</Text>
          {hata && <Notice variant="danger" message={hata} />}
          {!d && !hata && <ActivityIndicator color={colors.text.primary} />}
          {eski.length > 0 && (
            <Notice variant="warning" message={`${eski.map((s) => s.ad).join(', ')} güncellenemedi. Öneriler son bilinen değerlerle hesaplanıyor.`} />
          )}

          {d && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Veri kaynakları</Text>
              {d.kaynaklar.map((k) => {
                const ok = k.durum === 'ok' || k.durum === 'partial';
                const ert = k.durum === 'ertelendi';
                return (
                  <View key={k.ad} style={styles.srcRow}>
                    <Ionicons
                      name={ok ? 'checkmark-circle' : ert ? 'pause-circle' : 'time'}
                      size={20}
                      color={ok ? colors.positive.text : ert ? colors.text.secondary : colors.warning.text}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.bodyMedium}>{k.ad}</Text>
                        <Text style={styles.small}>{ert ? 'ertelendi' : tarih(k.guncelleme)}</Text>
                      </View>
                      <Text style={styles.small}>{k.kaynak}</Text>
                      {k.tamlik != null && (
                        <>
                          <View style={styles.track}>
                            <View style={[styles.bar, { width: `${k.tamlik}%`, backgroundColor: k.tamlik >= 98 ? colors.positive.text : colors.warning.text }]} />
                          </View>
                          <Text style={styles.small}>
                            Son günde fiyatı gelen varlık: %{k.tamlik.toLocaleString('tr-TR')}
                            {k.tamlik < 98 && ' · eksikler sonraki güncellemede tamamlanır'}
                          </Text>
                        </>
                      )}
                      {k.not_ && <Text style={styles.small}>{k.not_}</Text>}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {d && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Günlük güncelleme</Text>
              <View style={styles.kv}>
                <Text style={styles.body}>Son çalışma</Text>
                <Text style={styles.bodyMedium}>{z ? `${tarih(z.baslangic)} · ${z.sonuc === 'basarili' ? 'başarılı' : z.sonuc}` : 'henüz yok'}</Text>
              </View>
              <View style={styles.kv}>
                <Text style={styles.body}>Süre</Text>
                <Text style={styles.bodyMedium}>{z ? `${Math.round(z.sure_sn / 60)} dk ${Math.round(z.sure_sn % 60)} sn` : '—'}</Text>
              </View>
              <View style={styles.kv}>
                <Text style={styles.body}>Son 7 çalışma</Text>
                <Text style={styles.bodyMedium}>
                  {d.zamanlayici.son_7_basarili}/{d.zamanlayici.son_7} başarılı
                </Text>
              </View>
              <View style={styles.kv}>
                <Text style={styles.body}>API (son 24 saat)</Text>
                <Text style={styles.bodyMedium}>
                  {d.api.istek} istek{d.api.p95_ms != null ? ` · p95 ${d.api.p95_ms} ms` : ''}
                  {d.api.hata_orani != null ? ` · hata %${(d.api.hata_orani * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}` : ''}
                </Text>
              </View>
              <Text style={styles.small}>Fiyatlar her gün 19:15'te (İstanbul) kendiliğinden güncellenir.</Text>
            </View>
          )}

          {iz?.durum === 'ok' && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Model canlıda nasıl gidiyor?</Text>
              <Text style={styles.small}>
                {new Date(iz.baslangic).toLocaleDateString('tr-TR')} – {new Date(iz.son_gun).toLocaleDateString('tr-TR')} · {iz.gun} işlem günü.
                Bu dönem modelin eğitimde ve testte hiç görmediği veridir.
              </Text>
              <LineChart
                series={Object.entries(iz.modeller).map(([ad, m], i) => ({ name: ad.split(' (')[0], values: m.seri.map((v) => v * 100), color: RENK[i] }))}
                height={150}
              />
              {Object.entries(iz.modeller).map(([ad, m], i) => (
                <View key={ad} style={styles.kv}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <View style={[styles.dot, { backgroundColor: RENK[i] }]} />
                    <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>
                      {ad}
                    </Text>
                  </View>
                  <Text style={[styles.bodyMedium, { color: m.TL.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>
                    {pct(m.TL.getiri)}
                    {m.USD ? `  ·  $ ${pct(m.USD.getiri)}` : ''}
                  </Text>
                </View>
              ))}
              <Text style={styles.small}>{iz.aciklama} Geçmiş sonuçlar geleceği garanti etmez.</Text>
            </View>
          )}

          {d?.model && (
            <View style={styles.glass}>
              <Text style={styles.cardHeading}>Model</Text>
              {[
                ['Yayındaki model', d.model.ad ?? '—'],
                ['Sürüm', d.model.surum],
                ['Doğrulandığı tarih', new Date(d.model.egitim).toLocaleDateString('tr-TR')],
                ['Gördüğü son veri', new Date(d.model.veri_sonu).toLocaleDateString('tr-TR')],
              ].map(([k, v]) => (
                <View key={k} style={styles.kv}>
                  <Text style={styles.body}>{k}</Text>
                  <Text style={styles.bodyMedium}>{v}</Text>
                </View>
              ))}
              <Text style={styles.small}>
                Markowitz maks-Sharpe her öneride son 1 yılın verisini kullanır; yeniden eğitim gerektirmez. RL modeli deneysel olarak seçilebilir.
              </Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lead: { ...typography.body, color: colors.text.secondary },
  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  srcRow: { flexDirection: 'row', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.06)', overflow: 'hidden', marginTop: 4 },
  bar: { height: 6, borderRadius: 3 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  body: { ...typography.body, color: colors.text.secondary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
