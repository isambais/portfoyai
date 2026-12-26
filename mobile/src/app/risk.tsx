import { t as tx, YEREL } from '@/i18n';
import { Ikon, KUTUSUZ } from '@/components/ikon';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Uyari, UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import Svg, { Path } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { kimlikApi, type RiskDurumu, type RiskKaydi, type RiskProfilKodu } from '@/api/kimlik';
import { type Profiller, riskApi } from '@/api/risk';
import { Notice } from '@/components/notice';
import { RenkliEkran, renkler } from '@/components/renkli-ekran';
import { DORT, G, useRiskZemini } from '@/components/risk-renk';
import { mockRiskProfiles, mockRiskQuestions, type RiskProfile, riskProfileOf } from '@/data/mock';
import { colors, karanlik, radius, spacing, typography } from '@/theme';

const PROFILES: RiskProfile[] = ['Temkinli', 'Dengeli', 'Cesur'];
const PROFIL_ADI: Record<RiskProfilKodu, RiskProfile> = { temkinli: 'Temkinli', dengeli: 'Dengeli', cesur: 'Cesur' };
type Gecmis = { date: string; profile: RiskProfile; note: string; kayit: RiskKaydi }[];
const P_COLOR: Record<RiskProfile, string> = { Temkinli: DORT.yesil, Dengeli: DORT.sari, Cesur: DORT.kirmizi };
const SAYFA = renkler('#60A5FA', '#2563EB', '#06152B', '#BFDBFE'); // sayfanın ışığı ve başlığı: mavi
const hx = (h: string, o: number) => h + Math.round(o * 255).toString(16).padStart(2, '0');
// Dağılım çubuğu renkleri
const S_COLOR: Record<string, string> = { [tx('Hisse')]: DORT.mavi, [tx('Döviz')]: DORT.yesil, [tx('Altın')]: DORT.sari, [tx('Diğer')]: DORT.kirmizi };
const KIYAS_RENK = [DORT.mavi, DORT.yesil, DORT.sari, DORT.kirmizi];
const HARF_RENK = [DORT.mavi, DORT.yesil, DORT.sari, DORT.kirmizi];
const P_ICON = { [tx('Temkinli')]: 'shield-checkmark', [tx('Dengeli')]: 'pie-chart', [tx('Cesur')]: 'rocket' } as const;
const P_KOD: Record<RiskProfile, RiskProfilKodu> = { Temkinli: 'temkinli', Dengeli: 'dengeli', Cesur: 'cesur' };
// Üst kartın düz lacivert zemini (Cüzdan ile aynı; karanlık temada bir ton açık)
const HERO_BG = G.vurgu;
const SIL_RENK = karanlik ? '#F87171' : '#DC2626';

// 1.000 TL koysaydın ne olurdu? Oran → en yakın 10 TL'ye yuvarlanmış tutar ("1.180 TL")
const BIN = 1000;
const tl = (oran: number) => `${(Math.round((BIN * (1 + oran)) / 10) * 10).toLocaleString(YEREL)} TL`;

// Dağılım çubuğunun sınıfları ve renkleri (backend config/risk_profili_dagilim.csv ile aynı adlar)
const SINIFLAR = [tx('Hisse'), tx('Döviz'), tx('Altın'), tx('Diğer')] as const;
const yuzdeTam = (v: number) => `%${Math.round(v * 100)}`;
// Bir ayda tipik sallanma: yıllık oynaklık / √12, 1.000 TL'de en yakın 5 TL
const aylikSallanma = (oynaklik: number) => `±${Math.round((BIN * oynaklik) / Math.sqrt(12) / 5) * 5} TL`;
const ALTI_AY = 182 * 24 * 3600 * 1000;
const sira = (p: RiskProfile) => PROFILES.indexOf(p);

// Profil değişince ne değişir? Yön cümlesi + dağılımda en çok değişen iki sınıf
function degisimMetni(eski: RiskProfile, yeni: RiskProfile, bilgi: Profiller | null): string[] {
  const satir = [
    sira(yeni) > sira(eski)
      ? tx('Bundan sonraki önerilerde daha çok kazanç hedeflenir; iniş-çıkış da biraz artar.')
      : tx('Bundan sonraki önerilerde iniş-çıkış azalır; kazanç beklentisi de biraz düşer.'),
  ];
  const a = bilgi?.profiller.find((x) => x.kod === P_KOD[eski])?.dagilim;
  const b = bilgi?.profiller.find((x) => x.kod === P_KOD[yeni])?.dagilim;
  if (a && b) {
    const farklar = SINIFLAR.map((s) => ({ s, a: a[s] ?? 0, b: b[s] ?? 0 }))
      .filter((x) => Math.abs(x.b - x.a) >= 0.03)
      .sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a))
      .slice(0, 2);
    if (farklar.length) satir.push(farklar.map((x) => `${x.s} ${yuzdeTam(x.a)} → ${yuzdeTam(x.b)}`).join(' · '));
  }
  satir.push(tx('Eski öneriler değişmez.'));
  return satir;
}

type Mode = 'summary' | 'quiz' | 'result';
// Ekrandaki soru biçimi (sabit sorular da yapay zekâ soruları da buna çevrilir)
type Soru = { q: string; hint: string; options: { text: string; points: 1 | 2 | 3 }[] };

// UC-07 · FR-015 / FR-016 / FR-017 / FR-018
export default function RiskScreen() {
  useRiskZemini();
  const [mode, setMode] = useState<Mode>('summary');
  const [durum, setDurum] = useState<RiskDurumu | null>(null);
  const [preview, setPreview] = useState<RiskProfile | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [deneme, setDeneme] = useState(0);
  const [step, setStep] = useState(0);
  const [sorular, setSorular] = useState<Soru[]>(mockRiskQuestions);
  const [kaynak, setKaynak] = useState<'ai' | 'sabit' | null>(null); // soruları kim hazırladı
  const [soruYukleniyor, setSoruYukleniyor] = useState(false);
  const [answers, setAnswers] = useState<(number | null)[]>(Array(mockRiskQuestions.length).fill(null));
  const [bilgi, setBilgi] = useState<Profiller | null>(null); // profillerin açıklaması ve gerçek doğrulama sonuçları
  const [bilgiHata, setBilgiHata] = useState<string | null>(null);
  useEffect(() => {
    riskApi.profiller().then(
      (b) => {
        setBilgi(b);
        setBilgiHata(null);
      },
      (e) => setBilgiHata(hataMetni(e)),
    );
  }, [deneme]);
  useEffect(() => {
    let aktif = true;
    kimlikApi.riskProfili().then(
      (d) => { if (aktif) setDurum(d); },
      (e) => { if (aktif) setHata(hataMetni(e)); },
    );
    return () => { aktif = false; };
  }, [deneme]);
  const profile = durum ? PROFIL_ADI[durum.profil] : 'Dengeli';
  const history = (durum?.gecmis ?? []).map((h) => ({
    date: new Date(h.tarih).toLocaleDateString(YEREL),
    profile: PROFIL_ADI[h.profil],
    note: tx('{a} / 18 puan{b}', { a: h.puan, b: h.kaynak === 'ai' ? ' · sana göre sorular' : '' }),
    kayit: h,
  }));
  const [acik, setAcik] = useState<RiskKaydi | null>(null); // özeti açılan geçmiş kaydı
  const [degisim, setDegisim] = useState<{ eski: RiskProfile; yeni: RiskProfile } | null>(null); // son kayıtta profil değişti mi
  const sil = async (k: RiskKaydi) => {
    const d = await kimlikApi.riskSil(k.id);
    setDurum(d);
    setPreview(null);
    setAcik(null);
  };

  const score = answers.reduce<number>((s, a, i) => s + (a === null ? 0 : sorular[i].options[a].points), 0);
  const result = riskProfileOf(score);

  // Testi başlat: soruları backend'den al (yapay zekâ kişiye göre üretir); alınamazsa sabit sorularla devam et
  const startQuiz = async () => {
    if (soruYukleniyor) return;
    setSoruYukleniyor(true);
    let yeni: Soru[] = mockRiskQuestions;
    try {
      const r = await riskApi.sorular();
      yeni = r.sorular.map((x) => ({ q: x.soru, hint: x.ipucu, options: x.secenekler.map((o) => ({ text: o.metin, points: o.puan })) }));
      setKaynak(r.kaynak);
    } catch {
      setKaynak('sabit');
    } finally {
      setSoruYukleniyor(false);
    }
    setSorular(yeni);
    setAnswers(Array(yeni.length).fill(null));
    setStep(0);
    setMode('quiz');
  };
  const save = async () => {
    if (kaydediliyor || answers.some((answer) => answer === null)) return;
    setHata(null);
    setKaydediliyor(true);
    try {
      const d = await kimlikApi.riskKaydet(
        answers.map((a, i) => sorular[i].options[a!].points),
        answers.map((a, i) => ({ soru: sorular[i].q, cevap: sorular[i].options[a!].text })),
        kaynak,
      );
      const eski = durum?.gecmis.length ? PROFIL_ADI[durum.profil] : null;
      const yeni = PROFIL_ADI[d.profil];
      setDegisim(eski && eski !== yeni ? { eski, yeni } : null);
      setDurum(d);
      setPreview(null);
      setMode('summary');
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setKaydediliyor(false);
    }
  };

  return (
    <>
      <RenkliEkran r={SAYFA} isiklar={[DORT.mavi, DORT.yesil, DORT.sari, DORT.kirmizi]} baslik={mode === 'quiz' ? tx('Risk testi') : tx('Risk profilim')} alt={mode === 'summary' && durum?.gecmis.length ? tx('{a} profil', { a: profile }) : undefined}>
          {hata && <Notice variant="danger" message={hata} />}
          {!durum && !hata && <ActivityIndicator />}
          {!durum && hata && (
            <Pressable style={styles.nextBtn} onPress={() => { setHata(null); setDeneme(deneme + 1); }}>
              <Text style={styles.nextText}>{tx('YENİDEN DENE')}</Text>
            </Pressable>
          )}
          {durum && mode === 'summary' && degisim && (
            <View style={styles.degisim}>
              <View style={styles.rowBetween}>
                <Text style={styles.bodyMedium}>
                  Profilin {degisim.eski} → {degisim.yeni} oldu
                </Text>
                <Pressable onPress={() => setDegisim(null)} hitSlop={10} accessibilityLabel={tx('Kapat')}>
                  <Ikon name="close" size={18} color={G.ikinci} />
                </Pressable>
              </View>
              {degisimMetni(degisim.eski, degisim.yeni, bilgi).map((t) => (
                <Text key={t} style={styles.caption}>
                  {t}
                </Text>
              ))}
            </View>
          )}
          {durum && mode === 'summary' && (
            <Summary
              sonTarih={durum.gecmis[0]?.tarih ?? null}
              profile={profile}
              puan={durum.gecmis[0]?.puan ?? null}
              done={history.length > 0}
              preview={preview ?? profile}
              setPreview={setPreview}
              history={history}
              bilgi={bilgi}
              bilgiHata={bilgiHata}
              hazirlaniyor={soruYukleniyor}
              onStart={startQuiz}
              onOpen={setAcik}
            />
          )}
          {mode === 'quiz' && (
            <Quiz
              sorular={sorular}
              kaynak={kaynak}
              step={step}
              answers={answers}
              onPick={(i) => {
                const next = [...answers];
                next[step] = i;
                setAnswers(next);
              }}
              onBack={() => (step === 0 ? setMode('summary') : setStep(step - 1))}
              onNext={() => (step === sorular.length - 1 ? setMode('result') : setStep(step + 1))}
            />
          )}
          {mode === 'result' && <Result result={result} score={score} previous={profile} onSave={save} onRetry={startQuiz} saving={kaydediliyor} />}
      </RenkliEkran>
      <GecmisOzet kayit={acik} enYeni={acik?.id === durum?.gecmis[0]?.id} onClose={() => setAcik(null)} onSil={sil} />
    </>
  );
}

// ── Profil: yarım daire gösterge (risk seviyesi), +/- ile profiller arasında gezinme, dağılım çubuğu ──
const GEN = 230;
const R = 92;
const KALINLIK = 14;
const BAS = 150; // derece: sol alt
const ACI = 240; // gösterge yayı
const nokta = (d: number) => {
  const r = (d * Math.PI) / 180;
  return [GEN / 2 + R * Math.cos(r), GEN / 2 + R * Math.sin(r)] as const;
};
const yay = (bas: number, bit: number) => {
  const [x1, y1] = nokta(bas);
  const [x2, y2] = nokta(bit);
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 ${bit - bas > 180 ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
};

function Gosterge({ seviye, onAz, onCok }: { seviye: number; onAz?: () => void; onCok?: () => void }) {
  return (
    <View style={styles.gostergeSatiri}>
      <Pressable style={[styles.artiEksi, !onAz && { opacity: 0.35 }]} onPress={onAz} disabled={!onAz} accessibilityLabel={tx('Daha temkinli')}>
        <Ikon name="remove" size={20} color={G.yazi} />
      </Pressable>
      <View style={{ width: GEN, height: GEN * 0.78 }}>
        <Svg width={GEN} height={GEN * 0.82}>
          {[DORT.yesil, DORT.sari, DORT.kirmizi].map((renk, i) => {
            const dilim = ACI / 3;
            const bosluk = 6; // dilimler arası boşluk (derece)
            const b0 = BAS + i * dilim + (i ? bosluk / 2 : 0);
            const b1 = BAS + (i + 1) * dilim - (i < 2 ? bosluk / 2 : 0);
            const yanik = i < seviye;
            return <Path key={i} d={yay(b0, b1)} stroke={yanik ? renk : hx(renk, 0.18)} strokeWidth={KALINLIK} strokeLinecap="round" fill="none" />;
          })}
        </Svg>
        <View style={styles.gostergeOrta} pointerEvents="none">
          <Text style={[styles.gostergeSayi, { color: [DORT.yesil, DORT.sari, DORT.kirmizi][seviye - 1] }]}>0{seviye}</Text>
          <Text style={styles.gostergeEtiket}>{tx('Risk seviyesi')}</Text>
        </View>
      </View>
      <Pressable style={[styles.artiEksi, !onCok && { opacity: 0.35 }]} onPress={onCok} disabled={!onCok} accessibilityLabel={tx('Daha cesur')}>
        <Ikon name="add" size={20} color={G.yazi} />
      </Pressable>
    </View>
  );
}

function Dagilim({ dagilim }: { dagilim: Record<string, number> }) {
  const parcalar = SINIFLAR.map((s) => ({ s, v: dagilim[s] ?? 0 })).filter((x) => x.v > 0);
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={styles.cardHeading}>{tx('Portföy dağılımı')}</Text>
      <View style={styles.dagilimCubuk}>
        {parcalar.map((x) => (
          <View key={x.s} style={{ flex: x.v, height: 8, borderRadius: 4, backgroundColor: S_COLOR[x.s] }} />
        ))}
      </View>
      <View style={styles.dagilimEtiketler}>
        {parcalar.map((x, i) => (
          <View
            key={x.s}
            style={[styles.dagilimEtiket, i % 2 ? { borderRightWidth: 2, borderRightColor: S_COLOR[x.s], alignItems: 'flex-end' } : { borderLeftWidth: 2, borderLeftColor: S_COLOR[x.s] }]}
          >
            <Text style={styles.caption}>{x.s}</Text>
            <Text style={styles.dagilimYuzde}>{yuzdeTam(x.v)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ProfileHero({
  p,
  over,
  baslik,
  aciklama,
  dagilim,
  onDegis,
  children,
}: {
  p: RiskProfile;
  over: string;
  puan?: number | null;
  baslik?: string;
  aciklama?: string;
  dagilim?: Record<string, number>;
  onDegis?: (p: RiskProfile) => void;
  children?: React.ReactNode;
}) {
  const idx = PROFILES.indexOf(p);
  return (
    <View style={styles.hero}>
      <DortSerit />
      <Gosterge
        seviye={idx + 1}
        onAz={onDegis && idx > 0 ? () => onDegis(PROFILES[idx - 1]) : undefined}
        onCok={onDegis && idx < PROFILES.length - 1 ? () => onDegis(PROFILES[idx + 1]) : undefined}
      />
      <View style={{ gap: 6 }}>
        <View style={[styles.profilHap, { backgroundColor: hx(P_COLOR[p], 0.14), borderColor: hx(P_COLOR[p], 0.35) }]}>
          <Ikon name={P_ICON[p]} size={12} color={P_COLOR[p]} />
          <Text style={[styles.profilHapText, { color: P_COLOR[p] }]}>{p.toLocaleUpperCase(YEREL)}</Text>
        </View>
        <Text style={styles.heroOver}>{over}</Text>
        <Text style={styles.heroTitle}>{baslik ?? tx('{a} profil', { a: p })}</Text>
        <Text style={styles.heroDesc}>{aciklama ?? mockRiskProfiles[p].desc}</Text>
      </View>
      {dagilim && <Dagilim dagilim={dagilim} />}
      {children}
    </View>
  );
}

// Kartların tepesinde dört renkli ince şerit (mavi · yeşil · sarı · kırmızı)
function DortSerit() {
  return (
    <View style={styles.serit} pointerEvents="none">
      {[DORT.mavi, DORT.yesil, DORT.sari, DORT.kirmizi].map((c) => (
        <View key={c} style={{ flex: 1, backgroundColor: c }} />
      ))}
    </View>
  );
}

// ── Özet: mevcut profil + profillerin gerçek sonuçları + geçmiş ─────────────────────────────
function Summary({
  sonTarih,
  profile,
  puan,
  done,
  preview,
  setPreview,
  history,
  bilgi,
  bilgiHata,
  hazirlaniyor,
  onStart,
  onOpen,
}: {
  sonTarih: string | null;
  profile: RiskProfile;
  puan: number | null;
  done: boolean;
  preview: RiskProfile;
  setPreview: (p: RiskProfile) => void;
  history: Gecmis;
  bilgi: Profiller | null;
  bilgiHata: string | null;
  hazirlaniyor: boolean;
  onStart: () => void;
  onOpen: (k: RiskKaydi) => void;
}) {
  const benim = bilgi?.profiller.find((x) => x.kod === P_KOD[profile]);
  const pv = bilgi?.profiller.find((x) => x.kod === P_KOD[preview]);
  return (
    <>
      <ProfileHero
        p={preview}
        puan={puan}
        aciklama={pv?.aciklama ?? benim?.aciklama}
        dagilim={pv?.dagilim}
        onDegis={setPreview}
        baslik={preview === profile ? tx('Önerilen portföyün: {a}', { a: preview }) : tx('{a} portföy', { a: preview })}
        over={
          preview !== profile
            ? tx('Senin profilin: {a} · karşılaştırıyorsun', { a: profile })
            : done && puan != null
              ? tx('Senin profilin · {a} / 18 puan', { a: puan })
              : tx('Henüz test çözmedin')
        }
      >
        {!done && (
          <View style={styles.heroNote}>
            <Ikon name="information-circle" size={16} color={G.vurgu} />
            <Text style={styles.heroNoteText}>Testi çözene kadar öneriler tx('Dengeli')ye göre.</Text>
          </View>
        )}
        {done && sonTarih && Date.now() - new Date(sonTarih).getTime() > ALTI_AY && (
          <View style={styles.heroNote}>
            <Ikon name="time-outline" size={16} color={G.vurgu} />
            <Text style={styles.heroNoteText}>{tx('Son testin {a} ay önce. Durumun değiştiyse testi yenile.', { a: Math.floor((Date.now() - new Date(sonTarih).getTime()) / (30 * 24 * 3600 * 1000)) })}</Text>
          </View>
        )}
        <Pressable style={[styles.heroCta, hazirlaniyor && { opacity: 0.7 }]} onPress={onStart} disabled={hazirlaniyor}>
          {hazirlaniyor && <ActivityIndicator color={HERO_BG} />}
          <Text style={styles.heroCtaText}>
            {hazirlaniyor ? tx('Sorular hazırlanıyor…') : done ? tx('Testi yeniden çöz') : tx('Testi çöz · 2 dk')}
          </Text>
        </Pressable>
        <Text style={styles.heroHint}>{done ? tx('Sorular her seferinde sana göre yenilenir.') : tx('İlk testte genel sorular gelir.')}</Text>
      </ProfileHero>

      {/* 1.000 TL 1 yıl sonra: seçilen profil + borsa, dolar, altın, mevduat — sıralı çubuklar (tasarım C) */}
      <View style={[styles.glass, { overflow: 'hidden' }]}>
        <DortSerit />
        <Text style={styles.cardHeading}>1.000 TL, 1 yıl sonra · {tx(preview ?? '')}</Text>
        {pv && bilgi ? (
          <Siralama pv={pv} bilgi={bilgi} />
        ) : (
          <Text style={[styles.small, bilgiHata && { color: colors.negative.text }]}>
            {bilgi ? tx('Bu profil için sonuç yok.') : bilgiHata ? tx('Sonuçlar alınamadı: {a}', { a: bilgiHata }) : tx('Sonuçlar yükleniyor…')}
          </Text>
        )}
      </View>

      {/* FR-018: geçmiş */}
      <Text style={[styles.section, { color: DORT.yesil }]}>{tx('Profil geçmişi')}</Text>
      <View style={[styles.glass, { paddingVertical: spacing.xs }]}>
        {history.length === 0 && <Text style={[styles.small, { paddingVertical: spacing.sm }]}>{tx('Henüz test çözmedin.')}</Text>}
        {history.map((h, i) => (
          <Pressable
            key={h.kayit.id}
            onPress={() => onOpen(h.kayit)}
            style={({ pressed }) => [styles.histRow, i < history.length - 1 && styles.histLine, pressed && { opacity: 0.6 }]}
          >
            <View style={[styles.dot, { backgroundColor: P_COLOR[h.profile] }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>{tx(h.profile)}</Text>
              <Text style={styles.small}>{h.note}</Text>
            </View>
            <Text style={styles.small}>{h.date}</Text>
            <Ikon name="chevron-forward" size={16} color={G.ikinci} />
          </Pressable>
        ))}
      </View>
      <Text style={styles.small}>{tx('Bir teste bas, özetini gör.')}</Text>
    </>
  );
}

// ── Sıralama: seçilen profil ve basit seçenekler, 1 yıl sonraki tutara göre ──────────
function Siralama({ pv, bilgi }: { pv: Profiller['profiller'][number]; bilgi: Profiller }) {
  const p = PROFIL_ADI[pv.kod];
  const d = pv.dogrulama;
  const kisa: Record<string, string> = { 'Borsa (BIST 100)': tx('Borsa'), [tx('Gram altın')]: tx('Altın') };
  const kiyaslar = bilgi.kiyaslar ?? (bilgi.kiyas ? [{ ad: 'Borsa (BIST 100)', sonuc: bilgi.kiyas }] : []);
  const satirlar = [
    ...(d ? [{ ad: p, oran: d.yillik_getiri, secili: true }] : []),
    ...kiyaslar.map((k) => ({ ad: kisa[k.ad] ?? k.ad, oran: k.sonuc.yillik_getiri, secili: false })),
  ].sort((a, b) => b.oran - a.oran);
  const enBuyuk = Math.max(...satirlar.map((x) => 1 + x.oran), 1);
  return (
    <View style={{ gap: 9 }}>
      {satirlar.map((x, i) => {
        const renk = x.secili ? P_COLOR[p] : x.oran < 0 ? DORT.kirmizi : hx(KIYAS_RENK[i % 4], 0.55);
        return (
          <View key={x.ad} style={styles.kRow}>
            <Text style={[styles.kAd, x.secili && styles.kSecili]} numberOfLines={1}>
              {x.ad}
            </Text>
            <View style={styles.kBarZemin}>
              <View style={[styles.kBar, { width: `${Math.max(4, ((1 + x.oran) / enBuyuk) * 100)}%`, backgroundColor: renk }]} />
            </View>
            <Text style={[styles.kDeger, x.secili && styles.kSecili, x.oran < 0 && { color: colors.negative.text }]}>{tl(x.oran).replace(' TL', '')}</Text>
          </View>
        );
      })}
      <Text style={styles.small}>
        {d ? tx('Ayda {a} oynar · ', { a: aylikSallanma(d.oynaklik) }) : ''}2021–22, enflasyon çıkarılmış.
      </Text>
    </View>
  );
}

// ── Test: her ekranda bir soru ─────────────────────────────────────────
function Quiz({
  sorular,
  kaynak,
  step,
  answers,
  onPick,
  onBack,
  onNext,
}: {
  sorular: Soru[];
  kaynak: 'ai' | 'sabit' | null;
  step: number;
  answers: (number | null)[];
  onPick: (i: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const q = sorular[step];
  const total = sorular.length;
  const picked = answers[step];
  const last = step === total - 1;
  return (
    <>
      <View style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <Text style={styles.small}>
            Soru {step + 1} / {total}
          </Text>
          {kaynak === 'ai' ? (
            <View style={styles.aiTag}>
              <Ikon name="sparkles" size={12} color={G.vurgu} />
              <Text style={styles.aiTagText}>{tx('Sana göre hazırlandı')}</Text>
            </View>
          ) : (
            <Text style={styles.small}>{tx('Doğru cevap yok')}</Text>
          )}
        </View>
        <View style={styles.progress}>
          {sorular.map((_, i) => (
            <View key={i} style={[styles.progSeg, i <= step && { backgroundColor: [DORT.mavi, DORT.yesil, DORT.sari, DORT.kirmizi][i % 4] }]} />
          ))}
        </View>
      </View>

      <Text style={styles.question}>{q.q}</Text>
      <Text style={styles.caption}>{q.hint}</Text>

      {q.options.map((o, i) => {
        const on = picked === i;
        return (
          <Pressable key={o.text} style={[styles.option, on && { borderColor: HARF_RENK[i % 4], backgroundColor: hx(HARF_RENK[i % 4], 0.06) }]} onPress={() => onPick(i)}>
            <View style={[styles.harf, { backgroundColor: hx(HARF_RENK[i % 4], on ? 1 : 0.14) }]}>
              <Text style={[styles.harfText, { color: on ? '#000' : HARF_RENK[i % 4] }]}>{String.fromCharCode(65 + i)}</Text>
            </View>
            <Text style={[styles.optionText, on && { color: HARF_RENK[i % 4], fontWeight: '700' }]}>{o.text}</Text>
          </Pressable>
        );
      })}

      <View style={styles.navRow}>
        <Pressable style={styles.backBtn} onPress={onBack}>
          <Ikon name="arrow-back" size={18} color={G.yazi} />
        </Pressable>
        <Pressable style={[styles.nextBtn, picked === null && styles.disabled]} onPress={onNext} disabled={picked === null}>
          <Text style={styles.nextText}>{last ? tx('SONUCU GÖR') : 'DEVAM'}</Text>
          <Ikon name="arrow-forward" size={16} color={karanlik ? '#06152B' : '#FFFFFF'} />
        </Pressable>
      </View>
    </>
  );
}

// ── Geçmişteki bir testin özeti (alttan açılır) + silme ─────────────────────────
function GecmisOzet({ kayit, enYeni, onClose, onSil }: { kayit: RiskKaydi | null; enYeni: boolean; onClose: () => void; onSil: (k: RiskKaydi) => Promise<void> }) {
  const [siliniyor, setSiliniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  useEffect(() => setHata(null), [kayit?.id]);
  if (!kayit) return null;
  const p = PROFIL_ADI[kayit.profil];
  const tarih = new Date(kayit.tarih).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });
  const sor = () =>
    Uyari.alert(
      'Bu test silinsin mi?',
      enYeni ? tx('Profilin bir önceki teste döner.') : tx('Geçmişinden kalkar.'),
      [
        { text: tx('Vazgeç'), style: 'cancel' },
        {
          text: tx('Sil'),
          style: 'destructive',
          onPress: async () => {
            setSiliniyor(true);
            setHata(null);
            try {
              await onSil(kayit);
            } catch (e) {
              setHata(hataMetni(e));
            } finally {
              setSiliniyor(false);
            }
          },
        },
      ],
    );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.rowBetween}>
          <View style={styles.row}>
            <View style={[styles.sheetIcon, { backgroundColor: P_COLOR[p] }, KUTUSUZ]}>
              <Ikon name={P_ICON[p]} size={18} color="#000000" />
            </View>
            <View>
              <Text style={styles.sheetTitle}>{tx(p)}</Text>
              <Text style={styles.small}>{tarih}</Text>
            </View>
          </View>
          <Text style={styles.sheetScore}>
            {kayit.puan}
            <Text style={styles.small}> / 18</Text>
          </Text>
        </View>
        <Text style={styles.caption}>{mockRiskProfiles[p].desc}</Text>

        <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: spacing.sm }}>
          {kayit.kaynak === 'ai' && (
            <View style={[styles.aiTag, { alignSelf: 'flex-start' }]}>
              <Ikon name="sparkles" size={12} color={G.vurgu} />
              <Text style={styles.aiTagText}>{tx('Sorular sana göre hazırlanmıştı')}</Text>
            </View>
          )}
          {kayit.detay?.length ? (
            kayit.detay.map((c, i) => (
              <View key={i} style={styles.answerRow}>
                <Text style={styles.answerNo}>{i + 1}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.caption}>{c.soru}</Text>
                  <Text style={styles.bodyMedium}>{c.cevap}</Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.caption}>{tx('Bu testin cevapları kayıtlı değil.')}</Text>
          )}
        </ScrollView>

        {hata && <Notice variant="danger" message={hata} />}
        <Pressable style={[styles.deleteBtn, siliniyor && styles.disabled]} onPress={sor} disabled={siliniyor}>
          {siliniyor ? <ActivityIndicator color={SIL_RENK} /> : <Ikon name="trash-outline" size={18} color={SIL_RENK} />}
          <Text style={styles.deleteText}>{tx('Bu testi sil')}</Text>
        </Pressable>
        <Pressable style={styles.retry} onPress={onClose}>
          <Text style={styles.link}>{tx('Kapat')}</Text>
        </Pressable>
      </View>
      <UyariAlani />
      </Modal>
  );
}

// ── Sonuç ──────────────────────────────────────────────────────────────
function Result({ result, score, previous, onSave, onRetry, saving }: { result: RiskProfile; score: number; previous: RiskProfile; onSave: () => void; onRetry: () => void; saving: boolean }) {
  return (
    <>
      <ProfileHero p={result} over={tx('SONUCUN · {a} / 18 PUAN', { a: score })}>
        {result !== previous && (
          <View style={styles.heroNote}>
            <Ikon name="swap-horizontal" size={16} color={G.vurgu} />
            <Text style={styles.heroNoteText}>
              {tx('Profilin {a} → {b} olacak.', { a: tx(previous), b: tx(result) })} {sira(result) > sira(previous) ? tx('Öneriler biraz daha cesur olur.') : tx('Öneriler biraz daha temkinli olur.')}
            </Text>
          </View>
        )}
      </ProfileHero>
      <Pressable style={[styles.nextBtn, saving && styles.disabled]} onPress={onSave} disabled={saving}>
        <Ikon name="checkmark" size={18} color={karanlik ? '#06152B' : '#FFFFFF'} />
        <Text style={styles.nextText}>{saving ? tx('KAYDEDİLİYOR') : tx('PROFİLİMİ KAYDET')}</Text>
      </Pressable>
      <Pressable style={styles.retry} onPress={onRetry} disabled={saving}>
        <Text style={styles.link}>{tx('Cevaplarımı değiştir')}</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: G.zemin },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  ustBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yuvarlak: { width: 44, height: 44, borderRadius: 22, backgroundColor: G.kart, alignItems: 'center', justifyContent: 'center' },
  ustBaslik: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: G.yazi },
  serit: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, flexDirection: 'row' },
  hero: { overflow: 'hidden', gap: spacing.lg, backgroundColor: G.kart, borderWidth: 1, borderColor: G.kenar, borderRadius: 22, padding: spacing.md },
  profilHap: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  profilHapText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  gostergeSatiri: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  artiEksi: { width: 40, height: 40, borderRadius: 20, backgroundColor: G.kart, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: G.kenar },
  gostergeOrta: { position: 'absolute', left: 0, right: 0, top: GEN / 2 - 36, alignItems: 'center' },
  gostergeSayi: { fontSize: 46, fontWeight: '600', color: G.yazi, letterSpacing: -1 },
  gostergeEtiket: { fontSize: 14, color: G.ikinci, marginTop: -4 },
  heroOver: { fontSize: 13, color: G.ikinci },
  heroTitle: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: G.yazi },
  heroDesc: { fontSize: 14, lineHeight: 20, color: G.ikinci },
  dagilimCubuk: { flexDirection: 'row', gap: 3 },
  dagilimEtiketler: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  dagilimEtiket: { width: '50%', paddingHorizontal: 8, gap: 1 },
  dagilimYuzde: { fontSize: 17, fontWeight: '500', color: G.yazi },
  heroNote: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: G.vurguAcik, borderRadius: 12, padding: spacing.sm },
  heroNoteText: { flex: 1, fontSize: 13, lineHeight: 18, color: G.yazi },
  heroCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: G.vurgu, borderRadius: radius.full, height: 52, shadowColor: G.vurgu, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  heroHint: { fontSize: 12, color: G.ikinci, textAlign: 'center', marginTop: -spacing.sm },
  aiTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: G.vurguAcik },
  aiTagText: { fontSize: 12, fontWeight: '600', color: G.vurgu },
  heroCtaText: { fontSize: 15, fontWeight: '800', color: karanlik ? '#06152B' : '#FFFFFF' },

  glass: { backgroundColor: G.kart, borderWidth: 1, borderColor: G.kenar, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: G.yazi },
  segment: { flexDirection: 'row', backgroundColor: G.tus, borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segText: { ...typography.caption, fontWeight: '700', color: G.ikinci },
  dot: { width: 9, height: 9, borderRadius: 5 },
  statRow: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, backgroundColor: G.tus, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  statVal: { fontSize: 20, fontWeight: '700', color: G.yazi },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: spacing.sm + 2 },
  histLine: { borderBottomWidth: 1, borderBottomColor: G.cizgi },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: SAYFA.VURGU_ACIK, marginTop: spacing.sm, marginLeft: 4 },
  degisim: { gap: 4, borderRadius: radius.lg, padding: spacing.md, backgroundColor: G.vurguAcik, borderWidth: 1, borderColor: G.kenar },
  kRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  kAd: { width: 62, fontSize: 13, color: G.ikinci },
  kSecili: { fontWeight: '700', color: G.yazi },
  kBarZemin: { flex: 1, height: 10, borderRadius: 5, backgroundColor: G.tus, overflow: 'hidden' },
  kBar: { height: 10, borderRadius: 5 },
  kDeger: { width: 46, textAlign: 'right', fontSize: 13, fontWeight: '600', color: G.yazi },

  progress: { flexDirection: 'row', gap: 4 },
  progSeg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: G.iz },
  progOn: { backgroundColor: G.vurgu },
  question: { fontSize: 24, lineHeight: 31, fontWeight: '700', color: G.yazi, marginTop: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: G.kart,
    borderWidth: 1.5,
    borderColor: G.kenar,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  optionOn: { borderColor: G.vurgu, backgroundColor: G.kart },
  optionText: { flex: 1, ...typography.body, color: G.yazi },
  harf: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  harfText: { fontSize: 13, fontWeight: '800' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: G.iz, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: G.vurgu },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: G.vurgu },
  navRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  backBtn: { width: 54, height: 54, borderRadius: 27, backgroundColor: G.kart, borderWidth: 1, borderColor: G.kenar, alignItems: 'center', justifyContent: 'center' },
  nextBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: G.vurgu, borderRadius: radius.full, paddingVertical: 16, shadowColor: G.vurgu, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  nextText: { color: karanlik ? '#06152B' : '#FFFFFF', fontWeight: '800', letterSpacing: 1 },
  disabled: { opacity: 0.35 },
  retry: { alignSelf: 'center', padding: spacing.sm },
  link: { ...typography.caption, fontWeight: '700', color: G.vurgu },

  body: { ...typography.body, color: G.yazi },
  bodyMedium: { ...typography.bodyMedium, color: G.yazi },
  caption: { ...typography.caption, color: G.ikinci },
  small: { fontSize: 11, color: G.ikinci },
  smallStrong: { fontSize: 11, fontWeight: '700', color: G.yazi },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: G.kart, borderWidth: 1, borderColor: G.kenar, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: G.iz, marginTop: -spacing.xs },
  sheetIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: G.yazi },
  sheetScore: { fontSize: 26, fontWeight: '700', color: G.yazi },
  answerRow: { flexDirection: 'row', gap: spacing.sm, backgroundColor: G.kart, borderWidth: 1, borderColor: G.kenar, borderRadius: radius.md, padding: spacing.sm + 2 },
  answerNo: { width: 22, height: 22, borderRadius: 11, textAlign: 'center', lineHeight: 22, fontSize: 12, fontWeight: '700', overflow: 'hidden', color: G.vurgu, backgroundColor: G.vurguAcik },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: karanlik ? '#7F1D1D' : '#FCA5A5', borderRadius: radius.full, paddingVertical: 14 },
  deleteText: { fontWeight: '700', color: SIL_RENK },
});
