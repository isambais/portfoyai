// Gerçek hesaplarım (UC-15) — sistem tasarımı, deniz yeşili. SADECE TAKİP: bakiyeyi kullanıcı yazar,
// para hareket etmez, banka şifresi / IBAN / kart bilgisi istenmez. Veriler backend'de (gercek_hesaplar.py).
import { t as tx } from '@/i18n';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';

import { EN_FAZLA_HESAP, type GercekHesap, hesapApi, type HesapTuru } from '@/api/hesaplar';
import { hataMetni } from '@/api/istemci';
import { CamPanel } from '@/components/cam-panel';
import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { ActivityIndicator } from '@/components/yukleniyor';
import { colors, karanlik, spacing } from '@/theme';
import { formatTLK, splitMoney, tutarGoster, tutarHam, tutarSayi, tutarTemizle } from '@/utils/format';

const R = renkler('#2DD4BF', '#0D9488', '#042A26', '#99F6E4'); // deniz yeşili
const S = stiller(R);
const TURLER: { k: HesapTuru; ad: string; ikon: IkonAdi; renk: string }[] = [
  { k: 'vadesiz', ad: tx('Vadesiz'), ikon: 'wallet-outline', renk: '#2DD4BF' },
  { k: 'vadeli', ad: tx('Vadeli'), ikon: 'time-outline', renk: '#60A5FA' },
  { k: 'doviz', ad: tx('Döviz'), ikon: 'cash-outline', renk: '#4ADE80' },
  { k: 'altin', ad: tx('Altın'), ikon: 'diamond-outline', renk: '#FACC15' },
];
const tur = (k: HesapTuru) => TURLER.find((t) => t.k === k) ?? TURLER[0];
const hx = (h: string, o: number) => h + Math.round(o * 255).toString(16).padStart(2, '0');
// "bugün", "dün", "5 gün önce", "3 ay önce" — bakiyeyi ne zaman yazdın?
function once(iso: string) {
  const g = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (g <= 0) return tx('bugün');
  if (g === 1) return tx('dün');
  if (g < 30) return tx('{a} gün önce', { a: g });
  return tx('{a} ay önce', { a: Math.floor(g / 30) });
}
type Form = { id: string | null; ad: string; tur: HesapTuru; bakiye: string; not_: string };
const BOS: Form = { id: null, ad: '', tur: 'vadesiz', bakiye: '', not_: '' };

export default function GercekHesaplar() {
  const [liste, setListe] = useState<GercekHesap[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [formHata, setFormHata] = useState<string | null>(null);

  const yukle = useCallback(() => {
    setHata(null);
    hesapApi.listele().then(setListe, (e) => setHata(hataMetni(e)));
  }, []);
  useFocusEffect(yukle);

  const toplam = (liste ?? []).reduce((t, h) => t + h.bakiye, 0);
  const t = splitMoney(toplam);
  const dagilim = TURLER.map((x) => ({ ...x, v: (liste ?? []).filter((h) => h.tur === x.k).reduce((a, h) => a + h.bakiye, 0) })).filter((x) => x.v > 0);
  const eski = (liste ?? []).filter((h) => Date.now() - new Date(h.guncellendi).getTime() > 30 * 86400000).length;

  const ac = (h?: GercekHesap) => {
    setFormHata(null);
    setForm(h ? { id: h.id, ad: h.ad, tur: h.tur, bakiye: tutarHam(h.bakiye), not_: h.not_ ?? '' } : BOS);
  };
  const gecerli = !!form && form.ad.trim().length > 0 && form.bakiye !== '';
  const kaydet = async () => {
    if (!form || !gecerli || busy) return;
    setBusy(true);
    setFormHata(null);
    const g = { ad: form.ad.trim(), tur: form.tur, bakiye: tutarSayi(form.bakiye), not_: form.not_.trim() || null };
    try {
      setListe(form.id ? await hesapApi.degistir(form.id, g) : await hesapApi.ekle(g));
      setForm(null);
    } catch (e) {
      setFormHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };
  const sil = () => {
    if (!form?.id) return;
    const id = form.id;
    Uyari.alert('Hesap silinsin mi?', tx('{a} listenden kalkar.', { a: form.ad }), [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('Sil'),
        style: 'destructive',
        onPress: async () => {
          try {
            setListe(await hesapApi.sil(id));
            setForm(null);
          } catch (e) {
            setFormHata(hataMetni(e));
          }
        },
      },
    ]);
  };

  return (
    <>
      <RenkliEkran r={R} baslik={tx('Gerçek hesaplarım')} alt={tx('Yalnız takip')}>
        {/* ── Toplam ── */}
        <View style={[S.kart, { alignItems: 'center', paddingVertical: spacing.lg }]}>
          <View style={[S.hap, { alignSelf: 'center' }]}>
            <Text style={S.hapText}>{tx('TOPLAM · GERÇEK')}</Text>
          </View>
          {liste === null && !hata ? (
            <ActivityIndicator style={{ marginVertical: spacing.md }} />
          ) : (
            <View style={st.deger}>
              <Text style={st.buyuk}>{t.main}</Text>
              <Text style={st.kurus}>{t.cents}</Text>
            </View>
          )}
          {dagilim.length > 0 && (
            <View style={{ alignSelf: 'stretch', gap: 8, marginTop: spacing.xs }}>
              <View style={st.cubuk}>
                {dagilim.map((x) => (
                  <View key={x.k} style={{ flex: x.v, backgroundColor: x.renk }} />
                ))}
              </View>
              <View style={st.lejant}>
                {dagilim.map((x) => (
                  <View key={x.k} style={st.lejantOge}>
                    <View style={[st.nokta, { backgroundColor: x.renk }]} />
                    <Text style={S.caption}>
                      {x.ad} %{Math.round((x.v / toplam) * 100)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>

        {hata && (
          <View style={S.kart}>
            <Text style={S.hata}>{hata}</Text>
            <Pressable onPress={yukle}>
              <Text style={[S.caption, { color: R.VURGU_ACIK, fontWeight: '700' }]}>{tx('Tekrar dene')}</Text>
            </Pressable>
          </View>
        )}

        {/* ── Hesaplar ── */}
        <View style={S.rowBetween}>
          <Text style={S.bolum}>{tx('Hesapların')}</Text>
          {liste && (
            <Text style={[S.caption, { marginTop: spacing.sm }]}>
              {liste.length}/{EN_FAZLA_HESAP}
            </Text>
          )}
        </View>
        <View style={[S.kart, st.liste]}>
          {liste?.length === 0 && (
            <View style={{ padding: spacing.md, alignItems: 'center', gap: 6 }}>
              <View style={S.ikonDaire}>
                <Ikon name="business-outline" size={20} color={R.VURGU_ACIK} />
              </View>
              <Text style={S.bodyMedium}>{tx('Henüz hesap yok')}</Text>
              <Text style={[S.caption, { textAlign: 'center' }]}>{tx('Bankandaki hesapların bakiyesini yaz, hepsini burada topla.')}</Text>
            </View>
          )}
          {liste?.map((h, i) => {
            const x = tur(h.tur);
            return (
              <Animated.View key={h.id} entering={FadeInDown.delay(i * 40).springify().damping(18).reduceMotion(ReduceMotion.System)}>
                <Pressable style={({ pressed }) => [st.satir, i > 0 && st.ayrac, pressed && { opacity: 0.6 }]} onPress={() => ac(h)}>
                  <View style={[st.simge, KUTUSUZ, { backgroundColor: hx(x.renk, 0.13) }]}>
                    <Ikon name={x.ikon} size={18} color={x.renk} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={S.bodyMedium} numberOfLines={1}>
                      {h.ad}
                    </Text>
                    <Text style={S.caption} numberOfLines={1}>
                      {x.ad}
                      {h.not_ ? ` · ${h.not_}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 1 }}>
                    <Text style={[S.bodyMedium, { fontWeight: '700' }]}>{formatTLK(h.bakiye)}</Text>
                    <Text style={[S.caption, { fontSize: 11 }]}>{once(h.guncellendi)}</Text>
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
        {eski > 0 && (
          <View style={[S.ozet, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
            <Ikon name="time-outline" size={16} color={R.VURGU_ACIK} />
            <Text style={[S.caption, { flex: 1 }]}>{tx('{a} hesabın bakiyesini 1 aydan uzun süredir güncellemedin. Dokunup yenile.', { a: eski })}</Text>
          </View>
        )}

        <PressScale style={[S.anaBtn, (liste?.length ?? 0) >= EN_FAZLA_HESAP && S.pasif]} onPress={() => ac()} disabled={(liste?.length ?? 0) >= EN_FAZLA_HESAP}>
          <Ikon name="add" size={18} color={R.VURGU_YAZI} />
          <Text style={S.anaBtnText}>{tx('Hesap ekle')}</Text>
        </PressScale>

        {/* ── Paramı nerede tutsam? ── */}
        <Pressable style={[S.kart, { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }]} onPress={() => router.push('/arac/nerede')}>
          <View style={[S.ikonDaire, KUTUSUZ]}>
            <Ikon name="calculator-outline" size={18} color={R.VURGU_ACIK} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.bodyMedium}>{tx('Paramı nerede tutsam?')}</Text>
            <Text style={S.caption}>{tx('Vadeli faiz, altın ve fonu enflasyonla karşılaştır')}</Text>
          </View>
          <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
        </Pressable>

        <View style={[S.ozet, { flexDirection: 'row', gap: 8, alignItems: 'flex-start' }]}>
          <Ikon name="eye-outline" size={16} color={R.VURGU_ACIK} />
          <Text style={[S.caption, { flex: 1 }]}>Sadece takip için. Bakiyeyi sen yazarsın; para hareket etmez, banka şifresi ya da kart bilgisi istenmez.</Text>
        </View>
      </RenkliEkran>

      {/* ── Ekle / düzenle paneli ── */}
      <CamPanel acik={!!form} sabit onKapat={() => setForm(null)}>
        {form && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
            <View style={st.panelUst}>
              <View style={[S.ikonDaire, KUTUSUZ]}>
                <Ikon name={form.id ? 'create-outline' : 'business-outline'} size={19} color={R.VURGU_ACIK} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.panelBaslik}>{form.id ? tx('Hesabı güncelle') : tx('Hesap ekle')}</Text>
                <Text style={S.caption}>{form.id ? tx('Bakiyeyi yenile ya da bilgileri düzelt') : tx('Bankadaki güncel bakiyeyi yaz')}</Text>
              </View>
            </View>

            <Text style={st.etiket}>{tx('Güncel bakiye')}</Text>
            <View style={[S.girdi, st.tutarKutu]}>
              <Text style={st.tl}>₺</Text>
              <TextInput
                style={st.tutarGirdi}
                value={tutarGoster(form.bakiye)}
                onChangeText={(x) => setForm({ ...form, bakiye: tutarTemizle(x, 10) })}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.text.secondary}
                accessibilityLabel={tx('Güncel bakiye')}
              />
            </View>

            <Text style={st.etiket}>{tx('Hesabın adı')}</Text>
            <TextInput
              style={[S.girdi, st.yazi]}
              value={form.ad}
              onChangeText={(x) => setForm({ ...form, ad: x })}
              placeholder={tx('ör. Maaş hesabım')}
              placeholderTextColor={colors.text.secondary}
              maxLength={40}
            />

            <Text style={st.etiket}>{tx('Türü')}</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {TURLER.map((x) => {
                const on = form.tur === x.k;
                return (
                  <Pressable key={x.k} onPress={() => setForm({ ...form, tur: x.k })} style={[st.tur, on && { borderColor: x.renk, backgroundColor: hx(x.renk, 0.12) }]}>
                    <Ikon name={x.ikon} size={18} color={on ? x.renk : colors.text.secondary} />
                    <Text style={[S.caption, on && { color: x.renk, fontWeight: '700' }]}>{x.ad}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={st.etiket}>Not (isteğe bağlı)</Text>
            <TextInput
              style={[S.girdi, st.yazi]}
              value={form.not_}
              onChangeText={(x) => setForm({ ...form, not_: x })}
              placeholder={tx('ör. Yıllık %42 · vade 15 Mart')}
              placeholderTextColor={colors.text.secondary}
              maxLength={80}
            />

            {formHata && <Text style={S.hata}>{formHata}</Text>}
            <PressScale style={[S.anaBtn, { marginTop: spacing.sm }, (!gecerli || busy) && S.pasif]} onPress={kaydet} disabled={!gecerli || busy}>
              {busy ? <ActivityIndicator /> : <Ikon name="checkmark" size={18} color={R.VURGU_YAZI} />}
              <Text style={S.anaBtnText}>{form.id ? tx('Kaydet') : tx('Hesabı ekle')}</Text>
            </PressScale>
            {form.id && (
              <Pressable style={st.silBtn} onPress={sil}>
                <Ikon name="trash-outline" size={16} color={colors.negative.text} />
                <Text style={[S.caption, { color: colors.negative.text, fontWeight: '700' }]}>{tx('Hesabı sil')}</Text>
              </Pressable>
            )}
          </ScrollView>
        )}
      </CamPanel>
    </>
  );
}

const st = StyleSheet.create({
  deger: { flexDirection: 'row', alignItems: 'flex-start' },
  buyuk: { fontSize: 42, lineHeight: 48, fontWeight: '800', letterSpacing: -1, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  kurus: { fontSize: 18, lineHeight: 26, color: colors.text.secondary, marginLeft: 2 },
  cubuk: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  lejant: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  lejantOge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  liste: { padding: 0, gap: 0, overflow: 'hidden' },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingHorizontal: spacing.md, paddingVertical: 13 },
  ayrac: { borderTopWidth: 1, borderTopColor: R.AYRAC },
  simge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  panelUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  panelBaslik: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text.primary, letterSpacing: -0.3 },
  etiket: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.text.secondary, marginTop: 6, marginLeft: 2 },
  tutarKutu: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  tl: { fontSize: 22, color: colors.text.secondary },
  tutarGirdi: { flex: 1, fontSize: 26, fontWeight: '700', color: colors.text.primary, paddingVertical: 8 },
  yazi: { fontSize: 16, fontWeight: '500' },
  tur: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.edge,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface,
  },
  silBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: spacing.sm },
});
