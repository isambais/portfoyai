import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { hataMetni } from '@/api/istemci';
import { portfoyApi, type Varlik } from '@/api/portfoy';
import { AuthScreen, authStyles as a, Field, InfoBox, PrimaryButton } from '@/components/auth-ui';
import { colors, radius, spacing } from '@/theme';

// Portföyün yatırım yapabileceği varlıkları değiştir (FR-028, FR-029) — backend: PUT /portfoyler/{id}/varliklar
// Elinde olan ya da bekleyen emri olan varlık çıkarılamaz (sunucu söyler). Değişince bekleyen model önerisi geçersiz olur.

const EN_AZ_VARLIK = 2;
const ONERI_ICIN = 3; // %40 sınırıyla %100'e ulaşmak için
const TUR_ADI: Record<string, string> = {
  stock: 'Hisse (BIST)',
  gold: 'Altın',
  silver: 'Gümüş',
  fx: 'Döviz',
  commodity: 'Emtia',
  crypto: 'Kripto',
  index: 'Endeks',
};

export default function PortfoyVarliklariScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [secili, setSecili] = useState<string[] | null>(null);
  const [ilk, setIlk] = useState<string[]>([]);
  const [arama, setArama] = useState('');
  const [varliklar, setVarliklar] = useState<Varlik[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([portfoyApi.varliklar(), portfoyApi.detay(id)]).then(
      ([v, p]) => {
        setVarliklar(v);
        setSecili(p.varliklar);
        setIlk(p.varliklar);
      },
      (e) => setHata(hataMetni(e)),
    );
  }, [id]);

  const gruplar = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    const liste = (varliklar ?? []).filter((v) => !q || v.sembol.toLocaleLowerCase('tr-TR').includes(q) || v.ad.toLocaleLowerCase('tr-TR').includes(q));
    const sira = ['gold', 'silver', 'fx', 'commodity', 'crypto', 'index', 'stock'];
    const digerleri = [...new Set(liste.map((v) => v.tur))].filter((t) => !sira.includes(t));
    return [...sira, ...digerleri].map((t) => ({ tur: t, ogeler: liste.filter((v) => v.tur === t) })).filter((g) => g.ogeler.length > 0);
  }, [varliklar, arama]);

  const sec = secili ?? [];
  const degisti = sec.length !== ilk.length || sec.some((s) => !ilk.includes(s));
  const gecerli = sec.length >= EN_AZ_VARLIK && degisti;
  const degistir = (s: string) => setSecili((x) => ((x ?? []).includes(s) ? (x ?? []).filter((y) => y !== s) : [...(x ?? []), s]));

  async function kaydet() {
    if (!id || !gecerli || busy) return;
    setBusy(true);
    setHata(null);
    try {
      await portfoyApi.varliklariDegistir(id, sec);
      router.back();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      title="Varlıkları düzenle"
      sub="Portföyün yalnız bu varlıklarla işlem yapar; model önerisi de bunların arasından ağırlık verir."
      footer={
        <PrimaryButton
          label={busy ? 'Kaydediliyor…' : sec.length < EN_AZ_VARLIK ? `En az ${EN_AZ_VARLIK} varlık seç` : degisti ? `Kaydet · ${sec.length} varlık` : 'Değişiklik yok'}
          onPress={kaydet}
          disabled={!gecerli || busy}
          icon="checkmark"
        />
      }
    >
      <View style={a.card}>
        <View style={s.baslik}>
          <Text style={s.baslikText}>Varlıklar · {sec.length} seçili</Text>
        </View>
        <Field label="Ara" icon="search-outline" value={arama} onChangeText={setArama} placeholder="THYAO, altın, dolar…" autoCapitalize="none" />
        {(varliklar === null || secili === null) && !hata && <ActivityIndicator color={colors.accent.default} style={{ marginVertical: spacing.md }} />}
        {secili !== null &&
          gruplar.map((g) => (
            <View key={g.tur} style={{ gap: 6 }}>
              <Text style={a.small}>{TUR_ADI[g.tur] ?? g.tur}</Text>
              <View style={s.cipler}>
                {g.ogeler.map((v) => {
                  const on = sec.includes(v.sembol);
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
      {secili !== null && sec.length < ONERI_ICIN && (
        <InfoBox icon="information-circle-outline">Model önerisi için en az {ONERI_ICIN} varlık seç: tek bir varlığa en fazla %40 ayrılabilir.</InfoBox>
      )}
      <InfoBox icon="information-circle-outline">Elinde olan ya da bekleyen emri olan varlığı çıkaramazsın; önce sat ya da emri iptal et.</InfoBox>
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
