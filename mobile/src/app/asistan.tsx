import { t as tx, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useId, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { type Oneri, oneriApi } from '@/api/oneri';
import { AiOrb } from '@/components/ai-orb';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, radius, spacing } from '@/theme';
import { answer, MAX_QUESTION, type Block, type Reply } from '@/utils/assistant';

// UC-26: AI Asistan (FR-064–067).
// Tasarım: AI sekmesiyle aynı "aurora" dili — tam siyah zemin, üstte mor/pembe/camgöbeği ışık, ortada canlı küre,
// renkli soru çipleri, aurora kenarlı yazma kutusu. Bağlam şeridi ve "bugün ne değişiyor" kutusu GERÇEK güncel öneriden.
// Akış:  soru yaz/dokun → "yazıyor…" → cevap (metin + küçük görsel + kaynak + devam soruları)

type Msg = ({ id: number; from: 'me' } & { text: string }) | ({ id: number; from: 'ai' } & Reply);

const AURORA = karanlik ? ['#818CF8', '#C084FC', '#F472B6', '#22D3EE'] : ['#4F46E5', '#9333EA', '#DB2777', '#0891B2'];
const [MOR, ERGUVAN, PEMBE, CAMGOBEGI] = AURORA;
const ACCENT = MOR;
const PALET = [...AURORA, karanlik ? '#34D399' : '#059669', karanlik ? '#FBBF24' : '#B45309'];
const KART = karanlik ? '#0E0E12' : colors.background.card;
const hex = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// İki sıra halinde yana kayan hazır sorular (FR-132)
const ROWS = [
  [tx('Bugün ne öneriyorsun?'), tx('Neden altın?'), tx('Bu öneri riskli mi?'), tx('Portföyüm nasıl gidiyor?')],
  [tx('Masrafı ne kadar?'), 'Uygulamazsam ne olur?', 'Enflasyon nedir?', tx('AI ne kadar başarılı?')],
];

let nextId = 1;

export default function AssistantScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { secili } = usePortfoyler();
  const [oneri, setOneri] = useState<Oneri | null>(null); // bağlam: gerçek güncel öneri
  useEffect(() => {
    if (secili) oneriApi.guncel(secili.id).then(setOneri, () => setOneri(null));
  }, [secili]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const [withPortfolio, setWithPortfolio] = useState(false); // 📎: portföyümü soruya ekle
  const [hint, setHint] = useState<string | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  function flash(t: string) {
    setHint(t);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 2200);
  }

  function ask(text: string) {
    const t = text.trim().slice(0, MAX_QUESTION);
    if (!t || typing) return;
    setMsgs((m) => [...m, { id: nextId++, from: 'me', text: t }]);
    setDraft('');
    setTyping(true);
    // Sahte "düşünme" süresi: gerçek modelde burası ağ isteği olacak
    timer.current = setTimeout(() => {
      setMsgs((m) => [...m, { id: nextId++, from: 'ai', ...answer(t) }]);
      setTyping(false);
    }, 900);
  }

  // AI sekmesindeki hazır sorudan gelindiyse soruyu otomatik sor
  useEffect(() => {
    if (q) ask(String(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const empty = msgs.length === 0 && !typing;
  const lastAi = [...msgs].reverse().find((m) => m.from === 'ai');
  const canSend = !!draft.trim() && !typing;

  return (
    <View style={styles.screen}>
      <AuroraBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* ── ÜST SATIR: geri · başlık · profil ─────────── */}
        <View style={styles.top}>
          <Pressable style={styles.circle} hitSlop={6} onPress={() => router.back()} accessibilityLabel={tx('Geri')}>
            <Ikon name="arrow-back" size={18} color={colors.text.primary} />
          </Pressable>
          <View style={{ gap: 1 }}>
            <Text style={styles.brand}>
              PortföyAI <Text style={{ color: PEMBE }}>{tx('Asistan')}</Text>
            </Text>
            <View style={styles.onlineRow}>
              <View style={styles.online} />
              <Text style={styles.onlineText}>{typing ? tx('yazıyor…') : tx('hazır')}</Text>
            </View>
          </View>
          <View style={{ flex: 1 }} />
          {!empty && (
            <Pressable hitSlop={8} style={styles.newChat} onPress={() => setMsgs([])} accessibilityLabel={tx('Yeni sohbet')}>
              <Ikon name="create-outline" size={18} color={colors.text.primary} />
            </Pressable>
          )}
          <Pressable style={styles.circle} onPress={() => router.push('/profil')} accessibilityLabel={tx('Profil')}>
            <Ikon name="person" size={17} color={colors.text.primary} />
          </Pressable>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {empty ? (
            <ScrollView contentContainerStyle={styles.hello} keyboardShouldPersistTaps="handled">
              <AiOrb size={180} />
              <Text style={styles.helloTitle}>
                {tx('Bugün sana nasıl')} <Text style={{ color: PEMBE }}>{tx('yardımcı olabilirim')}</Text>?
              </Text>
              <Text style={styles.helloSub}>{tx('Portföyün, bugünün önerisi ve finans hakkında her şeyi sor.')}</Text>
            </ScrollView>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={styles.list}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              {oneri && <ContextPill r={oneri} />}
              {msgs.map((m) =>
                m.from === 'me' ? (
                  <View key={m.id} style={styles.meWrap}>
                    <View style={styles.meBubble}>
                      <Text style={styles.meText}>{m.text}</Text>
                    </View>
                  </View>
                ) : (
                  <AiMessage key={m.id} m={m} isLast={m === lastAi && !typing} onAsk={ask} oneri={oneri} pid={secili?.id ?? null} />
                ),
              )}
              {typing && <Typing />}
            </ScrollView>
          )}

          {/* ── İKİ SIRA KAYAN SORU ÇİPİ (sadece boş sohbette) ── */}
          {empty && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rows} keyboardShouldPersistTaps="handled">
              <View style={{ gap: spacing.sm }}>
                {ROWS.map((row, i) => (
                  <View key={i} style={[styles.chipRow, i === 1 && { marginLeft: 28 }]}>
                    {row.map((c, j) => {
                      const k = AURORA[(i * 2 + j) % 4];
                      return (
                        <Pressable key={c} style={[styles.sChip, { borderColor: hex(k, 0.3), backgroundColor: hex(k, 0.07) }]} onPress={() => ask(c)}>
                          <View style={[styles.sChipDot, { backgroundColor: k }]} />
                          <Text style={styles.sChipText}>{c}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          )}

          {/* ── YAZMA KUTUSU ─────────────────────────── */}
          <View style={styles.inputArea}>
            {hint && <Text style={styles.hint}>{hint}</Text>}
            <InputShell>
              {withPortfolio && (
                <Pressable style={styles.attached} onPress={() => setWithPortfolio(false)}>
                  <Ikon name="briefcase-outline" size={13} color={ACCENT} />
                  <Text style={styles.attachedText}>{tx('Ana portföy eklendi')}</Text>
                  <Ikon name="close" size={13} color={colors.text.secondary} />
                </Pressable>
              )}
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={tx('Finansın hakkında AI\'ye sor…')}
                placeholderTextColor={colors.text.secondary}
                style={styles.input}
                maxLength={MAX_QUESTION}
                multiline={Platform.OS !== 'web'}
                onSubmitEditing={() => ask(draft)}
                blurOnSubmit
                returnKeyType="send"
              />
              <View style={styles.inputBar}>
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    setWithPortfolio((v) => !v);
                    if (!withPortfolio) flash(tx('Portföyün soruya eklendi; cevap ona göre verilecek.'));
                  }}
                  accessibilityLabel={tx('Portföyümü ekle')}
                >
                  <Ikon name="attach" size={22} color={withPortfolio ? ACCENT : colors.text.primary} />
                </Pressable>
                <View style={{ flex: 1 }} />
                <Pressable hitSlop={8} onPress={() => flash(tx('Sesli soru yakında geliyor.'))} accessibilityLabel={tx('Sesle sor')}>
                  <Ikon name="mic" size={20} color={colors.text.primary} />
                </Pressable>
                <Pressable style={[styles.send, !canSend && { opacity: 0.4 }]} onPress={() => ask(draft)} disabled={!canSend} accessibilityLabel={tx('Gönder')}>
                  <Svg width={38} height={38} style={StyleSheet.absoluteFill}>
                    <Defs>
                      <LinearGradient id="gonder" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor={MOR} />
                        <Stop offset="0.55" stopColor={PEMBE} />
                        <Stop offset="1" stopColor={CAMGOBEGI} />
                      </LinearGradient>
                    </Defs>
                    <Circle cx={19} cy={19} r={19} fill="url(#gonder)" />
                  </Svg>
                  <Ikon name="arrow-up" size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            </InputShell>
            <Text style={styles.disclaimer}>{tx('AI hata yapabilir. Yatırım tavsiyesi değildir.')}</Text>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// Tam siyah zemin + üstte aurora ışık (AI sekmesiyle aynı)
function AuroraBg() {
  const [en, setEn] = useState(0);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={460}>
          <Defs>
            <RadialGradient id="asSol" cx="10%" cy="0%" rx="70%" ry="80%">
              <Stop offset="0" stopColor={MOR} stopOpacity={karanlik ? 0.38 : 0.15} />
              <Stop offset="1" stopColor={MOR} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="asOrta" cx="60%" cy="0%" rx="55%" ry="70%">
              <Stop offset="0" stopColor={PEMBE} stopOpacity={karanlik ? 0.24 : 0.1} />
              <Stop offset="1" stopColor={PEMBE} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="asSag" cx="100%" cy="10%" rx="55%" ry="70%">
              <Stop offset="0" stopColor={CAMGOBEGI} stopOpacity={karanlik ? 0.22 : 0.1} />
              <Stop offset="1" stopColor={CAMGOBEGI} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={460} fill="url(#asSol)" />
          <Rect width={en} height={460} fill="url(#asOrta)" />
          <Rect width={en} height={460} fill="url(#asSag)" />
        </Svg>
      )}
    </View>
  );
}

// Yazma kutusunun içindeki çok hafif renk geçişi (mavi → lila → pembe)
function InputShell({ children }: { children: React.ReactNode }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = 'ib' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={styles.inputBox} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={MOR} stopOpacity={0.9} />
            <Stop offset="0.5" stopColor={PEMBE} stopOpacity={0.7} />
            <Stop offset="1" stopColor={CAMGOBEGI} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        {size.w > 2 && <Rect x={0.75} y={0.75} width={size.w - 1.5} height={size.h - 1.5} rx={22} fill={KART} stroke={`url(#${id})`} strokeWidth={1.3} />}
      </Svg>
      {/* içerik renk geçişinin ÜSTÜNDE dursun (web'de mutlak konumlu öğe üste çıkar) */}
      <View style={{ gap: 6, zIndex: 1 }}>{children}</View>
    </View>
  );
}

// Sohbetin hangi bağlamda olduğunu hatırlatan küçük şerit
function ContextPill({ r }: { r: Oneri }) {
  const n = r.agirliklar.filter((w) => Math.abs(w.oneri - w.onceki) >= 0.5).length;
  const gun = new Date(`${r.tarih}T12:00:00`).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });
  return (
    <View style={styles.ctx}>
      <Ikon name="document-text-outline" size={13} color={CAMGOBEGI} />
      <Text style={styles.ctxText} numberOfLines={1}>{tx('Bağlam: {a} önerisi · {b} değişiklik', { a: gun, b: n })}</Text>
    </View>
  );
}

function AiMessage({ m, isLast, onAsk, oneri, pid }: { m: Reply; isLast: boolean; onAsk: (q: string) => void; oneri: Oneri | null; pid: string | null }) {
  const go = () => {
    if (!m.action) return;
    if (m.action.href === 'oneri') {
      if (pid) router.push({ pathname: '/oneri/[id]', params: { id: pid } });
    } else router.push(m.action.href);
  };
  return (
    <View style={styles.aiWrap}>
      <View style={[styles.aiAvatar, m.refused && { backgroundColor: colors.warning.background }]}>
        <Ikon name={m.refused ? 'hand-left' : 'sparkles'} size={13} color={m.refused ? colors.warning.text : '#FFFFFF'} weight="fill" />
      </View>
      <View style={{ flex: 1, gap: spacing.sm }}>
        <View style={[styles.aiBubble, m.refused && styles.aiRefused]}>
          <Text style={styles.aiText}>{m.text}</Text>
          {m.blocks?.map((b, i) => <BlockView key={i} b={b} oneri={oneri} />)}
          {m.source && (
            <View style={styles.source}>
              <Ikon name="link-outline" size={12} color={colors.text.secondary} />
              <Text style={styles.sourceText}>{m.source}</Text>
            </View>
          )}
          {m.action && (
            <Pressable style={styles.action} onPress={go}>
              <Text style={styles.actionText}>{m.action.label}</Text>
              <Ikon name="arrow-forward" size={14} color={MOR} />
            </Pressable>
          )}
        </View>
        {isLast && m.followUps && (
          <View style={styles.chips}>
            {m.followUps.map((f, i) => (
              <Pressable key={f} style={[styles.chip, { borderColor: hex(AURORA[i % 4], 0.35), backgroundColor: hex(AURORA[i % 4], 0.07) }]} onPress={() => onAsk(f)}>
                <Text style={[styles.chipText, { color: AURORA[i % 4] }]}>{f}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

// Cevap içi küçük görseller
function BlockView({ b, oneri }: { b: Block; oneri: Oneri | null }) {
  // "Kararı ne etkiledi": gerçek açıklamadaki riske katkılar (klasik model); yoksa gösterilmez
  if (b.kind === 'agents') {
    const v = oneri?.ayrinti?.varliklar ? [...oneri.ayrinti.varliklar].sort((x, y) => y.risk_katkisi - x.risk_katkisi).slice(0, 5) : [];
    if (v.length === 0) return null;
    const ad = Object.fromEntries((oneri?.agirliklar ?? []).map((w) => [w.varlik, w.ad || w.varlik]));
    return (
      <View style={styles.block}>
        <Text style={styles.blockLabel}>{tx('Riskin nereden geliyor')}</Text>
        <View style={styles.stack}>
          {v.map((x, i) => (
            <View key={x.varlik} style={{ flex: Math.max(0.02, x.risk_katkisi), backgroundColor: PALET[i % PALET.length] }} />
          ))}
        </View>
        {v.map((x, i) => (
          <View key={x.varlik} style={styles.legendRow}>
            <View style={[styles.dot, { backgroundColor: PALET[i % PALET.length] }]} />
            <Text style={styles.legendLabel}>{ad[x.varlik] ?? x.varlik}</Text>
            <Text style={styles.legendPct}>%{Math.round(x.risk_katkisi * 100)}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (b.kind === 'changes') {
    const c = (oneri?.agirliklar ?? []).filter((w) => Math.abs(w.oneri - w.onceki) >= 0.5).sort((x, y) => Math.abs(y.oneri - y.onceki) - Math.abs(x.oneri - x.onceki)).slice(0, 5);
    if (c.length === 0) return oneri ? <Text style={styles.blockNote}>{tx('Bugünkü öneride kayda değer değişiklik yok.')}</Text> : null;
    return (
      <View style={styles.block}>
        {c.map((w) => {
          const d = w.oneri - w.onceki;
          const up = d > 0;
          return (
            <View key={w.varlik} style={styles.legendRow}>
              <Text style={[styles.legendLabel, { fontWeight: '600' }]}>{w.ad || w.varlik}</Text>
              <Text style={styles.from}>%{Math.round(w.onceki)}</Text>
              <Ikon name="arrow-forward" size={12} color={colors.text.secondary} />
              <Text style={styles.to}>%{Math.round(w.oneri)}</Text>
              <View style={[styles.delta, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                <Text style={[styles.deltaText, { color: up ? colors.positive.text : colors.negative.text }]}>
                  {up ? '+' : '−'}
                  {Math.round(Math.abs(d))}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  }
  if (b.kind === 'risk') {
    const col = [colors.positive.text, colors.warning.text, colors.negative.text][b.level - 1];
    return (
      <View style={styles.block}>
        <View style={styles.rowBetween}>
          <Text style={styles.blockLabel}>{tx('Risk seviyesi')}</Text>
          <Text style={[styles.blockValue, { color: col }]}>{b.label}</Text>
        </View>
        <View style={styles.meter}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={[styles.meterSeg, { backgroundColor: i <= b.level ? col : hex(MOR, 0.12) }]} />
          ))}
        </View>
        <Text style={styles.blockNote}>{b.note}</Text>
      </View>
    );
  }
  if (b.kind === 'compare') {
    const max = Math.max(...b.rows.map((r) => r.value));
    return (
      <View style={styles.block}>
        {b.rows.map((r) => (
          <View key={r.label} style={{ gap: 4 }}>
            <View style={styles.rowBetween}>
              <Text style={styles.blockLabel}>{r.label}</Text>
              <Text style={[styles.blockValue, { color: r.color }]}>%{String(r.value).replace('.', ',')}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(r.value / max) * 100}%`, backgroundColor: r.color }]} />
            </View>
          </View>
        ))}
        <Text style={styles.blockNote}>{b.unit}</Text>
      </View>
    );
  }
  // fees
  return (
    <View style={styles.block}>
      {b.rows.map((r) => (
        <View key={r.label} style={styles.rowBetween}>
          <Text style={styles.blockLabel}>{r.label}</Text>
          <Text style={styles.blockValue}>{r.value} TL</Text>
        </View>
      ))}
      <View style={styles.divider} />
      <View style={styles.rowBetween}>
        <Text style={[styles.blockLabel, { fontWeight: '700', color: colors.text.primary }]}>{tx('Toplam')}</Text>
        <Text style={[styles.blockValue, { fontWeight: '700' }]}>≈ {b.total} TL</Text>
      </View>
    </View>
  );
}

// "Yazıyor…" üç nokta animasyonu
function Typing() {
  const a = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    const native = Platform.OS !== 'web';
    const loops = a.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 150),
          Animated.timing(v, { toValue: 1, duration: 300, useNativeDriver: native }),
          Animated.timing(v, { toValue: 0.3, duration: 300, useNativeDriver: native }),
          Animated.delay((2 - i) * 150),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [a]);
  return (
    <View style={styles.aiWrap}>
      <View style={styles.aiAvatar}>
        <Ikon name="sparkles" size={13} color="#FFFFFF" />
      </View>
      <View style={[styles.aiBubble, styles.typing]}>
        {a.map((v, i) => (
          <Animated.View key={i} style={[styles.typingDot, { opacity: v }]} />
        ))}
        <Text style={styles.typingText}>{tx('Öneriye bakıyor…')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },

  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  brand: { fontSize: 17, fontWeight: '800', color: colors.text.primary },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  online: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.positive.text },
  onlineText: { fontSize: 11, color: colors.text.secondary },
  newChat: { width: 40, height: 40, borderRadius: 20, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },

  hello: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  helloTitle: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.text.primary, textAlign: 'center', marginTop: spacing.md },
  helloSub: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, textAlign: 'center' },

  rows: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  chipRow: { flexDirection: 'row', gap: spacing.sm },
  sChip: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: radius.full, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9 },
  sChipDot: { width: 6, height: 6, borderRadius: 3 },
  sChipText: { fontSize: 13, fontWeight: '500', color: colors.text.primary },

  list: { padding: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },

  ctx: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: hex(CAMGOBEGI, 0.08), borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: hex(CAMGOBEGI, 0.25), maxWidth: '100%' },
  ctxText: { fontSize: 12, fontWeight: '600', color: colors.text.primary, flexShrink: 1 },

  meWrap: { alignItems: 'flex-end' },
  meBubble: { maxWidth: '82%', backgroundColor: karanlik ? '#2A2550' : MOR, borderWidth: 1, borderColor: hex(MOR, 0.5), borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meText: { fontSize: 15, lineHeight: 21, color: '#FFFFFF' },

  aiWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingRight: spacing.lg },
  aiAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: PEMBE, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  aiBubble: { backgroundColor: KART, borderRadius: 20, borderTopLeftRadius: 6, padding: 14, gap: spacing.sm, borderWidth: 1, borderColor: hex(ERGUVAN, karanlik ? 0.18 : 0.25) },
  aiRefused: { backgroundColor: colors.warning.background, borderColor: hex('#FBBF24', 0.35) },
  aiText: { fontSize: 15, lineHeight: 22, color: colors.text.primary },

  source: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sourceText: { fontSize: 11, color: colors.text.secondary, flexShrink: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: hex(MOR, 0.14), borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  actionText: { fontSize: 13, fontWeight: '700', color: MOR },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, fontWeight: '600' },

  block: { backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.background.screen, borderRadius: 14, padding: 12, gap: 8 },
  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { flex: 1, fontSize: 13, color: colors.text.primary },
  legendPct: { fontSize: 13, fontWeight: '700', color: colors.text.primary, width: 36, textAlign: 'right' },
  from: { fontSize: 13, color: colors.text.secondary, textDecorationLine: 'line-through' },
  to: { fontSize: 14, fontWeight: '700', color: colors.text.primary },
  delta: { borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 2, minWidth: 30, alignItems: 'center' },
  deltaText: { fontSize: 12, fontWeight: '700' },
  blockLabel: { fontSize: 13, color: colors.text.secondary },
  blockValue: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  blockNote: { fontSize: 11, color: colors.text.secondary },
  meter: { flexDirection: 'row', gap: 4 },
  meterSeg: { flex: 1, height: 8, borderRadius: 4 },
  track: { height: 8, borderRadius: 4, backgroundColor: hex(MOR, 0.1), overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  divider: { height: 1, backgroundColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.line },

  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: PEMBE },
  typingText: { fontSize: 12, color: colors.text.secondary, marginLeft: 4 },

  inputArea: { paddingHorizontal: spacing.md, paddingTop: 4, paddingBottom: spacing.sm, gap: 6 },
  inputBox: { borderRadius: 22, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 10, gap: 6 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  input: { width: '100%', fontSize: 15, color: colors.text.primary, minHeight: 44, maxHeight: 110, paddingVertical: 6, outlineWidth: 0, textAlignVertical: 'top' } as object,
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: hex(MOR, 0.14), borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  attachedText: { fontSize: 12, fontWeight: '600', color: MOR },
  hint: { alignSelf: 'center', fontSize: 12, color: MOR, backgroundColor: hex(MOR, 0.14), borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 5, overflow: 'hidden' },
  disclaimer: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
});
