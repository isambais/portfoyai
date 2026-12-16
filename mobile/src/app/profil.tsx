import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { kimlikApi } from '@/api/kimlik';
import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockAccount, mockAlarms } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Row = { icon: IconName; label: string; value?: string; href?: string; onPress?: () => void; danger?: boolean };

const LANGS = ['Türkçe', 'English', 'العربية'] as const;
const THEMES = ['Aydınlık', 'Karanlık', 'Sistem'] as const;
const SIZES = ['Normal', 'Büyük', 'Çok büyük'] as const;

// Sık sorulan sorular (Yardım merkezi)
const FAQ = [
  { q: 'Buradaki para gerçek mi?', a: 'Hayır. Sanal portföy gerçek para değildir; öğrenmek ve denemek içindir. Gerçek hesaplarını sadece takip için ekleyebilirsin.' },
  { q: 'AI önerisine uymak zorunda mıyım?', a: 'Hayır. Öneriyi uygulayabilir, düzenleyebilir ya da reddedebilirsin. Karar her zaman senin.' },
  { q: 'Öneriler ne sıklıkla güncellenir?', a: 'Her iş günü kapanıştan sonra. Dağılım önemli ölçüde değişirse bildirim gelir.' },
  { q: 'Verilerim kimlerle paylaşılıyor?', a: 'Hiç kimseyle. Gizlilik ayarlarından anonim istatistik paylaşımını da kapatabilirsin.' },
];

type SheetKind = null | 'personal' | 'security' | 'privacy' | 'help' | 'delete' | 'logout';

// Profil: hesabın kendisiyle ilgili her şey (kim olduğun, güvenlik, gizlilik, tercihler, destek).
// Finansal ekranlar (hedef, risk, cüzdan…) burada TEKRAR edilmez; onlar Ana Sayfa'da.
export default function ProfileScreen() {
  const [account, setAccount] = useState(mockAccount);
  const [lang, setLang] = useState<(typeof LANGS)[number]>('Türkçe');
  const [theme, setTheme] = useState<(typeof THEMES)[number]>('Aydınlık');
  const [size, setSize] = useState<(typeof SIZES)[number]>('Normal');
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [sheet, setSheet] = useState<SheetKind>(null);

  const activeAlarms = mockAlarms.filter((a) => a.active).length;

  // FR-012: tüm kişisel veriler JSON olarak
  const exportData = () => {
    setExportState('busy');
    setTimeout(() => setExportState('done'), 1200);
  };

  const accountRows: Row[] = [
    { icon: 'person-outline', label: 'Kişisel bilgiler', value: 'Ad, e-posta, telefon', onPress: () => setSheet('personal') },
    { icon: 'lock-closed-outline', label: 'Güvenlik', value: account.twoFactor ? 'İki adımlı doğrulama açık' : 'Kapalı', onPress: () => setSheet('security') },
    { icon: 'notifications-outline', label: 'Bildirimler ve alarmlar', value: `${activeAlarms} aktif alarm`, href: '/alarmlar' },
  ];
  const privacyRows: Row[] = [
    { icon: 'eye-off-outline', label: 'Gizlilik ayarları', value: 'Paylaşım ve iletişim izinleri', onPress: () => setSheet('privacy') },
    {
      icon: exportState === 'done' ? 'checkmark-circle-outline' : 'download-outline',
      label: 'Verilerimi indir',
      value: exportState === 'idle' ? 'JSON · profil, portföyler, işlemler' : exportState === 'busy' ? 'Hazırlanıyor…' : 'İndirildi',
      onPress: exportState === 'idle' ? exportData : undefined,
    },
    { icon: 'document-lock-outline', label: 'KVKK aydınlatma metni', value: `Onay: ${account.consent.date} · ${account.consent.version}` },
    { icon: 'trash-outline', label: 'Hesabımı sil', danger: true, onPress: () => setSheet('delete') },
  ];
  const supportRows: Row[] = [
    { icon: 'help-circle-outline', label: 'Yardım merkezi', value: 'Sık sorulan sorular', onPress: () => setSheet('help') },
    { icon: 'mail-outline', label: 'Bize yaz', value: 'destek@portfoyai.app' },
    { icon: 'chatbox-ellipses-outline', label: 'Geri bildirim gönder', value: 'Fikrin uygulamayı geliştirir' },
  ];
  const aboutRows: Row[] = [
    { icon: 'server-outline', label: 'Veri ve model', value: 'Kaynaklar, güncellik, eğitim tarihi', href: '/veri' },
    { icon: 'document-outline', label: 'Kullanım koşulları' },
    { icon: 'alert-circle-outline', label: 'Yatırım tavsiyesi değildir', value: 'Bu uygulama eğitim amaçlı bir simülatördür' },
  ];

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="Profil" />

          {/* ── KİMLİK KARTI ──────────────────────── */}
          <View style={styles.idCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{account.fullName.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.name}>{account.fullName}</Text>
              <Verified text={account.email} ok={account.emailVerified} />
              <Verified text={account.phone} ok={account.phoneVerified} />
            </View>
            <Pressable style={styles.editBtn} onPress={() => setSheet('personal')} hitSlop={8}>
              <Ionicons name="create-outline" size={18} color={colors.text.primary} />
            </Pressable>
          </View>
          <Text style={styles.member}>{account.memberSince} tarihinden beri üye · Sanal portföy kullanıcısı</Text>

          <Section title="Hesap" rows={accountRows} />
          <Section title="Gizlilik ve veri" rows={privacyRows} />

          {/* ── TERCİHLER (FR-014 + erişilebilirlik) ── */}
          <Text style={styles.sectionTitle}>Tercihler</Text>
          <View style={styles.group}>
            <PrefHead icon="language-outline" label="Dil" />
            <Seg options={LANGS} value={lang} onChange={setLang} />
            {lang === 'العربية' && <Text style={styles.small}>Arapçada ekran sağdan sola düzenlenir.</Text>}
            <PrefHead icon="contrast-outline" label="Tema" divider />
            <Seg options={THEMES} value={theme} onChange={setTheme} />
            <PrefHead icon="text-outline" label="Yazı boyutu" divider />
            <Seg options={SIZES} value={size} onChange={setSize} />
            <Text style={[styles.sizePreview, { fontSize: size === 'Normal' ? 14 : size === 'Büyük' ? 17 : 20 }]}>Örnek: Portföyün bugün %1,24 arttı.</Text>
            <Text style={styles.small}>Seçimlerin uygulama yeniden açıldığında da korunur.</Text>
          </View>

          <Section title="Destek" rows={supportRows} />
          <Section title="Hakkında" rows={aboutRows} />

          {/* ── ÇIKIŞ ─────────────────────────────── */}
          <Pressable style={styles.logout} onPress={() => setSheet('logout')}>
            <Ionicons name="log-out-outline" size={18} color={colors.negative.text} />
            <Text style={styles.logoutText}>Çıkış yap</Text>
          </Pressable>
          <Text style={styles.version}>PortföyAI · sürüm 0.2.0 (mockup)</Text>
        </ScrollView>
      </SafeAreaView>

      <PersonalSheet
        key={sheet === 'personal' ? 'p-open' : 'p-closed'}
        visible={sheet === 'personal'}
        account={account}
        onSave={(a) => {
          Object.assign(mockAccount, a);
          setAccount(a);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <SecuritySheet visible={sheet === 'security'} onClose={() => setSheet(null)} />
      <PrivacySheet visible={sheet === 'privacy'} onClose={() => setSheet(null)} />
      <HelpSheet visible={sheet === 'help'} onClose={() => setSheet(null)} />
      <DeleteSheet visible={sheet === 'delete'} onClose={() => setSheet(null)} />
      <ConfirmSheet
        visible={sheet === 'logout'}
        title="Çıkış yapılsın mı?"
        text="Tekrar girdiğinde şifren ve doğrulama kodun istenecek."
        action="ÇIKIŞ YAP"
        onClose={() => setSheet(null)}
        onConfirm={signOut}
      />
    </View>
  );
}

function PrefHead({ icon, label, divider }: { icon: IconName; label: string; divider?: boolean }) {
  return (
    <View style={[styles.prefRow, divider && styles.divider]}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.accent.default} />
      </View>
      <Text style={[styles.rowLabel, { flex: 1 }]}>{label}</Text>
    </View>
  );
}

// Kişisel bilgiler: e-posta ya da telefon değişirse yeniden doğrulama gerekir (FR-003/004)
function PersonalSheet({
  visible,
  account,
  onSave,
  onClose,
}: {
  visible: boolean;
  account: typeof mockAccount;
  onSave: (a: typeof mockAccount) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(account); // taslak
  const emailChanged = d.email.trim() !== account.email;
  const phoneChanged = d.phone.trim() !== account.phone;
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim());
  const valid = d.fullName.trim().length >= 2 && emailOk;
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>Kişisel bilgiler</Text>
      <Text style={styles.label}>AD SOYAD</Text>
      <TextInput style={styles.input} value={d.fullName} onChangeText={(t) => setD({ ...d, fullName: t })} maxLength={40} />
      <Text style={styles.label}>E-POSTA</Text>
      <TextInput
        style={[styles.input, !emailOk && { borderColor: colors.negative.text }]}
        value={d.email}
        onChangeText={(t) => setD({ ...d, email: t })}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Text style={styles.label}>TELEFON</Text>
      <TextInput style={styles.input} value={d.phone} onChangeText={(t) => setD({ ...d, phone: t })} keyboardType="phone-pad" />
      {(emailChanged || phoneChanged) && (
        <View style={styles.infoBox}>
          <Ionicons name="information-circle" size={16} color={colors.accent.default} />
          <Text style={[styles.small, { flex: 1, color: colors.accent.default }]}>
            Yeni {emailChanged && phoneChanged ? 'e-posta ve telefonuna' : emailChanged ? 'e-postana' : 'telefonuna'} 6 haneli bir doğrulama kodu
            göndereceğiz. Doğrulanana kadar eskisi geçerli kalır.
          </Text>
        </View>
      )}
      <Pressable
        style={[styles.primaryBtn, !valid && { opacity: 0.35 }]}
        disabled={!valid}
        onPress={() =>
          onSave({
            ...d,
            fullName: d.fullName.trim(),
            email: d.email.trim(),
            emailVerified: emailChanged ? false : account.emailVerified,
            phoneVerified: phoneChanged ? false : account.phoneVerified,
          })
        }
      >
        <Text style={styles.primaryText}>KAYDET</Text>
      </Pressable>
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Vazgeç</Text>
      </Pressable>
    </SheetFrame>
  );
}

// Gizlilik ayarları: açık rıza gerektiren her şey varsayılan olarak KAPALI başlar
function PrivacySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [opts, setOpts] = useState([
    { key: 'hide', label: 'Tutarları gizle', sub: 'Uygulama açılınca bakiyeler ••• olarak görünsün', on: false },
    { key: 'stats', label: 'Anonim kullanım istatistikleri', sub: 'Hangi ekranların kullanıldığı; kimliğin bilinmez', on: false },
    { key: 'model', label: 'Modeli geliştirmeye katkı', sub: 'Öneriye verdiğin kararlar anonim olarak modeli iyileştirir', on: false },
    { key: 'mail', label: 'Duyuru ve kampanya e-postaları', sub: 'Ticari ileti izni; istediğin zaman geri alabilirsin', on: false },
  ]);
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>Gizlilik ayarları</Text>
      <Text style={styles.small}>Hiçbiri zorunlu değil. Kapalı olanlar için verin kullanılmaz.</Text>
      {opts.map((o) => (
        <View key={o.key} style={styles.secRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>{o.label}</Text>
            <Text style={styles.small}>{o.sub}</Text>
          </View>
          <Switch value={o.on} onValueChange={(v) => setOpts(opts.map((x) => (x.key === o.key ? { ...x, on: v } : x)))} trackColor={{ true: colors.accent.default }} />
        </View>
      ))}
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Kapat</Text>
      </Pressable>
    </SheetFrame>
  );
}

// Yardım merkezi: sık sorulan sorular (dokununca cevap açılır)
function HelpSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>Sık sorulan sorular</Text>
      {FAQ.map((f, i) => (
        <Pressable key={f.q} style={styles.secRow} onPress={() => setOpen(open === i ? null : i)}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.rowLabel}>{f.q}</Text>
            {open === i && <Text style={styles.body}>{f.a}</Text>}
          </View>
          <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.secondary} />
        </Pressable>
      ))}
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Kapat</Text>
      </Pressable>
    </SheetFrame>
  );
}

// ── Parçalar ───────────────────────────────────────────────────────────
function Verified({ text, ok }: { text: string; ok: boolean }) {
  return (
    <View style={styles.verRow}>
      <Text style={styles.small}>{text}</Text>
      {ok && <Ionicons name="checkmark-circle" size={13} color={colors.positive.text} />}
    </View>
  );
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.group}>
        {rows.map((r, i) => (
          <Pressable
            key={r.label}
            style={[styles.row, i > 0 && styles.divider]}
            onPress={r.onPress ?? (r.href ? () => router.push(r.href as never) : undefined)}
            disabled={!r.onPress && !r.href}
          >
            <View style={[styles.rowIcon, r.danger && { backgroundColor: colors.negative.background }]}>
              <Ionicons name={r.icon} size={18} color={r.danger ? colors.negative.text : colors.accent.default} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, r.danger && { color: colors.negative.text }]}>{r.label}</Text>
              {r.value && <Text style={styles.small}>{r.value}</Text>}
            </View>
            {(r.href || r.onPress) && <Ionicons name="chevron-forward" size={16} color={colors.text.secondary} />}
          </Pressable>
        ))}
      </View>
    </>
  );
}

function Seg<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segment}>
      {options.map((o) => (
        <Pressable key={o} style={[styles.segItem, value === o && styles.segActive]} onPress={() => onChange(o)}>
          <Text style={[styles.segText, value === o && styles.segTextActive]}>{o}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SheetFrame({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        {children}
      </View>
    </Modal>
  );
}

// Çıkış / hesap silme sonrası karşılama ekranına dön; geri tuşu uygulamaya dönmesin
async function signOut() {
  await kimlikApi.cikis(); // sunucuda yenileme token'ı iptal + telefondaki token'lar silinir
  if (router.canDismiss()) router.dismissAll();
  router.replace('/hosgeldin');
}

function ConfirmSheet({ visible, title, text, action, onClose, onConfirm }: { visible: boolean; title: string; text: string; action: string; onClose: () => void; onConfirm?: () => void }) {
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>{title}</Text>
      <Text style={styles.body}>{text}</Text>
      <Pressable style={styles.dangerBtn} onPress={onConfirm ?? onClose}>
        <Text style={styles.dangerText}>{action}</Text>
      </Pressable>
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Vazgeç</Text>
      </Pressable>
    </SheetFrame>
  );
}

// Güvenlik: iki adımlı doğrulama (FR-007), şifre değiştir (FR-002/011)
function SecuritySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>Güvenlik</Text>
      <View style={styles.secRow}>
        <Ionicons name="shield-checkmark" size={20} color={colors.positive.text} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowLabel}>İki adımlı doğrulama</Text>
          <Text style={styles.small}>Her girişte e-posta ya da SMS ile 6 haneli kod istenir. Güvenliğin için kapatılamaz.</Text>
        </View>
      </View>
      <View style={styles.secRow}>
        <Ionicons name="key-outline" size={20} color={colors.accent.default} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowLabel}>Şifreyi değiştir</Text>
          <Text style={styles.small}>En az 8 karakter, en az bir harf ve bir rakam.</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.text.secondary} />
      </View>
      <View style={styles.secRow}>
        <Ionicons name="phone-portrait-outline" size={20} color={colors.accent.default} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowLabel}>Açık oturumlar</Text>
          <Text style={styles.small}>Bu telefon · şu an aktif</Text>
        </View>
      </View>
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Kapat</Text>
      </Pressable>
    </SheetFrame>
  );
}

// FR-013: hesap silme. Geri alınamaz olduğu için "SİL" yazdırarak onay alıyoruz.
function DeleteSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const ok = text.trim().toLocaleUpperCase('tr-TR') === 'SİL';
  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <View style={styles.warnIcon}>
        <Ionicons name="warning" size={26} color={colors.negative.text} />
      </View>
      <Text style={styles.sheetTitle}>Hesabın kalıcı olarak silinsin mi?</Text>
      <Text style={styles.body}>Profilin, portföylerin, işlem geçmişin, hedeflerin ve alarmların tamamen silinir. Bu işlem geri alınamaz.</Text>
      <Text style={styles.small}>İstersen önce "Verilerimi indir" ile bir kopyasını al.</Text>
      <Text style={styles.label}>ONAYLAMAK İÇİN "SİL" YAZ</Text>
      <TextInput style={styles.input} value={text} onChangeText={setText} autoCapitalize="characters" placeholder="SİL" placeholderTextColor={colors.text.secondary} />
      <Pressable style={[styles.dangerBtn, !ok && { opacity: 0.35 }]} disabled={!ok} onPress={signOut}>
        <Text style={styles.dangerText}>HESABIMI SİL</Text>
      </Pressable>
      <Pressable style={styles.cancel} onPress={onClose}>
        <Text style={styles.cancelText}>Vazgeç</Text>
      </Pressable>
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 2 },

  idCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary.pressed, alignItems: 'center', justifyContent: 'center' },
  editBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(30,41,59,0.06)', alignItems: 'center', justifyContent: 'center' },
  sizePreview: { color: colors.text.primary, textAlign: 'center', paddingVertical: 4 },
  infoBox: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.sm },
  primaryBtn: { alignItems: 'center', backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  primaryText: { color: colors.text.inverse, fontWeight: '700', letterSpacing: 1 },
  avatarText: { fontSize: 26, fontWeight: '700', color: '#FFFFFF' },
  name: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  verRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  member: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },


  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginTop: spacing.md, marginLeft: 4, textTransform: 'uppercase' },
  group: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  rowIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.accent.light, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { ...typography.bodyMedium, color: colors.text.primary },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(30,41,59,0.06)', borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segActive: { backgroundColor: colors.primary.pressed },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: colors.text.inverse },

  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.negative.background, backgroundColor: '#FFFFFF', borderRadius: radius.full, paddingVertical: 14, marginTop: spacing.lg },
  logoutText: { fontWeight: '700', color: colors.negative.text },
  version: { fontSize: 11, color: colors.text.secondary, textAlign: 'center', marginTop: spacing.sm, lineHeight: 16 },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(30,41,59,0.15)' },
  sheetTitle: { ...typography.bodyMedium, fontSize: 18, color: colors.text.primary },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  warnIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.negative.background, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginTop: spacing.xs },
  input: { borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text.primary, outlineWidth: 0 },
  dangerBtn: { alignItems: 'center', backgroundColor: colors.negative.text, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  dangerText: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 1 },
  cancel: { alignItems: 'center', padding: spacing.sm },
  cancelText: { fontWeight: '700', color: colors.text.secondary },

  body: { ...typography.body, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
