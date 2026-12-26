import { t as tx } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { emirApi, MALIYET_ORANI } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { gunYaz, type Oneri, oneriApi, yuzde } from '@/api/oneri';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { colors, karanlik, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

// FR-033: uygulamadan önce onay ekranı. FR-034: İptal → hiçbir şey değişmez. FR-035: ertesi işlem günü kapanışı.
// Rota parametresi: PORTFÖY id (güncel bekleyen öneri onaylanır).
// Sistem tasarımı: yeşil (alış, onay) + kırmızı (satış, iptal)
const YESIL = karanlik ? '#4ADE80' : '#16A34A';
const KIRMIZI = karanlik ? '#F87171' : '#DC2626';
const R = renkler('#4ADE80', '#16A34A', '#052E16', '#BBF7D0');
const S = stiller(R);
const hx = (h: string, o: number) => h + Math.round(o * 255).toString(16).padStart(2, '0');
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
      Uyari.alert(tx('Onaylanamadı'), hataMetni(e));
    } finally {
      setGonderiliyor(false);
    }
  }

  const alislar = islemler.filter((t) => t.tutar > 0);
  const satislar = islemler.filter((t) => t.tutar < 0);
  const alisTop = alislar.reduce((a, t) => a + t.tutar, 0);
  const satisTop = -satislar.reduce((a, t) => a + t.tutar, 0);
  const uyari = (m: string, renk = '#FACC15') => (
    <View style={[S.ozet, { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: hx(renk, 0.08), borderColor: hx(renk, 0.3) }]}>
      <Ikon name="alert-circle-outline" size={16} color={renk} />
      <Text style={[S.caption, { flex: 1, color: colors.text.primary }]}>{m}</Text>
    </View>
  );

  return (
    <RenkliEkran r={R} isiklar={[YESIL, KIRMIZI]} baslik={tx('Öneriyi onayla')} alt={r ? tx('{a} · {b} verisiyle', { a: ad, b: gunYaz(r.tarih) }) : undefined}>
      {hata && uyari(hata, KIRMIZI)}
      {!r && !hata && <ActivityIndicator size="large" style={{ marginTop: spacing.xl }} />}
      {r && r.durum !== 'bekliyor' && uyari(tx('Bu öneri artık beklemiyor; onaylanamaz.'))}
      {r?.guncel_degil && uyari(tx('Bu öneri güncel değil. Yeni öneriyi bekle.'))}

      {r && r.durum === 'bekliyor' && !r.guncel_degil && (
        <>
          {/* ── Özet: kaç alış, kaç satış ── */}
          <View style={[S.kart, { alignItems: 'center', paddingVertical: spacing.lg }]}>
            <View style={[S.hap, { alignSelf: 'center' }]}>
              <Text style={S.hapText}>{tx('PORTFÖY DEĞERİ')}</Text>
            </View>
            <Text style={st.buyuk}>{formatTL(deger)}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.xs }}>
              <View style={[st.ozetKutu, { backgroundColor: hx(YESIL, 0.08), borderColor: hx(YESIL, 0.25) }]}>
                <View style={st.row}>
                  <Ikon name="arrow-down" size={14} color={YESIL} />
                  <Text style={[st.ozetEtiket, { color: YESIL }]}>{alislar.length} {tx('alış')}</Text>
                </View>
                <Text style={st.ozetTutar}>≈ {formatTL(alisTop)}</Text>
              </View>
              <View style={[st.ozetKutu, { backgroundColor: hx(KIRMIZI, 0.08), borderColor: hx(KIRMIZI, 0.25) }]}>
                <View style={st.row}>
                  <Ikon name="arrow-up" size={14} color={KIRMIZI} />
                  <Text style={[st.ozetEtiket, { color: KIRMIZI }]}>{satislar.length} {tx('satış')}</Text>
                </View>
                <Text style={st.ozetTutar}>≈ {formatTL(satisTop)}</Text>
              </View>
            </View>
            {devir > 0 && (
              <View style={st.oranCubuk}>
                <View style={{ flex: satisTop || 0.0001, backgroundColor: KIRMIZI }} />
                <View style={{ flex: alisTop || 0.0001, backgroundColor: YESIL }} />
              </View>
            )}
          </View>

          {/* ── Yapılacak işlemler (bugünkü değerle tahmini; önce satışlar) ── */}
          <Text style={S.bolum}>{tx('Yapılacak işlemler')}</Text>
          <View style={[S.kart, st.liste]}>
            {islemler.length === 0 && <Text style={[S.caption, { padding: spacing.md }]}>{tx('Değişiklik yok.')}</Text>}
            {islemler.map((t, i) => {
              const al = t.tutar > 0;
              const renk = al ? YESIL : KIRMIZI;
              return (
                <View key={t.varlik} style={[st.satir, i > 0 && st.ayrac]}>
                  <View>
                    <AssetLogo name={t.varlik} size={38} />
                    <View style={[st.rozet, { backgroundColor: renk }]}>
                      <Ikon name={al ? 'arrow-down' : 'arrow-up'} size={9} color="#000000" />
                    </View>
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={S.bodyMedium} numberOfLines={1}>
                      {t.varlik.replace(/\.IS$/i, '')}
                    </Text>
                    <View style={st.row}>
                      <Text style={S.caption}>{yuzde(t.onceki)}</Text>
                      <Ikon name="arrow-forward" size={11} color={colors.text.secondary} />
                      <Text style={[S.caption, { color: renk, fontWeight: '700' }]}>{yuzde(t.oneri)}</Text>
                    </View>
                  </View>
                  <View style={[st.hap, { backgroundColor: hx(renk, 0.14) }]}>
                    <Text style={[st.hapText, { color: renk }]}>
                      {al ? 'Al' : tx('Sat')} ≈ {formatTL(Math.abs(t.tutar))}
                    </Text>
                  </View>
                </View>
              );
            })}
            <View style={[st.satir, st.ayrac]}>
              <View style={[S.ikonDaire, { width: 38, height: 38, backgroundColor: R.IC }]}>
                <Ikon name="cash-outline" size={17} color={colors.text.secondary} />
              </View>
              <Text style={[S.bodyMedium, { flex: 1 }]}>{tx('Nakit')}</Text>
              <Text style={S.caption}>
                {yuzde(r.nakit_onceki)} → {yuzde(r.nakit_oneri)}
              </Text>
            </View>
          </View>

          {/* ── Tahmini maliyet ── */}
          <Text style={S.bolum}>{tx('Tahmini maliyet')}</Text>
          <View style={S.kart}>
            <View style={S.rowBetween}>
              <Text style={S.caption}>Komisyon (binde {KOMISYON * 1000})</Text>
              <Text style={S.bodyMedium}>{formatTL(komisyon)}</Text>
            </View>
            <View style={S.rowBetween}>
              <Text style={S.caption}>Kayma (binde {KAYMA * 1000})</Text>
              <Text style={S.bodyMedium}>{formatTL(kayma)}</Text>
            </View>
            <View style={[S.ayrac, { marginVertical: 2 }]} />
            <View style={S.rowBetween}>
              <Text style={[S.bodyMedium, { fontWeight: '700' }]}>{tx('Toplam')}</Text>
              <Text style={[S.bodyMedium, { fontWeight: '800', color: KIRMIZI }]}>−{formatTL(devir * MALIYET_ORANI)}</Text>
            </View>
          </View>

          {/* ── t+1 kuralı ── */}
          <View style={[S.ozet, { flexDirection: 'row', gap: 8, alignItems: 'flex-start' }]}>
            <Ikon name="time-outline" size={16} color={R.VURGU_ACIK} />
            <Text style={[S.caption, { flex: 1 }]}>{tx('İşlemler {a} kapanış fiyatlarıyla yapılır (tahmini). Tutarlar o günkü fiyata göre biraz değişebilir; o gün fiyatı gelmeyen yatırıma dokunulmaz.', { a: gunYaz(sonrakiIsGunu()) })}</Text>
          </View>

          {/* ── Butonlar ── */}
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
            <PressScale style={[st.btn, st.iptal]} onPress={() => router.back()} accessibilityLabel={tx('İptal')}>
              <Ikon name="close" size={18} color={KIRMIZI} />
              <Text style={[st.btnText, { color: KIRMIZI }]}>{tx('İptal')}</Text>
            </PressScale>
            <PressScale style={[st.btn, st.onay, { flex: 1.6 }, gonderiliyor && S.pasif]} onPress={onayla} disabled={gonderiliyor} accessibilityLabel={tx('Onayla')}>
              {gonderiliyor ? <ActivityIndicator /> : <Ikon name="checkmark" size={18} color={R.VURGU_YAZI} />}
              <Text style={[st.btnText, { color: R.VURGU_YAZI }]}>{gonderiliyor ? tx('Gönderiliyor…') : tx('Onayla')}</Text>
            </PressScale>
          </View>
        </>
      )}

      <Text style={[S.caption, { textAlign: 'center', marginTop: spacing.sm }]}>{tx('Bu bir simülasyondur, yatırım tavsiyesi değildir.')}</Text>
    </RenkliEkran>
  );
}

const st = StyleSheet.create({
  buyuk: { fontSize: 36, fontWeight: '800', letterSpacing: -0.8, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ozetKutu: { flex: 1, borderWidth: 1, borderRadius: 16, padding: spacing.sm + 2, gap: 4 },
  ozetEtiket: { fontSize: 12, fontWeight: '800' },
  ozetTutar: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  oranCubuk: { flexDirection: 'row', alignSelf: 'stretch', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2, marginTop: spacing.xs },
  liste: { padding: 0, gap: 0, overflow: 'hidden' },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingHorizontal: spacing.md, paddingVertical: 12 },
  ayrac: { borderTopWidth: 1, borderTopColor: R.AYRAC },
  rozet: { position: 'absolute', right: -2, bottom: -2, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: R.KART },
  hap: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  hapText: { fontSize: 12, fontWeight: '800' },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 54, borderRadius: 999 },
  iptal: { borderWidth: 1, borderColor: hx(KIRMIZI, 0.45), backgroundColor: hx(KIRMIZI, 0.06) },
  onay: { backgroundColor: R.VURGU, shadowColor: R.VURGU, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  btnText: { fontSize: 15, fontWeight: '800' },
});
