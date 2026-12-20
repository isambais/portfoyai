import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import Animated, { ZoomIn, useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { GradientBg } from '@/components/gradient-bg';
import { Appear, GradientButton, GradientFill, PressScale } from '@/components/motion';
import { colors, radius, sections, spacing } from '@/theme';
import { CODE_TTL_SEC, DEMO, maskTarget, mmss, RESEND_SEC } from '@/utils/auth';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Giriş/Kayıt ekranlarının ortak parçaları. Uygulamanın geri kalanıyla aynı dil:
// açık renk geçişli zemin, beyaz yuvarlak alanlar, koyu hap buton.

// Uygulamanın içine "temiz" gir: geri tuşu tekrar giriş ekranlarına dönmesin
export function enterApp(then?: '/risk') {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
  if (then) setTimeout(() => router.push(then), 0);
}

// ── Ekran iskeleti ─────────────────────────────────────────────────────
export function AuthScreen({
  title,
  sub,
  step,
  children,
  footer,
  back = true,
  onBack,
}: {
  title: string;
  sub?: string;
  step?: { now: number; total: number; label: string };
  children: ReactNode;
  footer?: ReactNode;
  back?: boolean;
  onBack?: () => void; // ekran içi adımlarda geri = önceki adım
}) {
  return (
    <View style={s.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.top}>
            {back ? (
              <PressScale scaleTo={0.88} style={s.circle} onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace('/hosgeldin'))} accessibilityLabel="Geri">
                <Ionicons name="arrow-back" size={20} color={colors.text.primary} />
              </PressScale>
            ) : (
              <View style={{ width: 40 }} />
            )}
            {step && (
              <View style={{ flex: 1, gap: 6 }}>
                <View style={s.bars}>
                  {Array.from({ length: step.total }, (_, i) => (
                    <View key={i} style={[s.bar, { overflow: 'hidden' }]}>{i < step.now && <GradientFill from={sections.home.a} to={sections.home.a2} />}</View>
                  ))}
                </View>
                <Text style={s.stepText}>
                  Adım {step.now}/{step.total} · {step.label}
                </Text>
              </View>
            )}
          </View>
          <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            <Appear>
              <Text style={s.title}>{title}</Text>
            </Appear>
            {sub && (
              <Appear index={1}>
                <Text style={s.sub}>{sub}</Text>
              </Appear>
            )}
            <Appear index={2} style={{ gap: spacing.md, marginTop: spacing.sm }}>
              {children}
            </Appear>
          </ScrollView>
          {footer && (
            <Appear index={4} style={s.footer}>
              {footer}
            </Appear>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// ── Yazı alanı ─────────────────────────────────────────────────────────
export function Field({
  label,
  icon,
  error,
  secure,
  prefix,
  ...rest
}: TextInputProps & { label: string; icon: IconName; error?: string | null; secure?: boolean; prefix?: string }) {
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      {/* collapsable={false} + sabit elevation: odakta stil değişince Android görünümü yeniden kurup
          TextInput'u düşürmesin (klavye açılıp hemen kapanıyor, alan "dokunuldu" sayılıp hata gösteriyordu) */}
      <View collapsable={false} style={[s.field, s.fieldGlow, focus && s.fieldFocus, focus && s.fieldGlowOn, !!error && s.fieldErr]}>
        <Ionicons name={icon} size={18} color={error ? colors.negative.icon : focus ? colors.accent.default : colors.text.secondary} />
        {prefix && <Text style={s.prefix}>{prefix}</Text>}
        <TextInput
          {...rest}
          secureTextEntry={secure && !show}
          onFocus={(e) => {
            setFocus(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            rest.onBlur?.(e);
          }}
          placeholderTextColor="#94A3B8"
          style={s.input}
        />
        {secure && (
          <PressScale scaleTo={0.8} hitSlop={10} onPress={() => setShow((v) => !v)} accessibilityLabel={show ? 'Şifreyi gizle' : 'Şifreyi göster'} style={[s.eye, show && s.eyeOn]}>
            <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={19} color={show ? colors.accent.default : colors.text.secondary} />
          </PressScale>
        )}
      </View>
      {!!error && (
        <View style={s.errRow}>
          <Ionicons name="alert-circle" size={14} color={colors.negative.icon} />
          <Text style={s.errText}>{error}</Text>
        </View>
      )}
    </View>
  );
}

// ── Butonlar ───────────────────────────────────────────────────────────
// Renk geçişli, basınca yaylanan, gölgesi nefes alan ana buton (components/motion.tsx)
export function PrimaryButton({ label, onPress, disabled, icon = 'arrow-forward' }: { label: string; onPress: () => void; disabled?: boolean; icon?: IconName | null }) {
  return (
    <GradientButton
      label={label}
      onPress={onPress}
      disabled={disabled}
      breathe
      iconRight
      icon={icon ? <Ionicons name={icon} size={18} color="#FFFFFF" /> : undefined}
    />
  );
}
export function LinkButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} style={{ alignSelf: 'center', paddingVertical: 6 }}>
      <Text style={[s.link, disabled && { color: colors.text.secondary }]}>{label}</Text>
    </Pressable>
  );
}

// ── İki seçenekli anahtar (E-posta | Telefon) ─────────────────────────
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string; icon: IconName }[]; onChange: (v: T) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} style={[s.segItem, on && s.segOn]} onPress={() => onChange(o.key)}>
            {on && (
              <Animated.View entering={ZoomIn.springify().damping(14)} style={[StyleSheet.absoluteFill, { borderRadius: radius.full, overflow: 'hidden' }]}>
                <GradientFill from={sections.home.a} to={sections.home.a2} />
              </Animated.View>
            )}
            <Ionicons name={o.icon} size={16} color={on ? '#FFFFFF' : colors.text.secondary} />
            <Text style={[s.segText, on && { color: '#FFFFFF' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Onay kutusu ────────────────────────────────────────────────────────
export function Check({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Pressable style={s.check} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[s.box, on && s.boxOn]}>
        {on && (
          <Animated.View entering={ZoomIn.springify().damping(10)} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', borderRadius: 6, overflow: 'hidden' }]}>
            <GradientFill from={sections.home.a} to={sections.home.a2} />
            <Ionicons name="checkmark" size={16} color="#FFFFFF" />
          </Animated.View>
        )}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

// ── FR-002: şifre kuralları canlı liste ───────────────────────────────
// Üstte şifre gücü çubuğu (Zayıf → Güçlü), altta kurallar tek tek yeşil tik alır.
const STRENGTH = [
  { label: 'Şifreni yaz', color: '#CBD5E1' },
  { label: 'Zayıf', color: '#E11D48' },
  { label: 'Orta', color: '#F59E0B' },
  { label: 'İyi', color: colors.accent.default },
  { label: 'Güçlü', color: colors.positive.text },
];
function StrengthBar({ on, color }: { on: boolean; color: string }) {
  const a = useAnimatedStyle(() => ({ transform: [{ scaleY: withSpring(on ? 1.4 : 1, { damping: 8 }) }] }));
  return <Animated.View style={[s.meterBar, { backgroundColor: on ? color : 'rgba(15,23,42,0.08)' }, a]} />;
}
export function Rules({ rules, password }: { rules: { label: string; ok: boolean }[]; password?: string }) {
  const ok = rules.filter((r) => r.ok).length;
  const typed = password === undefined ? ok > 0 : password.length > 0;
  // Bütün kurallar tamamsa ve şifre uzun ya da özel karakterliyse "Güçlü"
  const bonus = ok === rules.length && !!password && (password.length >= 12 || /[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]/.test(password));
  const level = !typed ? 0 : Math.min(4, Math.max(1, Math.round((ok / rules.length) * 3)) + (bonus ? 1 : 0));
  const st = STRENGTH[level];
  return (
    <View style={{ gap: 8, marginTop: -2 }}>
      <View style={s.meterRow}>
        <View style={s.meter}>
          {[0, 1, 2, 3].map((i) => (
            <StrengthBar key={i} on={i < level} color={st.color} />
          ))}
        </View>
        <Text style={[s.meterText, { color: st.color }]}>{st.label}</Text>
      </View>
      <View style={s.rules}>
        {rules.map((r) => (
          <View key={r.label} style={s.rule}>
            {r.ok ? (
              <Animated.View key="ok" entering={ZoomIn.springify().damping(9)}>
                <Ionicons name="checkmark-circle" size={16} color={colors.positive.text} />
              </Animated.View>
            ) : (
              <Ionicons name="ellipse-outline" size={16} color="#94A3B8" />
            )}
            <Text style={[s.ruleText, r.ok && { color: colors.positive.text, fontWeight: '600' }]}>{r.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── Bilgi kutusu ───────────────────────────────────────────────────────
export function InfoBox({ tone = 'info', icon, children }: { tone?: 'info' | 'warn' | 'error' | 'ok'; icon?: IconName; children: ReactNode }) {
  const t = {
    info: { bg: colors.accent.light, fg: colors.accent.default, ic: 'information-circle' },
    warn: { bg: colors.warning.background, fg: colors.warning.text, ic: 'warning' },
    error: { bg: colors.negative.background, fg: colors.negative.text, ic: 'lock-closed' },
    ok: { bg: colors.positive.background, fg: colors.positive.text, ic: 'checkmark-circle' },
  }[tone];
  return (
    <View style={[s.info, { backgroundColor: t.bg }]}>
      <Ionicons name={(icon ?? t.ic) as IconName} size={18} color={t.fg} />
      <Text style={[s.infoText, { color: t.fg }]}>{children}</Text>
    </View>
  );
}

// ── 6 haneli kod adımı (FR-003/004/007/008) ───────────────────────────
// Kutular görsel; asıl yazı alanı görünmez bir TextInput. Böylece yapıştırma ve SMS otomatik doldurma çalışır.
export function OtpStep({
  kind,
  target,
  onVerified,
  onFail,
  onSubmit,
  onResend,
}: {
  kind: 'email' | 'sms';
  target: string;
  onVerified?: () => void;
  onFail?: () => string | null; // yanlış kodda ek mesaj (ör. kalan deneme)
  // Gerçek API: kodu sunucuya gönderir; hata mesajı ya da (başarılıysa) null döner.
  // Verilmezse ekran demo modunda çalışır (şifre sıfırlama gibi henüz backend'i olmayan akışlar).
  onSubmit?: (code: string) => Promise<string | null>;
  onResend?: () => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ttl, setTtl] = useState(CODE_TTL_SEC);
  const [resend, setResend] = useState(RESEND_SEC);
  const [sent, setSent] = useState(false);
  const [used, setUsed] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Her saniye iki sayacı da azalt
  useEffect(() => {
    const t = setInterval(() => {
      setTtl((v) => Math.max(0, v - 1));
      setResend((v) => Math.max(0, v - 1));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const expired = ttl === 0;

  async function verify(c: string) {
    if (expired) return setError('Kodun süresi doldu. Yeni kod iste.');
    if (onSubmit) {
      setBusy(true);
      const hata = await onSubmit(c);
      setBusy(false);
      if (hata) {
        setError(hata);
        setCode('');
      } else setError(null);
      return;
    }
    if (used) return setError('Bu kod daha önce kullanıldı. Yeni kod iste.');
    if (c === DEMO.code) {
      setUsed(true);
      setError(null);
      onVerified?.();
    } else {
      const extra = onFail?.();
      setError('Kod hatalı.' + (extra ? ' ' + extra : ''));
      setCode('');
    }
  }

  async function again() {
    if (onResend) {
      const hata = await onResend();
      if (hata) return setError(hata);
    }
    setTtl(CODE_TTL_SEC);
    setResend(RESEND_SEC);
    setUsed(false);
    setError(null);
    setCode('');
    setSent(true);
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={s.target}>
        <View style={s.targetIcon}>
          <Ionicons name={kind === 'email' ? 'mail' : 'chatbubble-ellipses'} size={20} color={colors.accent.default} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.targetLabel}>{kind === 'email' ? 'E-postana gönderdik' : 'Telefonuna SMS gönderdik'}</Text>
          <Text style={s.targetValue}>{maskTarget(kind, target)}</Text>
        </View>
      </View>

      <Pressable style={s.boxes} onPress={() => inputRef.current?.focus()}>
        {Array.from({ length: 6 }, (_, i) => {
          const ch = code[i];
          const active = i === code.length && !expired;
          return (
            <View key={i} style={[s.otp, ch && s.otpFilled, active && s.otpActive, !!error && s.otpErr]}>
              <Text style={s.otpText}>{ch ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(t) => {
            const c = t.replace(/\D/g, '').slice(0, 6);
            setCode(c);
            setError(null);
            if (c.length === 6 && !busy) verify(c);
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          style={s.hiddenInput}
          accessibilityLabel="Doğrulama kodu"
        />
      </Pressable>

      {error ? (
        <View style={[s.errRow, { justifyContent: 'center' }]}>
          <Ionicons name="alert-circle" size={14} color={colors.negative.icon} />
          <Text style={s.errText}>{error}</Text>
        </View>
      ) : (
        <Text style={[s.timer, expired && { color: colors.negative.text }]}>
          {expired ? 'Kodun süresi doldu' : `Kod ${mmss(ttl)} içinde geçersiz olacak`}
        </Text>
      )}

      <LinkButton label={resend > 0 ? `Kodu tekrar gönder (${resend} sn)` : 'Kodu tekrar gönder'} onPress={again} disabled={resend > 0} />
      {sent && <InfoBox tone="ok">Yeni kod gönderildi. Eski kod artık geçersiz.</InfoBox>}

      <View style={s.demo}>
        <Ionicons name="flask-outline" size={14} color={colors.text.secondary} />
        <Text style={s.demoText}>{onSubmit ? 'Geliştirme: kod backend terminalinde yazar' : `Demo: kod her zaman ${DEMO.code}`}</Text>
      </View>
    </View>
  );
}

export const authStyles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 19, color: colors.text.secondary },
  bold: { fontWeight: '700', color: colors.text.primary },
  linkInline: { color: colors.accent.default, fontWeight: '700' },
  card: { backgroundColor: colors.glass, borderRadius: 20, borderWidth: 1, borderColor: colors.edge, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.sm, minHeight: 48 },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.1)' },
  barOn: { backgroundColor: colors.accent.default },
  stepText: { fontSize: 12, color: colors.text.secondary, fontWeight: '600' },

  content: { padding: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.xs },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.text.primary },
  sub: { fontSize: 15, lineHeight: 22, color: colors.text.secondary },
  footer: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, paddingTop: spacing.sm, gap: spacing.sm },

  label: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 14, minHeight: 54 },
  fieldFocus: { borderColor: colors.accent.default },
  fieldGlow: { shadowColor: colors.accent.default, shadowOpacity: 0, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  fieldGlowOn: { shadowOpacity: 0.2 },  // yalnız iOS gölgesi; Android elevation odakta DEĞİŞMEZ
  eye: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  eyeOn: { backgroundColor: colors.accent.light },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meter: { flex: 1, flexDirection: 'row', gap: 6 },
  meterBar: { flex: 1, height: 6, borderRadius: 3 },
  meterText: { fontSize: 13, fontWeight: '700', minWidth: 72, textAlign: 'right' },
  fieldErr: { borderColor: colors.negative.icon },
  prefix: { fontSize: 16, color: colors.text.primary, fontWeight: '600' },
  input: { flex: 1, fontSize: 16, color: colors.text.primary, paddingVertical: 14, outlineWidth: 0 } as object,
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  errText: { fontSize: 13, color: colors.negative.text, flexShrink: 1 },

  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary.pressed, borderRadius: radius.full, minHeight: 54 },
  primaryOff: { backgroundColor: '#CBD5E1' },
  primaryText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  link: { fontSize: 14, fontWeight: '700', color: colors.accent.default },

  seg: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 4 },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.full, paddingVertical: 10 },
  segOn: { shadowColor: '#4F46E5', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  segText: { fontSize: 14, fontWeight: '600', color: colors.text.secondary },

  check: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 4 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: '#94A3B8', alignItems: 'center', justifyContent: 'center', marginTop: 1, backgroundColor: '#FFFFFF' },
  boxOn: { borderColor: 'transparent' },

  rules: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: -2 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ruleText: { fontSize: 13, color: colors.text.secondary },

  info: { flexDirection: 'row', gap: 8, borderRadius: 14, padding: 12, alignItems: 'flex-start' },
  infoText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '500' },

  target: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.glass, borderRadius: 18, padding: 12, borderWidth: 1, borderColor: colors.edge },
  targetIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  targetLabel: { fontSize: 12, color: colors.text.secondary },
  targetValue: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  boxes: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  otp: { flex: 1, maxWidth: 52, height: 60, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  otpFilled: { borderColor: '#C7D2FE' },
  otpActive: { borderColor: colors.accent.default },
  otpErr: { borderColor: colors.negative.icon },
  otpText: { fontSize: 24, fontWeight: '700', color: colors.text.primary },
  hiddenInput: { position: 'absolute', opacity: 0, width: '100%', height: '100%' },
  timer: { textAlign: 'center', fontSize: 13, color: colors.text.secondary },
  demo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, opacity: 0.8 },
  demoText: { fontSize: 12, color: colors.text.secondary },
});
