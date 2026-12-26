import { t } from '@/i18n';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/card';
import { Notice } from '@/components/notice';
import { mockAssetVolatility, mockCostRates, mockPortfolio, mockRecommendation } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';
import { calcCost, calcTrades } from '@/utils/cost';
import { formatPct, formatTL } from '@/utils/format';

const MAX_WEIGHT = 40; // FR-053
const STEP = 1; // her dokunuşta %1

// UC-53: kullanıcı önerinin ağırlıklarını kendi eliyle değiştirir.
export default function EditRecommendationScreen() {
  const r = mockRecommendation;

  // State: her varlığın kullanıcının seçtiği ağırlığı. Başlangıç = modelin önerisi.
  const [weights, setWeights] = useState<Record<string, number>>(
    Object.fromEntries(r.weights.map((w) => [w.asset, w.to])),
  );

  // Bir varlığın ağırlığını +1 / -1 değiştir (0'ın altına inemez).
  const change = (asset: string, delta: number) => {
    setWeights((old) => ({ ...old, [asset]: Math.max(0, old[asset] + delta) }));
  };

  // ── Canlı hesaplar (FR-127, FR-128) ─────────────────────────
  const total = Object.values(weights).reduce((s, v) => s + v, 0);
  const tooBig = Object.entries(weights).filter(([, v]) => v > MAX_WEIGHT).map(([a]) => a);
  const valid = total === 100 && tooBig.length === 0;

  // Dünkü dağılımdan, kullanıcının yeni dağılımına geçişin maliyeti
  const edited = r.weights.map((w) => ({ asset: w.asset, from: w.from, to: weights[w.asset] }));
  const cost = calcCost(calcTrades(edited, mockPortfolio.totalValue), mockCostRates);

  // Model önerisinden uzaklık: farkların mutlak toplamının yarısı
  const distance = r.weights.reduce((s, w) => s + Math.abs(weights[w.asset] - w.to), 0) / 2;

  // Yaklaşık oynaklık: ağırlıklı ortalama (korelasyonu hesaba katmaz, kaba tahmin)
  const volatility = (ws: Record<string, number>) =>
    Object.entries(ws).reduce((s, [a, v]) => s + (v / 100) * (mockAssetVolatility[a] ?? 0), 0);
  const modelVol = volatility(Object.fromEntries(r.weights.map((w) => [w.asset, w.to])));
  const myVol = volatility(weights);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.caption}>
        {t('Ağırlıkları kendine göre değiştir. Model önerisi her satırın altında yazıyor.')}
      </Text>

      {/* 1) Ağırlık düzenleyici */}
      <Card>
        {r.weights.map((w) => {
          const mine = weights[w.asset];
          const changed = mine !== w.to;
          return (
            <View key={w.asset} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.body} numberOfLines={1}>
                  {w.asset}
                </Text>
                <Text style={styles.caption}>Model: %{w.to}</Text>
              </View>
              <Pressable style={styles.stepBtn} onPress={() => change(w.asset, -STEP)} hitSlop={6}>
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={[styles.value, changed && { color: colors.accent.default }, mine > MAX_WEIGHT && { color: colors.negative.text }]}>
                %{mine}
              </Text>
              <Pressable style={styles.stepBtn} onPress={() => change(w.asset, +STEP)} hitSlop={6}>
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          );
        })}
      </Card>

      {/* 2) Kurallar (FR-127) */}
      {total !== 100 && (
        <Notice
          variant="warning"
          message={`Toplam %${total}. ${total > 100 ? `%${total - 100} azaltman` : `%${100 - total} artırman`} gerekiyor.`}
        />
      )}
      {tooBig.length > 0 && (
        <Notice variant="warning" message={t('{a} %{b} sınırını aşıyor.', { a: tooBig.join(', '), b: MAX_WEIGHT })} />
      )}

      {/* 3) Canlı etki (FR-128) */}
      <Card>
        <Text style={styles.h2}>{t('Değişikliğinin etkisi')}</Text>
        <View style={styles.rowBetween}>
          <Text style={styles.body}>{t('Model önerisinden uzaklık')}</Text>
          <Text style={styles.bodyMedium}>{formatPct(distance)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.body}>{t('Yaklaşık dalgalanma')}</Text>
          <Text style={styles.bodyMedium}>
            {formatPct(Number(modelVol.toFixed(1)))} → {formatPct(Number(myVol.toFixed(1)))}
          </Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.body}>{t('Tahmini işlem maliyeti')}</Text>
          <Text style={styles.bodyMedium}>{formatTL(cost.total)}</Text>
        </View>
      </Card>

      {/* 4) Butonlar */}
      <View style={styles.buttons}>
        <Pressable
          style={[styles.button, styles.secondary]}
          onPress={() => setWeights(Object.fromEntries(r.weights.map((w) => [w.asset, w.to])))}
        >
          <Text style={[styles.buttonText, { color: colors.text.primary }]}>{t('Modele dön')}</Text>
        </Pressable>
        <Pressable
          style={[styles.button, valid ? styles.primary : styles.disabled]}
          disabled={!valid}
          onPress={() =>
            router.push({ pathname: '/onay/[id]', params: { id: r.id, weights: JSON.stringify(weights) } })
          }
        >
          <Text style={[styles.buttonText, { color: colors.text.inverse }]}>{t('Uygula')}</Text>
        </Pressable>
      </View>

      <Text style={styles.footer}>Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.md, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.background.screen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '600', color: colors.text.primary },
  value: { ...typography.bodyMedium, width: 48, textAlign: 'center', fontVariant: ['tabular-nums'], color: colors.text.primary },

  buttons: { flexDirection: 'row', gap: spacing.sm },
  button: { flex: 1, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: 'center' },
  primary: { backgroundColor: colors.primary.default },
  secondary: { borderWidth: 1, borderColor: colors.text.secondary },
  disabled: { backgroundColor: colors.text.secondary, opacity: 0.4 },
  buttonText: { ...typography.bodyMedium },
  footer: { ...typography.caption, color: colors.text.secondary, textAlign: 'center' },

  h2: { ...typography.h2, color: colors.text.primary },
  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
});