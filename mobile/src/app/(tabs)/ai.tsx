import { t, YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { type ReactNode, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { type Karne, type Oneri, oneriApi, type RiskKodu } from '@/api/oneri';
import { AssetLogo } from '@/components/asset-logo';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { useTabBosluk } from '@/components/tab-bar';
import { useSekmeBasi } from '@/hooks/use-sekme-basi';
import { useDikeyKaydirma } from '@/hooks/use-swipe-lock';
import { colors, karanlik, radius, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

// AI sekmesi — ana sekmelerin dili (tam siyah, üstten ışık, ince kenarlı koyu kartlar), ama "aurora" renkli:
// yapay zekâ ürünlerinde alışılan mor → pembe → camgöbeği geçişi. Her bölüm kendi tonunda parlar.
// Veriler gerçek: güncel öneri ve açıklaması (/oneri), karar karnesi (/karne).
const AURORA = karanlik ? ['#818CF8', '#C084FC', '#F472B6', '#22D3EE'] : ['#4F46E5', '#9333EA', '#DB2777', '#0891B2'];
const [MOR, ERGUVAN, PEMBE, CAMGOBEGI] = AURORA;
const PALET = [...AURORA, karanlik ? '#34D399' : '#059669', karanlik ? '#FBBF24' : '#B45309', karanlik ? '#A3E635' : '#4D7C0F', karanlik ? '#FB7185' : '#BE123C'];
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const hex = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const DURUM: Record<string, { ad: string; renk: string }> = {
  bekliyor: { ad: t('Kararını bekliyor'), renk: CAMGOBEGI },
  onaylandı: { ad: t('Uyguladın'), renk: colors.positive.text },
  düzenlendi: { ad: t('Düzenleyip uyguladın'), renk: colors.positive.text },
  reddedildi: { ad: t('Reddettin'), renk: colors.negative.text },
  'süresi doldu': { ad: t('Süresi doldu'), renk: colors.text.secondary },
};
const PROFIL_AD: Record<RiskKodu, string> = { temkinli: t('Temkinli'), dengeli: t('Dengeli'), cesur: t('Cesur') };
const QUESTIONS = [t('Neden bu dağılım?'), t('Bu öneri riskli mi?'), 'Uygulamazsam ne olur?', t('Masrafı ne kadar?')];

const pct = (v: number, d = 1) => `%${Math.abs(v * 100).toLocaleString(YEREL, { maximumFractionDigits: d })}`;
const sPct = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${pct(v, d)}`;
const puan = (v: number) => t('{a} puan', { a: Math.abs(v).toLocaleString(YEREL, { maximumFractionDigits: 1 }) });
const gunYaz = (g: string) => new Date(`${g}T12:00:00`).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });

// "Altını artır, THY'yi azalt" gibi tek cümle
function baslik(r: Oneri) {
  const d = r.agirliklar.map((w) => ({ ad: w.ad || w.varlik, f: w.oneri - w.onceki })).filter((x) => Math.abs(x.f) >= 0.5);
  if (d.length === 0) return t('Dağılımın iyi, değişiklik gerekmiyor');
  const art = [...d].sort((a, b) => b.f - a.f)[0];
  const az = [...d].sort((a, b) => a.f - b.f)[0];
  if (art.f > 0 && az.f < 0) return t('{a} payını artır, {b} payını azalt', { a: art.ad, b: az.ad });
  return art.f > 0 ? t('{a} payını artır', { a: art.ad }) : t('{a} payını azalt', { a: az.ad });
}

// Öneriyi kullanıcı diliyle iki kısa satıra çevir: ne değişiyor, neden (backend'in teknik açıklaması yerine)
function sadeOzet(r: Oneri) {
  const d = r.agirliklar
    .map((w) => ({ kod: w.varlik, ad: w.ad || w.varlik, once: w.onceki, sonra: w.oneri, f: w.oneri - w.onceki }))
    .filter((x) => Math.abs(x.f) >= 0.5)
    .sort((a, b) => Math.abs(b.f) - Math.abs(a.f));
  if (d.length === 0) return { ne: t('Dağılımın önerilene zaten çok yakın. Bir şey yapmana gerek yok.'), neden: null as string | null };
  const ne = 'Öneri: ' + d.slice(0, 2).map((x) => `${x.ad} %${Math.round(x.once)} → %${Math.round(x.sonra)}`).join(', ') + '.';
  const v = Object.fromEntries((r.ayrinti?.varliklar ?? []).map((x) => [x.varlik, x]));
  const art = d.find((x) => x.f > 0);
  const az = d.find((x) => x.f < 0);
  const parca: string[] = [];
  if (art && v[art.kod]) parca.push(t('{a} son 1 yılda {b} getirdi', { a: art.ad, b: sPct(v[art.kod].getiri, 0) }));
  if (az && v[az.kod]) parca.push(t('{a} riskin {b}\'ini taşıyor', { a: az.ad, b: pct(v[az.kod].risk_katkisi, 0) }));
  const neden = r.ozet
    ? t('Neden: {a}', { a: r.ozet })
    : parca.length
    ? t('Neden: {a}.', { a: parca.join('; ') })
    : r.model.kod === 'sac_tkan'
      ? 'Neden: Yapay zekâ modeli son fiyat hareketlerine bakarak karar verdi.'
      : t('Neden: Son 1 yılın fiyatlarına göre risk ve getiri dengelendi.');
  return { ne, neden };
}

export default function AiScreen() {
  const altBosluk = useTabBosluk(); // alt sekme çubuğunun altında içerik kalmasın
  const dikey = useDikeyKaydirma(); // dikey kaydırırken yana sekme geçişi kilitli
  const sekmeBasi = useSekmeBasi(); // alttaki çubuktan basınca sayfa en baştan açılır
  const { secili } = usePortfoyler();
  const [r, setR] = useState<Oneri | null | undefined>(undefined); // undefined: yükleniyor, null: öneri yok
  const [karne, setKarne] = useState<Karne | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [istiyor, setIstiyor] = useState(false);
  const [en, setEn] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!secili) {
        setR(null);
        return;
      }
      setHata(null);
      oneriApi.guncel(secili.id).then(setR, (e) => {
        setHata(hataMetni(e));
        setR(null);
      });
      oneriApi.karne(secili.id).then(setKarne, () => setKarne(null));
    }, [secili]),
  );

  const iste = () => {
    if (!secili || istiyor) return;
    setIstiyor(true);
    oneriApi.yenile(secili.id).then(
      (o) => {
        setR(o);
        setIstiyor(false);
      },
      (e) => {
        setHata(hataMetni(e));
        setIstiyor(false);
      },
    );
  };

  const degisen = r ? [...r.agirliklar].filter((w) => Math.abs(w.oneri - w.onceki) >= 0.5).sort((a, b) => Math.abs(b.oneri - b.onceki) - Math.abs(a.oneri - a.onceki)) : [];
  const nakitFark = r ? r.nakit_oneri - r.nakit_onceki : 0;
  const ad = Object.fromEntries((r?.agirliklar ?? []).map((w) => [w.varlik, w.ad || w.varlik]));
  const varliklar = r?.ayrinti?.varliklar ? [...r.ayrinti.varliklar].sort((a, b) => b.risk_katkisi - a.risk_katkisi) : [];
  const enRiskli = varliklar[0];
  const durum = r ? (DURUM[r.durum] ?? DURUM.bekliyor) : null;
  const yapayZeka = r?.model.kod === 'sac_tkan';
  const w = en - spacing.lg * 2;

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {/* Aurora: üç renkli ışık */}
      {en > 0 && (
        <Svg width={en} height={420} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="auSol" cx="10%" cy="0%" rx="70%" ry="80%">
              <Stop offset="0" stopColor={MOR} stopOpacity={karanlik ? 0.4 : 0.16} />
              <Stop offset="1" stopColor={MOR} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="auOrta" cx="60%" cy="0%" rx="55%" ry="70%">
              <Stop offset="0" stopColor={PEMBE} stopOpacity={karanlik ? 0.26 : 0.1} />
              <Stop offset="1" stopColor={PEMBE} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="auSag" cx="100%" cy="10%" rx="55%" ry="70%">
              <Stop offset="0" stopColor={CAMGOBEGI} stopOpacity={karanlik ? 0.24 : 0.1} />
              <Stop offset="1" stopColor={CAMGOBEGI} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={420} fill="url(#auSol)" />
          <Rect width={en} height={420} fill="url(#auOrta)" />
          <Rect width={en} height={420} fill="url(#auSag)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView ref={sekmeBasi} {...dikey} contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]}>
          {/* ── ÜST ── */}
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.title}>AI</Text>
              <Text style={styles.sub}>{t('Her iş günü piyasayı senin için inceler.')}</Text>
            </View>
            <Pressable style={styles.chatBtn} onPress={() => router.push('/asistan')} accessibilityLabel={t('AI\'ye sor')}>
              <AuroraDaire boyut={50} />
              <Ikon name="chatbubble-ellipses" size={21} color="#FFFFFF" weight="fill" />
            </Pressable>
          </View>

          {/* ── 1) BUGÜNÜN ÖNERİSİ (gerçek) ── */}
          <AuroraKart w={w}>
            {r === undefined && <ActivityIndicator color={colors.text.primary} style={{ paddingVertical: spacing.xl }} />}
            {r === null && (
              <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
                <Text style={styles.over}>{t('BUGÜNÜN ÖNERİSİ')}</Text>
                <Text style={styles.heroTitle}>{secili ? t('Henüz öneri yok') : t('Önce bir portföy oluştur')}</Text>
                <Text style={styles.heroLead}>
                  {secili ? t('AI portföyün için bugünün önerisini hazırlasın.') : t('AI, öneri hazırlamak için senin portföyüne bakar.')}
                </Text>
                {hata && <Text style={[styles.kucuk, { color: colors.negative.text }]}>{hata}</Text>}
                {secili && (
                  <Pressable style={styles.heroCta} onPress={iste} disabled={istiyor}>
                    {istiyor ? <ActivityIndicator color="#0B0B12" /> : <Ikon name="sparkles" size={16} color="#0B0B12" weight="fill" />}
                    <Text style={styles.heroCtaText}>{istiyor ? t('Hazırlanıyor…') : t('Öneri iste')}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {r && durum && (
              <>
                <View style={styles.rowBetween}>
                  <Text style={styles.over}>{t('BUGÜNÜN ÖNERİSİ · {a}', { a: gunYaz(r.tarih).toLocaleUpperCase(YEREL) })}</Text>
                  <View style={[styles.durumHap, { backgroundColor: hex(durum.renk.startsWith('#') ? durum.renk : CAMGOBEGI, 0.16) }]}>
                    <View style={[styles.nokta, { backgroundColor: durum.renk }]} />
                    <Text style={[styles.durumText, { color: durum.renk }]}>{durum.ad}</Text>
                  </View>
                </View>
                <Text style={styles.heroTitle}>{baslik(r)}</Text>
                {(() => {
                  const o = sadeOzet(r);
                  return (
                    <View style={{ gap: 4, marginTop: -4 }}>
                      <Text style={styles.heroLead}>{o.ne}</Text>
                      {o.neden && <Text style={styles.heroNeden}>{o.neden}</Text>}
                    </View>
                  );
                })()}

                {(degisen.length > 0 || Math.abs(nakitFark) >= 0.5) && (
                  <View style={styles.changes}>
                    {degisen.slice(0, 4).map((c, i) => {
                      const up = c.oneri > c.onceki;
                      return (
                        <View key={c.varlik} style={styles.changeRow}>
                          <View style={[styles.renkCizgi, { backgroundColor: PALET[i % PALET.length] }]} />
                          <AssetLogo name={c.varlik} size={26} />
                          <Text style={styles.changeName} numberOfLines={1}>
                            {c.ad || c.varlik}
                          </Text>
                          <Text style={styles.changeFrom}>%{Math.round(c.onceki)}</Text>
                          <Ikon name="arrow-forward" size={11} color={colors.text.secondary} />
                          <Text style={styles.changeTo}>%{Math.round(c.oneri)}</Text>
                          <View style={[styles.deltaPill, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                            <Ikon name={up ? 'arrow-up' : 'arrow-down'} size={10} color={up ? colors.positive.text : colors.negative.text} />
                            <Text style={[styles.deltaText, { color: up ? colors.positive.text : colors.negative.text }]}>{puan(c.oneri - c.onceki)}</Text>
                          </View>
                        </View>
                      );
                    })}
                    {Math.abs(nakitFark) >= 0.5 && (
                      <Text style={styles.kucuk}>
                        Nakit %{Math.round(r.nakit_onceki)} → %{Math.round(r.nakit_oneri)}
                      </Text>
                    )}
                    {degisen.length > 4 && <Text style={styles.kucuk}>{t('+{a} değişiklik daha', { a: degisen.length - 4 })}</Text>}
                  </View>
                )}

                <View style={styles.heroAlt}>
                  <View style={styles.row}>
                    <Ikon name={yapayZeka ? 'sparkles' : 'stats-chart'} size={13} color={yapayZeka ? PEMBE : MOR} />
                    <Text style={styles.kucuk}>{r.model.ad}</Text>
                  </View>
                  <Text style={styles.kucuk}>Masraf ≈ {formatTL(r.tahmini_maliyet)}</Text>
                </View>

                <Pressable style={styles.heroCta} onPress={() => secili && router.push({ pathname: '/oneri/[id]', params: { id: secili.id } })}>
                  <Text style={styles.heroCtaText}>{r.durum === 'bekliyor' ? t('Öneriyi incele ve karar ver') : t('Öneriyi incele')}</Text>
                  <Ikon name="arrow-forward" size={16} color="#0B0B12" />
                </Pressable>
              </>
            )}
          </AuroraKart>

          {/* ── 2) NEYE BAKARAK KARAR VERDİ (gerçek açıklama) ── */}
          {r && (
            <Kart renk={ERGUVAN}>
              <Baslik ikon="pie-chart" renk={ERGUVAN} title="Neye bakarak karar verdi?" />
              {varliklar.length > 0 ? (
                <>
                  <Text style={styles.caption}>{t('Son 1 yılın verisi. Renkli çubuk, toplam riskin nereden geldiğini gösterir.')}</Text>
                  <View style={styles.stack}>
                    {varliklar.map((v, i) => (
                      <View key={v.varlik} style={{ flex: Math.max(0.02, v.risk_katkisi), backgroundColor: PALET[i % PALET.length] }} />
                    ))}
                  </View>
                  {varliklar.slice(0, 6).map((v, i) => (
                    <View key={v.varlik} style={styles.varlikRow}>
                      <View style={[styles.nokta, { backgroundColor: PALET[i % PALET.length], width: 10, height: 10, borderRadius: 5 }]} />
                      <Text style={styles.varlikAd} numberOfLines={1}>
                        {ad[v.varlik] ?? v.varlik}
                      </Text>
                      <View style={styles.varlikDeger}>
                        <Text style={[styles.mini, { color: v.getiri >= 0 ? colors.positive.text : colors.negative.text }]}>{sPct(v.getiri, 0)}</Text>
                        <Text style={styles.miniEt}>getiri</Text>
                      </View>
                      <View style={styles.varlikDeger}>
                        <Text style={styles.mini}>{pct(v.oynaklik, 0)}</Text>
                        <Text style={styles.miniEt}>dalga</Text>
                      </View>
                      <View style={styles.varlikDeger}>
                        <Text style={[styles.mini, { color: PALET[i % PALET.length] }]}>{pct(v.risk_katkisi, 0)}</Text>
                        <Text style={styles.miniEt}>risk</Text>
                      </View>
                    </View>
                  ))}
                  {enRiskli && (
                    <Kisaca renk={ERGUVAN}>
                      Riskinin {pct(enRiskli.risk_katkisi, 0)}'i {ad[enRiskli.varlik] ?? enRiskli.varlik} yatırımından geliyor
                      {r.ayrinti?.portfoy ? t('. Önerilen dağılım yılda yaklaşık {a} getiri, {b} dalga demek.', { a: sPct(r.ayrinti.portfoy.getiri, 0), b: pct(r.ayrinti.portfoy.oynaklik, 0) }) : '.'}
                    </Kisaca>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.caption}>
                    {yapayZeka
                      ? t('Yapay zekâ modeli kararını fiyat geçmişindeki kalıplardan verir; her yatırım için ayrı bir gerekçe üretmez.')
                      : t('Bu öneri için ayrıntılı açıklama verisi yok.')}
                  </Text>
                  <Pressable style={styles.linkRow} onPress={() => router.push('/arac/lab')}>
                    <Text style={[styles.link, { color: ERGUVAN }]}>{t('Model nasıl seçildi? Ajan laboratuvarı')}</Text>
                    <Ikon name="chevron-forward" size={14} color={ERGUVAN} />
                  </Pressable>
                </>
              )}
            </Kart>
          )}

          {/* ── 3) PROFİLİNE GÖRE ── */}
          {r && (r.karisimlar?.length ?? 0) > 0 && (
            <Kart renk={PEMBE}>
              <Baslik ikon="options" renk={PEMBE} title={t('Daha temkinli ya da cesur olsaydın')} />
              <Text style={styles.caption}>{t('Aynı gün, üç risk profili için hazırlanan karışımlar. Geçmiş 1 yılın verisiyle.')}</Text>
              <View style={styles.profiller}>
                {r.karisimlar!.map((k, i) => {
                  const on = k.profil === r.profil;
                  const c = [CAMGOBEGI, MOR, PEMBE][i % 3];
                  return (
                    <View key={k.profil} style={[styles.profil, { borderColor: on ? c : hex(c, 0.2), backgroundColor: hex(c, on ? 0.12 : 0.05) }]}>
                      <Text style={[styles.profilAd, { color: c }]}>{PROFIL_AD[k.profil]}</Text>
                      <Text style={styles.profilDeger}>{k.getiri != null ? sPct(k.getiri, 0) : '—'}</Text>
                      <Text style={styles.miniEt}>{t('yılda getiri')}</Text>
                      <Text style={styles.mini}>{k.oynaklik != null ? pct(k.oynaklik, 0) : '—'}</Text>
                      <Text style={styles.miniEt}>dalga</Text>
                      {on && (
                        <View style={[styles.senin, { backgroundColor: c }]}>
                          <Text style={styles.seninText}>{t('SENİN')}</Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </Kart>
          )}

          {/* ── 4) KARAR KARNESİ (FR-137) ── */}
          {karne && (karne.uygulanan.adet + karne.duzenlenen.adet + karne.reddedilen.adet > 0) && (
            <Kart renk={CAMGOBEGI}>
              <Baslik ikon="document-text" renk={CAMGOBEGI} title="Bu ay AI'yi dinleyince ne oldu?" />
              {karne.dinleyince_tl != null && (
                <Text style={styles.karneBuyuk}>
                  <Text style={{ color: karne.dinleyince_tl >= 0 ? colors.positive.text : colors.negative.text }}>
                    {karne.dinleyince_tl >= 0 ? '+' : '−'}
                    {formatTL(Math.abs(karne.dinleyince_tl))}
                  </Text>
                  <Text style={styles.caption}> {t('eski dağılımda kalmaya göre')}</Text>
                </Text>
              )}
              <View style={styles.statRow}>
                {[
                  [t('Uyguladın'), karne.uygulanan],
                  [t('Düzenledin'), karne.duzenlenen],
                  [t('Reddettin'), karne.reddedilen],
                ].map(([l, s]) => {
                  const st = s as Karne['uygulanan'];
                  return (
                    <View key={l as string} style={[styles.stat, { backgroundColor: hex(CAMGOBEGI, 0.06) }]}>
                      <Text style={styles.statNum}>{st.adet}</Text>
                      <Text style={styles.miniEt}>{l as string}</Text>
                      {st.ortalama_getiri != null && (
                        <Text style={[styles.mini, { color: st.ortalama_getiri >= 0 ? colors.positive.text : colors.negative.text }]}>{sPct(st.ortalama_getiri)}</Text>
                      )}
                    </View>
                  );
                })}
              </View>
              <Pressable style={styles.linkRow} onPress={() => router.push('/islemler')}>
                <Text style={[styles.link, { color: CAMGOBEGI }]}>{t('Tüm kararların')}</Text>
                <Ikon name="chevron-forward" size={14} color={CAMGOBEGI} />
              </Pressable>
            </Kart>
          )}

          {/* ── 7) AI'YE SOR ── */}
          <Kart renk={CAMGOBEGI}>
            <Text style={styles.cardHeading}>{t('Aklına takılan bir şey mi var?')}</Text>
            <Pressable style={styles.askBox} onPress={() => router.push('/asistan')}>
              <Ikon name="sparkles" size={18} color={PEMBE} weight="fill" />
              <Text style={styles.askPlaceholder}>{t('AI\'ye bir şey sor…')}</Text>
              <View style={styles.askSend}>
                <AuroraDaire boyut={34} />
                <Ikon name="arrow-up" size={16} color="#FFFFFF" />
              </View>
            </Pressable>
            <View style={styles.chips}>
              {QUESTIONS.map((q, i) => (
                <Pressable key={q} style={[styles.chip, { borderColor: hex(AURORA[i % 4], 0.35), backgroundColor: hex(AURORA[i % 4], 0.07) }]} onPress={() => router.push({ pathname: '/asistan', params: { q } })}>
                  <Text style={[styles.chipText, { color: AURORA[i % 4] }]}>{q}</Text>
                </Pressable>
              ))}
            </View>
          </Kart>

          <Pressable style={styles.dataLink} onPress={() => router.push('/veri')}>
            <Ikon name="server-outline" size={14} color={MOR} />
            <Text style={[styles.link, { color: MOR, flexShrink: 1 }]}>{t('Veri kaynakları, günlük güncelleme ve canlı performans')}</Text>
          </Pressable>
          <Text style={styles.footer}>AI önerileri tahmindir, garanti değildir. Bu uygulama bir simülatördür; yatırım tavsiyesi değildir.</Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// Aurora geçişli daire (sohbet butonu, gönder)
function AuroraDaire({ boyut }: { boyut: number }) {
  return (
    <Svg width={boyut} height={boyut} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={`ad${boyut}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={MOR} />
          <Stop offset="0.55" stopColor={PEMBE} />
          <Stop offset="1" stopColor={CAMGOBEGI} />
        </LinearGradient>
      </Defs>
      <Circle cx={boyut / 2} cy={boyut / 2} r={boyut / 2} fill={`url(#ad${boyut})`} />
    </Svg>
  );
}

// Ana kart: aurora geçişli ince kenar + içte iki renkli ışık
function AuroraKart({ w, children }: { w: number; children: ReactNode }) {
  const [h, setH] = useState(0);
  return (
    <View style={styles.hero} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {w > 0 && h > 0 && (
        <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id="auKenar" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={MOR} stopOpacity={0.9} />
              <Stop offset="0.5" stopColor={PEMBE} stopOpacity={0.7} />
              <Stop offset="1" stopColor={CAMGOBEGI} stopOpacity={0.9} />
            </LinearGradient>
            <RadialGradient id="auIc1" cx="0%" cy="0%" rx="80%" ry="70%">
              <Stop offset="0" stopColor={MOR} stopOpacity={karanlik ? 0.28 : 0.12} />
              <Stop offset="1" stopColor={MOR} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="auIc2" cx="100%" cy="100%" rx="70%" ry="60%">
              <Stop offset="0" stopColor={CAMGOBEGI} stopOpacity={karanlik ? 0.18 : 0.08} />
              <Stop offset="1" stopColor={CAMGOBEGI} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} rx={26} fill={KART} stroke="url(#auKenar)" strokeWidth={1.5} />
          <Rect x={1.5} y={1.5} width={w - 3} height={h - 3} rx={25} fill="url(#auIc1)" />
          <Rect x={1.5} y={1.5} width={w - 3} height={h - 3} rx={25} fill="url(#auIc2)" />
        </Svg>
      )}
      {children}
    </View>
  );
}

// Bölüm kartı: koyu, ince renkli kenar, sağ üstte kendi renginde ışık
function Kart({ renk, children, onPress, style }: { renk: string; children: ReactNode; onPress?: () => void; style?: object }) {
  const icerik = (
    <>
      <Svg width={240} height={240} style={{ position: 'absolute', top: -120, right: -100 }} pointerEvents="none">
        <Defs>
          <RadialGradient id={`kr${renk.slice(1)}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={renk} stopOpacity={karanlik ? 0.24 : 0.12} />
            <Stop offset="1" stopColor={renk} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={240} height={240} fill={`url(#kr${renk.slice(1)})`} />
      </Svg>
      {children}
    </>
  );
  const st = [styles.kart, { borderColor: hex(renk, karanlik ? 0.18 : 0.25) }, style];
  return onPress ? (
    <Pressable style={({ pressed }) => [...st, pressed && { transform: [{ scale: 0.985 }] }]} onPress={onPress}>
      {icerik}
    </Pressable>
  ) : (
    <View style={st}>{icerik}</View>
  );
}

function Baslik({ ikon, renk, title }: { ikon: IkonAdi; renk: string; title: string }) {
  return (
    <View style={[styles.row, { flexShrink: 1 }]}>
      <View style={[styles.ikonDaire, { width: 30, height: 30, borderRadius: 15, backgroundColor: hex(renk, 0.16) }]}>
        <Ikon name={ikon} size={15} color={renk} />
      </View>
      <Text style={[styles.cardHeading, { flexShrink: 1 }]}>{title}</Text>
    </View>
  );
}

function Kisaca({ renk, children }: { renk: string; children: ReactNode }) {
  return (
    <View style={[styles.kisaca, { backgroundColor: hex(renk, 0.08) }]}>
      <Ikon name="bulb" size={15} color={renk} />
      <Text style={[styles.body, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, paddingTop: spacing.md, gap: spacing.md, paddingBottom: 120 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  title: { fontSize: 32, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.8 },
  sub: { fontSize: 14, color: colors.text.secondary },
  chatBtn: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },

  hero: { borderRadius: 26, padding: spacing.lg, gap: spacing.md, overflow: 'hidden' },
  over: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, color: colors.text.secondary, flexShrink: 1 },
  durumHap: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 4 },
  durumText: { fontSize: 11, fontWeight: '700' },
  heroTitle: { fontSize: 23, lineHeight: 29, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.3 },
  heroLead: { fontSize: 14, lineHeight: 20, color: colors.text.primary },
  heroNeden: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },
  changes: { backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.background.screen, borderRadius: 18, padding: spacing.sm + 2, gap: 10 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  renkCizgi: { width: 3, height: 22, borderRadius: 2 },
  changeName: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text.primary },
  changeFrom: { fontSize: 12, color: colors.text.secondary, textDecorationLine: 'line-through' },
  changeTo: { fontSize: 14, fontWeight: '700', color: colors.text.primary, minWidth: 30 },
  deltaPill: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 3, minWidth: 62, justifyContent: 'center' },
  deltaText: { fontSize: 10, fontWeight: '700' },
  heroAlt: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: karanlik ? '#FFFFFF' : colors.text.primary, borderRadius: radius.full, paddingVertical: 14, alignSelf: 'stretch' },
  heroCtaText: { fontSize: 15, fontWeight: '700', color: karanlik ? '#0B0B12' : '#FFFFFF' },

  kart: { backgroundColor: KART, borderWidth: 1, borderRadius: 24, padding: spacing.md, gap: spacing.sm, overflow: 'hidden' },
  cardHeading: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  caption: { fontSize: 12, lineHeight: 17, color: colors.text.secondary },
  ikonDaire: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },

  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  varlikRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.line, paddingTop: 8 },
  varlikAd: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.text.primary },
  varlikDeger: { width: 46, alignItems: 'flex-end' },
  mini: { fontSize: 12, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  miniEt: { fontSize: 10, color: colors.text.secondary },
  kisaca: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 14, padding: spacing.sm },

  profiller: { flexDirection: 'row', gap: spacing.xs },
  profil: { flex: 1, borderWidth: 1, borderRadius: 18, padding: spacing.sm, gap: 1, alignItems: 'center' },
  profilAd: { fontSize: 12, fontWeight: '800', marginBottom: 4 },
  profilDeger: { fontSize: 18, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  senin: { marginTop: 6, borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 2 },
  seninText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6, color: '#0B0B12' },

  karneBuyuk: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statRow: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, borderRadius: 14, padding: spacing.sm, gap: 2 },
  statNum: { fontSize: 17, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  link: { fontSize: 13, fontWeight: '700' },

  askBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.background.screen, borderRadius: radius.full, paddingLeft: spacing.md, paddingRight: 5, paddingVertical: 5 },
  askPlaceholder: { flex: 1, fontSize: 14, color: colors.text.secondary },
  askSend: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '700' },

  dataLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  footer: { fontSize: 12, color: colors.text.secondary, textAlign: 'center' },
  nokta: { width: 7, height: 7, borderRadius: 4 },
  kucuk: { fontSize: 12, color: colors.text.secondary },
  body: { fontSize: 13, lineHeight: 19, color: colors.text.primary },
});
