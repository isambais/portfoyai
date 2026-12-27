import { t } from '@/i18n';
// UC-01–04: giriş / kayıt / doğrulama / şifre sıfırlama için SAHTE kurallar ve durum.
// Gerçekte bunların hepsi sunucuda kontrol edilir. Ekranlar aynı kalır, sadece bu dosya API'ye bağlanır.

// ── Demo hesap (gerçek bilgi değildir) ─────────────────────────────────
export const DEMO = {
  email: 'isam@ornek.com',
  phone: '5551234567', //         başında 0 olmadan, 10 hane
  password: 'portfoy123',
  code: '123456', //              her doğrulamada geçerli kod
};

// ── Sınırlar (FR-008, FR-009) ──────────────────────────────────────────
export const CODE_TTL_SEC = 5 * 60; //  kod 5 dakika geçerli
export const RESEND_SEC = 60; //        "Kodu tekrar gönder" 60 sn'de bir
export const MAX_TRIES = 5; //          5 hatalı denemeden sonra…
export const LOCK_MIN = 15; //          …15 dakika kilit

// NFR-020: KVKK metni sürümlü. Kullanıcının onayladığı sürüm eskiyse girişte yeniden onay istenir.
export const KVKK_CURRENT: string = 'v1.3';
export const KVKK_USER: string = 'v1.2'; //    demo kullanıcı eski sürümü onaylamış → yeniden onay ekranı çıkar
export const KVKK_CHANGES = [
  t('Haber verisini işleme amacı daha açık yazıldı.'),
  t('Verilerin saklanma süresi 30 gün olarak netleştirildi.'),
];

// ── Doğrulama kuralları ────────────────────────────────────────────────
export const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
export const digits = (s: string) => s.replace(/\D/g, '').replace(/^0/, '').slice(0, 10);
export const phoneOk = (s: string) => /^5\d{9}$/.test(digits(s));

// FR-002: şifre kuralları — eksik olan kural kullanıcıya gösterilir
export function passwordRules(p: string) {
  return [
    { label: t('En az 8 karakter'), ok: p.length >= 8 },
    { label: t('En az bir harf'), ok: /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(p) },
    { label: t('En az bir rakam'), ok: /\d/.test(p) },
  ];
}
export const passwordOk = (p: string) => passwordRules(p).every((r) => r.ok);

// "5551234567" → "555 123 45 67"
export function prettyPhone(s: string) {
  const d = digits(s);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(' ');
}

// Kodun gittiği yeri gizleyerek göster: i***@ornek.com · +90 5•• ••• 45 67
export function maskTarget(kind: 'email' | 'sms', value: string) {
  if (kind === 'email') {
    const [u, d] = value.split('@');
    return `${u.slice(0, 1)}***@${d ?? ''}`;
  }
  const p = digits(value);
  return `+90 ${p.slice(0, 1)}•• ••• ${p.slice(6, 8)} ${p.slice(8, 10)}`;
}

// FR-001: daha önce kayıtlı mı?
export const alreadyRegistered = (email: string, phone: string) =>
  email.trim().toLowerCase() === DEMO.email || digits(phone) === DEMO.phone;

// ── Ekranlar arasında kalıcı giriş durumu (FR-009 kilidi geri tuşuyla sıfırlanmasın) ──
export const loginState = { fails: 0, lockedUntil: 0 };

export function registerFail(): { locked: boolean; left: number } {
  loginState.fails += 1;
  if (loginState.fails >= MAX_TRIES) {
    loginState.lockedUntil = Date.now() + LOCK_MIN * 60 * 1000;
    loginState.fails = 0;
    return { locked: true, left: 0 };
  }
  return { locked: false, left: MAX_TRIES - loginState.fails };
}
export const lockLeftSec = () => Math.max(0, Math.ceil((loginState.lockedUntil - Date.now()) / 1000));
export const resetFails = () => {
  loginState.fails = 0;
};

// Kayıt sırasında girilen bilgiler (doğrulama ekranları arasında taşınır)
export const pendingSignup = { name: '', email: '', phone: '', smsVerified: false };

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// KVKK aydınlatma metninin kısa hali (tam metin hukuk danışmanıyla yazılacak)
export const KVKK_TEXT = [
  { h: 'Hangi verileri topluyoruz?', b: t('Sadece adın, e-postan, telefonun ve şifren (şifrelenmiş olarak). TC kimlik, adres ya da banka bilgisi istemiyoruz.') },
  { h: t('Ne için kullanıyoruz?'), b: t('Hesabını açmak, giriş güvenliği (doğrulama kodu) ve sana bildirim göndermek için.') },
  { h: t('Kimlerle paylaşıyoruz?'), b: t('Kod göndermek için e-posta ve SMS servisleriyle. AI asistana adın, e-postan ve telefonun asla gönderilmez.') },
  { h: t('Haklarım neler?'), b: t('Verilerini istediğin an indirebilir ya da hesabını silebilirsin. Silinen veriler yedekler dahil 30 gün içinde tamamen yok edilir.') },
];
