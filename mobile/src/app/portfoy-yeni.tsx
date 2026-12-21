import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { hataMetni } from '@/api/istemci';
import { portfoyApi, type Varlik } from '@/api/portfoy';
import { AuthScreen, authStyles as a, Field, InfoBox, PrimaryButton } from '@/components/auth-ui';
import { portfoySec, portfoyleriYenile } from '@/hooks/use-portfoyler';
import { colors, radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';

// UC-12 Sanal portföy oluştur (FR-028, FR-029) — backend: POST /api/v1/portfoyler
// Kurallar sunucuda da kontrol edilir: sermaye ≥ 1.000 TL, en az 2 farklı varlık, yalnız işlem görebilen varlıklar.

const EN_AZ_SERMAYE = 1000;
const EN_FAZLA_SERMAYE = 10_000_000;
const EN_AZ_VARLIK = 2;
const TUR_ADI: Record<string, string> = {
  stock: 'Hisse (BIST)',
  gold: 'Altın',
  silver: 'Gümüş',
  fx: 'Döviz',
  commodity: 'Emtia',
  crypto: 'Kripto',
};
const ORNEK_SEPET = ['THYAO', 'GARAN', 'ASELS', 'XAU_G', 'USDTRY'];

export default function YeniPortfoyScreen() {
  const [ad, setAd] = useState('');
  const [sermayeText, setSermayeText] = useState('100000');
  const [secili, setSecili] = useState<string[]>([]);
  const [arama, setArama] = useState('');
  const [varliklar, setVarliklar] = useState<Varlik[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    portfoyApi.varliklar().then(setVarliklar, (e) => setHata(hataMetni(e)));
  }, []);

  const sermaye = Number(sermayeText) || 0;
  const sermayeHata = sermaye < EN_AZ_SERMAYE ? `En az ${formatTL0(EN_AZ_SERMAYE)}` : sermaye > EN_FAZLA_SERMAYE ? `En fazla ${formatTL0(EN_FAZLA_SERMAYE)}` : null;
  const gecerli = ad.trim().length > 0 && !sermayeHata && secili.length >= EN_AZ_VARLIK;

  // Arama + türe göre gruplama (hisse en sonda: en uzun liste)
  const gruplar = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    const liste = (varliklar ?? []).filter((v) => !q || v.sembol.toLocaleLowerCase('tr-TR').includes(q) || v.ad.toLocaleLowerCase('tr-TR').includes(q));
    const sira = ['gold', 'silver', 'fx', 'commodity', 'crypto', 'stock'];
    return sira.map((t) => ({ tur: t, ogeler: liste.filter((v) => v.tur === t) })).filter((g) => g.ogeler.length > 0);
  }, [varliklar, arama]);

  const degistir = (s: string) => setSecili((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]));

  async function olustur() {
    if (!gecerli || busy) return;
    setBusy(true);
    setHata(null);
    try {
      const p = await portfoyApi.olustur({ ad: ad.trim(), baslangic_sermayesi: sermaye, varliklar: secili });
      await portfoyleriYenile();
      portfoySec(p.id);
      router.back();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      title="Yeni sanal portföy"
      sub="Gerçek para kullanılmaz. AI, seçtiğin varlıklar arasından ağırlık önerir."
      footer={
        <PrimaryButton
          label={busy ? 'Oluşturuluyor…' : gecerli ? `Oluştur · ${secili.length} varlık` : `En az ${EN_AZ_VARLIK} varlık seç`}
          onPress={olustur}
          disabled={!gecerli || busy}
          icon="checkmark"
        />
      }
    >
      <Field label="Portföy adı" icon="albums-outline" value={ad} onChangeText={setAd} placeholder="ör. Ana portföy, Emeklilik" maxLength={40} />
      <Field
        label="Başlangıç sermayesi (₺)"
        icon="wallet-outline"
        value={sermayeText ? new Intl.NumberFormat('tr-TR').format(sermaye) : ''}
        onChangeText={(t) => setSermayeText(t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8))}
        keyboardType="number-pad"
        placeholder="100.000"
        error={sermayeText ? sermayeHata : null}
      />

      <View style={a.card}>
        <View style={s.baslik}>
          <Text style={s.baslikText}>Varlıklar · {secili.length} seçili</Text>
          <Text style={a.linkInline} onPress={() => setSecili(secili.length ? [] : ORNEK_SEPET)}>
            {secili.length ? 'Temizle' : 'Örnek sepet'}
          </Text>
        </View>
        <Field label="Ara" icon="search-outline" value={arama} onChangeText={setArama} placeholder="THYAO, altın, dolar…" autoCapitalize="none" />
        {varliklar === null && !hata && <ActivityIndicator color={colors.accent.default} style={{ marginVertical: spacing.md }} />}
        {gruplar.map((g) => (
          <View key={g.tur} style={{ gap: 6 }}>
            <Text style={a.small}>{TUR_ADI[g.tur] ?? g.tur}</Text>
            <View style={s.cipler}>
              {g.ogeler.map((v) => {
                const on = secili.includes(v.sembol);
                return (
                  <Pressable key={v.sembol} onPress={() => degistir(v.sembol)} style={[s.cip, on && s.cipOn]} accessibilityLabel={`${v.ad} ${on ? 'seçili' : ''}`}>
                    <Text style={[s.cipText, on && { color: colors.text.inverse }]}>{v.sembol}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>

      {hata && <InfoBox tone="error" icon="alert-circle">{hata}</InfoBox>}
      <InfoBox icon="information-circle-outline">Tek bir varlığın ağırlığı %40'ı geçemez (FR-045); bu yüzden en az 2 varlık gerekir. Model önerisi için en az 3 varlık seç.</InfoBox>
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  baslik: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  baslikText: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.edge },
  cipOn: { backgroundColor: colors.accent.default, borderColor: colors.accent.default },
  cipText: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
});
