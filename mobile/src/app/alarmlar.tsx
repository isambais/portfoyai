// Alarmlarım (UC-37 / UC-38 · FR-098–100): fiyat alarmları listesi — backend/app/api/alarmlar.py
import { t, YEREL } from '@/i18n';
import { Ikon, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';

import { type AlarmVarligi, EN_FAZLA_ALARM, type FiyatAlarmi, alarmApi, alarmCumlesi, fiyatYaz } from '@/api/alarm';
import { hataMetni } from '@/api/istemci';
import { H, useAlarmZemini } from '@/components/alarm-renk';
import { AssetLogo } from '@/components/asset-logo';
import { CamPanel } from '@/components/cam-panel';
import { RenkliEkran, renkler } from '@/components/renkli-ekran';
import { Notice } from '@/components/notice';
import { karanlik, radius, spacing } from '@/theme';

const R = renkler('#F472B6', '#DB2777', '#2A0A1C', '#FBCFE8'); // pembe

const uzaklik = (a: FiyatAlarmi) => (a.fiyat ? Math.abs((a.esik - a.fiyat) / a.fiyat) * 100 : null);
const yuzde = (n: number) => '%' + n.toLocaleString(YEREL, { maximumFractionDigits: 1 });
const gunYaz = (s: string) => new Date(s).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });

export default function AlarmsScreen() {
  useAlarmZemini();
  const [alarmlar, setAlarmlar] = useState<FiyatAlarmi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [secici, setSecici] = useState(false);

  const yukle = useCallback(() => {
    setHata(null);
    alarmApi.listele().then(setAlarmlar, (e) => setHata(hataMetni(e)));
  }, []);
  useFocusEffect(yukle);

  const ac = (a: FiyatAlarmi) =>
    router.push({
      pathname: '/alarm/kur',
      params: { sembol: a.sembol, id: a.id, esik: String(a.esik) },
    });
  const degistir = async (a: FiyatAlarmi, aktif: boolean) => {
    setAlarmlar((l) => l && l.map((x) => (x.id === a.id ? { ...x, aktif } : x))); // hemen göster
    try {
      setAlarmlar(await alarmApi.degistir(a.id, { aktif }));
    } catch (e) {
      setHata(hataMetni(e));
      yukle();
    }
  };

  if (!alarmlar) {
    return (
      <View style={[styles.screen, { justifyContent: 'center', padding: spacing.lg }]}>
        {hata ? (
          <View style={{ gap: spacing.md }}>
            <Notice variant="danger" message={hata} />
            <Pressable style={styles.siyahBtn} onPress={yukle}>
              <Text style={styles.siyahBtnText}>{t('Tekrar dene')}</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={H.turuncu} />
        )}
      </View>
    );
  }

  const calanlar = alarmlar.filter((a) => !a.aktif && a.sonCalma);
  const kurulu = alarmlar.filter((a) => a.aktif || !a.sonCalma);
  const aktifSayisi = alarmlar.filter((a) => a.aktif).length;

  return (
    <>
      <RenkliEkran r={R} baslik={t('Alarmlarım')} alt={t('Fiyat seçtiğin yere gelince haber veririz')}>
          {/* ── Sayaç ── */}
          <View style={[styles.kart, { alignItems: 'center', paddingVertical: spacing.lg, gap: 8 }]}>
            <View style={styles.hap}>
              <Text style={styles.hapText}>{t('AKTİF ALARM')}</Text>
            </View>
            <Text style={styles.sayacSayi}>
              {aktifSayisi}
              <Text style={styles.sayacBolu}> / {EN_FAZLA_ALARM}</Text>
            </Text>
            <View style={styles.noktalar}>
              {Array.from({ length: EN_FAZLA_ALARM }, (_, i) => (
                <View key={i} style={[styles.nokta, i < aktifSayisi && styles.noktaDolu]} />
              ))}
            </View>
            {calanlar.length > 0 && <Text style={styles.etiket}>{t('{a} alarm çaldı', { a: calanlar.length })}</Text>}
          </View>

          {hata && <Notice variant="danger" message={hata} />}

          {/* ── Kurulu alarmlar ── */}
          <Text style={styles.bolum}>{t('Alarmların')}</Text>
          <View style={styles.kart}>
            {kurulu.length === 0 && <Text style={[styles.etiket, { paddingVertical: spacing.sm }]}>{t('Henüz alarm yok. + ile kur.')}</Text>}
            {kurulu.map((a, i) => {
              const u = uzaklik(a);
              return (
                <Pressable key={a.id} style={({ pressed }) => [styles.satir, i > 0 && styles.ayrac, pressed && { opacity: 0.6 }]} onPress={() => ac(a)}>
                  <View style={[styles.simge, KUTUSUZ]}>
                    <Ikon name={a.yon === 'ustune' ? 'trending-up' : 'trending-down'} size={18} color={a.yon === 'ustune' ? H.yesil : H.kirmizi} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.ad} numberOfLines={1}>
                      {a.ad}
                    </Text>
                    <Text style={styles.cumle} numberOfLines={1}>
                      {alarmCumlesi(a)}
                    </Text>
                    {a.fiyat != null && (
                      <Text style={styles.etiket}>
                        Şu an {fiyatYaz(a.fiyat)}
                        {u != null ? t(' · {a} uzakta', { a: yuzde(u) }) : ''}
                      </Text>
                    )}
                  </View>
                  <Switch value={a.aktif} onValueChange={(v) => degistir(a, v)} trackColor={{ true: H.turuncu, false: 'rgba(255,255,255,0.14)' }} thumbColor="#FFFFFF" />
                </Pressable>
              );
            })}
          </View>

          {/* ── Çalan alarmlar ── */}
          {calanlar.length > 0 && (
            <>
            <Text style={styles.bolum}>{t('Çalan alarmlar')}</Text>
            <View style={styles.kart}>
              {calanlar.map((a, i) => (
                <Pressable key={a.id} style={({ pressed }) => [styles.satir, i > 0 && styles.ayrac, pressed && { opacity: 0.6 }]} onPress={() => ac(a)}>
                  <View style={[styles.simge, { backgroundColor: H.turuncuAcik }, KUTUSUZ]}>
                    <Ikon name="notifications" size={17} color={H.turuncu} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.ad} numberOfLines={1}>
                      {a.ad} {fiyatYaz(a.esik)} {a.yon === 'ustune' ? t('üstüne çıktı') : t('altına indi')}
                    </Text>
                    <Text style={styles.etiket}>{t('{a} · tekrar kurmak için dokun', { a: gunYaz(a.sonCalma!) })}</Text>
                  </View>
                  <Ikon name="chevron-forward" size={18} color={H.ikinci} />
                </Pressable>
              ))}
            </View>
            </>
          )}
      </RenkliEkran>

        <Pressable
          style={styles.fab}
          onPress={() => (aktifSayisi >= EN_FAZLA_ALARM ? setHata(t('En fazla {a} aktif alarm kurabilirsin.', { a: EN_FAZLA_ALARM })) : setSecici(true))}
          accessibilityLabel={t('Yeni alarm')}
        >
          <Ikon name="add" size={28} color={H.siyahUstu} />
        </Pressable>

      <VarlikSecici
        acik={secici}
        onKapat={() => setSecici(false)}
        onSec={(v) => {
          setSecici(false);
          router.push({ pathname: '/alarm/kur', params: { sembol: v.sembol } });
        }}
      />
    </>
  );
}

// Alarm kurulacak varlığı seç: arama + son fiyat ve günlük değişim
function VarlikSecici({ acik, onKapat, onSec }: { acik: boolean; onKapat: () => void; onSec: (v: AlarmVarligi) => void }) {
  const [liste, setListe] = useState<AlarmVarligi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const yukle = () => {
    setHata(null);
    alarmApi.varliklar().then(setListe, (e) => setHata(hataMetni(e)));
  };
  const q = ara.trim().toLocaleLowerCase(YEREL);
  const gorunen = (liste ?? []).filter((v) => !q || v.ad.toLocaleLowerCase(YEREL).includes(q) || v.sembol.toLowerCase().includes(q));

  return (
    <CamPanel
      acik={acik}
      sabit
      onKapat={onKapat}
      onAcildi={() => {
        if (!liste) yukle();
      }}
    >
        <View style={styles.panelUst}>
          <View style={[styles.simge, { backgroundColor: H.turuncuAcik }]}>
            <Ikon name="notifications-outline" size={19} color={H.turuncu} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.panelBaslik}>{t('Ne için alarm kuralım?')}</Text>
            <Text style={styles.etiket}>{t('Varlığı seç, fiyatı sonra belirle')}</Text>
          </View>
        </View>
        <View style={styles.arama}>
          <Ikon name="search" size={17} color={H.ikinci} />
          <TextInput style={styles.aramaInput} value={ara} onChangeText={setAra} placeholder={t('Altın, dolar, THYAO…')} placeholderTextColor={H.ikinci} />
        </View>
        {hata && <Notice variant="danger" message={hata} />}
        {!liste && !hata && <ActivityIndicator color={H.turuncu} style={{ padding: spacing.lg }} />}
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
          {gorunen.map((v, i) => (
            <Pressable key={v.sembol} style={({ pressed }) => [styles.satir, i > 0 && styles.ayrac, pressed && { opacity: 0.6 }]} onPress={() => onSec(v)}>
              <AssetLogo name={v.sembol} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.ad} numberOfLines={1}>
                  {v.ad}
                </Text>
                <Text style={styles.etiket}>{v.sembol}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.cumle}>{fiyatYaz(v.fiyat)}</Text>
                {v.degisim != null && (
                  <Text style={[styles.etiket, { color: v.degisim >= 0 ? H.yesil : H.kirmizi }]}>
                    {v.degisim >= 0 ? '+' : '−'}
                    {yuzde(Math.abs(v.degisim))}
                  </Text>
                )}
              </View>
            </Pressable>
          ))}
          {liste && gorunen.length === 0 && <Text style={[styles.etiket, { padding: spacing.md }]}>{t('Sonuç yok.')}</Text>}
        </ScrollView>
    </CamPanel>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: H.zemin },
  etiket: { fontSize: 13, color: H.ikinci },
  hap: { backgroundColor: H.turuncuAcik, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  hapText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: R.VURGU_ACIK },
  sayacSayi: { fontSize: 44, fontWeight: '800', color: H.yazi, letterSpacing: -1 },
  sayacBolu: { fontSize: 20, fontWeight: '600', color: H.ikinci },
  noktalar: { flexDirection: 'row', gap: 6 },
  nokta: { width: 18, height: 6, borderRadius: 3, backgroundColor: H.iz },
  noktaDolu: { backgroundColor: H.turuncu, shadowColor: H.turuncu, shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  bolum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: R.VURGU_ACIK, marginTop: spacing.sm, marginLeft: 4 },
  kart: { backgroundColor: H.kart, borderRadius: 22, padding: spacing.md, gap: 2, borderWidth: 1, borderColor: H.kenar },
  kartBaslik: { fontSize: 16, fontWeight: '700', color: H.yazi, marginBottom: spacing.xs },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  ayrac: { borderTopWidth: 1, borderTopColor: H.cizgi },
  simge: { width: 42, height: 42, borderRadius: 21, backgroundColor: H.simgeZemin, alignItems: 'center', justifyContent: 'center' },
  ad: { fontSize: 15, fontWeight: '600', color: H.yazi },
  cumle: { fontSize: 14, fontWeight: '700', color: H.yazi },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: H.siyah,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: H.siyah,
    shadowOpacity: karanlik ? 0.6 : 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 4 },
  },
  siyahBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: H.siyah, borderRadius: radius.full, height: 52 },
  siyahBtnText: { color: H.siyahUstu, fontWeight: '800', fontSize: 15 },
  panelUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  panelBaslik: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: H.yazi, letterSpacing: -0.3 },
  arama: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)', borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)', borderRadius: 16, paddingHorizontal: spacing.md },
  aramaInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: H.yazi, outlineWidth: 0 },
});
