import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { type KotuAylar, labApi, type LabDeney, type LabDonem, type LabOlcuKod, type LabPara, type LabSonuc } from '@/api/simulasyon';
import { Notice } from '@/components/notice';
import { colors, karanlik, radius, spacing } from '@/theme';

// UC-32 · FR-081–083 — "Yapay zekâ modelini nasıl seçtik, işe yarıyor mu?"
// Her sayı projedeki GERÇEK deneylerden gelir (5 ayrı eğitim; eğitim 2011–2020 · doğrulama 2021–2022 · test 2023–2025).
// En kötü aylar uygulamadaki modelin canlı sürümüyle, gerçek fiyatlarla yeniden hesaplanır.
// Sayfa numaralı sorular halinde akar; her bölüm verinin kendisinden çıkarılan bir "kısaca" cümlesiyle biter.
const MAVI = karanlik ? '#7DD3FC' : '#0369A1';
const MAVI_ACIK = '#E0F2FE';
const MAVI_KOYU = '#0B3550';
const MAVI_YAZI = karanlik ? '#04202F' : '#FFFFFF';
const KART = karanlik ? 'rgba(14,22,28,0.92)' : colors.background.card;
const KENAR = karanlik ? 'rgba(125,211,252,0.10)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(125,211,252,${a})` : `rgba(3,105,161,${a})`);

const ASAMALAR: { key: LabDonem; label: string; yil: string; ne: string; icon: IkonAdi }[] = [
  { key: 'egitim', label: tx('Eğitim'), yil: '2011–2020', ne: tx('Öğrendi'), icon: 'book' },
  { key: 'dogrulama', label: tx('Doğrulama'), yil: '2021–2022', ne: tx('Seçildi'), icon: 'checkmark-circle' },
  { key: 'test', label: tx('Test'), yil: '2023–2025', ne: tx('Sınandı'), icon: 'flag' },
];
const PARALAR: { key: LabPara; label: string; ne: string }[] = [
  { key: 'USD', label: tx('Dolar'), ne: tx('TL\'nin değer kaybı sonucu şişirmesin diye asıl ölçü budur.') },
  { key: 'reel_TL', label: tx('Enflasyonsuz'), ne: tx('Enflasyon düşülmüş TL: alım gücün gerçekten arttı mı?') },
  { key: 'nominal_TL', label: 'TL', ne: tx('Düz TL. Yüksek enflasyon yüzünden her şey iyi görünür.') },
];
const SIRALA: { key: LabOlcuKod; label: string; info: string }[] = [
  { key: 'sharpe', label: tx('Riske göre'), info: tx('Aldığı risk başına ne kadar kazandırdı. 1’in üstü çok iyi, 0’ın altı zayıf.') },
  { key: 'getiri', label: tx('Yıllık getiri'), info: tx('Yılda ortalama yüzde kaç kazandırdı.') },
  { key: 'dusus', label: tx('En kötü düşüş'), info: tx('Zirveden sonraki en büyük kayıp. Sıfıra yakın olan daha iyi.') },
];
const SOZLUK: [string, string][] = [
  [tx('Riske göre kazanç'), tx('Kazancın, yaşattığı inişli çıkışlı yola bölünmüş hali (Sharpe oranı). Aynı kazancı daha sakin getiren daha iyidir.')],
  [tx('5 ayrı eğitim'), tx('Yapay zekâ her eğitimde biraz farklı öğrenir. Şansa kalmasın diye her model 5 kez sıfırdan eğitildi; ± o 5 sonucun oynamasıdır.')],
  [tx('Ön eğitim'), tx('Model, yatırım kararı vermeyi öğrenmeden önce fiyat geçmişindeki kalıpları ayrıca öğrendi.')],
  [tx('Açıklanabilir katman'), tx('Kararın hangi bilgiden geldiğini gösterebilen karar katmanı (Transformer-KAN). Basit katman bunu yapamaz.')],
  [tx('Yöntem A / B / C'), tx('Üç farklı deneme-yanılma öğrenme yöntemi (PPO, SAC, TD3). Uygulamadaki model B ile öğrendi.')],
  [tx('p değeri'), tx('İki sonuç arasındaki fark şans eseri olabilir mi? 0,05’in altıysa fark büyük ihtimalle gerçektir.')],
  [tx('Bant'), tx('Paylar bu kadar kaymadıkça al-sat yapılmaz. Bant büyüdükçe daha az işlem, daha az komisyon.')],
];
const YONTEM = { ppo: tx('Yöntem A'), sac: tx('Yöntem B'), td3: tx('Yöntem C') } as const;
const BANT_SIRA = [tx('bant %10 (eğitimdeki)'), tx('bant %20'), tx('bant %30'), tx('bant %50'), 'maliyetsiz'];
const BANT_AD: Record<string, string> = { [tx('bant %10 (eğitimdeki)')]: '%10', [tx('bant %20')]: '%20', [tx('bant %30')]: '%30', [tx('bant %50')]: '%50', maliyetsiz: tx('Masrafsız') };

const num = (v: number, d = 2) => v.toLocaleString(YEREL, { maximumFractionDigits: d, minimumFractionDigits: d });
const fmt = (k: LabOlcuKod, v: number) => (k === 'getiri' || k === 'dusus' ? (v < 0 ? '−%' : '%') + num(Math.abs(v), 1) : num(v));
const sharpeWord = (v: number) => (v < 0 ? tx('Zayıf') : v < 0.5 ? tx('Orta') : v < 1 ? tx('İyi') : tx('Çok iyi'));
const ayAdi = (ym: string) => new Date(`${ym}-15`).toLocaleDateString(YEREL, { month: 'long', year: 'numeric' });
const tags = (d: LabDeney) =>
  d.tur === 'model' && d.yontem ? [YONTEM[d.yontem], d.katman === 'kan' ? tx('Açıklanabilir') : tx('Basit karar'), d.on_egitim ? tx('Ön eğitimli') : tx('Ön eğitimsiz')] : [tx('Basit karşılaştırma')];

export default function LabScreen() {
  const [donem, setDonem] = useState<LabDonem>('test');
  const [para, setPara] = useState<LabPara>('USD');
  const [data, setData] = useState<LabSonuc | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kotu, setKotu] = useState<KotuAylar | null>(null);
  const [kotuHata, setKotuHata] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<LabOlcuKod>('sharpe');
  const [showBase, setShowBase] = useState(true);
  const [openExp, setOpenExp] = useState<string | null>(null);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [sozluk, setSozluk] = useState(false);
  const [combo, setCombo] = useState({ yontem: 'sac' as 'ppo' | 'sac' | 'td3', katman: 'kan' as 'kan' | 'mlp', ssl: true });
  const [w, setW] = useState(0);

  useEffect(() => {
    setHata(null);
    labApi.getir(donem, para).then(setData, (e) => setHata(hataMetni(e)));
  }, [donem, para]);
  useEffect(() => {
    labApi.kotuAylar().then(setKotu, (e) => setKotuHata(hataMetni(e)));
  }, []);

  const deneyler = data?.deneyler ?? [];
  const app = deneyler.find((d) => d.uygulamada);
  const esit = deneyler.find((d) => d.kod === 'esit');
  const hepsi = [...deneyler].sort((a, b) => b.olcu.sharpe.ort - a.olcu.sharpe.ort);
  const appSira = app ? hepsi.indexOf(app) + 1 : 0;
  const rows = [...deneyler.filter((d) => showBase || d.tur === 'model')].sort((a, b) => b.olcu[sortKey].ort - a.olcu[sortKey].ort);
  const best = rows[0];
  const maxAbs = Math.max(0.01, ...rows.map((r) => Math.abs(r.olcu[sortKey].ort)));
  const sortInfo = SIRALA.find((s) => s.key === sortKey)!;
  const modeller = deneyler.filter((d) => d.tur === 'model');
  const bulunan = (c: typeof combo) => modeller.find((d) => d.yontem === c.yontem && d.katman === c.katman && d.on_egitim === c.ssl);
  const chosen = bulunan(combo);
  const yakin = modeller.filter((d) => d.katman === combo.katman && d.on_egitim === combo.ssl);
  const asama = ASAMALAR.find((a) => a.key === donem)!;
  const no = (n: number) => (donem === 'test' ? n : n - 1); // "yayına çıkabildi mi" yalnız testte var

  // ── "kısaca" cümleleri: verinin kendisinden ──
  const ozet =
    app && esit
      ? tx('{a} yıllarında ({b}) uygulamadaki model {c} yöntem arasında {d}. oldu. {e}', { a: asama.label, b: asama.yil, c: deneyler.length, d: appSira, e: app.olcu.sharpe.ort > esit.olcu.sharpe.ort ? 'Parayı eşit bölmekten daha iyi yaptı.' : 'Parayı eşit bölmek bile ondan daha iyi yaptı.' })
      : null;
  const ezberSirali = [...(data?.ezber ?? [])].sort((a, b) => b.test - b.dogrulama - (a.test - a.dogrulama));
  const ezberOzet =
    ezberSirali.length > 1
      ? tx('Doğrulamadan teste en az düşen {a}, en çok düşen {b}.', { a: ezberSirali[0].ad, b: ezberSirali[ezberSirali.length - 1].ad })
      : null;
  const oe = data?.on_egitim ?? [];
  const oeNormal = oe.find((o) => o.ad === tx('Normal'));
  const oeKarisik = oe.find((o) => o.ad.includes(tx('karıştırılınca')));
  const oeSilinmis = oe.find((o) => o.ad.includes('silinince'));
  const oeOzet =
    oeNormal && oeKarisik
      ? tx('Bilgi karıştırılınca sonuç {a} → {b} oldu: model bu bilgiyi gerçekten kullanıyor.{c}', { a: num(oeNormal.sharpe), b: num(oeKarisik.sharpe), c: oeSilinmis && Math.abs(oeSilinmis.sharpe - oeNormal.sharpe) < 0.05 ? ' Ama tamamen silinince de sonuç aynı kalıyor; yani tek başına fark yaratmıyor.' : '' })
      : null;
  const bantModeller = [...new Set((data?.bant ?? []).map((b) => b.ad))];
  const bantOf = (ad: string, d: string) => data?.bant.find((b) => b.ad === ad && b.deney === d);
  const appAd = app?.ad ?? tx('Uygulamadaki model');
  const b10 = bantOf(appAd, BANT_SIRA[0]);
  const b50 = bantOf(appAd, BANT_SIRA[3]);
  const bantOzet =
    b10 && b50
      ? tx('Uygulamadaki modelde bant %10\'dan %50\'ye çıkınca al-sat {a}×\'ten {b}×\'e indi, riske göre kazanç {c} → {d} oldu.', { a: num(b10.devir, 0), b: num(b50.devir, 0), c: num(b10.sharpe), d: num(b50.sharpe) })
      : null;

  return (
    <View style={styles.screen} onLayout={(e) => setW(e.nativeEvent.layout.width - spacing.lg * 2)}>
      {w > 0 && (
        <Svg width={w + spacing.lg * 2} height={320} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="labIsik" cx="50%" cy="0%" rx="75%" ry="100%">
              <Stop offset="0" stopColor={MAVI} stopOpacity={karanlik ? 0.34 : 0.16} />
              <Stop offset="0.55" stopColor={MAVI_KOYU} stopOpacity={karanlik ? 0.3 : 0.06} />
              <Stop offset="1" stopColor={colors.background.screen} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={w + spacing.lg * 2} height={320} fill="url(#labIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Pressable style={styles.circle} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
              <Ikon name="arrow-back" size={18} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
              {tx('Ajan laboratuvarı')}
            </Text>
            <View style={styles.tagPill}>
              <Ikon name="flask" size={12} color={karanlik ? MAVI_ACIK : MAVI} />
              <Text style={styles.tagText}>{tx('Gerçek deney')}</Text>
            </View>
          </View>
          <Text style={styles.lead}>{tx('Uygulamadaki yapay zekâ nasıl seçildi, gerçekten işe yarıyor mu? Buradaki her sayı gerçek bir deneyden.')}</Text>

          {/* ── NASIL TEST ETTİK: zaman çizgisi ── */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>{tx('Nasıl test ettik?')}</Text>
            <View style={styles.timeline}>
              <View style={styles.timeLine} />
              {ASAMALAR.map((a) => {
                const on = donem === a.key;
                return (
                  <Pressable key={a.key} style={styles.stage} onPress={() => setDonem(a.key)}>
                    <View style={[styles.stageDot, on && styles.stageDotOn]}>
                      <Ikon name={a.icon} size={15} color={on ? MAVI_YAZI : MAVI} />
                    </View>
                    <Text style={[styles.stageLabel, on && { color: colors.text.primary }]}>{a.label}</Text>
                    <Text style={styles.small}>{a.yil}</Text>
                    <Text style={[styles.stageNe, on && { color: karanlik ? MAVI_ACIK : MAVI }]}>{a.ne}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.small}>
              {tx('Model önce eski yıllarla öğrendi, sonra en iyisi ayrı yıllarda seçildi, en son hiç görmediği yıllarda sınandı. Bir aşamaya dokun, o yılların sonucunu gör.')}
            </Text>
          </View>

          {/* ── HANGİ PARAYLA ── */}
          <View style={{ gap: 6 }}>
            <Text style={styles.small}>{tx('Hangi parayla ölçülsün?')}</Text>
            <View style={styles.periods}>
              {PARALAR.map((p) => (
                <Pressable key={p.key} style={[styles.period, para === p.key && styles.periodOn]} onPress={() => setPara(p.key)}>
                  <Text style={[styles.periodText, para === p.key && styles.periodTextOn]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.small}>{PARALAR.find((p) => p.key === para)!.ne}</Text>
          </View>

          {hata && <Notice variant="danger" message={hata} />}
          {!data && !hata && <ActivityIndicator color={colors.text.primary} style={{ marginTop: spacing.lg }} />}

          {/* ── ÖZET ── */}
          {data && app && (
            <View style={[styles.card, { borderColor: ince(0.3) }]}>
              <Text style={styles.over}>{tx('Uygulamadaki model · riske göre kazanç')}</Text>
              <View style={styles.row}>
                <Text style={styles.big}>{num(app.olcu.sharpe.ort)}</Text>
                <View style={[styles.gainPill, { backgroundColor: app.olcu.sharpe.ort < 0 ? colors.negative.background : ince(0.14) }]}>
                  <Text style={[styles.gainText, { color: app.olcu.sharpe.ort < 0 ? colors.negative.text : karanlik ? MAVI_ACIK : MAVI }]}>{sharpeWord(app.olcu.sharpe.ort)}</Text>
                </View>
              </View>
              <View style={styles.statRow}>
                <Stat l={tx('Yılda getiri')} v={fmt('getiri', app.olcu.getiri.ort)} />
                <Stat l={tx('En kötü düşüş')} v={fmt('dusus', app.olcu.dusus.ort)} />
                <Stat l={tx('Eşit böl')} v={esit ? num(esit.olcu.sharpe.ort) : '—'} />
              </View>
              {ozet && <Kisaca>{ozet}</Kisaca>}
            </View>
          )}

          {data && (
            <>
              {/* ── 1 · YAYINA ÇIKABİLDİ Mİ ── */}
              {data.kapi && donem === 'test' && (
                <>
                  <Bolum no={1} title={tx('Yayına çıkabildi mi?')} sub={tx('Test yıllarına bakmadan önce 3 şart yazıldı. Hepsi dolarla ölçülür.')} />
                  <View style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardHeading}>{tx('Sonuç')}</Text>
                      <View style={[styles.badge, { backgroundColor: data.kapi.gecti ? colors.positive.background : colors.negative.background }]}>
                        <Text style={[styles.badgeText, { color: data.kapi.gecti ? colors.positive.text : colors.negative.text }]}>{data.kapi.gecti ? tx('GEÇTİ') : tx('GEÇEMEDİ')}</Text>
                      </View>
                    </View>
                    {data.kapi.sartlar.map((s) => (
                      <View key={s.ad} style={styles.sartRow}>
                        <Ikon name={s.gecti ? 'checkmark-circle' : 'close-circle'} size={18} color={s.gecti ? colors.positive.text : colors.negative.text} weight="fill" />
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={styles.body}>{s.ad}</Text>
                          <View style={styles.row}>
                            <Text style={styles.smallStrong}>{s.deger}</Text>
                            <Text style={styles.small}>· gereken {s.sinir}</Text>
                          </View>
                        </View>
                      </View>
                    ))}
                    <Kisaca>
                      {data.kapi.gecti
                        ? tx('Model şartların hepsini geçti.')
                        : tx('Model şartları geçemedi. Bu yüzden öneriler varsayılan olarak klasik yöntemle yapılıyor; yapay zekâ modelini öneri ekranından kendin seçebilirsin.')}
                    </Kisaca>
                  </View>
                </>
              )}

              {/* ── 2 · HANGİSİ DAHA İYİ ── */}
              <Bolum no={no(2)} title="Hangisi daha iyi?" sub={tx('5 yapay zekâ modeli ve 4 basit yöntem, {a} yıllarında.', { a: asama.yil })} />
              <View style={styles.periods}>
                {SIRALA.map((s) => (
                  <Pressable key={s.key} style={[styles.period, sortKey === s.key && styles.periodOn]} onPress={() => setSortKey(s.key)}>
                    <Text style={[styles.periodText, sortKey === s.key && styles.periodTextOn]} numberOfLines={1}>
                      {s.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.small, { flex: 1 }]}>{sortInfo.info}</Text>
                  <Pressable style={styles.row} onPress={() => setShowBase(!showBase)} hitSlop={8}>
                    <Ikon name={showBase ? 'eye' : 'eye-off'} size={13} color={MAVI} />
                    <Text style={styles.linkSmall}>{tx('Basit yöntemler')}</Text>
                  </Pressable>
                </View>
                {rows.map((d, i) => {
                  const v = d.olcu[sortKey];
                  const open = openExp === d.kod;
                  const bw = (Math.abs(v.ort) / maxAbs) * 100;
                  const kotuMu = v.ort < 0 && sortKey !== 'dusus';
                  return (
                    <Pressable key={d.kod} style={[styles.expRow, d.uygulamada && styles.expRowApp]} onPress={() => setOpenExp(open ? null : d.kod)}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.rank}>{i + 1}</Text>
                        <View style={{ flex: 1, gap: 1 }}>
                          <View style={styles.row}>
                            <Text style={styles.assetName}>{d.ad}</Text>
                            {d.uygulamada && (
                              <View style={[styles.badge, { backgroundColor: MAVI }]}>
                                <Text style={[styles.badgeText, { color: MAVI_YAZI }]}>UYGULAMADA</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.small}>{tags(d).join(' · ')}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={[styles.assetName, { color: kotuMu ? colors.negative.text : colors.text.primary }]}>{fmt(sortKey, v.ort)}</Text>
                          {v.seedler.length > 1 && <Text style={styles.small}>± {fmt(sortKey, v.sd).replace('−', '')}</Text>}
                        </View>
                        <Ikon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.secondary} />
                      </View>
                      <View style={styles.track}>
                        <View style={[styles.bar, { width: `${bw}%`, backgroundColor: kotuMu ? colors.negative.icon : d.tur === 'model' ? MAVI : colors.text.secondary }]} />
                      </View>
                      {open && (
                        <View style={styles.parts}>
                          <Text style={styles.body}>{d.aciklama}</Text>
                          {v.seedler.length > 1 && (
                            <View style={{ gap: 4 }}>
                              <Text style={styles.small}>{tx('5 ayrı eğitimin her biri bir nokta:')}</Text>
                              <SeedDots values={v.seedler} k={sortKey} />
                            </View>
                          )}
                          <Line l={tx('Yıllık getiri')} v={fmt('getiri', d.olcu.getiri.ort)} />
                          <Line l={tx('En kötü düşüş')} v={fmt('dusus', d.olcu.dusus.ort)} />
                          <Line l={tx('Yalnız düşüşlere göre')} v={num(d.olcu.sortino.ort)} />
                          <Line l={tx('Yılda paranın kaç katı al-sat')} v={`${num(d.olcu.devir.ort, 1)}×`} />
                          {d.p != null && (
                            <Text style={[styles.small, { color: d.p < 0.05 ? colors.positive.text : colors.text.secondary }]}>
                              Uygulamadaki modelle arasındaki fark {d.p < 0.05 ? tx('gerçek, şans değil') : tx('şans eseri olabilir')} (p = {num(d.p)}).
                            </Text>
                          )}
                        </View>
                      )}
                    </Pressable>
                  );
                })}
                <View style={styles.legend}>
                  <Legend c={MAVI} l={tx('Yapay zekâ')} />
                  <Legend c={colors.text.secondary} l={tx('Basit yöntem')} />
                  <Legend c={colors.negative.icon} l={tx('Sıfırın altı')} />
                </View>
                {best && <Kisaca>{tx('{a}: en iyi {b} ({c}). Bir satıra dokun, ayrıntısını gör.', { a: sortInfo.label, b: best.ad, c: fmt(sortKey, best.olcu[sortKey].ort) })}</Kisaca>}
              </View>

              {/* ── 3 · PARÇALAR ── */}
              <Bolum no={no(3)} title={tx('Hangi parça ne işe yarıyor?')} sub={tx('Modelin üç parçasını değiştir. Sadece gerçekten eğitilen bileşimlerin sonucu var.')} />
              <View style={styles.card}>
                <Picker
                  title={tx('Öğrenme yöntemi')}
                  value={combo.yontem}
                  ok={(v) => !!bulunan({ ...combo, yontem: v as typeof combo.yontem })}
                  options={[
                    { v: 'ppo', l: tx('Yöntem A') },
                    { v: 'sac', l: tx('Yöntem B') },
                    { v: 'td3', l: tx('Yöntem C') },
                  ]}
                  onChange={(v) => setCombo({ ...combo, yontem: v as typeof combo.yontem })}
                />
                <Picker
                  title={tx('Karar katmanı')}
                  value={combo.katman}
                  ok={(v) => !!bulunan({ ...combo, katman: v as typeof combo.katman })}
                  options={[
                    { v: 'kan', l: tx('Açıklanabilir') },
                    { v: 'mlp', l: tx('Basit') },
                  ]}
                  onChange={(v) => setCombo({ ...combo, katman: v as typeof combo.katman })}
                />
                <Picker
                  title={tx('Ön eğitim')}
                  value={combo.ssl ? '1' : '0'}
                  ok={(v) => !!bulunan({ ...combo, ssl: v === '1' })}
                  options={[
                    { v: '1', l: tx('Var') },
                    { v: '0', l: tx('Yok') },
                  ]}
                  onChange={(v) => setCombo({ ...combo, ssl: v === '1' })}
                />
                <View style={styles.resultBox}>
                  {chosen ? (
                    <>
                      <View style={styles.rowBetween}>
                        <Text style={styles.assetName}>{chosen.ad}</Text>
                        {chosen.uygulamada && <Text style={styles.linkSmall}>{tx('Uygulamada')}</Text>}
                      </View>
                      <View style={styles.statRow}>
                        <Stat l={tx('Riske göre')} v={num(chosen.olcu.sharpe.ort)} />
                        <Stat l={tx('Yılda getiri')} v={fmt('getiri', chosen.olcu.getiri.ort)} />
                        <Stat l={tx('En kötü düşüş')} v={fmt('dusus', chosen.olcu.dusus.ort)} />
                      </View>
                      {app && !chosen.uygulamada && (
                        <Text style={styles.small}>
                          Uygulamadaki modelden {chosen.olcu.sharpe.ort > app.olcu.sharpe.ort ? 'iyi' : tx('kötü')} (o {num(app.olcu.sharpe.ort)}).
                        </Text>
                      )}
                      {chosen.uygulamada && (
                        <Pressable style={styles.mainBtn} onPress={() => router.push('/arac/backtest')}>
                          <Ikon name="play" size={15} color={MAVI_YAZI} weight="fill" />
                          <Text style={styles.mainBtnText}>{tx('Bu modeli geçmişte dene')}</Text>
                        </Pressable>
                      )}
                    </>
                  ) : (
                    <>
                      <View style={styles.row}>
                        <Ikon name="information-circle" size={15} color={MAVI} />
                        <Text style={[styles.body, { flex: 1 }]}>{tx('Bu bileşim hiç eğitilmedi.')}</Text>
                      </View>
                      {yakin.map((d) => (
                        <Pressable key={d.kod} style={styles.mainBtn} onPress={() => setCombo({ ...combo, yontem: d.yontem! })}>
                          <Ikon name="arrow-forward" size={15} color={MAVI_YAZI} />
                          <Text style={styles.mainBtnText}>{tx('{a} ile eğitileni gör', { a: YONTEM[d.yontem!] })}</Text>
                        </Pressable>
                      ))}
                    </>
                  )}
                </View>
                <Text style={styles.small}>{tx('Soluk seçenekler, diğer seçimlerinle birlikte hiç eğitilmedi.')}</Text>
              </View>

              {/* ── 4 · EZBER ── */}
              {data.ezber.length > 0 && (
                <>
                  <Bolum no={no(4)} title="Ezberledi mi?" sub={tx('Riske göre kazanç: öğrendiği → seçildiği → hiç görmediği yıllar. Testte çok düşen ezberlemiştir.')} />
                  <View style={styles.card}>
                    <View style={styles.ezberHead}>
                      <View style={{ flex: 1 }} />
                      {[tx('Eğitim'), tx('Doğrulama'), tx('Test')].map((l) => (
                        <Text key={l} style={styles.ezberCol}>
                          {l}
                        </Text>
                      ))}
                    </View>
                    {data.ezber.map((e) => (
                      <View key={e.kod} style={styles.ezberRow}>
                        <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>
                          {e.ad}
                        </Text>
                        {[e.egitim, e.dogrulama, e.test].map((v, i) => (
                          <View key={i} style={styles.ezberCell}>
                            <Text style={[styles.smallStrong, { color: v < 0 ? colors.negative.text : colors.text.primary }]}>{num(v)}</Text>
                            <View style={styles.ezberTrack}>
                              <View style={[styles.ezberBar, { opacity: 0.4 + i * 0.3, backgroundColor: v < 0 ? colors.negative.icon : MAVI, width: `${Math.min(100, Math.abs(v) * 100)}%` }]} />
                            </View>
                          </View>
                        ))}
                      </View>
                    ))}
                    {ezberOzet && <Kisaca>{ezberOzet}</Kisaca>}
                  </View>
                </>
              )}

              {/* ── 5 · ÖN EĞİTİM ── */}
              {oe.length > 0 && (
                <>
                  <Bolum no={no(5)} title={tx('Ön eğitim işe yarıyor mu?')} sub={tx('Uygulamadaki modele doğrulama yıllarında bozuk bilgi verdik, ne olduğuna baktık.')} />
                  <View style={styles.card}>
                    {oe.map((o) => {
                      const m = Math.max(0.01, ...oe.map((x) => Math.abs(x.sharpe)));
                      return (
                        <View key={o.ad} style={{ gap: 4 }}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.body, { flex: 1 }]}>{o.ad}</Text>
                            <Text style={[styles.smallStrong, { color: o.sharpe < 0 ? colors.negative.text : colors.text.primary }]}>{num(o.sharpe)}</Text>
                          </View>
                          <View style={[styles.track, { marginLeft: 0 }]}>
                            <View style={[styles.bar, { width: `${(Math.abs(o.sharpe) / m) * 100}%`, backgroundColor: o.sharpe < 0 ? colors.negative.icon : MAVI }]} />
                          </View>
                        </View>
                      );
                    })}
                    {oeOzet && <Kisaca>{oeOzet}</Kisaca>}
                  </View>
                </>
              )}

              {/* ── 6 · AL-SAT BANDI ── */}
              {bantModeller.length > 0 && (
                <>
                  <Bolum no={no(6)} title={tx('Daha az al-sat daha mı iyi?')} sub={tx('Paylar bant kadar kaymadıkça işlem yapılmaz. Doğrulama yılları, riske göre kazanç.')} />
                  <View style={styles.card}>
                    <View style={styles.bantRow}>
                      <Text style={[styles.small, { flex: 1.5 }]}>{tx('Bant')}</Text>
                      {BANT_SIRA.map((d) => (
                        <Text key={d} style={[styles.bantHead, d === 'maliyetsiz' && { color: colors.text.secondary }]} numberOfLines={1} adjustsFontSizeToFit>
                          {BANT_AD[d]}
                        </Text>
                      ))}
                    </View>
                    {bantModeller.map((ad) => {
                      const gercek = BANT_SIRA.slice(0, 4).map((d) => bantOf(ad, d)?.sharpe ?? -Infinity);
                      const enIyi = Math.max(...gercek);
                      return (
                        <View key={ad} style={styles.bantModel}>
                          <Text style={styles.smallStrong}>{ad}</Text>
                          <View style={styles.bantRow}>
                            <Text style={[styles.small, { flex: 1.5 }]}>{tx('Riske göre')}</Text>
                            {BANT_SIRA.map((d) => {
                              const b = bantOf(ad, d);
                              const top = b && d !== 'maliyetsiz' && b.sharpe === enIyi;
                              return (
                                <Text key={d} style={[styles.bantCell, top && { color: MAVI }, d === 'maliyetsiz' && { color: colors.text.secondary }]}>
                                  {b ? num(b.sharpe) : '—'}
                                </Text>
                              );
                            })}
                          </View>
                          <View style={styles.bantRow}>
                            <Text style={[styles.small, { flex: 1.5 }]}>{tx('Al-sat')}</Text>
                            {BANT_SIRA.map((d) => {
                              const b = bantOf(ad, d);
                              return (
                                <Text key={d} style={styles.bantSub}>
                                  {b ? `${num(b.devir, 0)}×` : '—'}
                                </Text>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                    <Text style={styles.small}>Mavi: o modelin en iyisi. tx('Masrafsız') komisyon hiç yokmuş gibi hesaplanır; gerçekte ulaşılamayan bir üst sınırdır.</Text>
                    {bantOzet && <Kisaca>{bantOzet}</Kisaca>}
                  </View>
                </>
              )}
            </>
          )}

          {/* ── 7 · EN KÖTÜ 5 AY (FR-083) ── */}
          <Bolum no={no(7)} title={tx('En kötü 5 ayı')} sub={tx('Uygulamadaki model 2023\'ten bugüne gerçek fiyatlarla, her ay başı karar vererek çalıştırıldı.')} />
          {kotuHata && !kotu && <Notice variant="info" message={kotuHata} />}
          {!kotu && !kotuHata && (
            <View style={[styles.card, styles.row]}>
              <ActivityIndicator color={MAVI} />
              <Text style={[styles.small, { flex: 1 }]}>{tx('Model çalıştırılıyor, ilk seferde biraz sürebilir…')}</Text>
            </View>
          )}
          {kotu && (
            <View style={styles.card}>
              <Text style={styles.small}>{tx('{a} varlık arasından seçti. Bir aya dokun: o ay parayı nasıl dağıtmıştı?', { a: kotu.varlik_sayisi })}</Text>
              {kotu.aylar.map((a, i) => {
                const open = openMonth === a.ay;
                return (
                  <Pressable key={a.ay} style={[styles.expRow, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]} onPress={() => setOpenMonth(open ? null : a.ay)}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.assetName}>{ayAdi(a.ay)}</Text>
                        <Text style={styles.small}>
                          {a.borsa != null ? tx('Borsa {a}', { a: fmt('getiri', a.borsa) }) : ''}
                          {a.esit != null ? tx(' · eşit böl {a}', { a: fmt('getiri', a.esit) }) : ''}
                        </Text>
                      </View>
                      <Text style={[styles.assetName, { color: colors.negative.text }]}>{fmt('getiri', a.getiri)}</Text>
                      <Ikon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.secondary} />
                    </View>
                    {open && (
                      <View style={[styles.parts, { marginLeft: 0 }]}>
                        <Text style={styles.smallStrong}>{tx('O ayın başındaki dağılım')}</Text>
                        {Object.entries(a.dagilim).map(([g, p]) => (
                          <View key={g} style={{ gap: 3 }}>
                            <View style={styles.rowBetween}>
                              <Text style={styles.small}>{g}</Text>
                              <Text style={styles.smallStrong}>%{num(p, 0)}</Text>
                            </View>
                            <View style={[styles.track, { marginLeft: 0 }]}>
                              <View style={[styles.bar, { width: `${Math.min(100, p)}%` }]} />
                            </View>
                          </View>
                        ))}
                        {a.esit != null && (
                          <Text style={styles.small}>
                            {a.getiri < a.esit ? tx('Parayı eşit bölseydi bu ay {a} olurdu.', { a: fmt('getiri', a.esit) }) : tx('Bu ay parayı eşit bölmek de daha iyi olmazdı.')}
                          </Text>
                        )}
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* ── SÖZLÜK ── */}
          <Pressable style={styles.howBtn} onPress={() => setSozluk(!sozluk)}>
            <Ikon name="book" size={15} color={MAVI} />
            <Text style={styles.link}>Bu sayfadaki kelimeler ne demek?</Text>
            <Ikon name={sozluk ? 'chevron-up' : 'chevron-down'} size={15} color={MAVI} />
          </Pressable>
          {sozluk && (
            <View style={styles.card}>
              {SOZLUK.map(([t, d], i) => (
                <View key={t} style={[{ gap: 2 }, i > 0 && styles.sozlukRow]}>
                  <Text style={styles.assetName}>{t}</Text>
                  <Text style={styles.small}>{d}</Text>
                </View>
              ))}
            </View>
          )}

          <Notice variant="warning" message={tx('Bunlar geçmiş deneylerdir. Geçmişte iyi gitmesi gelecekte de iyi gideceği anlamına gelmez.')} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Bolum({ no, title, sub }: { no: number; title: string; sub: string }) {
  return (
    <View style={styles.bolum}>
      <View style={styles.bolumNo}>
        <Text style={styles.bolumNoText}>{no}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.section}>{title}</Text>
        <Text style={styles.small}>{sub}</Text>
      </View>
    </View>
  );
}

function Kisaca({ children }: { children: ReactNode }) {
  return (
    <View style={styles.kisaca}>
      <Ikon name="bulb" size={15} color={MAVI} />
      <Text style={[styles.body, { flex: 1 }]}>
        <Text style={styles.bold}>{tx('Kısaca:')} </Text>
        {children}
      </Text>
    </View>
  );
}

function Stat({ l, v }: { l: string; v: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.small}>{l}</Text>
      <Text style={styles.statVal}>{v}</Text>
    </View>
  );
}

function Line({ l, v }: { l: string; v: string }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.small}>{l}</Text>
      <Text style={styles.smallStrong}>{v}</Text>
    </View>
  );
}

function Legend({ c, l }: { c: string; l: string }) {
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: c }]} />
      <Text style={styles.small}>{l}</Text>
    </View>
  );
}

function Picker({ title, value, options, ok, onChange }: { title: string; value: string; options: { v: string; l: string }[]; ok: (v: string) => boolean; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.small}>{title}</Text>
      <View style={styles.periods}>
        {options.map((o) => (
          <Pressable key={o.v} style={[styles.period, value === o.v && styles.periodOn, !ok(o.v) && value !== o.v && { opacity: 0.35 }]} onPress={() => onChange(o.v)}>
            <Text style={[styles.periodText, value === o.v && styles.periodTextOn]}>{o.l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// 5 eğitimin sonucu: her biri bir nokta, aynı ölçekte
function SeedDots({ values, k }: { values: number[]; k: LabOlcuKod }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.seedTrack}>
        {values.map((v, i) => (
          <View key={i} style={[styles.seedDot, { left: `${max === min ? 50 : ((v - min) / (max - min)) * 100}%` }]} />
        ))}
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.small}>{fmt(k, min)}</Text>
        <Text style={styles.small}>{fmt(k, max)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm + 2, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },

  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text.primary },
  tagPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: ince(0.4), borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  tagText: { fontSize: 11, fontWeight: '700', color: karanlik ? MAVI_ACIK : MAVI },
  lead: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },

  timeline: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  timeLine: { position: 'absolute', top: 17, left: '16%', right: '16%', height: 2, backgroundColor: ince(0.25) },
  stage: { flex: 1, alignItems: 'center', gap: 2 },
  stageDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: karanlik ? '#0E1A22' : colors.background.screen,
    borderWidth: 1.5,
    borderColor: ince(0.4),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stageDotOn: { backgroundColor: MAVI, borderColor: MAVI },
  stageLabel: { fontSize: 13, fontWeight: '700', color: colors.text.secondary },
  stageNe: { fontSize: 11, fontWeight: '700', color: colors.text.secondary },

  over: { fontSize: 12, color: colors.text.secondary },
  big: { fontSize: 38, fontWeight: '700', color: colors.text.primary, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  gainPill: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  gainText: { fontSize: 12, fontWeight: '700' },
  statRow: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, backgroundColor: ince(0.06), borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, gap: 2 },
  statVal: { fontSize: 15, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  kisaca: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: ince(0.08), borderRadius: 14, padding: spacing.sm, marginTop: 2 },

  bolum: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md },
  bolumNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: ince(0.15), alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  bolumNoText: { fontSize: 13, fontWeight: '800', color: karanlik ? MAVI_ACIK : MAVI },
  section: { fontSize: 17, fontWeight: '700', color: colors.text.primary },

  periods: { flexDirection: 'row', backgroundColor: KART, borderRadius: radius.full, padding: 4, borderWidth: 1, borderColor: KENAR },
  period: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  periodOn: { backgroundColor: karanlik ? ince(0.18) : colors.text.primary, borderWidth: 1, borderColor: karanlik ? ince(0.35) : 'transparent' },
  periodText: { fontSize: 12, fontWeight: '600', color: colors.text.secondary },
  periodTextOn: { color: karanlik ? MAVI_ACIK : colors.background.screen },

  card: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  cardHeading: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  badge: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  sartRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  link: { fontSize: 13, fontWeight: '700', color: karanlik ? MAVI_ACIK : MAVI },
  linkSmall: { fontSize: 12, fontWeight: '700', color: karanlik ? MAVI_ACIK : MAVI },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', paddingTop: 4 },

  expRow: { gap: 8, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  expRowApp: { backgroundColor: ince(0.07), borderRadius: 14, paddingHorizontal: 8, paddingBottom: 8, borderTopWidth: 0, marginHorizontal: -8 },
  rank: { width: 16, fontSize: 13, fontWeight: '700', color: colors.text.secondary },
  assetName: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  track: { height: 4, borderRadius: 2, backgroundColor: ince(0.1), marginLeft: 24 },
  bar: { height: 4, borderRadius: 2, backgroundColor: MAVI },
  parts: { backgroundColor: ince(0.06), borderRadius: radius.md, padding: spacing.sm, gap: 6, marginLeft: 24 },
  seedTrack: { height: 14, borderRadius: 7, backgroundColor: ince(0.1), marginHorizontal: 6 },
  seedDot: { position: 'absolute', top: 2, width: 10, height: 10, marginLeft: -5, borderRadius: 5, backgroundColor: MAVI, opacity: 0.85 },
  resultBox: { backgroundColor: ince(0.06), borderRadius: 16, padding: spacing.sm + 2, gap: spacing.sm },

  ezberHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ezberCol: { width: 64, fontSize: 10, fontWeight: '700', color: colors.text.secondary, textAlign: 'center' },
  ezberRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  ezberCell: { width: 64, alignItems: 'center', gap: 4 },
  ezberTrack: { width: 48, height: 4, borderRadius: 2, backgroundColor: ince(0.08), overflow: 'hidden' },
  ezberBar: { height: 4, borderRadius: 2 },

  bantRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bantHead: { flex: 1, fontSize: 11, fontWeight: '700', color: colors.text.primary, textAlign: 'center' },
  bantModel: { gap: 4, borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },
  bantCell: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.text.primary, textAlign: 'center', fontVariant: ['tabular-nums'] },
  bantSub: { flex: 1, fontSize: 11, color: colors.text.secondary, textAlign: 'center', fontVariant: ['tabular-nums'] },

  mainBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: MAVI, borderRadius: 22, paddingVertical: 11 },
  mainBtnText: { fontSize: 14, fontWeight: '700', color: MAVI_YAZI },
  howBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: spacing.sm },
  sozlukRow: { borderTopWidth: 1, borderTopColor: ince(0.08), paddingTop: spacing.sm },

  dot: { width: 8, height: 8, borderRadius: 4 },
  bold: { fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 19, color: colors.text.primary },
  small: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
  smallStrong: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
});
