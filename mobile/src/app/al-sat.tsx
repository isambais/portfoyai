import { t as tx } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { EN_AZ_TUTAR, emirApi, formatMiktar, MALIYET_ORANI, type Pozisyonlar, type Yon } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { portfoyApi } from '@/api/portfoy';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { colors, karanlik, spacing } from '@/theme';
import { formatTL } from '@/utils/format';
import { AssetLogo } from '@/components/asset-logo';

// UC-54 Serbest al / sat (FR-129) — backend: POST /api/v1/portfoyler/{id}/emirler
// Emir hemen gerçekleşmez: ertesi işlem gününün KAPANIŞ fiyatıyla gerçekleşir (FR-035). Maliyet %0,25 (NFR-029).
// Alışta TL tutarı (maliyet dahil), satışta miktar girilir. Nakit/miktar bekleyen emirler düşülerek kontrol edilir.
// Sistem tasarımı: yeşil (alış) + kırmızı (satış) ışık; seçili yönün rengi butona ve vurgulara geçer.
const YESIL = renkler('#4ADE80', '#16A34A', '#052E16', '#BBF7D0');
const KIRMIZI = renkler('#F87171', '#DC2626', '#2A0707', '#FECACA');
const SY = stiller(YESIL);
const SK = stiller(KIRMIZI);
const hx = (h: string, o: number) => h + Math.round(o * 255).toString(16).padStart(2, '0');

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
    if (!varlik) return tx('Bir varlık seç');
    if (!sayi) return yon === 'al' ? tx('Tutar gir') : tx('Miktar gir');
    if (yon === 'al') {
      if (sayi < EN_AZ_TUTAR) return `En az ${formatTL(EN_AZ_TUTAR)}`;
      if (poz && sayi > poz.kullanilabilir_nakit) return tx('Kullanılabilir nakit {a}', { a: formatTL(poz.kullanilabilir_nakit) });
    } else if (eldeki && sayi > eldeki.miktar) {
      return tx('Elindeki: {a}', { a: formatMiktar(eldeki.miktar) });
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
        ? tx('{a} için {b} harcanacak (maliyet dahil).', { a: varlik, b: formatTL(sayi) })
        : tx('{a} {b} satılacak.', { a: formatMiktar(sayi), b: varlik });
    Uyari.alert(
      yon === 'al' ? tx('Alış emri') : tx('Satış emri'),
      tx('{a}\n\nEmir ertesi işlem gününün kapanış fiyatıyla gerçekleşir; fiyat bugünden farklı olabilir.', { a: ozet }) +
        (tahminiMaliyet !== null ? tx('\nTahmini maliyet: {a} (%0,25)', { a: formatTL(tahminiMaliyet) }) : ''),
      [
        { text: tx('Vazgeç'), style: 'cancel' },
        { text: tx('Emri ver'), onPress: gonder },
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
      Uyari.alert(
        tx('Emir alındı'),
        t
          ? tx('Son kapanış {a}. ', { a: formatTL(t.son_fiyat) }) +
              (yon === 'al' && t.tahmini_miktar !== null ? tx('Tahmini {a} adet/birim. ', { a: formatMiktar(t.tahmini_miktar) }) : '') +
              (yon === 'sat' && t.tahmini_tutar !== null ? tx('Tahmini {a} hesabına geçer. ', { a: formatTL(t.tahmini_tutar) }) : '') +
              `Gerçekleşme: ${t.tahmini_gun} kapanışı (tahmini).`
          : tx('Ertesi işlem günü kapanışında gerçekleşecek.'),
        [{ text: tx('Tamam'), onPress: () => router.back() }],
      );
    } catch (err) {
      setHata(hataMetni(err));
    } finally {
      setBusy(false);
    }
  }

  if (!secili) return null;
  const yukleniyor = evren === null || poz === null;
  const R = yon === 'al' ? YESIL : KIRMIZI;
  const S = yon === 'al' ? SY : SK;
  // hızlı tutar: alışta kullanılabilir nakdin, satışta eldeki miktarın yüzdesi
  const hizli = (oran: number) => {
    if (yon === 'al' && poz) setDeger(String(Math.floor(poz.kullanilabilir_nakit * oran)));
    if (yon === 'sat' && eldeki) setDeger(String(Math.floor(eldeki.miktar * oran * 10000) / 10000).replace('.', ','));
  };
  const ust = yon === 'al' ? poz?.kullanilabilir_nakit ?? 0 : eldeki?.miktar ?? 0;

  return (
    <RenkliEkran r={R} isiklar={[YESIL.VURGU, KIRMIZI.VURGU]} baslik={tx('Al / Sat')} alt={tx('{a} · sanal portföy', { a: secili.ad })}>
      {/* ── Al / Sat ── */}
      <View style={st.yonlar}>
        {(['al', 'sat'] as const).map((y) => {
          const on = yon === y;
          const r = y === 'al' ? YESIL : KIRMIZI;
          return (
            <Pressable
              key={y}
              style={[st.yon, on && { backgroundColor: r.VURGU, shadowColor: r.VURGU, shadowOpacity: karanlik ? 0.5 : 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 3 } }]}
              onPress={() => {
                setYon(y);
                setDeger('');
                if (y === 'sat' && varlik && !satilacaklar.includes(varlik)) setVarlik(null);
              }}
              accessibilityState={{ selected: on }}
            >
              <Ikon name={y === 'al' ? 'arrow-down' : 'arrow-up'} size={16} color={on ? r.VURGU_YAZI : colors.text.secondary} />
              <Text style={[st.yonYazi, { color: on ? r.VURGU_YAZI : colors.text.secondary }]}>{y === 'al' ? 'Al' : tx('Sat')}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* ── Varlık ── */}
      <Text style={S.bolum}>{tx('Varlık')}</Text>
      <View style={S.kart}>
        {yukleniyor && !hata && <ActivityIndicator />}
        {!yukleniyor && secenekler.length === 0 && (
          <Text style={S.caption}>{yon === 'sat' ? tx('Satılacak varlığın yok. Önce alış yap.') : tx('Portföy evreninde varlık yok.')}</Text>
        )}
        <View style={st.cipler}>
          {secenekler.map((v) => {
            const on = v === varlik;
            return (
              <Pressable
                key={v}
                onPress={() => setVarlik(v)}
                style={[st.cip, on && { backgroundColor: hx(R.VURGU, 0.14), borderColor: R.VURGU }]}
                accessibilityLabel={`${v} ${on ? 'seçili' : ''}`}
              >
                <AssetLogo name={v} size={24} />
                <Text style={[st.cipText, on && { color: R.VURGU_ACIK, fontWeight: '800' }]}>{v.replace(/\.IS$/i, '')}</Text>
              </Pressable>
            );
          })}
        </View>
        {eldeki && (
          <View style={[S.ozet, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <AssetLogo name={eldeki.varlik} size={28} />
            <View style={{ flex: 1 }}>
              <Text style={S.bodyMedium}>Elindeki: {formatMiktar(eldeki.miktar)}</Text>
              {eldeki.son_fiyat !== null && (
                <Text style={S.caption}>{tx('Son kapanış {a} · {b}', { a: formatTL(eldeki.son_fiyat), b: eldeki.son_fiyat_gunu ?? '' })}</Text>
              )}
            </View>
          </View>
        )}
      </View>

      {/* ── Tutar / miktar ── */}
      <Text style={S.bolum}>{yon === 'al' ? 'Harcanacak tutar (maliyet dahil)' : tx('Satılacak miktar')}</Text>
      <View style={[S.kart, { alignItems: 'center', paddingVertical: spacing.lg }]}>
        <View style={st.girdiSatir}>
          {yon === 'al' && <Text style={st.tl}>₺</Text>}
          <TextInput
            style={st.girdi}
            value={deger}
            onChangeText={(t) => setDeger(t.replace(/[^0-9,]/g, '').slice(0, 14))}
            keyboardType="decimal-pad"
            placeholder={yon === 'al' ? '5000' : '1,5'}
            placeholderTextColor={hx('#FFFFFF', 0.25)}
            accessibilityLabel={yon === 'al' ? tx('Harcanacak tutar') : tx('Satılacak miktar')}
          />
          {yon === 'sat' && <Text style={st.tl}>adet</Text>}
        </View>
        {deger !== '' && kontrol && varlik ? <Text style={S.hata}>{kontrol}</Text> : null}
        {ust > 0 && (
          <View style={st.hizlilar}>
            {[0.25, 0.5, 0.75, 1].map((o) => (
              <Pressable key={o} onPress={() => hizli(o)} style={[S.chip, { flex: 1, alignItems: 'center', paddingHorizontal: 0 }]}>
                <Text style={S.chipText}>{o === 1 ? (yon === 'sat' ? tx('Tümü') : tx('Hepsi')) : `%${o * 100}`}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* ── Özet ── */}
      <View style={S.kart}>
        {yon === 'al' && poz && (
          <View style={S.rowBetween}>
            <Text style={S.caption}>{tx('Kullanılabilir nakit')}</Text>
            <Text style={S.bodyMedium}>{formatTL(poz.kullanilabilir_nakit)}</Text>
          </View>
        )}
        {yon === 'al' && poz && poz.kullanilabilir_nakit < poz.nakit && <Text style={[S.caption, { marginTop: -4 }]}>{tx('Bekleyen alış emirleri düşüldü.')}</Text>}
        {yon === 'sat' && eldeki && (
          <View style={S.rowBetween}>
            <Text style={S.caption}>{tx('Satılabilir')}</Text>
            <Text style={S.bodyMedium}>{formatMiktar(eldeki.miktar)}</Text>
          </View>
        )}
        <View style={S.rowBetween}>
          <Text style={S.caption}>{tx('Tahmini maliyet')}</Text>
          <Text style={S.bodyMedium}>{tahminiMaliyet !== null && sayi > 0 ? formatTL(tahminiMaliyet) : '—'}</Text>
        </View>
        <Text style={[S.caption, { marginTop: -4 }]}>{tx('Komisyon %0,2 + kayma %0,05')}</Text>
        <View style={S.ayrac} />
        <View style={[S.row, { flexWrap: 'nowrap', alignItems: 'flex-start' }]}>
          <Ikon name="time-outline" size={16} color={R.VURGU_ACIK} />
          <Text style={[S.caption, { flex: 1 }]}>
            {tx('Emir ertesi işlem gününün kapanış fiyatıyla gerçekleşir (t+1). O güne kadar Portföy ekranından iptal edebilirsin.')}
          </Text>
        </View>
      </View>

      {hata && (
        <View style={[S.ozet, { flexDirection: 'row', gap: 8, borderColor: hx('#F87171', 0.35), backgroundColor: hx('#F87171', 0.08) }]}>
          <Ikon name="alert-circle-outline" size={16} color="#F87171" />
          <Text style={[S.caption, { flex: 1, color: colors.text.primary }]}>{hata}</Text>
        </View>
      )}

      <PressScale style={[S.anaBtn, (!!kontrol || busy) && S.pasif]} onPress={onayla} disabled={!!kontrol || busy}>
        {busy ? <ActivityIndicator /> : <Ikon name={yon === 'al' ? 'arrow-down' : 'arrow-up'} size={18} color={R.VURGU_YAZI} />}
        <Text style={S.anaBtnText}>{busy ? tx('Gönderiliyor…') : (kontrol ?? (yon === 'al' ? tx('Alış emri ver') : tx('Satış emri ver')))}</Text>
      </PressScale>
    </RenkliEkran>
  );
}

const st = StyleSheet.create({
  yonlar: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 999, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.surface, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.edge },
  yon: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 46, borderRadius: 999 },
  yonYazi: { fontSize: 15, fontWeight: '800' },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 5,
    paddingRight: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: karanlik ? 'rgba(255,255,255,0.1)' : colors.edge,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface,
  },
  cipText: { fontSize: 13, fontWeight: '700', color: colors.text.primary },
  girdiSatir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tl: { fontSize: 28, fontWeight: '600', color: colors.text.secondary },
  girdi: { minWidth: 120, fontSize: 40, fontWeight: '800', color: colors.text.primary, textAlign: 'center', paddingVertical: 4, letterSpacing: -0.5 },
  hizlilar: { flexDirection: 'row', gap: 6, alignSelf: 'stretch', marginTop: spacing.sm },
});
