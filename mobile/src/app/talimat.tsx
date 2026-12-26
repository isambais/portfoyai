// Düzenli yatırım talimatı (v1.15): her hafta / ay seçtiğin gün, seçtiğin tutarla otomatik alış emri.
// Örnek gerçek uygulamalar: Robinhood "Recurring investments", Revolut "Recurring buy", Trade Republic "Sparplan".
import { t as tx } from '@/i18n';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hataMetni } from '@/api/istemci';
import { type Fiyat, piyasaApi } from '@/api/piyasa';
import { portfoyApi } from '@/api/portfoy';
import { type Duzenli, type Siklik, talimatApi } from '@/api/talimat';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik } from '@/theme';
import { formatTL } from '@/utils/format';

const R = renkler('#60A5FA', '#2563EB', '#071A33', '#BFDBFE');
const S = stiller(R);
const GUNLER = [tx('Pazartesi'), tx('Salı'), tx('Çarşamba'), tx('Perşembe'), tx('Cuma')];
const AYLAR = [tx('Ocak'), tx('Şubat'), tx('Mart'), tx('Nisan'), tx('Mayıs'), tx('Haziran'), tx('Temmuz'), tx('Ağustos'), tx('Eylül'), tx('Ekim'), tx('Kasım'), tx('Aralık')];

// Backend'deki app.emir.talimatlar.sonraki_gun ile aynı kural: bugünden SONRAKİ ilk talimat günü
function sonraki(siklik: Siklik, gun: number, bugun = new Date()): Date {
  const d = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate());
  if (siklik === 'haftalik') {
    do d.setDate(d.getDate() + 1);
    while (((d.getDay() + 6) % 7) + 1 !== gun);
    return d;
  }
  return d.getDate() >= gun ? new Date(d.getFullYear(), d.getMonth() + 1, gun) : new Date(d.getFullYear(), d.getMonth(), gun);
}
const tarihYaz = (d: Date) => `${d.getDate()} ${AYLAR[d.getMonth()]}`;
const gunYaz = (iso: string) => tarihYaz(new Date(iso + 'T12:00:00'));
const sikYaz = (s: Siklik, g: number) => (s === 'aylik' ? tx('Her ayın {a}. günü', { a: g }) : tx('Her {a}', { a: GUNLER[g - 1] }));

export default function TalimatEkrani() {
  const { secili } = usePortfoyler();
  const [liste, setListe] = useState<Duzenli[] | null>(null);
  const [evren, setEvren] = useState<string[]>([]);
  const [fiyatlar, setFiyatlar] = useState<Record<string, Fiyat>>({});
  const [hata, setHata] = useState<string | null>(null);
  const [varlik, setVarlik] = useState<string | null>(null);
  const [tutar, setTutar] = useState('1000');
  const [siklik, setSiklik] = useState<Siklik>('aylik');
  const [gun, setGun] = useState(1);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const yukle = useCallback(() => {
    if (!secili) return;
    setHata(null);
    talimatApi.duzenliListe(secili.id).then(setListe, (e) => setHata(hataMetni(e)));
    portfoyApi.detay(secili.id).then(
      (d) => {
        setEvren(d.varliklar);
        setVarlik((v) => v ?? d.varliklar[0] ?? null);
      },
      () => setEvren([]),
    );
    piyasaApi.fiyatlar().then((f) => setFiyatlar(Object.fromEntries(f.map((x) => [x.sembol, x]))), () => {});
  }, [secili?.id]);
  useFocusEffect(yukle);

  const sayi = Number(tutar) || 0;
  const gecerli = !!varlik && sayi >= 10 && sayi <= 1_000_000;

  async function kur() {
    if (!secili || !varlik || !gecerli) return;
    setKaydediliyor(true);
    try {
      await talimatApi.duzenliKur(secili.id, { varlik, tutar: sayi, siklik, gun });
      yukle();
    } catch (e) {
      Uyari.alert(tx('Talimat kurulamadı'), hataMetni(e));
    } finally {
      setKaydediliyor(false);
    }
  }
  async function aktif(t: Duzenli, v: boolean) {
    if (!secili) return;
    setListe((l) => l?.map((x) => (x.id === t.id ? { ...x, aktif: v } : x)) ?? null);
    talimatApi.duzenliAktif(secili.id, t.id, v).then(yukle, (e) => Uyari.alert(tx('Değiştirilemedi'), hataMetni(e)));
  }
  function sil(t: Duzenli) {
    if (!secili) return;
    Uyari.alert('Talimat silinsin mi?', `${t.varlik} · ${sikYaz(t.siklik, t.gun)} · ${formatTL(t.tutar)}`, [
      { text: tx('Vazgeç'), style: 'cancel' },
      { text: tx('Sil'), style: 'destructive', onPress: () => talimatApi.duzenliSil(secili.id, t.id).then(yukle, (e) => Uyari.alert(tx('Silinemedi'), hataMetni(e))) },
    ]);
  }

  const kapali = karanlik ? 'rgba(255,255,255,0.12)' : colors.line;
  const aylikToplam = (liste ?? []).filter((x) => x.aktif).reduce((t, x) => t + (x.siklik === 'aylik' ? x.tutar : (x.tutar * 52) / 12), 0);

  return (
    <RenkliEkran r={R} baslik={tx('Düzenli yatırım')} alt={secili?.ad}>
      {/* ── Özet ── */}
      <View style={S.kart}>
        <View style={S.hap}>
          <Text style={S.hapText}>{tx('OTOMATİK ALIM')}</Text>
        </View>
        <Text style={S.body}>{tx('Seçtiğin gün, seçtiğin tutarla alış emri kendiliğinden verilir. Fiyat düşükken daha çok, yüksekken daha az alırsın.')}</Text>
        {(liste?.length ?? 0) > 0 && (
          <View style={S.ozet}>
            <View style={S.rowBetween}>
              <Text style={S.body}>{tx('Aylık yaklaşık')}</Text>
              <Text style={[S.bodyMedium, { color: R.VURGU_ACIK, fontWeight: '800' }]}>{formatTL(aylikToplam)}</Text>
            </View>
            <Text style={S.caption}>{(liste ?? []).filter((x) => x.aktif).length} talimat açık</Text>
          </View>
        )}
      </View>

      {/* ── Talimatlarım ── */}
      {hata && <Text style={S.hata}>{hata}</Text>}
      {liste === null && !hata && <ActivityIndicator color={R.VURGU} />}
      {liste && liste.length > 0 && (
        <>
          <Text style={S.bolum}>{tx('Talimatların')}</Text>
          <View style={S.kart}>
            {liste.map((t, i) => (
              <View key={t.id} style={[S.satir, i > 0 && S.ayrac, !t.aktif && { opacity: 0.6 }]}>
                <AssetLogo name={t.varlik} size={38} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={S.bodyMedium}>
                    {t.varlik} · {formatTL(t.tutar)}
                  </Text>
                  <Text style={S.caption}>
                    {sikYaz(t.siklik, t.gun)} · {t.aktif ? tx('sonraki {a}', { a: gunYaz(t.sonraki) }) : tx('duraklatıldı')}
                  </Text>
                  {t.son_sonuc && (
                    <Text style={[S.caption, { color: t.son_sonuc === tx('Emir verildi') ? colors.positive.text : colors.warning.text }]}>
                      Son: {t.son_calisma ? gunYaz(t.son_calisma) : ''} · {t.son_sonuc}
                    </Text>
                  )}
                </View>
                <View style={{ alignItems: 'center', gap: 6 }}>
                  <Switch value={t.aktif} onValueChange={(v) => aktif(t, v)} trackColor={{ true: R.VURGU, false: kapali }} thumbColor="#FFFFFF" ios_backgroundColor={kapali} />
                  <Pressable onPress={() => sil(t)} hitSlop={8}>
                    <Ikon name="trash-outline" size={16} color={colors.text.secondary} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {/* ── Yeni talimat ── */}
      <Text style={S.bolum}>{tx('Yeni talimat')}</Text>
      <View style={S.kart}>
        <Text style={S.bodyMedium}>{tx('Ne alınsın?')}</Text>
        {evren.length === 0 ? (
          <Text style={S.caption}>{tx('Portföyünün yatırım evreni boş.')}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
            {evren.map((v) => (
              <Pressable key={v} onPress={() => setVarlik(v)} style={[S.chip, varlik === v && S.chipOn]}>
                <Text style={[S.chipText, varlik === v && S.chipTextOn]}>{v}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {varlik && fiyatlar[varlik] && (
          <Text style={S.caption}>
            {fiyatlar[varlik].ad} · son fiyat {fiyatlar[varlik].fiyat !== null ? formatTL(fiyatlar[varlik].fiyat!) : '—'}
          </Text>
        )}

        <Text style={[S.bodyMedium, { marginTop: 6 }]}>Her seferinde ne kadar?</Text>
        <TextInput style={S.girdi} value={tutar} onChangeText={(t) => setTutar(t.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" placeholder="1000" placeholderTextColor={colors.text.secondary} />

        <Text style={[S.bodyMedium, { marginTop: 6 }]}>{tx('Ne sıklıkla?')}</Text>
        <View style={S.segment}>
          {(['haftalik', 'aylik'] as const).map((x) => (
            <Pressable
              key={x}
              style={[S.segmentItem, siklik === x && S.segmentOn]}
              onPress={() => {
                setSiklik(x);
                setGun(1);
              }}
            >
              <Text style={[S.segmentText, siklik === x && S.segmentTextOn]}>{x === 'haftalik' ? tx('Her hafta') : tx('Her ay')}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
          {(siklik === 'haftalik' ? GUNLER.map((g, i) => ({ v: i + 1, ad: g.slice(0, 3) })) : Array.from({ length: 28 }, (_, i) => ({ v: i + 1, ad: String(i + 1) }))).map(
            (x) => (
              <Pressable key={x.v} onPress={() => setGun(x.v)} style={[S.chip, { minWidth: 46, alignItems: 'center' }, gun === x.v && S.chipOn]}>
                <Text style={[S.chipText, gun === x.v && S.chipTextOn]}>{x.ad}</Text>
              </Pressable>
            ),
          )}
        </ScrollView>

        {gecerli && varlik && (
          <View style={S.ozet}>
            <Text style={S.body}>
              {sikYaz(siklik, gun)} <Text style={{ fontWeight: '800' }}>{formatTL(sayi)}</Text>{tx('ile {a} alınır.', { a: varlik })}</Text>
            <Text style={S.caption}>{tx('İlk emir: {a} · o günün kapanışından sonraki iş günü gerçekleşir. Nakit yetmezse o seferlik atlanır.', { a: tarihYaz(sonraki(siklik, gun)) })}</Text>
          </View>
        )}
        <Pressable style={[S.anaBtn, (!gecerli || kaydediliyor) && S.pasif]} disabled={!gecerli || kaydediliyor} onPress={kur}>
          <Ikon name="repeat" size={18} color={R.VURGU_YAZI} />
          <Text style={S.anaBtnText}>{kaydediliyor ? tx('Kuruluyor…') : tx('Talimatı kur')}</Text>
        </Pressable>
        {sayi > 0 && sayi < 10 && <Text style={S.hata}>{tx('En az 10 ₺ olmalı.')}</Text>}
      </View>
    </RenkliEkran>
  );
}
