import { t, YEREL } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { gunYaz, type ModelBilgisi, type Oneri, type OneriDurumu, oneriApi, retNedeni, type RiskKodu, yuzde } from '@/api/oneri';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { Notice } from '@/components/notice';
import { RejectSheet } from '@/components/reject-sheet';
import { colors, karanlik, radius, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

// Öneri detayı (UC-20, FR-033, FR-053 – FR-057, FR-130, FR-135). Rota parametresi: PORTFÖY id.
// Kullanıcı burada: karışımını seçer (temkinli / dengeli / cesur), payları düzenler, geleceğe bakar,
// neyin kaç TL alınıp satılacağını görür ve uygular / reddeder.
const MAX_WEIGHT = 40; // FR-053
// Sayfanın rengi kırmızı (ana sekmelerle aynı dil: tam siyah zemin, üstten ışık, ince kenarlı koyu kartlar)
const KIRMIZI = karanlik ? '#FB7185' : '#E11D48';
const KIRMIZI_KOYU = '#4C0519';
const KIRMIZI_YAZI = karanlik ? '#2A0610' : '#FFFFFF';
const KART = karanlik ? '#0E0B0C' : colors.background.card;
const KENAR = karanlik ? 'rgba(251,113,133,0.12)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(251,113,133,${a})` : `rgba(225,29,72,${a})`);
const ESIK = 0.05;
const MASRAF_ORANI = 0.0025; // komisyon %0,2 + kayma %0,05
const YILLAR = [1, 3, 5, 10, 20];
const RENKLER = [colors.chart[0], colors.chart[2], colors.chart[3], colors.chart[1], '#38BDF8', '#F472B6', '#A3E635', '#C084FC'];
const NAKIT_RENK = karanlik ? '#52525B' : '#CBD5E1';
const PROFIL_AD: Record<RiskKodu, string> = { temkinli: t('Temkinli'), dengeli: t('Dengeli'), cesur: t('Cesur') };

const korelasyonCumlesi = (v: number) =>
  v >= 0.5 ? t('Çoğu zaman aynı yönde hareket etmiş.') : v >= 0.2 ? t('Zaman zaman aynı yönde hareket etmiş.') : v > -0.2 ? t('Birbirinden bağımsız hareket etmiş.') : t('Çoğu zaman ters yönde hareket etmiş.');
const pct = (v: number) => `%${(v * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;
const puan = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;
const yuvarla = (v: number) => Math.round(v * 100) / 100;

const DURUM: Record<Exclude<OneriDurumu, 'bekliyor'>, { icon: IkonAdi; fg: string; text: string }> = {
  onaylandı: { icon: 'checkmark-circle', fg: colors.positive.text, text: t('Bu öneriyi onayladın.') },
  düzenlendi: { icon: 'options', fg: colors.warning.text, text: t('Paylarını düzenleyerek onayladın.') },
  reddedildi: { icon: 'close-circle', fg: colors.negative.text, text: t('Bu öneriyi reddettin. Portföyün değişmedi.') },
  'süresi doldu': { icon: 'time', fg: colors.text.secondary, text: t('Yeni öneri geldiği için bu önerinin süresi doldu.') },
};

function baslik(r: Oneri): string {
  const al = r.agirliklar.filter((w) => w.oneri - w.onceki > ESIK).length;
  if (r.nakit_onceki >= 50) return t('Nakdini {a} yatırıma dağıt', { a: al });
  const en = [...r.agirliklar].sort((a, b) => Math.abs(b.oneri - b.onceki) - Math.abs(a.oneri - a.onceki))[0];
  if (!en) return t('Dağılımını güncelle');
  return t('{a} payını {b}', { a: en.ad || en.varlik, b: en.oneri > en.onceki ? 'artır' : 'azalt' });
}

// Öneriyi kısa iki satıra çevir (AI sekmesiyle aynı): ne değişiyor, neden
function sadeOzet(r: Oneri) {
  const d = r.agirliklar
    .map((w) => ({ kod: w.varlik, ad: w.ad || w.varlik, once: w.onceki, sonra: w.oneri, f: w.oneri - w.onceki }))
    .filter((x) => Math.abs(x.f) >= 0.5)
    .sort((a, b) => Math.abs(b.f) - Math.abs(a.f));
  if (d.length === 0) return { ne: t('Dağılımın önerilene zaten çok yakın.'), neden: null as string | null };
  const ne = d.slice(0, 2).map((x) => `${x.ad} %${Math.round(x.once)} → %${Math.round(x.sonra)}`).join(' · ');
  const v = Object.fromEntries((r.ayrinti?.varliklar ?? []).map((x) => [x.varlik, x]));
  const art = d.find((x) => x.f > 0);
  const az = d.find((x) => x.f < 0);
  const parca: string[] = [];
  if (art && v[art.kod]) parca.push(t('{a} son 1 yılda {b}%{c} getirdi', { a: art.ad, b: v[art.kod].getiri >= 0 ? '+' : '−', c: Math.abs(Math.round(v[art.kod].getiri * 100)) }));
  if (az && v[az.kod]) parca.push(t('{a} riskin %{b}\'ini taşıyor', { a: az.ad, b: Math.round(v[az.kod].risk_katkisi * 100) }));
  const neden = r.ozet ? r.ozet : parca.length ? `${parca.join('; ')}.` : r.model.kod === 'sac_tkan' ? t('Yapay zekâ modeli son fiyat hareketlerine bakarak karar verdi.') : t('Son 1 yılın fiyatlarına göre risk ve getiri dengelendi.');
  return { ne, neden };
}

function Cubuk({ parcalar }: { parcalar: { renk: string; pay: number }[] }) {
  return (
    <View style={styles.cubuk}>
      {parcalar
        .filter((p) => p.pay > 0.2)
        .map((p, i) => (
          <View key={i} style={{ flex: p.pay, height: 10, borderRadius: 5, backgroundColor: p.renk }} />
        ))}
    </View>
  );
}

// Parlayan kırmızı ana düğme
function AnaBtn({ w, onPress, disabled, children }: { w: number; onPress: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Pressable style={[styles.anaBtn, disabled && { opacity: 0.6 }]} onPress={onPress} disabled={disabled}>
      {w > 0 && (
        <Svg width={w} height={54} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="anaBtnG" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={karanlik ? '#FDA4AF' : '#FB7185'} />
              <Stop offset="1" stopColor={KIRMIZI} />
            </LinearGradient>
          </Defs>
          <Rect width={w} height={54} rx={27} fill="url(#anaBtnG)" />
        </Svg>
      )}
      {children}
    </Pressable>
  );
}

export default function RecommendationDetailScreen() {
  const { id: pid } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<Oneri | null>(null);
  const [model, setModel] = useState<ModelBilgisi | null>(null);
  const [modeller, setModeller] = useState<ModelBilgisi[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [neden, setNeden] = useState(false);
  const [modelAcik, setModelAcik] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [karisim, setKarisim] = useState<RiskKodu | null>(null); // null: önerinin kendisi
  const [duzen, setDuzen] = useState<Record<string, number> | null>(null); // düzenleme açıkken paylar
  const [adim, setAdim] = useState(1); // düzenlerken bir dokunuşta değişen puan
  const [en, setEn] = useState(0);
  const kaydir = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const dagilimY = useRef(0);
  const duzenleAc = () => {
    setDuzen((d) => d ?? { ...hedefRef.current });
    setTimeout(() => kaydir.current?.scrollTo({ y: Math.max(0, dagilimY.current - 12), animated: true }), 60);
  };
  const [yil, setYil] = useState(5);

  const yukle = useCallback(() => {
    if (!pid) return;
    setHata(null);
    Promise.all([oneriApi.guncel(pid), oneriApi.model(pid), oneriApi.modeller(pid)]).then(
      ([o, m, ms]) => {
        setR(o);
        setModel(m);
        setModeller(ms);
        setYukleniyor(false);
      },
      (e) => {
        setHata(hataMetni(e));
        setYukleniyor(false);
      },
    );
  }, [pid]);
  useFocusEffect(yukle);

  const bekliyor = !!r && r.durum === 'bekliyor' && !r.guncel_degil;
  const temel = useMemo(() => Object.fromEntries((r?.agirliklar ?? []).map((w) => [w.varlik, w.oneri])), [r]);
  const secilenKarisim = r?.karisimlar?.find((k) => k.profil === (karisim ?? r?.profil));
  // Ekranda gösterilen hedef paylar: düzenleme > seçilen karışım > öneri (karar verildiyse, verilen karar)
  const hedef: Record<string, number> = useMemo(() => {
    if (!r) return {};
    if (!bekliyor && r.duzenlenen) return r.duzenlenen;
    if (duzen) return duzen;
    if (karisim && karisim !== r.profil && secilenKarisim) return secilenKarisim.agirliklar;
    return temel;
  }, [r, bekliyor, duzen, karisim, secilenKarisim, temel]);
  const hedefRef = useRef(hedef);
  hedefRef.current = hedef;
  const degisti = !!r && bekliyor && (r.agirliklar.some((w) => Math.abs((hedef[w.varlik] ?? 0) - w.oneri) > 0.01) || Object.keys(hedef).some((k) => !(k in temel)));

  const adlar = Object.fromEntries((r?.agirliklar ?? []).map((w) => [w.varlik, w.ad || w.varlik]));
  const satirlar = r
    ? [...r.agirliklar]
        .map((w) => ({ varlik: w.varlik, ad: adlar[w.varlik], onceki: w.onceki, yeni: hedef[w.varlik] ?? 0 }))
        .filter((w) => w.yeni > 0 || w.onceki > 0 || !!duzen)
        .sort((a, b) => b.yeni - a.yeni || b.onceki - a.onceki)
        .map((w, i) => ({ ...w, renk: RENKLER[i % RENKLER.length], fark: w.yeni - w.onceki }))
    : [];
  const toplam = yuvarla(Object.values(hedef).reduce((s, v) => s + v, 0));
  const nakitYeni = Math.max(0, yuvarla(100 - toplam));
  const deger = r?.portfoy_degeri ?? 0;
  const devirPuan = r ? (satirlar.reduce((s, w) => s + Math.abs(w.fark), 0) + Math.abs(nakitYeni - r.nakit_onceki)) / 2 : 0;
  const masraf = degisti ? (devirPuan / 100) * 2 * deger * MASRAF_ORANI : (r?.tahmini_maliyet ?? 0);
  const getiri = secilenKarisim?.getiri ?? r?.ayrinti?.portfoy?.getiri ?? null;
  const oynaklik = secilenKarisim?.oynaklik ?? r?.ayrinti?.portfoy?.oynaklik ?? null;
  const emirler = satirlar.filter((w) => Math.abs(w.fark) >= 0.5).map((w) => ({ ...w, tutar: (Math.abs(w.fark) / 100) * deger }));
  const durum = r && r.durum !== 'bekliyor' ? DURUM[r.durum] : null;
  const uyari = r
    ? r.guncel_degil
      ? t('Yeni öneri oluşturulamadı. Son geçerli dağılımı görüyorsun.')
      : !r.model.yayinda
        ? t('Bu öneri deneysel bir modelden geliyor.')
        : r.kucuk_degisiklik
          ? t('Değişiklik küçük. Masrafa değip değmediğine bak.')
          : null
    : null;

  function payDegistir(sembol: string, d: number) {
    setDuzen((x) => {
      const m = { ...(x ?? hedef) };
      const digerleri = Object.entries(m).reduce((s, [k, v]) => (k === sembol ? s : s + v), 0);
      m[sembol] = Math.max(0, Math.min(MAX_WEIGHT, 100 - digerleri, yuvarla((m[sembol] ?? 0) + d)));
      return m;
    });
  }

  async function uygula() {
    if (!r || !pid) return;
    if (!degisti) return router.push({ pathname: '/onay/[id]', params: { id: pid } });
    const ozet = t('{a} işlem · tahmini masraf {b}. Ertesi işlem günü kapanışında uygulanır.', { a: emirler.length, b: formatTL(masraf) });
    Uyari.alert(duzen ? t('Düzenlediğin payları uygula?') : t('{a} karışımı uygula?', { a: PROFIL_AD[karisim ?? 'dengeli'] }), ozet, [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Uygula'),
        onPress: async () => {
          setMesgul(true);
          try {
            const temiz = Object.fromEntries(Object.entries(hedef).filter(([, v]) => v > 0));
            setR(await oneriApi.duzenle(pid, r.id, temiz));
            setDuzen(null);
            setKarisim(null);
          } catch (e) {
            Uyari.alert(t('Uygulanamadı'), hataMetni(e));
          } finally {
            setMesgul(false);
          }
        },
      },
    ]);
  }

  async function reject(etiket: string | null) {
    if (!r || !pid) return;
    setRejectOpen(false);
    const { neden: n, not } = retNedeni(etiket);
    try {
      setR(await oneriApi.reddet(pid, r.id, n, not));
    } catch (e) {
      Uyari.alert(t('Reddedilemedi'), hataMetni(e));
    }
  }

  // Karar verildi ama işlem henüz yapılmadıysa: geri al, öneri yeniden beklemeye döner, düzeltilebilir
  function geriAl(duzenleyecek: boolean) {
    if (!r || !pid) return;
    Uyari.alert(t('Kararını değiştir?'), t('Verdiğin karar geri alınır, öneri yeniden kararını bekler. İşlem henüz yapılmadığı için portföyün değişmez.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Geri al'),
        onPress: async () => {
          setMesgul(true);
          try {
            const o = await oneriApi.geriAl(pid, r.id);
            setR(o);
            setKarisim(null);
            setDuzen(null);
            if (duzenleyecek) setTimeout(duzenleAc, 120);
          } catch (e) {
            Uyari.alert(t('Geri alınamadı'), hataMetni(e));
          } finally {
            setMesgul(false);
          }
        },
      },
    ]);
  }

  async function yeniIste() {
    if (!pid) return;
    setMesgul(true);
    try {
      setR(await oneriApi.yenile(pid));
      setKarisim(null);
      setDuzen(null);
    } catch (e) {
      Uyari.alert(t('Yeni öneri yok'), hataMetni(e));
    } finally {
      setMesgul(false);
    }
  }

  function modelDegistir(m: ModelBilgisi) {
    if (!pid || m.kod === model?.kod) return;
    const uyariMetni = [
      m.yayinda ? null : t('{a} deneysel: doğrulamada klasik modelleri geçemedi.', { a: m.ad }),
      m.hazir ? t('Yeni öneri bu modelle hemen hazırlanacak.') : t('Bu model uygulamada henüz öneri üretmiyor.'),
      r?.durum === 'bekliyor' ? t('Bekleyen önerinin süresi dolacak.') : null,
    ]
      .filter(Boolean)
      .join('\n');
    Uyari.alert(t('{a} modeline geç?', { a: m.ad }), uyariMetni || 'Bundan sonraki öneriler bu modelden gelecek.', [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Geç'),
        onPress: async () => {
          setMesgul(true);
          try {
            setModel(await oneriApi.modelSec(pid, m.kod));
            try {
              setR(await oneriApi.yenile(pid)); // yeni modelin önerisi hemen gelsin
              setKarisim(null);
              setDuzen(null);
            } catch {
              yukle();
            }
          } catch (e) {
            Uyari.alert(t('Model değiştirilemedi'), hataMetni(e));
          } finally {
            setMesgul(false);
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={340} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="oneriIsik" cx="50%" cy="0%" rx="75%" ry="100%">
              <Stop offset="0" stopColor={KIRMIZI} stopOpacity={karanlik ? 0.34 : 0.15} />
              <Stop offset="0.55" stopColor={KIRMIZI_KOYU} stopOpacity={karanlik ? 0.3 : 0.05} />
              <Stop offset="1" stopColor={colors.background.screen} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={340} fill="url(#oneriIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={kaydir} contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel={t('Geri')}>
              <Ikon name="arrow-back" size={20} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.ustBaslik}>{t('Öneriyi incele')}</Text>
            {r && bekliyor ? (
              <Pressable style={[styles.circleBtn, duzen && { backgroundColor: KIRMIZI }]} onPress={() => (duzen ? setDuzen(null) : duzenleAc())} accessibilityLabel={t('Düzenle')}>
                <Ikon name={duzen ? 'checkmark' : 'create-outline'} size={18} color={duzen ? KIRMIZI_YAZI : colors.text.primary} />
              </Pressable>
            ) : (
              <View style={{ width: 40 }} />
            )}
          </View>

          {yukleniyor && <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.xl }} />}
          {hata && <Notice variant="danger" message={hata} />}

          {!yukleniyor && !hata && !r && (
            <View style={[styles.kart, { alignItems: 'center', paddingVertical: spacing.xl }]}>
              <Ikon name="sparkles-outline" size={30} color={colors.text.secondary} />
              <Text style={styles.kartBaslik}>{t('Henüz öneri yok')}</Text>
              <Text style={[styles.ikinci, { textAlign: 'center' }]}>{t('Öneri için portföyünde en az 3 yatırım olmalı. Öneriler her akşam güncellenir.')}</Text>
              <Pressable style={[styles.anaBtn, { alignSelf: 'stretch' }, mesgul && { opacity: 0.6 }]} onPress={yeniIste} disabled={mesgul}>
                {mesgul ? <ActivityIndicator color={KIRMIZI_YAZI} /> : <Text style={styles.anaBtnText}>{t('Şimdi öneri iste')}</Text>}
              </Pressable>
              <Pressable style={styles.ikincilBtn} onPress={() => router.push({ pathname: '/portfoy-varliklar', params: { id: pid } })}>
                <Text style={styles.ikincilBtnText}>{t('Varlıkları düzenle')}</Text>
              </Pressable>
            </View>
          )}

          {r && (
            <>
              {/* ── Büyük cümle ── */}
              <View style={{ gap: 6 }}>
                <Text style={styles.tarih}>
                  {gunYaz(r.tarih)} verisiyle · {model?.ad ?? r.model.ad}
                </Text>
                <Text style={styles.headline}>{baslik(r)}</Text>
                {(() => {
                  const o = sadeOzet(r);
                  return (
                    <View style={{ gap: 4 }}>
                      <Text style={styles.lead}>{o.ne}</Text>
                      {o.neden && <Text style={styles.ikinci}>{o.neden}</Text>}
                    </View>
                  );
                })()}
              </View>

              {!bekliyor && (
                <View style={styles.salt}>
                  <Ikon name="lock-closed" size={16} color={colors.text.secondary} />
                  <Text style={[styles.ikinci, { flex: 1 }]}>
                    {r.geri_alinabilir
                      ? t('Bu öneriye karar verdin. İşlem henüz yapılmadı; istersen kararını değiştirebilirsin.')
                      : t('Bu öneriye karar verildi, sadece görüntülüyorsun.')}
                  </Text>
                </View>
              )}

              {uyari && (
                <View style={styles.uyari}>
                  <Ikon name="information-circle-outline" size={18} color={colors.warning.text} />
                  <Text style={[styles.ikinci, { flex: 1, color: colors.text.primary }]}>{uyari}</Text>
                </View>
              )}

              {/* ── Karışımını seç ── */}
              {bekliyor && (r.karisimlar?.length ?? 0) > 0 && !duzen && (
                <View style={styles.kart}>
                  <Text style={styles.kartBaslik}>{t('Karışımını seç')}</Text>
                  <View style={styles.karisimlar}>
                    {r.karisimlar!.map((k) => {
                      const on = (karisim ?? r.profil) === k.profil;
                      return (
                        <Pressable key={k.profil} style={[styles.karisim, on && styles.karisimOn]} onPress={() => setKarisim(k.profil)} accessibilityState={{ selected: on }}>
                          <Text style={[styles.karisimAd, on && { color: KIRMIZI }]}>{PROFIL_AD[k.profil]}</Text>
                          <Text style={styles.kucuk}>{k.getiri != null ? t('{a}{b} / yıl', { a: k.getiri >= 0 ? '+' : '', b: pct(k.getiri) }) : '—'}</Text>
                          {k.profil === r.profil && <Text style={styles.rozet}>{t('Senin profilin')}</Text>}
                        </Pressable>
                      );
                    })}
                  </View>
                  {r.varsayilan_profil && (
                    <Pressable onPress={() => router.push('/risk')} hitSlop={6}>
                      <Text style={[styles.kucuk, { color: KIRMIZI }]}>{t('Profilini öğrenmek için risk testini çöz ›')}</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {/* ── Dağılım: şu an / hedef (düzenlenebilir) ── */}
              <View style={[styles.kart, duzen && { borderColor: ince(0.5) }]} onLayout={(e) => (dagilimY.current = e.nativeEvent.layout.y)}>
                <View style={styles.acilir}>
                  <Text style={styles.kartBaslik}>{duzen ? t('Paylarını düzenle') : t('Dağılım')}</Text>
                  {bekliyor && (
                    <Pressable onPress={() => (duzen ? setDuzen(null) : duzenleAc())} hitSlop={8} style={[styles.duzenBtn, duzen && { backgroundColor: KIRMIZI, borderColor: KIRMIZI }]}>
                      <Ikon name={duzen ? 'checkmark' : 'create-outline'} size={15} color={duzen ? KIRMIZI_YAZI : KIRMIZI} />
                      <Text style={[styles.duzenText, duzen && { color: KIRMIZI_YAZI }]}>{duzen ? t('Bitti') : t('Düzenle')}</Text>
                    </Pressable>
                  )}
                </View>
                {duzen && (
                  <View style={styles.duzenArac}>
                    <Text style={styles.kucuk}>{t('Adım')}</Text>
                    {[1, 5].map((a) => (
                      <Pressable key={a} style={[styles.adimSec, adim === a && styles.adimSecOn]} onPress={() => setAdim(a)}>
                        <Text style={[styles.adimSecText, adim === a && { color: KIRMIZI_YAZI }]}>{a} puan</Text>
                      </Pressable>
                    ))}
                    <View style={{ flex: 1 }} />
                    <Pressable style={styles.row} onPress={() => setDuzen({ ...temel })} hitSlop={8}>
                      <Ikon name="refresh" size={13} color={KIRMIZI} />
                      <Text style={styles.linkText}>{t('Baştan al')}</Text>
                    </Pressable>
                  </View>
                )}
                <View style={{ gap: 6 }}>
                  <Text style={styles.ikinci}>{t('Şu an')}</Text>
                  <Cubuk parcalar={[...satirlar.map((w) => ({ renk: w.renk, pay: w.onceki })), { renk: NAKIT_RENK, pay: r.nakit_onceki }]} />
                </View>
                <View style={{ gap: 6 }}>
                  <Text style={styles.ikinci}>{duzen ? t('Senin payların') : karisim && karisim !== r.profil ? t('{a} karışım', { a: PROFIL_AD[karisim] }) : bekliyor ? t('Önerilen') : t('Uygulanan')}</Text>
                  <Cubuk parcalar={[...satirlar.map((w) => ({ renk: w.renk, pay: w.yeni })), { renk: NAKIT_RENK, pay: nakitYeni }]} />
                </View>

                <View style={{ marginTop: spacing.xs }}>
                  {satirlar.map((w, i) => (
                    <View key={w.varlik} style={[styles.satir, i > 0 && styles.ayrac]}>
                      <View style={[styles.nokta, { backgroundColor: w.renk }]} />
                      <AssetLogo name={w.varlik} size={30} />
                      <Text style={styles.satirAd} numberOfLines={1}>
                        {w.ad}
                      </Text>
                      {duzen ? (
                        <View style={styles.adimlar}>
                          <Pressable style={styles.adimBtn} onPress={() => payDegistir(w.varlik, -adim)} disabled={w.yeni <= 0} accessibilityLabel={t('{a} azalt', { a: w.ad })}>
                            <Ikon name="remove" size={16} color={w.yeni <= 0 ? colors.text.secondary : colors.text.primary} />
                          </Pressable>
                          <Text style={styles.yeniDuzen}>{yuzde(w.yeni)}</Text>
                          <Pressable
                            style={styles.adimBtn}
                            onPress={() => payDegistir(w.varlik, adim)}
                            disabled={w.yeni >= MAX_WEIGHT || nakitYeni <= 0}
                            accessibilityLabel={t('{a} artır', { a: w.ad })}
                          >
                            <Ikon name="add" size={16} color={w.yeni >= MAX_WEIGHT || nakitYeni <= 0 ? colors.text.secondary : colors.text.primary} />
                          </Pressable>
                        </View>
                      ) : (
                        <>
                          <Text style={styles.onceki}>{yuzde(w.onceki)}</Text>
                          <Ikon name="arrow-forward" size={13} color={colors.text.secondary} />
                          <Text style={styles.yeni}>{yuzde(w.yeni)}</Text>
                          <Text style={[styles.fark, { color: Math.abs(w.fark) <= ESIK ? colors.text.secondary : w.fark > 0 ? colors.positive.text : colors.negative.text }]}>
                            {Math.abs(w.fark) <= ESIK ? '0' : puan(w.fark)}
                          </Text>
                        </>
                      )}
                    </View>
                  ))}
                  <View style={[styles.satir, styles.ayrac]}>
                    <View style={[styles.nokta, { backgroundColor: NAKIT_RENK }]} />
                    <View style={styles.nakitSimge}>
                      <Ikon name="wallet-outline" size={16} color={colors.text.primary} />
                    </View>
                    <Text style={styles.satirAd}>{t('Nakit')}</Text>
                    {!duzen && <Text style={styles.onceki}>{yuzde(r.nakit_onceki)}</Text>}
                    {!duzen && <Ikon name="arrow-forward" size={13} color={colors.text.secondary} />}
                    <Text style={duzen ? styles.yeniDuzen : styles.yeni}>{yuzde(nakitYeni)}</Text>
                    {!duzen && <Text style={[styles.fark, { color: colors.text.secondary }]}>{puan(nakitYeni - r.nakit_onceki)}</Text>}
                  </View>
                </View>
                {duzen && <Text style={styles.kucuk}>{t('Bir yatırıma en fazla %{a}. Kalan nakit olarak durur.', { a: MAX_WEIGHT })}</Text>}
              </View>

              {/* ── Gelecekte ne olur? ── */}
              {getiri != null && deger > 0 && (
                <View style={styles.kart}>
                  <Text style={styles.kartBaslik}>Gelecekte ne olur?</Text>
                  <Text style={styles.proje}>≈ {formatTL(deger * Math.pow(1 + getiri, yil))}</Text>
                  <Text style={styles.ikinci}>
                    Bugün {formatTL(deger)} · yılda ort. {getiri >= 0 ? '+' : ''}
                    {pct(getiri)}
                    {oynaklik != null ? t(' · yıllık dalga ±{a}', { a: pct(oynaklik) }) : ''}
                  </Text>
                  <View style={styles.yillar}>
                    {YILLAR.map((y) => (
                      <Pressable key={y} style={[styles.yilBtn, yil === y && styles.yilOn]} onPress={() => setYil(y)} accessibilityState={{ selected: yil === y }}>
                        <Text style={[styles.yilText, yil === y && { color: KIRMIZI_YAZI }]}>{t('{a} yıl', { a: y })}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.kucuk}>Geçmiş 1 yılın ortalamasıyla hesaplanır; garanti değildir, zarar da edebilirsin.</Text>
                </View>
              )}

              {/* ── Uygularsan: neyin kaç TL alınıp satılacağı ── */}
              {bekliyor && (
                <View style={styles.kart}>
                  <Text style={styles.kartBaslik}>{t('Uygularsan')}</Text>
                  {emirler.length === 0 && <Text style={styles.ikinci}>{t('Bir şey değişmiyor.')}</Text>}
                  {emirler.map((e, i) => (
                    <View key={e.varlik} style={[styles.bilgi, i > 0 && styles.ayrac]}>
                      <Text style={styles.satirAd} numberOfLines={1}>
                        <Text style={{ color: e.fark > 0 ? colors.positive.text : colors.negative.text, fontWeight: '700' }}>{e.fark > 0 ? 'Al' : t('Sat')}</Text> {e.ad}
                      </Text>
                      <Text style={styles.bilgiDeger}>{deger > 0 ? formatTL(e.tutar) : yuzde(Math.abs(e.fark))}</Text>
                    </View>
                  ))}
                  <View style={[styles.bilgi, styles.ayrac]}>
                    <Text style={styles.ikinci}>{t('Tahmini masraf')}</Text>
                    <Text style={styles.bilgiDeger}>{formatTL(masraf)}</Text>
                  </View>
                </View>
              )}

              {/* ── Neden bu dağılım? ── */}
              <View style={styles.kart}>
                <Pressable style={styles.acilir} onPress={() => setNeden(!neden)} accessibilityRole="button">
                  <Text style={styles.kartBaslik}>{t('Neden bu dağılım?')}</Text>
                  <Ikon name={neden ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.secondary} />
                </Pressable>
                {neden && (
                  <View style={{ gap: spacing.md }}>
                    {r.aciklama_kaynak === 'ai' && (
                      <View style={styles.aiEtiket}>
                        <Ikon name="sparkles" size={12} color={KIRMIZI} weight="fill" />
                        <Text style={styles.aiEtiketYazi}>{t('Yapay zekâ bugünün rakamlarıyla yazdı')}</Text>
                      </View>
                    )}
                    <Text style={[styles.ikinci, { color: colors.text.primary }]}>{r.aciklama}</Text>
                    {r.ayrinti?.varliklar && (
                      <>
                        <Text style={styles.ikinci}>{t('Son 1 yılın verisi. Çubuk, toplam riskin ne kadarının o yatırımdan geldiğini gösterir.')}</Text>
                        {r.ayrinti.varliklar.map((v) => (
                          <View key={v.varlik} style={{ gap: 4 }}>
                            <View style={styles.bilgi}>
                              <Text style={styles.satirAd}>{adlar[v.varlik] ?? v.varlik}</Text>
                              <Text style={[styles.kucuk, { color: v.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>
                                getiri {v.getiri >= 0 ? '+' : ''}
                                {pct(v.getiri)}
                              </Text>
                              <Text style={styles.kucuk}>dalga {pct(v.oynaklik)}</Text>
                            </View>
                            <View style={styles.riskIz}>
                              <View style={[styles.riskDolu, { width: `${Math.min(100, Math.max(2, v.risk_katkisi * 100))}%` }]} />
                            </View>
                          </View>
                        ))}
                      </>
                    )}
                    {r.ayrinti?.korelasyon && r.ayrinti.korelasyon.length > 0 && (
                      <View style={{ gap: 6 }}>
                        <Text style={styles.altBaslik}>{t('Birlikte nasıl hareket ediyorlar?')}</Text>
                        {r.ayrinti.korelasyon.map((c) => (
                          <Text key={c.a + c.b} style={styles.ikinci}>
                            <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                              {c.a} · {c.b}:
                            </Text>{' '}
                            {korelasyonCumlesi(c.r)}
                          </Text>
                        ))}
                      </View>
                    )}
                    <Text style={styles.kucuk}>{t('Aldığın riske göre kazancı en yüksek yapan, tek yatırımı en fazla %{a} olan dağılım. Masraf: işlem ücreti %0,2 + fiyat farkı %0,05.', { a: MAX_WEIGHT })}</Text>
                  </View>
                )}
              </View>

              {/* ── Karar ── */}
              {bekliyor ? (
                <View style={{ gap: spacing.xs }}>
                  <AnaBtn w={en - spacing.lg * 2} onPress={uygula} disabled={mesgul}>
                    {mesgul ? (
                      <ActivityIndicator color={KIRMIZI_YAZI} />
                    ) : (
                      <Text style={styles.anaBtnText}>{!degisti ? t('Öneriyi uygula') : duzen ? t('Düzenlediğimi uygula') : t('{a} karışımı uygula', { a: PROFIL_AD[karisim ?? 'dengeli'] })}</Text>
                    )}
                  </AnaBtn>
                  {!duzen && (
                    <Pressable style={styles.ikincilBtn2} onPress={duzenleAc}>
                      <Ikon name="create-outline" size={16} color={KIRMIZI} />
                      <Text style={styles.ikincilBtn2Text}>{t('Payları kendim düzenleyeyim')}</Text>
                    </Pressable>
                  )}
                  {degisti ? (
                    <Pressable
                      style={styles.redBtn}
                      onPress={() => {
                        setDuzen(null);
                        setKarisim(null);
                      }}
                    >
                      <Text style={[styles.redText, { color: colors.text.secondary }]}>{t('Öneriye geri dön')}</Text>
                    </Pressable>
                  ) : (
                    <Pressable style={styles.redBtn} onPress={() => setRejectOpen(true)}>
                      <Text style={styles.redText}>{t('Reddet')}</Text>
                    </Pressable>
                  )}
                  <Text style={[styles.kucuk, { textAlign: 'center' }]}>{t('Onaylarsan ertesi işlem günü kapanışında uygulanır.')}</Text>
                </View>
              ) : (
                durum && (
                  <View style={[styles.kart, styles.durumKart]}>
                    <Ikon name={durum.icon} size={22} color={durum.fg} weight="fill" />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.satirAd, { color: durum.fg }]}>{durum.text}</Text>
                      {(r.durum === 'onaylandı' || r.durum === 'düzenlendi') && (
                        <Text style={styles.ikinci}>
                          {r.gerceklesme_gunu ? t('{a} kapanışıyla uygulandı.', { a: gunYaz(r.gerceklesme_gunu) }) : t('Bir sonraki işlem günü kapanışında uygulanacak.')}
                        </Text>
                      )}
                    </View>
                  </View>
                )
              )}
              {!bekliyor && r.geri_alinabilir && (
                <View style={{ gap: spacing.xs }}>
                  <AnaBtn w={en - spacing.lg * 2} onPress={() => geriAl(true)} disabled={mesgul}>
                    {mesgul ? <ActivityIndicator color={KIRMIZI_YAZI} /> : <Text style={styles.anaBtnText}>{t('Kararını düzelt')}</Text>}
                  </AnaBtn>
                  <Pressable style={styles.ikincilBtn2} onPress={() => geriAl(false)} disabled={mesgul}>
                    <Ikon name="refresh" size={16} color={KIRMIZI} />
                    <Text style={styles.ikincilBtn2Text}>{t('Kararı geri al')}</Text>
                  </Pressable>
                  <Text style={[styles.kucuk, { textAlign: 'center' }]}>{t('Ertesi iş günü kapanışında işlem yapılana kadar değiştirebilirsin.')}</Text>
                </View>
              )}
              {!bekliyor && !r.geri_alinabilir && (
                <AnaBtn w={en - spacing.lg * 2} onPress={yeniIste} disabled={mesgul}>
                  {mesgul ? <ActivityIndicator color={KIRMIZI_YAZI} /> : <Text style={styles.anaBtnText}>{t('Yeni öneri iste')}</Text>}
                </AnaBtn>
              )}
            </>
          )}

          {/* ── Model ── */}
          {modeller.length > 0 && (
            <View style={styles.kart}>
              <Pressable style={styles.acilir} onPress={() => setModelAcik(!modelAcik)} accessibilityRole="button">
                <View style={{ flex: 1 }}>
                  <Text style={styles.kartBaslik}>{t('Model')}</Text>
                  <Text style={styles.ikinci}>
                    {model?.ad ?? '—'} · {model?.yayinda ? t('yayında') : 'deneysel'}
                  </Text>
                </View>
                <Ikon name={modelAcik ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.secondary} />
              </Pressable>
              {modelAcik &&
                modeller.map((m) => {
                  const on = m.kod === model?.kod;
                  return (
                    <Pressable key={m.kod} style={[styles.modelSatir, on && styles.modelSecili]} onPress={() => modelDegistir(m)} disabled={mesgul}>
                      <Ikon name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.accent.default : colors.text.secondary} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.satirAd}>
                          {m.ad} <Text style={styles.ikinci}>{m.yayinda ? t('· yayında') : t('· deneysel')}</Text>
                        </Text>
                        <Text style={styles.kucuk}>
                          {m.not ?? ''}
                          {!m.hazir ? ' Henüz öneri üretmiyor.' : ''}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
            </View>
          )}

          <Text style={styles.footer}>Simülatördür; yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
      <RejectSheet visible={rejectOpen} onClose={() => setRejectOpen(false)} onReject={reject} />
    </View>
  );
}

const styles = StyleSheet.create({
  aiEtiket: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(251,113,133,0.12)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  aiEtiketYazi: { fontSize: 11, fontWeight: '700', color: KIRMIZI },
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  circleBtn: { width: 40, height: 40, borderRadius: radius.full, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ustBaslik: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  tarih: { fontSize: 13, color: colors.text.secondary },
  headline: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.6 },
  lead: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.text.primary },
  uyari: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.warning.background, borderRadius: 16, padding: spacing.sm + 2 },
  kart: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  kartBaslik: { fontSize: 16, fontWeight: '600', color: colors.text.primary },
  altBaslik: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  karisimlar: { flexDirection: 'row', gap: spacing.xs },
  salt: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: 16, backgroundColor: ince(0.07) },
  karisim: { flex: 1, gap: 2, padding: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: ince(0.15), backgroundColor: ince(0.04) },
  karisimOn: { borderColor: KIRMIZI, backgroundColor: ince(0.12) },
  karisimAd: { fontSize: 14, fontWeight: '700', color: colors.text.primary },
  rozet: { fontSize: 10, fontWeight: '600', color: KIRMIZI, marginTop: 2 },
  duzenBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: radius.full, backgroundColor: ince(0.08), borderWidth: 1, borderColor: ince(0.35) },
  duzenArac: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ince(0.06), borderRadius: 14, padding: 8 },
  adimSec: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, backgroundColor: ince(0.08) },
  adimSecOn: { backgroundColor: KIRMIZI },
  adimSecText: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
  linkText: { fontSize: 13, fontWeight: '700', color: KIRMIZI },
  duzenText: { fontSize: 13, fontWeight: '700', color: KIRMIZI },
  cubuk: { flexDirection: 'row', gap: 3 },
  satir: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  ayrac: { borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.line },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  nakitSimge: { width: 30, height: 30, borderRadius: 15, backgroundColor: ince(0.08), alignItems: 'center', justifyContent: 'center' },
  satirAd: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text.primary },
  onceki: { fontSize: 13, color: colors.text.secondary, minWidth: 34, textAlign: 'right' },
  yeni: { fontSize: 15, fontWeight: '700', color: colors.text.primary, minWidth: 36 },
  yeniDuzen: { fontSize: 15, fontWeight: '700', color: colors.text.primary, minWidth: 44, textAlign: 'center' },
  fark: { fontSize: 13, fontWeight: '600', minWidth: 34, textAlign: 'right' },
  adimlar: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  adimBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.screen, alignItems: 'center', justifyContent: 'center' },
  proje: { fontSize: 32, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.8 },
  yillar: { flexDirection: 'row', gap: 6, marginTop: 4 },
  yilBtn: { flex: 1, height: 34, borderRadius: radius.full, backgroundColor: ince(0.06), alignItems: 'center', justifyContent: 'center' },
  yilOn: { backgroundColor: KIRMIZI },
  yilText: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
  bilgi: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: 8 },
  bilgiDeger: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
  acilir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  riskIz: { height: 6, borderRadius: 3, backgroundColor: ince(0.1), overflow: 'hidden' },
  riskDolu: { height: 6, borderRadius: 3, backgroundColor: KIRMIZI },
  ikinci: { fontSize: 13, lineHeight: 18, color: colors.text.secondary },
  kucuk: { fontSize: 12, lineHeight: 17, color: colors.text.secondary },
  anaBtn: { height: 54, borderRadius: 27, backgroundColor: KIRMIZI, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ikincilBtn2: { flexDirection: 'row', height: 50, borderRadius: 25, borderWidth: 1, borderColor: ince(0.4), backgroundColor: ince(0.06), alignItems: 'center', justifyContent: 'center', gap: 8 },
  ikincilBtn2Text: { fontSize: 15, fontWeight: '700', color: KIRMIZI },
  anaBtnText: { fontSize: 16, fontWeight: '800', color: KIRMIZI_YAZI },
  redBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  redText: { fontSize: 15, fontWeight: '600', color: colors.negative.text },
  durumKart: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ikincilBtn: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, height: 44, borderRadius: radius.full, borderWidth: 1, borderColor: ince(0.35), backgroundColor: ince(0.06), alignItems: 'center', justifyContent: 'center' },
  ikincilBtnText: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
  modelSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md },
  modelSecili: { backgroundColor: ince(0.08) },
  footer: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
});
