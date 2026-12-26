// Piyasa takvimi (v1.16): ay görünümünde tam takvim. Olay olan günlerde nokta; bir güne dokununca o günün,
// dokunmazsan ayın bütün olayları altta açıklamalarıyla listelenir.
// Olaylar: TCMB faiz kararları, enflasyon açıklaması, elindeki hisselerin tahmini temettü günleri,
// kendi takvimin (düzenli yatırım, otomatik para, bekleyen emirler).
import { t as tx, YEREL } from '@/i18n';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';

import { ekApi, type Olay } from '@/api/ek';
import { hataMetni } from '@/api/istemci';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik } from '@/theme';

const R = renkler('#22D3EE', '#0891B2', '#04222A', '#A5F3FC');
const S = stiller(R);
const IKON: Record<Olay['tur'], IkonAdi> = {
  faiz: 'business-outline',
  enflasyon: 'stats-chart',
  temettu: 'cash',
  talimat: 'repeat',
  otomatik_para: 'wallet-outline',
  emir: 'time-outline',
};
const PIYASA = new Set<Olay['tur']>(['faiz', 'enflasyon', 'temettu']);
const BENIM = karanlik ? '#FDE68A' : '#B45309'; // kendi olayların noktası (piyasa olayları ekran renginde)
const GUN_ADLARI = [tx('Pzt'), tx('Sal'), tx('Çar'), tx('Per'), tx('Cum'), tx('Cmt'), tx('Paz')];
const AYLAR = [tx('Ocak'), tx('Şubat'), tx('Mart'), tx('Nisan'), tx('Mayıs'), tx('Haziran'), tx('Temmuz'), tx('Ağustos'), tx('Eylül'), tx('Ekim'), tx('Kasım'), tx('Aralık')];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function TakvimEkrani() {
  const { secili } = usePortfoyler();
  const [olaylar, setOlaylar] = useState<Olay[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const bugun = new Date();
  const [ay, setAy] = useState(new Date(bugun.getFullYear(), bugun.getMonth(), 1));
  const [secGun, setSecGun] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!secili) return;
      setHata(null);
      ekApi.takvim(secili.id, 180).then(setOlaylar, (e) => setHata(hataMetni(e)));
    }, [secili?.id]),
  );

  const gunluk = useMemo(() => {
    const m: Record<string, Olay[]> = {};
    for (const o of olaylar ?? []) (m[o.gun] ??= []).push(o);
    return m;
  }, [olaylar]);

  // Ayın ızgarası: Pazartesi başlar, 6 satıra kadar
  const hucreler = useMemo(() => {
    const ilk = new Date(ay.getFullYear(), ay.getMonth(), 1);
    const bos = (ilk.getDay() + 6) % 7;
    const gunSayisi = new Date(ay.getFullYear(), ay.getMonth() + 1, 0).getDate();
    const h: (Date | null)[] = Array.from({ length: bos }, () => null);
    for (let g = 1; g <= gunSayisi; g++) h.push(new Date(ay.getFullYear(), ay.getMonth(), g));
    while (h.length % 7) h.push(null);
    return h;
  }, [ay]);

  const buAy = new Date(bugun.getFullYear(), bugun.getMonth(), 1);
  const sonAy = new Date(bugun.getFullYear(), bugun.getMonth() + 6, 1);
  const ayDegis = (n: number) => {
    const y = new Date(ay.getFullYear(), ay.getMonth() + n, 1);
    if (y < buAy || y > sonAy) return;
    setAy(y);
    setSecGun(null);
  };
  const bugunIso = iso(bugun);
  const ayOnEk = `${ay.getFullYear()}-${String(ay.getMonth() + 1).padStart(2, '0')}`;
  const liste = secGun ? (gunluk[secGun] ?? []) : (olaylar ?? []).filter((o) => o.gun.startsWith(ayOnEk));

  return (
    <RenkliEkran r={R} baslik={tx('Takvim')} alt={tx('Piyasa ve kendi günlerin')}>
      {hata && <Text style={S.hata}>{hata}</Text>}

      {/* ── Ay görünümü ── */}
      <View style={S.kart}>
        <View style={S.rowBetween}>
          <Pressable style={[t.ok, ay <= buAy && S.pasif]} disabled={ay <= buAy} onPress={() => ayDegis(-1)} hitSlop={8}>
            <Ikon name="chevron-back" size={18} color={colors.text.primary} />
          </Pressable>
          <Text style={t.ayBaslik}>
            {AYLAR[ay.getMonth()]} {ay.getFullYear()}
          </Text>
          <Pressable style={[t.ok, ay >= sonAy && S.pasif]} disabled={ay >= sonAy} onPress={() => ayDegis(1)} hitSlop={8}>
            <Ikon name="chevron-forward" size={18} color={colors.text.primary} />
          </Pressable>
        </View>

        <View style={t.satir}>
          {GUN_ADLARI.map((g, i) => (
            <Text key={g} style={[t.gunAdi, i >= 5 && { opacity: 0.5 }]}>
              {g}
            </Text>
          ))}
        </View>

        {olaylar === null && !hata ? (
          <ActivityIndicator color={R.VURGU} style={{ marginVertical: 40 }} />
        ) : (
          <View style={t.izgara}>
            {hucreler.map((d, i) => {
              if (!d) return <View key={'b' + i} style={t.hucre} />;
              const k = iso(d);
              const ol = gunluk[k] ?? [];
              const piyasa = ol.some((o) => PIYASA.has(o.tur));
              const benim = ol.some((o) => !PIYASA.has(o.tur));
              const on = secGun === k;
              const gecmis = k < bugunIso;
              const haftaSonu = (d.getDay() + 6) % 7 >= 5;
              return (
                <Pressable key={k} style={t.hucre} onPress={() => setSecGun(on ? null : k)} disabled={gecmis && !ol.length}>
                  <View style={[t.gun, k === bugunIso && t.bugun, on && { backgroundColor: R.VURGU, borderColor: R.VURGU }]}>
                    <Text
                      style={[
                        t.gunNo,
                        (gecmis || haftaSonu) && { color: colors.text.secondary },
                        gecmis && { opacity: 0.45 },
                        ol.length > 0 && { fontWeight: '800' },
                        on && { color: R.VURGU_YAZI },
                      ]}
                    >
                      {d.getDate()}
                    </Text>
                  </View>
                  <View style={t.noktalar}>
                    {piyasa && <View style={[t.nokta, { backgroundColor: R.VURGU }]} />}
                    {benim && <View style={[t.nokta, { backgroundColor: BENIM }]} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={[S.row, { justifyContent: 'center', gap: spacingAra }]}>
          <View style={S.row}>
            <View style={[t.nokta, { backgroundColor: R.VURGU }]} />
            <Text style={S.caption}>{tx('Piyasa')}</Text>
          </View>
          <View style={S.row}>
            <View style={[t.nokta, { backgroundColor: BENIM }]} />
            <Text style={S.caption}>{tx('Senin')}</Text>
          </View>
        </View>
      </View>

      {/* ── Açıklamalar: seçili gün ya da ayın tamamı ── */}
      <View style={S.rowBetween}>
        <Text style={S.bolum}>
          {secGun ? new Date(secGun + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'long', weekday: 'long' }) : tx('{a} ayında', { a: AYLAR[ay.getMonth()] })}
        </Text>
        {secGun && (
          <Pressable onPress={() => setSecGun(null)} hitSlop={8}>
            <Text style={[S.caption, { color: R.VURGU, fontWeight: '700', marginTop: 8 }]}>{tx('Bütün ay')}</Text>
          </Pressable>
        )}
      </View>
      {olaylar && liste.length === 0 ? (
        <View style={[S.kart, { alignItems: 'center' }]}>
          <Ikon name="calendar" size={22} color={R.VURGU} />
          <Text style={S.caption}>{secGun ? tx('Bu gün bir şey yok.') : tx('Bu ay bir şey yok.')}</Text>
        </View>
      ) : (
        liste.length > 0 && (
          <View style={S.kart}>
            {liste.map((o, i) => {
              const d = new Date(o.gun + 'T12:00:00');
              const benim = !PIYASA.has(o.tur);
              return (
                <Pressable key={o.gun + o.tur + o.baslik} style={[S.satir, i > 0 && S.ayrac]} onPress={() => setSecGun(o.gun)}>
                  <View style={[t.tarihKutu, { borderColor: benim ? BENIM + '55' : R.HAFIF(0.35) }]}>
                    <Text style={t.tarihNo}>{d.getDate()}</Text>
                    <Text style={t.tarihGun}>{d.toLocaleDateString(YEREL, { weekday: 'short' })}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={S.row}>
                      <Ikon name={IKON[o.tur]} size={15} color={benim ? BENIM : R.VURGU} />
                      <Text style={[S.bodyMedium, { flexShrink: 1 }]}>{o.baslik}</Text>
                    </View>
                    <Text style={S.caption}>
                      {o.alt}
                      {o.tahmini ? ' · tahmini' : ''}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )
      )}

      <Text style={S.caption}>
        {tx('Faiz kararı günleri TCMB\'nin açıkladığı takvimden. Enflasyon günü TÜİK\'in olağan takvimine, temettü günü hissenin geçen yılki ödemesine göre tahminidir.')}
      </Text>
    </RenkliEkran>
  );
}

const spacingAra = 18;
const t = StyleSheet.create({
  ok: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: karanlik ? 'rgba(255,255,255,0.07)' : colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ayBaslik: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  satir: { flexDirection: 'row', marginTop: 4 },
  gunAdi: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700', color: colors.text.secondary },
  izgara: { flexDirection: 'row', flexWrap: 'wrap' },
  hucre: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3, height: 50 },
  gun: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  bugun: { borderColor: R.HAFIF(0.7) },
  gunNo: { fontSize: 15, fontWeight: '500', color: colors.text.primary },
  noktalar: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  nokta: { width: 5, height: 5, borderRadius: 3 },
  tarihKutu: { width: 48, alignItems: 'center', paddingVertical: 6, borderRadius: 12, borderWidth: 1, backgroundColor: karanlik ? '#121215' : colors.surface },
  tarihNo: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  tarihGun: { fontSize: 10, fontWeight: '600', color: colors.text.secondary },
});
