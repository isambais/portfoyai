import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useId, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { hataMetni } from '@/api/istemci';
import { kimlikApi, type RiskDurumu, type RiskProfilKodu } from '@/api/kimlik';
import { GradientBg } from '@/components/gradient-bg';
import { Notice } from '@/components/notice';
import { ScreenHeader } from '@/components/screen-header';
import { mockRiskProfiles, mockRiskQuestions, type RiskProfile, riskProfileOf } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

const PROFILES: RiskProfile[] = ['Temkinli', 'Dengeli', 'Cesur'];
const PROFIL_ADI: Record<RiskProfilKodu, RiskProfile> = { temkinli: 'Temkinli', dengeli: 'Dengeli', cesur: 'Cesur' };
type Gecmis = { date: string; profile: RiskProfile; note: string }[];
const P_COLOR: Record<RiskProfile, string> = { Temkinli: colors.chart[2], Dengeli: colors.chart[0], Cesur: colors.chart[1] };
const P_ICON = { Temkinli: 'shield-checkmark', Dengeli: 'pie-chart', Cesur: 'rocket' } as const;
const ALLOC = [
  { key: 'hisse', label: 'Hisse', color: colors.chart[0] },
  { key: 'altin', label: 'Altın', color: colors.chart[3] },
  { key: 'doviz', label: 'Döviz', color: colors.chart[2] },
  { key: 'mevduat', label: 'Mevduat', color: colors.chart[1] },
] as const;

type Mode = 'summary' | 'quiz' | 'result';

// UC-07 · FR-015 / FR-016 / FR-017 / FR-018
export default function RiskScreen() {
  const [mode, setMode] = useState<Mode>('summary');
  const [durum, setDurum] = useState<RiskDurumu | null>(null);
  const [preview, setPreview] = useState<RiskProfile | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [deneme, setDeneme] = useState(0);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(Array(mockRiskQuestions.length).fill(null));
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
    date: new Date(h.tarih).toLocaleDateString('tr-TR'),
    profile: PROFIL_ADI[h.profil],
    note: `Test çözüldü (${h.puan} puan)`,
  }));

  const score = answers.reduce<number>((s, a, i) => s + (a === null ? 0 : mockRiskQuestions[i].options[a].points), 0);
  const result = riskProfileOf(score);

  const startQuiz = () => {
    setAnswers(Array(mockRiskQuestions.length).fill(null));
    setStep(0);
    setMode('quiz');
  };
  const save = async () => {
    if (kaydediliyor || answers.some((answer) => answer === null)) return;
    setHata(null);
    setKaydediliyor(true);
    try {
      const d = await kimlikApi.riskKaydet(answers.map((a, i) => mockRiskQuestions[i].options[a!].points));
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
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title={mode === 'quiz' ? 'Risk testi' : 'Risk profilim'} />
          {hata && <Notice variant="danger" message={hata} />}
          {!durum && !hata && <ActivityIndicator />}
          {!durum && hata && (
            <Pressable style={styles.nextBtn} onPress={() => { setHata(null); setDeneme(deneme + 1); }}>
              <Text style={styles.nextText}>YENİDEN DENE</Text>
            </Pressable>
          )}
          {durum && mode === 'summary' && (
            <Summary profile={profile} done={history.length > 0} preview={preview ?? profile} setPreview={setPreview} history={history} onStart={startQuiz} />
          )}
          {mode === 'quiz' && (
            <Quiz
              step={step}
              answers={answers}
              onPick={(i) => {
                const next = [...answers];
                next[step] = i;
                setAnswers(next);
              }}
              onBack={() => (step === 0 ? setMode('summary') : setStep(step - 1))}
              onNext={() => (step === mockRiskQuestions.length - 1 ? setMode('result') : setStep(step + 1))}
            />
          )}
          {mode === 'result' && <Result result={result} score={score} previous={profile} onSave={save} onRetry={startQuiz} saving={kaydediliyor} />}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// ── Profil kartı (koyu) ────────────────────────────────────────────────
function ProfileHero({ p, over, children }: { p: RiskProfile; over: string; children?: React.ReactNode }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const gid = 'rk' + useId().replace(/:/g, '');
  const idx = PROFILES.indexOf(p);
  return (
    <View style={styles.hero} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Svg width={box.w} height={box.h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#0F172A" />
            <Stop offset="1" stopColor="#312E81" />
          </LinearGradient>
        </Defs>
        <Rect width={box.w} height={box.h} rx={24} fill={`url(#${gid})`} />
      </Svg>
      <Text style={styles.heroOver}>{over}</Text>
      <View style={styles.row}>
        <View style={[styles.heroIcon, { backgroundColor: P_COLOR[p] }]}>
          <Ionicons name={P_ICON[p]} size={22} color="#FFFFFF" />
        </View>
        <Text style={styles.heroTitle}>{p}</Text>
      </View>
      {/* 3 parçalı gösterge */}
      <View style={styles.scale}>
        {PROFILES.map((x, i) => (
          <View key={x} style={{ flex: 1, gap: 4 }}>
            <View style={[styles.scaleSeg, { backgroundColor: i <= idx ? P_COLOR[p] : 'rgba(255,255,255,0.12)' }]} />
            <Text style={[styles.scaleLabel, x === p && { color: '#FFFFFF', fontWeight: '700' }]}>{x}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.heroDesc}>{mockRiskProfiles[p].desc}</Text>
      {children}
    </View>
  );
}

// ── Özet: mevcut profil + önizleme + geçmiş ─────────────────────────────
function Summary({
  profile,
  done,
  preview,
  setPreview,
  history,
  onStart,
}: {
  profile: RiskProfile;
  done: boolean;
  preview: RiskProfile;
  setPreview: (p: RiskProfile) => void;
  history: Gecmis;
  onStart: () => void;
}) {
  const pv = mockRiskProfiles[preview];
  return (
    <>
      <ProfileHero p={profile} over={done ? 'SENİN PROFİLİN' : 'ŞU AN VARSAYILAN PROFİL'}>
        {!done && (
          <View style={styles.heroNote}>
            <Ionicons name="information-circle" size={16} color="#C7D2FE" />
            <Text style={styles.heroNoteText}>Testi henüz çözmedin. AI şimdilik "Dengeli" profile göre öneri yapıyor.</Text>
          </View>
        )}
        <Pressable style={styles.heroCta} onPress={onStart}>
          <Text style={styles.heroCtaText}>{done ? 'Testi yeniden çöz' : 'Testi çöz · 6 soru, 2 dk'}</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.primary.pressed} />
        </Pressable>
      </ProfileHero>

      {/* FR-135 benzeri önizleme: profili değiştirmeden göster */}
      <View style={styles.glass}>
        <Text style={styles.cardHeading}>Profil neyi değiştirir?</Text>
        <Text style={styles.small}>Aynı piyasada her profile AI'nin önereceği örnek dağılım. Bakmak profilini değiştirmez.</Text>
        <View style={styles.segment}>
          {PROFILES.map((p) => (
            <Pressable key={p} style={[styles.segItem, preview === p && { backgroundColor: P_COLOR[p] }]} onPress={() => setPreview(p)}>
              <Text style={[styles.segText, preview === p && { color: '#FFFFFF' }]}>{p}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.stack}>
          {ALLOC.map((a) => (
            <View key={a.key} style={{ flex: pv.alloc[a.key], backgroundColor: a.color }} />
          ))}
        </View>
        <View style={styles.legend}>
          {ALLOC.map((a) => (
            <View key={a.key} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: a.color }]} />
              <Text style={styles.small}>
                {a.label} <Text style={styles.smallStrong}>%{pv.alloc[a.key]}</Text>
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.statRow}>
          <View style={styles.stat}>
            <Text style={styles.small}>Yıllık tipik iniş-çıkış</Text>
            <Text style={styles.statVal}>±%{pv.vol}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.small}>Riskten kaçınma (λ)</Text>
            <Text style={styles.statVal}>{pv.lambda.toString().replace('.', ',')}</Text>
          </View>
        </View>
        <Text style={styles.small}>λ büyüdükçe AI riskli kararları daha çok "cezalandırır", dağılım daha temkinli olur.</Text>
      </View>

      {/* FR-018: geçmiş */}
      <View style={styles.glass}>
        <Text style={styles.cardHeading}>Profil geçmişi</Text>
        {history.map((h, i) => (
          <View key={i} style={styles.histRow}>
            <View style={[styles.dot, { backgroundColor: P_COLOR[h.profile] }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bodyMedium}>{h.profile}</Text>
              <Text style={styles.small}>{h.note}</Text>
            </View>
            <Text style={styles.small}>{h.date}</Text>
          </View>
        ))}
        <Text style={styles.small}>Yeni profil bir sonraki öneriden itibaren geçerli olur; eski öneriler değişmez.</Text>
      </View>
    </>
  );
}

// ── Test: her ekranda bir soru ─────────────────────────────────────────
function Quiz({
  step,
  answers,
  onPick,
  onBack,
  onNext,
}: {
  step: number;
  answers: (number | null)[];
  onPick: (i: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const q = mockRiskQuestions[step];
  const total = mockRiskQuestions.length;
  const picked = answers[step];
  const last = step === total - 1;
  return (
    <>
      <View style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <Text style={styles.small}>
            Soru {step + 1} / {total}
          </Text>
          <Text style={styles.small}>Doğru ya da yanlış cevap yok</Text>
        </View>
        <View style={styles.progress}>
          {mockRiskQuestions.map((_, i) => (
            <View key={i} style={[styles.progSeg, i <= step && styles.progOn]} />
          ))}
        </View>
      </View>

      <Text style={styles.question}>{q.q}</Text>
      <Text style={styles.caption}>{q.hint}</Text>

      {q.options.map((o, i) => {
        const on = picked === i;
        return (
          <Pressable key={o.text} style={[styles.option, on && styles.optionOn]} onPress={() => onPick(i)}>
            <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
            <Text style={[styles.optionText, on && { color: colors.accent.default, fontWeight: '700' }]}>{o.text}</Text>
          </Pressable>
        );
      })}

      <View style={styles.navRow}>
        <Pressable style={styles.backBtn} onPress={onBack}>
          <Ionicons name="arrow-back" size={18} color={colors.text.primary} />
        </Pressable>
        <Pressable style={[styles.nextBtn, picked === null && styles.disabled]} onPress={onNext} disabled={picked === null}>
          <Text style={styles.nextText}>{last ? 'SONUCU GÖR' : 'DEVAM'}</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.text.inverse} />
        </Pressable>
      </View>
    </>
  );
}

// ── Sonuç ──────────────────────────────────────────────────────────────
function Result({ result, score, previous, onSave, onRetry, saving }: { result: RiskProfile; score: number; previous: RiskProfile; onSave: () => void; onRetry: () => void; saving: boolean }) {
  return (
    <>
      <ProfileHero p={result} over={`SONUCUN · ${score} / 18 PUAN`}>
        {result !== previous && (
          <View style={styles.heroNote}>
            <Ionicons name="swap-horizontal" size={16} color="#C7D2FE" />
            <Text style={styles.heroNoteText}>
              Profilin {previous} → {result} olarak değişecek. Bir sonraki öneriden itibaren geçerli.
            </Text>
          </View>
        )}
      </ProfileHero>
      <Pressable style={[styles.nextBtn, saving && styles.disabled]} onPress={onSave} disabled={saving}>
        <Ionicons name="checkmark" size={18} color={colors.text.inverse} />
        <Text style={styles.nextText}>{saving ? 'KAYDEDİLİYOR' : 'PROFİLİMİ KAYDET'}</Text>
      </Pressable>
      <Pressable style={styles.retry} onPress={onRetry} disabled={saving}>
        <Text style={styles.link}>Cevaplarımı değiştir</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  hero: { borderRadius: 24, padding: spacing.lg, gap: spacing.md, overflow: 'hidden', backgroundColor: '#1E1B4B' },
  heroOver: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  heroIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  heroTitle: { fontSize: 32, fontWeight: '700', color: '#FFFFFF' },
  scale: { flexDirection: 'row', gap: 6 },
  scaleSeg: { height: 8, borderRadius: 4 },
  scaleLabel: { fontSize: 11, color: 'rgba(255,255,255,0.55)', textAlign: 'center' },
  heroDesc: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.85)' },
  heroNote: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, padding: spacing.sm },
  heroNoteText: { flex: 1, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.85)' },
  heroCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 13 },
  heroCtaText: { fontSize: 14, fontWeight: '700', color: colors.primary.pressed },

  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHeading: { ...typography.bodyMedium, fontSize: 17, color: colors.text.primary },
  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segText: { ...typography.caption, fontWeight: '700', color: colors.text.secondary },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dot: { width: 9, height: 9, borderRadius: 5 },
  statRow: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, backgroundColor: 'rgba(30,41,59,0.04)', borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  statVal: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },

  progress: { flexDirection: 'row', gap: 4 },
  progSeg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.1)' },
  progOn: { backgroundColor: colors.accent.default },
  question: { fontSize: 24, lineHeight: 31, fontWeight: '700', color: colors.text.primary, marginTop: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.glass,
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  optionOn: { borderColor: colors.accent.default, backgroundColor: '#FFFFFF' },
  optionText: { flex: 1, ...typography.body, color: colors.text.primary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(30,41,59,0.25)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent.default },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent.default },
  navRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  backBtn: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  nextBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 16 },
  nextText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },
  disabled: { opacity: 0.35 },
  retry: { alignSelf: 'center', padding: spacing.sm },
  link: { ...typography.caption, fontWeight: '700', color: colors.accent.default },

  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  caption: { ...typography.caption, color: colors.text.secondary },
  small: { fontSize: 11, color: colors.text.secondary },
  smallStrong: { fontSize: 11, fontWeight: '700', color: colors.text.primary },
});
