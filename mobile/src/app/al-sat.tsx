import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { EN_AZ_TUTAR, emirApi, formatMiktar, MALIYET_ORANI, type Pozisyonlar, type Yon } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { portfoyApi } from '@/api/portfoy';
import { AuthScreen, authStyles as a, Field, InfoBox, PrimaryButton, Segmented } from '@/components/auth-ui';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, radius } from '@/theme';
import { formatTL } from '@/utils/format';

// UC-54 Serbest al / sat (FR-129) — backend: POST /api/v1/portfoyler/{id}/emirler
// Emir hemen gerçekleşmez: ertesi işlem gününün KAPANIŞ fiyatıyla gerçekleşir (FR-035). Maliyet %0,25 (NFR-029).
// Alışta TL tutarı (maliyet dahil), satışta miktar girilir. Nakit/miktar bekleyen emirler düşülerek kontrol edilir.

export default function AlSatScreen() {
  const prm = useLocalSearchParams<{ varlik?: string; yon?: Yon }>();
  const { secili } = usePortfoyler();
  const [yon, setYon] = useState<Yon>(prm.yon === 'sat' ? 'sat' : 'al');
  const [varlik, setVarlik] = useState<string | null>(prm.varlik ?? null);
  const [evren, setEvren] = useState<string[] | null>(null);
  const [poz, setPoz] = useState<Pozisyonlar | null>(null);
  const [deger, setDeger] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!secili) return;
    portfoyApi.detay(secili.id).then((d) => setEvren(d.varliklar), (e) => setHata(hataMetni(e)));
    emirApi.pozisyonlar(secili.id).then(setPoz, (e) => setHata(hataMetni(e)));
  }, [secili?.id]);

  const eldeki = poz?.pozisyonlar.find((p) => p.varlik === varlik) ?? null;
  // Satılabilir miktar: eldeki − bekleyen satış emirleri. Backend de kontrol eder; burada yalnız eldekini gösteriyoruz.
  const sayi = Number(deger.replace(/\./g, '').replace(',', '.')) || 0;
  const satilacaklar = (poz?.pozisyonlar ?? []).map((p) => p.varlik);
  const secenekler = yon === 'al' ? (evren ?? []) : satilacaklar;

  const kontrol = useMemo(() => {
    if (!varlik) return 'Bir varlık seç';
    if (!sayi) return yon === 'al' ? 'Tutar gir' : 'Miktar gir';
    if (yon === 'al') {
      if (sayi < EN_AZ_TUTAR) return `En az ${formatTL(EN_AZ_TUTAR)}`;
      if (poz && sayi > poz.kullanilabilir_nakit) return `Kullanılabilir nakit ${formatTL(poz.kullanilabilir_nakit)}`;
    } else if (eldeki && sayi > eldeki.miktar) {
      return `Elindeki: ${formatMiktar(eldeki.miktar)}`;
    }
    return null;
  }, [varlik, sayi, yon, poz, eldeki]);

  // Tahmini maliyet: alışta tutarın içinden (tutar × oran / (1 + oran)), satışta son fiyatla
  const tahminiMaliyet =
    yon === 'al' ? (sayi * MALIYET_ORANI) / (1 + MALIYET_ORANI) : eldeki?.son_fiyat ? sayi * eldeki.son_fiyat * MALIYET_ORANI : null;

  function onayla() {
    if (kontrol || busy || !secili || !varlik) return;
    const ozet =
      yon === 'al'
        ? `${varlik} için ${formatTL(sayi)} harcanacak (maliyet dahil).`
        : `${formatMiktar(sayi)} ${varlik} satılacak.`;
    Alert.alert(
      yon === 'al' ? 'Alış emri' : 'Satış emri',
      `${ozet}\n\nEmir ertesi işlem gününün kapanış fiyatıyla gerçekleşir; fiyat bugünden farklı olabilir.` +
        (tahminiMaliyet !== null ? `\nTahmini maliyet: ${formatTL(tahminiMaliyet)} (%0,25)` : ''),
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Emri ver', onPress: gonder },
      ],
    );
  }

  async function gonder() {
    if (!secili || !varlik) return;
    setBusy(true);
    setHata(null);
    try {
      const e = await emirApi.ver(secili.id, yon === 'al' ? { varlik, yon, tutar: sayi } : { varlik, yon, miktar: sayi });
      const t = e.tahmin;
      Alert.alert(
        'Emir alındı',
        t
          ? `Son kapanış ${formatTL(t.son_fiyat)}. ` +
              (yon === 'al' && t.tahmini_miktar !== null ? `Tahmini ${formatMiktar(t.tahmini_miktar)} adet/birim. ` : '') +
              (yon === 'sat' && t.tahmini_tutar !== null ? `Tahmini ${formatTL(t.tahmini_tutar)} hesabına geçer. ` : '') +
              `Gerçekleşme: ${t.tahmini_gun} kapanışı (tahmini).`
          : 'Ertesi işlem günü kapanışında gerçekleşecek.',
        [{ text: 'Tamam', onPress: () => router.back() }],
      );
    } catch (err) {
      setHata(hataMetni(err));
    } finally {
      setBusy(false);
    }
  }

  if (!secili) return null;
  const yukleniyor = evren === null || poz === null;

  return (
    <AuthScreen
      title="Al / Sat"
      sub={`${secili.ad} · sanal portföy. Emir ertesi işlem günü kapanışında gerçekleşir.`}
      footer={<PrimaryButton label={busy ? 'Gönderiliyor…' : (kontrol ?? (yon === 'al' ? 'Alış emri ver' : 'Satış emri ver'))} onPress={onayla} disabled={!!kontrol || busy} icon="swap-horizontal" />}
    >
      <Segmented
        value={yon}
        onChange={(v) => {
          setYon(v);
          setDeger('');
          if (v === 'sat' && varlik && !satilacaklar.includes(varlik)) setVarlik(null);
        }}
        options={[
          { key: 'al', label: 'Al', icon: 'add-circle-outline' },
          { key: 'sat', label: 'Sat', icon: 'remove-circle-outline' },
        ]}
      />

      <View style={a.card}>
        <Text style={s.baslik}>Varlık</Text>
        {yukleniyor && !hata && <ActivityIndicator color={colors.accent.default} />}
        {!yukleniyor && secenekler.length === 0 && (
          <Text style={a.small}>{yon === 'sat' ? 'Satılacak varlığın yok. Önce alış yap.' : 'Portföy evreninde varlık yok.'}</Text>
        )}
        <View style={s.cipler}>
          {secenekler.map((v) => {
            const on = v === varlik;
            return (
              <Pressable key={v} onPress={() => setVarlik(v)} style={[s.cip, on && s.cipOn]} accessibilityLabel={`${v} ${on ? 'seçili' : ''}`}>
                <Text style={[s.cipText, on && { color: colors.text.inverse }]}>{v}</Text>
              </Pressable>
            );
          })}
        </View>
        {eldeki && (
          <Text style={a.small}>
            Elindeki: {formatMiktar(eldeki.miktar)}
            {eldeki.son_fiyat !== null ? ` · son kapanış ${formatTL(eldeki.son_fiyat)} (${eldeki.son_fiyat_gunu})` : ''}
          </Text>
        )}
      </View>

      <Field
        label={yon === 'al' ? 'Harcanacak tutar (₺, maliyet dahil)' : 'Satılacak miktar'}
        icon={yon === 'al' ? 'wallet-outline' : 'cube-outline'}
        value={deger}
        onChangeText={(t) => setDeger(t.replace(/[^0-9,]/g, '').slice(0, 14))}
        keyboardType="decimal-pad"
        placeholder={yon === 'al' ? '5000' : '1,5'}
        error={deger && kontrol && varlik ? kontrol : null}
      />
      {yon === 'al' && poz && (
        <Text style={a.small}>
          Kullanılabilir nakit: <Text style={a.bold}>{formatTL(poz.kullanilabilir_nakit)}</Text>
          {poz.kullanilabilir_nakit < poz.nakit ? ' (bekleyen alış emirleri düşüldü)' : ''}
        </Text>
      )}
      {yon === 'sat' && eldeki && (
        <Text style={[a.small, a.linkInline]} onPress={() => setDeger(String(eldeki.miktar).replace('.', ','))}>
          Tümünü sat
        </Text>
      )}
      {tahminiMaliyet !== null && sayi > 0 && <Text style={a.small}>Tahmini maliyet: {formatTL(tahminiMaliyet)} (komisyon %0,2 + kayma %0,05)</Text>}

      {hata && <InfoBox tone="error" icon="alert-circle">{hata}</InfoBox>}
      <InfoBox icon="time-outline">
        Bugün verdiğin emir, ertesi işlem gününün kapanış fiyatıyla gerçekleşir (t+1). O güne kadar Portföy ekranından iptal edebilirsin.
      </InfoBox>
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  baslik: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.edge },
  cipOn: { backgroundColor: colors.accent.default, borderColor: colors.accent.default },
  cipText: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
});
