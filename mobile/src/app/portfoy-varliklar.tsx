import { t as tx, YEREL } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hataMetni } from '@/api/istemci';
import { portfoyApi, type Varlik } from '@/api/portfoy';
import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { colors, karanlik, spacing } from '@/theme';
import { AssetLogo } from '@/components/asset-logo';

// Portföyün yatırım yapabileceği varlıkları değiştir (FR-028, FR-029) — backend: PUT /portfoyler/{id}/varliklar
// Elinde olan ya da bekleyen emri olan varlık çıkarılamaz (sunucu söyler). Değişince bekleyen model önerisi geçersiz olur.

// Sistem tasarımı: Portföy sekmesinin rengi (zümrüt)
const R = renkler('#34D399', '#059669', '#022C1E', '#A7F3D0');
const S = stiller(R);
const EN_AZ_VARLIK = 2;
const ONERI_ICIN = 3; // %40 sınırıyla %100'e ulaşmak için
const TUR_ADI: Record<string, string> = {
  stock: 'Hisse (BIST)',
  gold: tx('Altın'),
  silver: tx('Gümüş'),
  fx: tx('Döviz'),
  commodity: tx('Emtia'),
  crypto: tx('Kripto'),
  index: tx('Endeks'),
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
    const q = arama.trim().toLocaleLowerCase(YEREL);
    const liste = (varliklar ?? []).filter((v) => !q || v.sembol.toLocaleLowerCase(YEREL).includes(q) || v.ad.toLocaleLowerCase(YEREL).includes(q));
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

  const sayac = (tur: string) => (varliklar ?? []).filter((v) => v.tur === tur && sec.includes(v.sembol)).length;

  return (
    <RenkliEkran r={R} baslik={tx('Yapay zeka varlıkları')} alt={tx('Yapay zeka yalnız bunların arasından seçer')}>
      {/* ── Seçili sayısı ── */}
      <View style={[S.kart, { alignItems: 'center', paddingVertical: spacing.lg, gap: 8 }]}>
        <View style={S.hap}>
          <Text style={S.hapText}>{tx('SEÇİLİ VARLIK')}</Text>
        </View>
        <Text style={st.buyuk}>{secili === null ? '—' : sec.length}</Text>
        <Text style={[S.caption, { textAlign: 'center' }]}>
          Portföyün yalnız bu varlıklarla işlem yapar; model önerisi de bunların arasından ağırlık verir.
        </Text>
        {secili !== null && (
          <View style={st.adimlar}>
            {Array.from({ length: ONERI_ICIN }, (_, i) => (
              <View key={i} style={[st.adim, i < sec.length && st.adimDolu]} />
            ))}
          </View>
        )}
        {secili !== null && sec.length < ONERI_ICIN && (
          <Text style={[S.caption, { color: R.VURGU_ACIK, textAlign: 'center' }]}>{tx('Öneri için en az {a} varlık seç (tek varlığa en fazla %40).', { a: ONERI_ICIN })}</Text>
        )}
      </View>

      {/* ── Arama ── */}
      <View style={st.arama}>
        <Ikon name="search" size={16} color={colors.text.secondary} />
        <TextInput
          style={st.aramaGirdi}
          value={arama}
          onChangeText={setArama}
          placeholder={tx('THYAO, altın, dolar…')}
          placeholderTextColor={colors.text.secondary}
          autoCapitalize="none"
          accessibilityLabel={tx('Varlık ara')}
        />
        {arama !== '' && (
          <Pressable onPress={() => setArama('')} hitSlop={8} accessibilityLabel={tx('Aramayı temizle')}>
            <Ikon name="close-circle" size={18} color={colors.text.secondary} />
          </Pressable>
        )}
      </View>

      {(varliklar === null || secili === null) && !hata && <ActivityIndicator size="large" style={{ marginVertical: spacing.md }} />}

      {/* ── Türlere göre ── */}
      {secili !== null &&
        gruplar.map((g) => (
          <View key={g.tur} style={{ gap: spacing.sm }}>
            <View style={S.rowBetween}>
              <Text style={[S.bolum, { marginTop: spacing.xs }]}>{TUR_ADI[g.tur] ?? g.tur}</Text>
              {sayac(g.tur) > 0 && (
                <View style={[S.hap, { marginTop: spacing.xs }]}>
                  <Text style={S.hapText}>{tx('{a} seçili', { a: sayac(g.tur) })}</Text>
                </View>
              )}
            </View>
            <View style={[S.kart, st.cipler]}>
              {g.ogeler.map((v) => {
                const on = sec.includes(v.sembol);
                return (
                  <Pressable key={v.sembol} onPress={() => degistir(v.sembol)} style={[st.cip, on && st.cipOn]} accessibilityLabel={`${v.ad} ${on ? 'seçili' : ''}`}>
                    <AssetLogo name={v.sembol} size={24} />
                    <Text style={[st.cipText, on && { color: R.VURGU_ACIK, fontWeight: '800' }]}>{v.sembol}</Text>
                    {on && (
                      <View style={st.tik}>
                        <Ikon name="checkmark" size={10} color={R.VURGU_YAZI} />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}

      {hata && (
        <View style={[S.ozet, { flexDirection: 'row', gap: 8, borderColor: 'rgba(248,113,113,0.35)', backgroundColor: 'rgba(248,113,113,0.08)' }]}>
          <Ikon name="alert-circle-outline" size={16} color="#F87171" />
          <Text style={[S.caption, { flex: 1, color: colors.text.primary }]}>{hata}</Text>
        </View>
      )}
      <View style={[S.ozet, { flexDirection: 'row', gap: 8, alignItems: 'flex-start' }]}>
        <Ikon name="information-circle-outline" size={16} color={R.VURGU_ACIK} />
        <Text style={[S.caption, { flex: 1 }]}>Elinde olan ya da bekleyen emri olan varlığı çıkaramazsın; önce sat ya da emri iptal et.</Text>
      </View>

      <PressScale style={[S.anaBtn, (!gecerli || busy) && S.pasif]} onPress={kaydet} disabled={!gecerli || busy}>
        {busy ? <ActivityIndicator /> : <Ikon name="checkmark" size={18} color={R.VURGU_YAZI} />}
        <Text style={S.anaBtnText}>
          {busy ? tx('Kaydediliyor…') : sec.length < EN_AZ_VARLIK ? tx('En az {a} varlık seç', { a: EN_AZ_VARLIK }) : degisti ? tx('Kaydet · {a} varlık', { a: sec.length }) : tx('Değişiklik yok')}
        </Text>
      </PressScale>
    </RenkliEkran>
  );
}

const CIZGI = karanlik ? 'rgba(255,255,255,0.1)' : colors.edge;
const st = StyleSheet.create({
  buyuk: { fontSize: 44, fontWeight: '800', letterSpacing: -1, color: colors.text.primary },
  adimlar: { flexDirection: 'row', gap: 6 },
  adim: { width: 28, height: 6, borderRadius: 3, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.edge },
  adimDolu: { backgroundColor: R.VURGU, shadowColor: R.VURGU, shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  arama: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: CIZGI, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.surface },
  aramaGirdi: { flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text.primary },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 5, paddingRight: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: CIZGI, backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface },
  cipOn: { borderColor: R.VURGU, backgroundColor: R.HAFIF(0.12) },
  cipText: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
  tik: { width: 16, height: 16, borderRadius: 8, backgroundColor: R.VURGU, alignItems: 'center', justifyContent: 'center', marginLeft: -2 },
});
