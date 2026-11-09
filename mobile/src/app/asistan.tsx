import Ionicons from '@expo/vector-icons/Ionicons';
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
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { AiOrb } from '@/components/ai-orb';
import { mockAccount, mockAgents, mockRecommendation } from '@/data/mock';
import { colors, radius, spacing } from '@/theme';
import { answer, MAX_QUESTION, type Block, type Reply } from '@/utils/assistant';
import { assetName } from '@/utils/recommendation';

// UC-26: AI Asistan (FR-064–067).
// Tasarım: açık lila zemin, ortada canlı küre + karşılama, altta iki sıra kayan soru çipi
// ve geniş yazma kutusu (ek / mikrofon / gönder).
// Akış:  soru yaz/dokun → "yazıyor…" → cevap (metin + küçük görsel + kaynak + devam soruları)

type Msg = ({ id: number; from: 'me' } & { text: string }) | ({ id: number; from: 'ai' } & Reply);

const ACCENT = '#7C5CFF';

const AGENT_UI: Record<string, { label: string; color: string }> = {
  Trend: { label: 'Piyasanın yönü', color: colors.chart[0] },
  Makro: { label: 'Ekonomi', color: colors.chart[1] },
  Haber: { label: 'Haberler', color: colors.chart[2] },
  Risk: { label: 'Risk', color: colors.chart[3] },
};

// İki sıra halinde yana kayan hazır sorular (FR-132)
const ROWS = [
  ['Bugün ne öneriyorsun?', 'Neden altın?', 'Bu öneri riskli mi?', 'Portföyüm nasıl gidiyor?'],
  ['Masrafı ne kadar?', 'Uygulamazsam ne olur?', 'Enflasyon nedir?', 'AI ne kadar başarılı?'],
];

let nextId = 1;

export default function AssistantScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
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
  const initials = mockAccount.fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

  return (
    <View style={styles.screen}>
      <LilacBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* ── ÜST SATIR: geri · başlık · profil ─────────── */}
        <View style={styles.top}>
          <Pressable hitSlop={10} onPress={() => router.back()} accessibilityLabel="Geri">
            <Ionicons name="arrow-back" size={22} color={colors.text.primary} />
          </Pressable>
          <Text style={styles.brand}>
            PortföyAI <Text style={{ color: ACCENT }}>Asistan</Text>
          </Text>
          <View style={{ flex: 1 }} />
          {!empty && (
            <Pressable hitSlop={8} style={styles.newChat} onPress={() => setMsgs([])} accessibilityLabel="Yeni sohbet">
              <Ionicons name="create-outline" size={18} color={colors.text.primary} />
            </Pressable>
          )}
          <Pressable style={styles.me} onPress={() => router.push('/profil')} accessibilityLabel="Profil">
            <Text style={styles.meInitials}>{initials}</Text>
          </Pressable>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {empty ? (
            <ScrollView contentContainerStyle={styles.hello} keyboardShouldPersistTaps="handled">
              <AiOrb size={180} />
              <Text style={styles.helloTitle}>
                Bugün sana nasıl <Text style={{ color: ACCENT }}>yardımcı olabilirim</Text>?
              </Text>
              <Text style={styles.helloSub}>Portföyün, bugünün önerisi ve finans hakkında her şeyi sor.</Text>
            </ScrollView>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={styles.list}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              <ContextPill />
              {msgs.map((m) =>
                m.from === 'me' ? (
                  <View key={m.id} style={styles.meWrap}>
                    <View style={styles.meBubble}>
                      <Text style={styles.meText}>{m.text}</Text>
                    </View>
                  </View>
                ) : (
                  <AiMessage key={m.id} m={m} isLast={m === lastAi && !typing} onAsk={ask} />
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
                    {row.map((c) => (
                      <Pressable key={c} style={styles.sChip} onPress={() => ask(c)}>
                        <Text style={styles.sChipText}>{c}</Text>
                      </Pressable>
                    ))}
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
                  <Ionicons name="briefcase-outline" size={13} color={ACCENT} />
                  <Text style={styles.attachedText}>Ana portföy eklendi</Text>
                  <Ionicons name="close" size={13} color={colors.text.secondary} />
                </Pressable>
              )}
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Finansın hakkında AI'ye sor…"
                placeholderTextColor="#94A3B8"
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
                    if (!withPortfolio) flash('Portföyün soruya eklendi; cevap ona göre verilecek.');
                  }}
                  accessibilityLabel="Portföyümü ekle"
                >
                  <Ionicons name="attach" size={22} color={withPortfolio ? ACCENT : colors.text.primary} />
                </Pressable>
                <View style={{ flex: 1 }} />
                <Pressable hitSlop={8} onPress={() => flash('Sesli soru yakında geliyor.')} accessibilityLabel="Sesle sor">
                  <Ionicons name="mic" size={20} color={colors.text.primary} />
                </Pressable>
                <Pressable hitSlop={8} onPress={() => ask(draft)} disabled={!canSend} accessibilityLabel="Gönder">
                  <Ionicons name="send" size={20} color={canSend ? ACCENT : '#94A3B8'} style={{ transform: [{ rotate: '-35deg' }] }} />
                </Pressable>
              </View>
            </InputShell>
            <Text style={styles.disclaimer}>AI hata yapabilir. Yatırım tavsiyesi değildir.</Text>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// Açık lila zemin (referanstaki yumuşak mor ton)
function LilacBg() {
  const id = 'lb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F5F3FF" />
          <Stop offset="0.6" stopColor="#F8F7FF" />
          <Stop offset="1" stopColor="#F3F0FF" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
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
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.55" stopColor="#F5F3FF" />
            <Stop offset="0.8" stopColor="#E0F2FE" />
            <Stop offset="1" stopColor="#FCE7F3" />
          </LinearGradient>
        </Defs>
        <Rect width={size.w} height={size.h} rx={22} fill={`url(#${id})`} />
      </Svg>
      {/* içerik renk geçişinin ÜSTÜNDE dursun (web'de mutlak konumlu öğe üste çıkar) */}
      <View style={{ gap: 6, zIndex: 1 }}>{children}</View>
    </View>
  );
}

// Sohbetin hangi bağlamda olduğunu hatırlatan küçük şerit
function ContextPill() {
  const r = mockRecommendation;
  return (
    <Pressable style={styles.ctx} onPress={() => router.push({ pathname: '/oneri/[id]', params: { id: r.id } })}>
      <Ionicons name="document-text-outline" size={14} color={colors.accent.default} />
      <Text style={styles.ctxText} numberOfLines={1}>
        Bağlam: {r.date} önerisi · {r.changes.length} değişiklik
      </Text>
      <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} />
    </Pressable>
  );
}

function AiMessage({ m, isLast, onAsk }: { m: Reply; isLast: boolean; onAsk: (q: string) => void }) {
  const go = () => {
    if (!m.action) return;
    if (m.action.href === 'oneri') router.push({ pathname: '/oneri/[id]', params: { id: mockRecommendation.id } });
    else router.push(m.action.href);
  };
  return (
    <View style={styles.aiWrap}>
      <View style={[styles.aiAvatar, m.refused && { backgroundColor: colors.warning.text }]}>
        <Ionicons name={m.refused ? 'hand-left' : 'sparkles'} size={13} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1, gap: spacing.sm }}>
        <View style={[styles.aiBubble, m.refused && styles.aiRefused]}>
          <Text style={styles.aiText}>{m.text}</Text>
          {m.blocks?.map((b, i) => <BlockView key={i} b={b} />)}
          {m.source && (
            <View style={styles.source}>
              <Ionicons name="link-outline" size={12} color={colors.text.secondary} />
              <Text style={styles.sourceText}>{m.source}</Text>
            </View>
          )}
          {m.action && (
            <Pressable style={styles.action} onPress={go}>
              <Text style={styles.actionText}>{m.action.label}</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.accent.default} />
            </Pressable>
          )}
        </View>
        {isLast && m.followUps && (
          <View style={styles.chips}>
            {m.followUps.map((f) => (
              <Pressable key={f} style={styles.chip} onPress={() => onAsk(f)}>
                <Text style={styles.chipText}>{f}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

// Cevap içi küçük görseller
function BlockView({ b }: { b: Block }) {
  if (b.kind === 'agents') {
    return (
      <View style={styles.block}>
        <View style={styles.stack}>
          {mockAgents.map((a) => (
            <View key={a.key} style={{ flex: a.pct, backgroundColor: AGENT_UI[a.key].color }} />
          ))}
        </View>
        {mockAgents.map((a) => (
          <View key={a.key} style={styles.legendRow}>
            <View style={[styles.dot, { backgroundColor: AGENT_UI[a.key].color }]} />
            <Text style={styles.legendLabel}>{AGENT_UI[a.key].label}</Text>
            <Ionicons
              name={a.stance === 'up' ? 'arrow-up' : 'arrow-down'}
              size={12}
              color={a.stance === 'up' ? colors.positive.text : colors.negative.text}
            />
            <Text style={styles.legendPct}>%{a.pct}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (b.kind === 'changes') {
    return (
      <View style={styles.block}>
        {mockRecommendation.changes.map((c) => {
          const d = c.to - c.from;
          const up = d > 0;
          return (
            <View key={c.asset} style={styles.legendRow}>
              <Text style={[styles.legendLabel, { fontWeight: '600' }]}>{assetName(c.asset)}</Text>
              <Text style={styles.from}>%{c.from}</Text>
              <Ionicons name="arrow-forward" size={12} color={colors.text.secondary} />
              <Text style={styles.to}>%{c.to}</Text>
              <View style={[styles.delta, { backgroundColor: up ? colors.positive.background : colors.negative.background }]}>
                <Text style={[styles.deltaText, { color: up ? colors.positive.text : colors.negative.text }]}>
                  {up ? '+' : '−'}
                  {Math.abs(d)}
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
          <Text style={styles.blockLabel}>Risk seviyesi</Text>
          <Text style={[styles.blockValue, { color: col }]}>{b.label}</Text>
        </View>
        <View style={styles.meter}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={[styles.meterSeg, { backgroundColor: i <= b.level ? col : '#E2E8F0' }]} />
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
        <Text style={[styles.blockLabel, { fontWeight: '700', color: colors.text.primary }]}>Toplam</Text>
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
        <Ionicons name="sparkles" size={13} color="#FFFFFF" />
      </View>
      <View style={[styles.aiBubble, styles.typing]}>
        {a.map((v, i) => (
          <Animated.View key={i} style={[styles.typingDot, { opacity: v }]} />
        ))}
        <Text style={styles.typingText}>Öneriye bakıyor…</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F3FF' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },

  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  brand: { fontSize: 18, fontWeight: '700', color: colors.text.primary },
  newChat: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.8)', alignItems: 'center', justifyContent: 'center' },
  me: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#DDD6FE', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  meInitials: { fontSize: 13, fontWeight: '700', color: '#4C1D95' },

  hello: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  helloTitle: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.text.primary, textAlign: 'center', marginTop: spacing.md },
  helloSub: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, textAlign: 'center' },

  rows: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  chipRow: { flexDirection: 'row', gap: spacing.sm },
  sChip: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E9E5FF', paddingHorizontal: 14, paddingVertical: 9 },
  sChipText: { fontSize: 13, fontWeight: '500', color: colors.text.primary },

  list: { padding: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },

  ctx: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: colors.edge, maxWidth: '100%' },
  ctxText: { fontSize: 12, fontWeight: '600', color: colors.text.primary, flexShrink: 1 },

  meWrap: { alignItems: 'flex-end' },
  meBubble: { maxWidth: '82%', backgroundColor: ACCENT, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meText: { fontSize: 15, lineHeight: 21, color: '#FFFFFF' },

  aiWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingRight: spacing.lg },
  aiAvatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  aiBubble: { backgroundColor: '#FFFFFF', borderRadius: 20, borderTopLeftRadius: 6, padding: 14, gap: spacing.sm, borderWidth: 1, borderColor: colors.edge },
  aiRefused: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  aiText: { fontSize: 15, lineHeight: 22, color: colors.text.primary },

  source: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sourceText: { fontSize: 11, color: colors.text.secondary, flexShrink: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: colors.accent.light, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  actionText: { fontSize: 13, fontWeight: '700', color: colors.accent.default },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderColor: '#DDD6FE', backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, fontWeight: '600', color: '#5B21B6' },

  block: { backgroundColor: '#F8FAFC', borderRadius: 14, padding: 12, gap: 8 },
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
  track: { height: 8, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  divider: { height: 1, backgroundColor: '#E2E8F0' },

  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: ACCENT },
  typingText: { fontSize: 12, color: colors.text.secondary, marginLeft: 4 },

  inputArea: { paddingHorizontal: spacing.md, paddingTop: 4, paddingBottom: spacing.sm, gap: 6 },
  inputBox: { borderRadius: 22, borderWidth: 1, borderColor: '#E9E5FF', paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 10, gap: 6, backgroundColor: '#FFFFFF', shadowColor: '#7C5CFF', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  input: { width: '100%', fontSize: 15, color: colors.text.primary, minHeight: 44, maxHeight: 110, paddingVertical: 6, outlineWidth: 0, textAlignVertical: 'top' } as object,
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: '#EDE9FE', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  attachedText: { fontSize: 12, fontWeight: '600', color: '#5B21B6' },
  hint: { alignSelf: 'center', fontSize: 12, color: '#5B21B6', backgroundColor: '#EDE9FE', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 5, overflow: 'hidden' },
  disclaimer: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
});
