import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Uyari, UyariAlani } from '@/components/uyari';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { alarmApi } from '@/api/alarm';
import { hataMetni } from '@/api/istemci';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { kimlikApi, type Ben, type Gizlilik, type Oturum } from '@/api/kimlik';
import { type Dil, DIL_ADI, dil, dilKaydet, t, YEREL } from '@/i18n';
import { ActivityIndicator } from '@/components/yukleniyor';
import { CamPanel } from '@/components/cam-panel';
import { type FotoKaynagi, profilFotoSec } from '@/utils/profil-foto';
import { colors, karanlik, radius, spacing, tint, typography, temaKaydet, temaSecimi, type TemaSecimi } from '@/theme';

// Ana sekmelerin dili: tam siyah zemin, üstten indigo ışık, ince kenarlı koyu kartlar (ana sayfayla aynı renk)
const VURGU = karanlik ? '#818CF8' : '#4F46E5';
const VURGU_YAZI = karanlik ? '#0B0D2A' : '#FFFFFF';
const KART = karanlik ? '#0C0C0E' : colors.background.card;
const KENAR = karanlik ? 'rgba(129,140,248,0.12)' : 'transparent';
const ince = (a: number) => (karanlik ? `rgba(129,140,248,${a})` : `rgba(79,70,229,${a})`);

type IconName = IkonAdi;
type Row = { icon: IconName; label: string; value?: string; href?: string; onPress?: () => void; danger?: boolean; hap?: { yazi: string; renk: string } };

const DILLER: Dil[] = ['tr', 'en', 'ar'];
const THEMES = ['Aydınlık', 'Karanlık', 'Sistem'] as const;

// Sık sorulan sorular (Yardım merkezi)
const FAQ = [
  { q: t('Buradaki para gerçek mi?'), a: t('Hayır. Sanal portföy gerçek para değildir; öğrenmek ve denemek içindir. Gerçek hesaplarını sadece takip için ekleyebilirsin.') },
  { q: t('AI önerisine uymak zorunda mıyım?'), a: t('Hayır. Öneriyi uygulayabilir, düzenleyebilir ya da reddedebilirsin. Karar her zaman senin.') },
  { q: t('Öneriler ne sıklıkla güncellenir?'), a: t('Her iş günü kapanıştan sonra. Dağılım önemli ölçüde değişirse bildirim gelir.') },
  { q: t('Doğrulama kodu nasıl gönderiliyor?'), a: t('E-posta veya SMS sağlayıcısı, kodu göndermek için ilgili adresi ya da telefon numarasını kullanır.') },
];

type SheetKind = null | 'personal' | 'security' | 'privacy' | 'help' | 'delete' | 'logout';

// Profil: hesabın kendisiyle ilgili her şey (kim olduğun, güvenlik, gizlilik, tercihler, destek).
// Finansal ekranlar (hedef, risk, cüzdan…) burada TEKRAR edilmez; onlar Ana Sayfa'da.
export default function ProfileScreen() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]>(temaSecimi);
  // Dil değişince: backend'e (profil) yaz, telefona kaydet, uygulamayı yeni dilde (Arapçada sağdan sola) yeniden aç
  const dilDegistir = (d: Dil) => {
    if (d === dil) return;
    Uyari.alert(t('Dil değişsin mi?'), t('Uygulama {dil} diliyle yeniden açılacak.', { dil: DIL_ADI[d] }), [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Değiştir'),
        onPress: async () => {
          await kimlikApi.dilGuncelle(d).catch(() => undefined); // çevrimdışıysa yalnız telefonda değişir
          if (!dilKaydet(d)) Uyari.alert(t('Dil kaydedildi'), t('Uygulamayı kapatıp açınca yeni dil her ekranda geçerli olur.'));
        },
      },
    ]);
  };
  // Tema değişince kaydet ve uygulamayı yeniden yükle: bütün ekranlar yeni renklerle açılır
  const temaDegistir = (secim: TemaSecimi) => {
    if (secim === theme) return;
    setTheme(secim);
    if (!temaKaydet(secim)) Uyari.alert(t('Tema kaydedildi'), t('Uygulamayı kapatıp açınca yeni tema her ekranda geçerli olur.'));
  };
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [exportOzet, setExportOzet] = useState('');
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [ben, setBen] = useState<Ben | null>(null);
  const [kodGonderiliyor, setKodGonderiliyor] = useState(false);
  const [activeAlarms, setActiveAlarms] = useState(0);
  const [en, setEn] = useState(0);

  useFocusEffect(useCallback(() => {
    let aktif = true;
    kimlikApi.ben().then((k) => { if (aktif) setBen(k); }, () => { if (aktif) setBen(null); });
    alarmApi.listele().then((l) => { if (aktif) setActiveAlarms(l.filter((a) => a.aktif).length); }, () => {});
    return () => { aktif = false; };
  }, []));

  // Profil görseli: galeriden / kameradan yükle ya da kaldır (backend: /auth/ben/foto)
  const [fotoYukleniyor, setFotoYukleniyor] = useState(false);
  async function fotoYukle(kaynak: FotoKaynagi) {
    try {
      const veri = await profilFotoSec(kaynak);
      if (veri === 'izin') {
        Uyari.alert(t('İzin gerekli'), kaynak === 'kamera' ? t('Fotoğraf çekmek için kamera iznini ayarlardan aç.') : t('Görsel seçmek için fotoğraf iznini ayarlardan aç.'));
        return;
      }
      if (!veri) return;
      setFotoYukleniyor(true);
      setBen(await kimlikApi.fotoYukle(veri));
    } catch (e) {
      Uyari.alert(t('Görsel yüklenemedi'), hataMetni(e));
    } finally {
      setFotoYukleniyor(false);
    }
  }
  async function fotoKaldir() {
    setFotoYukleniyor(true);
    try {
      setBen(await kimlikApi.fotoSil());
    } catch (e) {
      Uyari.alert(t('Kaldırılamadı'), hataMetni(e));
    } finally {
      setFotoYukleniyor(false);
    }
  }
  const fotoMenusu = () =>
    Uyari.alert(t('Profil görseli'), undefined, [
      { text: t('Galeriden seç'), onPress: () => fotoYukle('galeri') },
      { text: t('Fotoğraf çek'), onPress: () => fotoYukle('kamera') },
      ...(ben?.foto ? [{ text: t('Görseli kaldır'), style: 'destructive' as const, onPress: fotoKaldir }] : []),
      { text: t('Vazgeç'), style: 'cancel' as const },
    ]);

  async function telefonDogrulamasiniBaslat() {
    if (!ben || ben.telefon_dogrulandi || kodGonderiliyor) return;
    setKodGonderiliyor(true);
    try {
      await kimlikApi.telefonKodu();
      router.push({ pathname: '/dogrula', params: { amac: 'telefon', kanal: 'sms', hedef: ben.telefon } });
    } catch (e) {
      Uyari.alert(t('Kod gönderilemedi'), hataMetni(e));
    } finally {
      setKodGonderiliyor(false);
    }
  }


  // FR-012: tüm kişisel veriler JSON olarak
  // Backend'den (/auth/verilerim) alınır, telefona JSON dosyası olarak yazılır ve paylaş menüsü açılır (Dosyalar'a kaydet, e-posta…)
  const exportData = async () => {
    setExportState('busy');
    try {
      const veri = await kimlikApi.verilerim();
      const gun = new Date().toISOString().slice(0, 10);
      const dosya = new File(Paths.cache, `portfoyai-verilerim-${gun}.json`);
      if (dosya.exists) dosya.delete();
      dosya.create();
      await dosya.write(JSON.stringify(veri, null, 2));
      const kayit = Object.values(veri.ozet ?? {}).reduce((a, b) => a + b, 0);
      const kb = Math.max(1, Math.round((dosya.size ?? 0) / 1024));
      setExportOzet(t('{kayit} kayıt · {kb} KB', { kayit: kayit.toLocaleString(YEREL), kb }));
      setExportState('done');
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(dosya.uri, { mimeType: 'application/json', dialogTitle: t('Verilerimi kaydet'), UTI: 'public.json' });
      } else {
        Uyari.alert(t('Dosya hazır'), t('Verilerin {ad} dosyasına yazıldı.', { ad: dosya.name }));
      }
    } catch (e) {
      setExportState('idle');
      Uyari.alert(t('Veriler indirilemedi'), hataMetni(e));
    }
  };

  const accountRows: Row[] = [
    { icon: 'person-outline', label: t('Kişisel bilgiler'), value: t('Ad, e-posta, telefon'), onPress: () => setSheet('personal') },
    ...(ben && !ben.telefon_dogrulandi ? [{
      icon: 'phone-portrait-outline' as const,
      label: t('Telefonu doğrula'),
      value: kodGonderiliyor ? t('Kod gönderiliyor…') : ben.telefon,
      onPress: telefonDogrulamasiniBaslat,
      hap: { yazi: t('Bekliyor'), renk: '#FBBF24' },
    }] : []),
    { icon: 'lock-closed-outline', label: t('Güvenlik'), value: t('Şifre ve açık oturumlar'), onPress: () => setSheet('security'), hap: { yazi: (ben?.iki_adim ?? true) ? t('Korunuyor') : t('Kapalı'), renk: (ben?.iki_adim ?? true) ? '#34D399' : '#F87171' } },
    { icon: 'notifications-outline', label: t('Bildirimler ve alarmlar'), value: t('Fiyat alarmların'), href: '/alarmlar', hap: { yazi: t('{n} aktif', { n: activeAlarms }), renk: activeAlarms > 0 ? VURGU : '#94A3B8' } },
  ];
  const privacyRows: Row[] = [
    { icon: 'eye-off-outline', label: t('Gizlilik ayarları'), value: t('Paylaşım ve iletişim izinleri'), onPress: () => setSheet('privacy') },
    {
      icon: exportState === 'done' ? 'checkmark-circle-outline' : 'download-outline',
      label: t('Verilerimi indir'),
      value: exportState === 'busy' ? t('Hazırlanıyor…') : exportState === 'done' ? exportOzet : t('Tüm verilerin tek dosyada (JSON)'),
      onPress: exportState === 'busy' ? undefined : exportData,
      hap: exportState === 'done' ? { yazi: t('Hazır'), renk: '#34D399' } : exportState === 'busy' ? { yazi: t('Bekle'), renk: '#FBBF24' } : undefined,
    },
    { icon: 'document-lock-outline', label: t('KVKK aydınlatma metni'), value: ben?.kvkk_tarih ? t('Onay: {tarih} · {surum}', { tarih: new Date(ben.kvkk_tarih).toLocaleDateString(YEREL), surum: ben.kvkk_surum ?? '' }) : t('Onay kaydı bulunamadı') },
    { icon: 'trash-outline', label: t('Hesabımı sil'), danger: true, onPress: () => setSheet('delete') },
  ];
  const supportRows: Row[] = [
    { icon: 'help-circle-outline', label: t('Yardım merkezi'), value: t('Sık sorulan sorular'), onPress: () => setSheet('help') },
    { icon: 'mail-outline', label: t('Bize yaz'), value: 'destek@portfoyai.app' },
    { icon: 'chatbox-ellipses-outline', label: t('Geri bildirim gönder'), value: t('Fikrin uygulamayı geliştirir') },
  ];
  const aboutRows: Row[] = [
    { icon: 'server-outline', label: t('Veri ve model'), value: t('Kaynaklar, güncellik, eğitim tarihi'), href: '/veri' },
    { icon: 'document-outline', label: t('Kullanım koşulları') },
    { icon: 'alert-circle-outline', label: t('Yatırım tavsiyesi değildir'), value: t('Bu uygulama eğitim amaçlı bir simülatördür') },
  ];

  return (
    <View style={styles.screen} onLayout={(e) => setEn(e.nativeEvent.layout.width)}>
      {en > 0 && (
        <Svg width={en} height={380} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="profilIsik" cx="50%" cy="0%" rx="75%" ry="100%">
              <Stop offset="0" stopColor={VURGU} stopOpacity={karanlik ? 0.34 : 0.15} />
              <Stop offset="0.6" stopColor={VURGU} stopOpacity={karanlik ? 0.07 : 0.03} />
              <Stop offset="1" stopColor={VURGU} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={en} height={380} fill="url(#profilIsik)" />
        </Svg>
      )}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Pressable style={styles.circle} onPress={() => router.back()} accessibilityLabel={t('Geri')}>
              <Ikon name="arrow-back" size={18} color={colors.text.primary} />
            </Pressable>
            <Text style={styles.title}>{t('Profil')}</Text>
          </View>

          {/* ── KİMLİK KARTI ──────────────────────── */}
          <View style={styles.idCard}>
            <Pressable style={styles.editBtn} onPress={() => setSheet('personal')} hitSlop={8} accessibilityLabel={t('Kişisel bilgileri düzenle')}>
              <Ikon name="create-outline" size={17} color={VURGU} />
            </Pressable>
            <Pressable style={styles.avatarHalka} onPress={fotoMenusu} accessibilityLabel={t('Profil görselini değiştir')}>
              {ben?.foto ? (
                <Image source={{ uri: ben.foto }} style={styles.avatar} />
              ) : (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{ben?.ad_soyad.charAt(0) ?? 'P'}</Text>
                </View>
              )}
              {fotoYukleniyor && (
                <View style={[styles.avatar, styles.avatarPerde]}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              )}
              <View style={styles.kameraRozet}>
                <Ikon name="camera" size={14} color={VURGU_YAZI} />
              </View>
            </Pressable>
            <Pressable onPress={fotoMenusu} hitSlop={6}>
              <Text style={styles.fotoLink}>{ben?.foto ? t('Görseli değiştir') : t('Görsel ekle')}</Text>
            </Pressable>
            <Text style={styles.name}>{ben?.ad_soyad ?? t('Hesabım')}</Text>
            <View style={{ gap: 3, alignItems: 'center' }}>
              {ben && <Verified text={ben.eposta} ok={ben.eposta_dogrulandi} />}
              {ben && <Verified text={ben.telefon} ok={ben.telefon_dogrulandi} />}
            </View>
          </View>
          {ben?.uye_tarihi && (
            <Text style={styles.member}>
              {t('{tarih} tarihinden beri üye · Sanal portföy kullanıcısı', { tarih: new Date(ben.uye_tarihi).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' }) })}
            </Text>
          )}

          <Section title={t('Hesap')} rows={accountRows} />
          <Section title={t('Gizlilik ve veri')} rows={privacyRows} />

          {/* ── TERCİHLER (FR-014 + erişilebilirlik) ── */}
          <Text style={styles.sectionTitle}>{t('Tercihler')}</Text>
          <View style={styles.group}>
            <PrefHead icon="language-outline" label={t('Dil')} />
            <View style={styles.segment}>
              {DILLER.map((d) => (
                <Pressable key={d} style={[styles.segItem, dil === d && styles.segActive]} onPress={() => dilDegistir(d)}>
                  <Text style={[styles.segText, dil === d && styles.segTextActive]}>{DIL_ADI[d]}</Text>
                </Pressable>
              ))}
            </View>
            <PrefHead icon="contrast-outline" label={t('Tema')} divider />
            <Seg options={THEMES} value={theme} onChange={temaDegistir} />
            <Text style={styles.small}>{t('Seçimlerin uygulama yeniden açıldığında da korunur.')}</Text>
          </View>

          <Section title={t('Destek')} rows={supportRows} />
          <Section title={t('Hakkında')} rows={aboutRows} />

          {/* ── ÇIKIŞ ─────────────────────────────── */}
          <Pressable style={styles.logout} onPress={() => setSheet('logout')}>
            <Ikon name="log-out-outline" size={18} color={colors.negative.text} />
            <Text style={styles.logoutText}>{t('Çıkış yap')}</Text>
          </Pressable>
          <Text style={styles.version}>{t('PortföyAI · sürüm 0.2.0 (mockup)')}</Text>
        </ScrollView>
      </SafeAreaView>

      <PersonalSheet
        key={sheet === 'personal' ? 'p-open' : 'p-closed'}
        visible={sheet === 'personal'}
        ben={ben}
        onSaved={(b) => {
          setBen(b);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <SecuritySheet visible={sheet === 'security'} onClose={() => setSheet(null)} />
      <PrivacySheet visible={sheet === 'privacy'} onClose={() => setSheet(null)} />
      <HelpSheet visible={sheet === 'help'} onClose={() => setSheet(null)} />
      <DeleteSheet visible={sheet === 'delete'} onClose={() => setSheet(null)} onIndir={exportData} indiriliyor={exportState === 'busy'} />
      <ConfirmSheet
        visible={sheet === 'logout'}
        title={t('Çıkış yapılsın mı?')}
        text={t('Tekrar girdiğinde şifren ve doğrulama kodun istenecek.')}
        action={t('ÇIKIŞ YAP')}
        onClose={() => setSheet(null)}
        onConfirm={signOut}
      />
    </View>
  );
}

function PrefHead({ icon, label, divider }: { icon: IconName; label: string; divider?: boolean }) {
  return (
    <View style={[styles.prefRow, divider && styles.divider]}>
      <View style={[styles.rowIcon, KUTUSUZ]}>
        <Ikon name={icon} size={18} color={VURGU} />
      </View>
      <Text style={[styles.rowLabel, { flex: 1 }]}>{label}</Text>
    </View>
  );
}

// Kişisel bilgiler (gerçek hesap): ad soyad değiştirilebilir; e-posta ve telefon doğrulama gerektirdiği için burada salt okunur.
// Sistem tasarımı: cam panel (alttan yaylanarak çıkar, klavyeyle oynamaz), ince kenarlı alanlar, ışıklı ana buton.
function PersonalSheet({ visible, ben, onSaved, onClose }: { visible: boolean; ben: Ben | null; onSaved: (b: Ben) => void; onClose: () => void }) {
  const [ad, setAd] = useState(ben?.ad_soyad ?? '');
  const [mesgul, setMesgul] = useState(false);
  const [odak, setOdak] = useState(false);
  const valid = ad.trim().length >= 2 && ad.trim() !== ben?.ad_soyad;
  const kaydet = async () => {
    setMesgul(true);
    try {
      onSaved(await kimlikApi.adGuncelle(ad.trim()));
    } catch (e) {
      Uyari.alert(t('Kaydedilemedi'), hataMetni(e));
    } finally {
      setMesgul(false);
    }
  };
  const salt = [
    { ikon: 'mail-outline' as IconName, etiket: t('E-posta'), deger: ben?.eposta ?? '—', ok: !!ben?.eposta_dogrulandi },
    { ikon: 'phone-portrait-outline' as IconName, etiket: t('Telefon'), deger: ben?.telefon ?? '—', ok: !!ben?.telefon_dogrulandi },
  ];
  return (
    <CamPanel acik={visible} onKapat={onClose} sabit>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.kpUst}>
          {ben?.foto ? (
            <Image source={{ uri: ben.foto }} style={styles.kpAvatar} />
          ) : (
            <View style={[styles.kpAvatar, { backgroundColor: VURGU }]}>
              <Text style={styles.kpAvatarYazi}>{(ad.trim() || ben?.ad_soyad || 'P').charAt(0)}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>{t('Kişisel bilgiler')}</Text>
            <Text style={styles.small}>{t('Adını buradan değiştirebilirsin.')}</Text>
          </View>
        </View>

        <Text style={styles.kpEtiket}>{t('Ad soyad')}</Text>
        <View style={[styles.kpAlan, odak && { borderColor: VURGU, backgroundColor: ince(0.08) }]}>
          <Ikon name="person-outline" size={18} color={odak ? VURGU : colors.text.secondary} />
          <TextInput
            style={styles.kpGirdi}
            value={ad}
            onChangeText={setAd}
            maxLength={80}
            onFocus={() => setOdak(true)}
            onBlur={() => setOdak(false)}
            placeholder={t('Adın ve soyadın')}
            placeholderTextColor={colors.text.secondary}
            returnKeyType="done"
            onSubmitEditing={() => valid && !mesgul && kaydet()}
          />
          {ad.length > 0 && odak && (
            <Pressable onPress={() => setAd('')} hitSlop={8} accessibilityLabel={t('Temizle')}>
              <Ikon name="close-circle" size={18} color={colors.text.secondary} />
            </Pressable>
          )}
        </View>

        <Text style={styles.kpEtiket}>{t('Giriş bilgileri')}</Text>
        <View style={styles.kpKart}>
          {salt.map((x, i) => (
            <View key={x.etiket} style={[styles.kpSatir, i > 0 && styles.kpAyrac]}>
              <View style={styles.kpIkon}>
                <Ikon name={x.ikon} size={16} color={VURGU} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.small}>{x.etiket}</Text>
                <Text style={styles.kpDeger} numberOfLines={1}>{x.deger}</Text>
              </View>
              <View style={[styles.kpHap, { backgroundColor: x.ok ? 'rgba(52,211,153,0.14)' : 'rgba(251,191,36,0.14)' }]}>
                <Ikon name={x.ok ? 'checkmark-circle' : 'time'} size={12} color={x.ok ? '#34D399' : '#FBBF24'} weight="fill" />
                <Text style={[styles.kpHapYazi, { color: x.ok ? '#34D399' : '#FBBF24' }]}>{x.ok ? t('Doğrulandı') : t('Bekliyor')}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={styles.infoBox}>
          <Ikon name="lock-closed-outline" size={15} color={VURGU} />
          <Text style={[styles.small, { flex: 1, color: colors.text.primary }]}>{t('E-posta ve telefonu değiştirmek için destek@portfoyai.app’e yaz.')}</Text>
        </View>
      </ScrollView>
      <Pressable style={[styles.kpBtn, (!valid || mesgul) && { opacity: 0.35, shadowOpacity: 0 }]} disabled={!valid || mesgul} onPress={kaydet}>
        {mesgul ? <ActivityIndicator color={VURGU_YAZI} /> : <Ikon name="checkmark" size={18} color={VURGU_YAZI} />}
        <Text style={styles.kpBtnYazi}>{mesgul ? t('Kaydediliyor') : t('Kaydet')}</Text>
      </Pressable>
    </CamPanel>
  );
}

// Gizlilik ayarları: açık rıza gerektiren her şey varsayılan olarak KAPALI başlar
function PrivacySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  // Backend: /auth/gizlilik — her anahtar dokununca hemen kaydedilir (iyimser; hata olursa geri alınır)
  const SECENEK: { key: Exclude<keyof Gizlilik, 'guncelleme'>; ikon: IconName; renk: string; label: string; sub: string }[] = [
    { key: 'tutarlari_gizle', ikon: 'eye-off-outline', renk: '#818CF8', label: t('Tutarları gizle'), sub: t('Bakiyeler ••• olarak görünsün') },
    { key: 'kullanim_istatistigi', ikon: 'stats-chart-outline', renk: '#38BDF8', label: t('Kullanım istatistikleri'), sub: t('Anonim; kimliğin bilinmez') },
    { key: 'modele_katki', ikon: 'sparkles', renk: '#C084FC', label: t('Modeli geliştir'), sub: t('Kararların anonim olarak modele katkı sağlar') },
    { key: 'kampanya_eposta', ikon: 'mail-outline', renk: '#FBBF24', label: t('Kampanya e-postaları'), sub: t('İstediğin zaman geri alabilirsin') },
  ];
  const [g, setG] = useState<Gizlilik | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setHata(null);
    kimlikApi.gizlilik().then(setG, (e) => setHata(hataMetni(e)));
  }, [visible]);
  const degistir = async (key: Exclude<keyof Gizlilik, 'guncelleme'>, v: boolean) => {
    if (!g) return;
    const onceki = g;
    setG({ ...g, [key]: v });
    try {
      setG(await kimlikApi.gizlilikGuncelle({ [key]: v }));
    } catch (e) {
      setG(onceki);
      Uyari.alert(t('Kaydedilemedi'), hataMetni(e));
    }
  };
  const acikSayisi = g ? SECENEK.filter((o) => g[o.key]).length : 0;
  return (
    <CamPanel acik={visible} onKapat={onClose} sabit>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }} showsVerticalScrollIndicator={false}>
        <View style={styles.kpUst}>
          <View style={[styles.kpAvatar, { backgroundColor: ince(0.14) }]}>
            <Ikon name="eye-off-outline" size={22} color={VURGU} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>{t('Gizlilik ayarları')}</Text>
            <Text style={styles.small}>{t('Hiçbiri zorunlu değil.')}</Text>
          </View>
          {g && (
            <View style={[styles.kpHap, { backgroundColor: ince(0.14) }]}>
              <Text style={[styles.kpHapYazi, { color: VURGU }]}>{t('{n}/4 açık', { n: acikSayisi })}</Text>
            </View>
          )}
        </View>
        <View style={styles.kpKart}>
          {hata ? (
            <Text style={[styles.small, { color: '#F87171', paddingVertical: spacing.sm }]}>{hata}</Text>
          ) : !g ? (
            <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.md }} />
          ) : (
            SECENEK.map((o, i) => (
              <Pressable key={o.key} style={[styles.kpSatir, i > 0 && styles.kpAyrac]} onPress={() => degistir(o.key, !g[o.key])}>
                <View style={[styles.kpIkon, { backgroundColor: o.renk + (g[o.key] ? '26' : '14') }]}>
                  <Ikon name={o.ikon} size={16} color={o.renk} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.kpDeger}>{o.label}</Text>
                  <Text style={styles.small}>{o.sub}</Text>
                </View>
                <Switch
                  value={g[o.key]}
                  onValueChange={(v) => degistir(o.key, v)}
                  trackColor={{ true: o.renk, false: 'rgba(255,255,255,0.12)' }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor="rgba(255,255,255,0.12)"
                />
              </Pressable>
            ))
          )}
        </View>
        <View style={styles.infoBox}>
          <Ikon name="shield-checkmark" size={15} color={VURGU} />
          <Text style={[styles.small, { flex: 1, color: colors.text.primary }]}>{t('Kapalı olanlar için verin kullanılmaz. Değişiklikler hemen kaydedilir.')}</Text>
        </View>
        {g?.guncelleme && (
          <Text style={[styles.small, { textAlign: 'center' }]}>
            {t('Son değişiklik: {tarih}', { tarih: new Date(g.guncelleme).toLocaleString(YEREL, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}
          </Text>
        )}
      </ScrollView>
    </CamPanel>
  );
}

// Yardım merkezi — sistem tasarımı: cam panel; her soru ince kenarlı koyu kart, kendi renginde ikon; dokununca açılır
const SSS_GORUNUM: { ikon: IconName; renk: string }[] = [
  { ikon: 'wallet-outline', renk: '#34D399' },
  { ikon: 'sparkles', renk: '#818CF8' },
  { ikon: 'time-outline', renk: '#FBBF24' },
  { ikon: 'chatbubble-ellipses-outline', renk: '#38BDF8' },
];
function HelpSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <CamPanel acik={visible} onKapat={onClose} sabit>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }} showsVerticalScrollIndicator={false}>
        <View style={styles.kpUst}>
          <View style={[styles.kpAvatar, { backgroundColor: ince(0.14) }]}>
            <Ikon name="help-circle-outline" size={22} color={VURGU} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>{t('Yardım merkezi')}</Text>
            <Text style={styles.small}>{t('Sık sorulan sorular')}</Text>
          </View>
        </View>

        {FAQ.map((f, i) => {
          const g = SSS_GORUNUM[i % SSS_GORUNUM.length];
          const acik = open === i;
          return (
            <Pressable
              key={f.q}
              style={[styles.sssKart, acik && { borderColor: g.renk + '55', backgroundColor: g.renk + '0D' }]}
              onPress={() => setOpen(acik ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: acik }}
            >
              <View style={styles.sssUst}>
                <View style={[styles.kpIkon, { backgroundColor: g.renk + (acik ? '2E' : '1A') }]}>
                  <Ikon name={g.ikon} size={16} color={g.renk} />
                </View>
                <Text style={[styles.kpDeger, { flex: 1 }]}>{f.q}</Text>
                <View style={[styles.sssOk, acik && { backgroundColor: g.renk + '26' }]}>
                  <Ikon name={acik ? 'chevron-up' : 'chevron-down'} size={14} color={acik ? g.renk : colors.text.secondary} />
                </View>
              </View>
              {acik && <Text style={styles.sssCevap}>{f.a}</Text>}
            </Pressable>
          );
        })}

        <View style={styles.infoBox}>
          <Ikon name="mail-outline" size={15} color={VURGU} />
          <Text style={[styles.small, { flex: 1, color: colors.text.primary }]}>{t('Cevabını bulamadın mı? destek@portfoyai.app’e yaz.')}</Text>
        </View>
      </ScrollView>
    </CamPanel>
  );
}

// ── Parçalar ───────────────────────────────────────────────────────────
function Verified({ text, ok }: { text: string; ok: boolean }) {
  return (
    <View style={styles.verRow}>
      <Text style={styles.small}>{text}</Text>
      {ok && <Ikon name="checkmark-circle" size={13} color={colors.positive.text} />}
    </View>
  );
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={[styles.group, { paddingVertical: spacing.xs, gap: 0 }]}>
        {rows.map((r, i) => {
          const tikla = r.onPress ?? (r.href ? () => router.push(r.href as never) : undefined);
          const renk = r.danger ? '#F87171' : VURGU;
          return (
            <Pressable key={r.label} style={({ pressed }) => [styles.satirH, i > 0 && styles.ayracH, pressed && tikla && { opacity: 0.6 }]} onPress={tikla} disabled={!tikla}>
              <View style={[styles.rowIcon, { backgroundColor: r.danger ? 'rgba(248,113,113,0.14)' : ince(0.14) }, KUTUSUZ]}>
                <Ikon name={r.icon} size={18} color={renk} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.rowLabel, r.danger && { color: '#F87171' }]} numberOfLines={1}>{r.label}</Text>
                {r.value && <Text style={styles.small} numberOfLines={1}>{r.value}</Text>}
              </View>
              {r.hap && (
                <View style={[styles.hapH, { backgroundColor: r.hap.renk + '22' }]}>
                  <Text style={[styles.hapHYazi, { color: r.hap.renk }]}>{r.hap.yazi}</Text>
                </View>
              )}
              {tikla && (
                <View style={styles.okH}>
                  <Ikon name="chevron-forward" size={14} color={colors.text.secondary} />
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function Seg<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segment}>
      {options.map((o) => (
        <Pressable key={o} style={[styles.segItem, value === o && styles.segActive]} onPress={() => onChange(o)}>
          <Text style={[styles.segText, value === o && styles.segTextActive]}>{t(o)}</Text>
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
      <UyariAlani />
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
        <Text style={styles.cancelText}>{t('Vazgeç')}</Text>
      </Pressable>
    </SheetFrame>
  );
}

// Güvenlik: iki adımlı doğrulama (FR-007), şifre değiştir (FR-002/011)
// Güvenlik — backend: /auth/oturumlar (açık oturumlar, kapat), /auth/sifre-degistir. Sistem tasarımı: cam panel, ince kenarlı kartlar.
const YESIL = '#34D399';
const KIRMIZI = '#F87171';
const SIFRE_KURAL = [
  { ad: t('8+ karakter'), test: (x: string) => x.length >= 8 },
  { ad: t('Harf'), test: (x: string) => /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(x) },
  { ad: t('Rakam'), test: (x: string) => /\d/.test(x) },
];
const zamanYaz = (zaman: string) => {
  const d = new Date(zaman);
  const dk = Math.round((Date.now() - d.getTime()) / 60000);
  if (dk < 2) return t('şimdi');
  if (dk < 60) return t('{n} dk önce', { n: dk });
  if (dk < 60 * 24) return t('{n} saat önce', { n: Math.round(dk / 60) });
  return d.toLocaleDateString(YEREL, { day: 'numeric', month: 'short' });
};
const cihazIkonu = (c: string | null): IconName => (/ios|iphone|ipad/i.test(c ?? '') ? 'logo-apple' : /web|windows|mac/i.test(c ?? '') ? 'globe' : 'phone-portrait-outline');

function SecuritySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [oturumlar, setOturumlar] = useState<Oturum[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sifreAcik, setSifreAcik] = useState(false);
  const [eski, setEski] = useState('');
  const [yeni, setYeni] = useState('');
  const [goster, setGoster] = useState(false);
  const [mesgul, setMesgul] = useState<string | null>(null); // hangi işlem sürüyor

  useEffect(() => {
    if (!visible) return;
    setHata(null);
    setSifreAcik(false);
    setEski('');
    setYeni('');
    kimlikApi.oturumlar().then(setOturumlar, (e) => setHata(hataMetni(e)));
  }, [visible]);

  const kuralOk = SIFRE_KURAL.every((k) => k.test(yeni));
  const sifreHazir = eski.length > 0 && kuralOk && yeni !== eski;
  const sifreKaydet = async () => {
    setMesgul('sifre');
    try {
      const r = await kimlikApi.sifreDegistir(eski, yeni);
      setSifreAcik(false);
      setEski('');
      setYeni('');
      kimlikApi.oturumlar().then(setOturumlar, () => {});
      Uyari.alert(t('Şifren değişti'), r.mesaj);
    } catch (e) {
      Uyari.alert(t('Değiştirilemedi'), hataMetni(e));
    } finally {
      setMesgul(null);
    }
  };
  const kapat = (o: Oturum) =>
    Uyari.alert(t('Oturum kapatılsın mı?'), t('{cihaz} yeniden giriş yapmak zorunda kalır.', { cihaz: o.cihaz ?? t('Bu cihaz') }), [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Kapat'),
        style: 'destructive',
        onPress: async () => {
          setMesgul(o.id);
          try {
            setOturumlar(await kimlikApi.oturumKapat(o.id));
          } catch (e) {
            Uyari.alert(t('Kapatılamadı'), hataMetni(e));
          } finally {
            setMesgul(null);
          }
        },
      },
    ]);
  const hepsiniKapat = () =>
    Uyari.alert(t('Diğer cihazlardan çıkılsın mı?'), t('Bu telefon dışındaki her yerde yeniden giriş gerekir.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Hepsini kapat'),
        style: 'destructive',
        onPress: async () => {
          setMesgul('hepsi');
          try {
            setOturumlar(await kimlikApi.digerleriniKapat());
          } catch (e) {
            Uyari.alert(t('Kapatılamadı'), hataMetni(e));
          } finally {
            setMesgul(null);
          }
        },
      },
    ]);
  const digerSayisi = oturumlar?.filter((o) => !o.bu_cihaz).length ?? 0;

  return (
    <CamPanel acik={visible} onKapat={onClose} sabit>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.kpUst}>
          <View style={[styles.kpAvatar, { backgroundColor: 'rgba(52,211,153,0.14)', borderColor: 'rgba(52,211,153,0.45)' }]}>
            <Ikon name="shield-checkmark" size={22} color={YESIL} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>{t('Güvenlik')}</Text>
            <Text style={styles.small}>{t('Hesabın korunuyor.')}</Text>
          </View>
        </View>

        {/* İki adımlı doğrulama */}
        <View style={[styles.kpKart, { borderColor: 'rgba(52,211,153,0.25)' }]}>
          <View style={styles.kpSatir}>
            <View style={[styles.kpIkon, { backgroundColor: 'rgba(52,211,153,0.14)' }]}>
              <Ikon name="lock-closed-outline" size={16} color={YESIL} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kpDeger}>{t('İki adımlı doğrulama')}</Text>
              <Text style={styles.small}>{t('Her girişte 6 haneli kod istenir.')}</Text>
            </View>
            <View style={[styles.kpHap, { backgroundColor: 'rgba(52,211,153,0.14)' }]}>
              <Text style={[styles.kpHapYazi, { color: YESIL }]}>{t('Açık')}</Text>
            </View>
          </View>
        </View>

        {/* Şifre */}
        <Text style={styles.kpEtiket}>{t('Şifre')}</Text>
        <View style={styles.kpKart}>
          <Pressable style={styles.kpSatir} onPress={() => setSifreAcik(!sifreAcik)}>
            <View style={styles.kpIkon}>
              <Ikon name="key-outline" size={16} color={VURGU} />
            </View>
            <Text style={[styles.kpDeger, { flex: 1 }]}>{t('Şifreyi değiştir')}</Text>
            <Ikon name={sifreAcik ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.secondary} />
          </Pressable>
          {sifreAcik && (
            <View style={{ gap: spacing.sm, paddingBottom: spacing.sm + 2 }}>
              {[
                { deger: eski, set: setEski, ph: t('Mevcut şifren') },
                { deger: yeni, set: setYeni, ph: t('Yeni şifre') },
              ].map((f) => (
                <View key={f.ph} style={styles.kpAlan}>
                  <TextInput
                    style={styles.kpGirdi}
                    value={f.deger}
                    onChangeText={f.set}
                    placeholder={f.ph}
                    placeholderTextColor={colors.text.secondary}
                    secureTextEntry={!goster}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={72}
                  />
                </View>
              ))}
              <View style={styles.kuralSatir}>
                {SIFRE_KURAL.map((k) => {
                  const ok = k.test(yeni);
                  return (
                    <View key={k.ad} style={[styles.kpHap, { backgroundColor: ok ? 'rgba(52,211,153,0.14)' : 'rgba(255,255,255,0.05)' }]}>
                      <Ikon name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={12} color={ok ? YESIL : colors.text.secondary} />
                      <Text style={[styles.kpHapYazi, { color: ok ? YESIL : colors.text.secondary }]}>{k.ad}</Text>
                    </View>
                  );
                })}
                <Pressable onPress={() => setGoster(!goster)} hitSlop={8} style={{ marginLeft: 'auto' }}>
                  <Ikon name={goster ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.text.secondary} />
                </Pressable>
              </View>
              <Pressable style={[styles.kpBtn, { marginTop: 0 }, (!sifreHazir || !!mesgul) && { opacity: 0.35, shadowOpacity: 0 }]} disabled={!sifreHazir || !!mesgul} onPress={sifreKaydet}>
                {mesgul === 'sifre' && <ActivityIndicator color={VURGU_YAZI} />}
                <Text style={styles.kpBtnYazi}>{mesgul === 'sifre' ? t('Değiştiriliyor') : t('Şifreyi değiştir')}</Text>
              </Pressable>
              <Text style={[styles.small, { textAlign: 'center' }]}>{t('Değişince diğer cihazlardan çıkış yapılır.')}</Text>
            </View>
          )}
        </View>

        {/* Açık oturumlar */}
        <View style={styles.rowBetweenKp}>
          <Text style={styles.kpEtiket}>{t('Açık oturumlar')}</Text>
          {oturumlar && <Text style={[styles.kpEtiket, { color: colors.text.secondary }]}>{oturumlar.length}</Text>}
        </View>
        <View style={styles.kpKart}>
          {hata ? (
            <Text style={[styles.small, { color: KIRMIZI, paddingVertical: spacing.sm }]}>{hata}</Text>
          ) : !oturumlar ? (
            <ActivityIndicator color={VURGU} style={{ marginVertical: spacing.md }} />
          ) : (
            oturumlar.map((o, i) => (
              <View key={o.id} style={[styles.kpSatir, i > 0 && styles.kpAyrac]}>
                <View style={[styles.kpIkon, o.bu_cihaz && { backgroundColor: 'rgba(52,211,153,0.14)' }]}>
                  <Ikon name={cihazIkonu(o.cihaz)} size={16} color={o.bu_cihaz ? YESIL : VURGU} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.kpDeger} numberOfLines={1}>{o.cihaz ?? t('Bilinmeyen cihaz')}</Text>
                  <Text style={styles.small}>{o.bu_cihaz ? t('Şu an kullanılıyor') : t('Son kullanım {zaman}', { zaman: zamanYaz(o.son_kullanim) })}</Text>
                </View>
                {o.bu_cihaz ? (
                  <View style={[styles.kpHap, { backgroundColor: 'rgba(52,211,153,0.14)' }]}>
                    <Text style={[styles.kpHapYazi, { color: YESIL }]}>{t('Bu cihaz')}</Text>
                  </View>
                ) : (
                  <Pressable style={styles.kapatBtn} onPress={() => kapat(o)} disabled={!!mesgul}>
                    {mesgul === o.id ? <ActivityIndicator color={KIRMIZI} /> : <Text style={styles.kapatYazi}>{t('Kapat')}</Text>}
                  </Pressable>
                )}
              </View>
            ))
          )}
        </View>
        {digerSayisi > 0 && (
          <Pressable style={styles.hepsiBtn} onPress={hepsiniKapat} disabled={!!mesgul}>
            <Ikon name="log-out-outline" size={16} color={KIRMIZI} />
            <Text style={styles.kapatYazi}>{mesgul === 'hepsi' ? t('Kapatılıyor…') : t('Diğer cihazlardan çık')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </CamPanel>
  );
}

// FR-013: hesap silme — backend: /auth/hesap-sil. Geri alınamaz: şifre + "SİL" yazdırarak onay alınır.
// Sistem tasarımı: cam panel, kırmızı vurgu; ne silineceği ikonlu liste; önce verilerini indirme kısayolu.
const SILINECEK: { ikon: IconName; ad: string }[] = [
  { ikon: 'person-outline', ad: t('Profilin ve giriş bilgilerin') },
  { ikon: 'briefcase-outline', ad: t('Portföylerin, işlemlerin ve kartların') },
  { ikon: 'sparkles', ad: t('Yapay zeka önerilerin ve kararların') },
  { ikon: 'flag-outline', ad: t('Hedeflerin, alarmların ve notların') },
];
const ONAY_KELIMESI = t('SİL'); // Türkçe SİL · English DELETE · العربية حذف
function DeleteSheet({ visible, onClose, onIndir, indiriliyor }: { visible: boolean; onClose: () => void; onIndir: () => void; indiriliyor: boolean }) {
  const [text, setText] = useState('');
  const [sifre, setSifre] = useState('');
  const [goster, setGoster] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => {
    if (!visible) {
      setText('');
      setSifre('');
    }
  }, [visible]);
  const yazdi = [ONAY_KELIMESI, 'SİL'].includes(text.trim().toLocaleUpperCase(YEREL));
  const ok = yazdi && sifre.length > 0 && !mesgul;
  const sil = async () => {
    setMesgul(true);
    try {
      await kimlikApi.hesapSil(sifre, 'SİL'); // onay telefonda yapıldı (kelime dile göre)
      if (router.canDismiss()) router.dismissAll();
      router.replace('/hosgeldin');
    } catch (e) {
      setMesgul(false);
      Uyari.alert(t('Hesap silinemedi'), hataMetni(e));
    }
  };
  return (
    <CamPanel acik={visible} onKapat={onClose} sabit>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.silUst}>
          <View style={styles.silIsik} pointerEvents="none" />
          <View style={styles.silIkon}>
            <Ikon name="warning" size={26} color={KIRMIZI} />
          </View>
          <Text style={[styles.sheetTitle, { textAlign: 'center' }]}>{t('Hesabın kalıcı olarak silinsin mi?')}</Text>
          <Text style={[styles.small, { textAlign: 'center' }]}>{t('Bu işlem geri alınamaz.')}</Text>
        </View>

        <Text style={[styles.kpEtiket, { color: KIRMIZI }]}>{t('Silinecekler')}</Text>
        <View style={[styles.kpKart, { borderColor: 'rgba(248,113,113,0.2)' }]}>
          {SILINECEK.map((x, i) => (
            <View key={x.ad} style={[styles.kpSatir, i > 0 && styles.kpAyrac]}>
              <View style={[styles.kpIkon, { backgroundColor: 'rgba(248,113,113,0.12)' }]}>
                <Ikon name={x.ikon} size={16} color={KIRMIZI} />
              </View>
              <Text style={[styles.kpDeger, { flex: 1 }]}>{x.ad}</Text>
            </View>
          ))}
        </View>

        <Pressable style={styles.silIndir} onPress={onIndir} disabled={indiriliyor}>
          {indiriliyor ? <ActivityIndicator color={VURGU} /> : <Ikon name="download-outline" size={16} color={VURGU} />}
          <Text style={[styles.kpHapYazi, { color: VURGU, fontSize: 13 }]}>{indiriliyor ? t('Hazırlanıyor…') : t('Önce verilerimi indir')}</Text>
        </Pressable>

        <Text style={[styles.kpEtiket, { color: KIRMIZI }]}>{t('Onayla')}</Text>
        <View style={[styles.kpAlan, sifre.length > 0 && { borderColor: 'rgba(248,113,113,0.5)' }]}>
          <Ikon name="key-outline" size={18} color={colors.text.secondary} />
          <TextInput
            style={styles.kpGirdi}
            value={sifre}
            onChangeText={setSifre}
            placeholder={t('Şifren')}
            placeholderTextColor={colors.text.secondary}
            secureTextEntry={!goster}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={72}
          />
          <Pressable onPress={() => setGoster(!goster)} hitSlop={8}>
            <Ikon name={goster ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.text.secondary} />
          </Pressable>
        </View>
        <View style={[styles.kpAlan, yazdi && { borderColor: KIRMIZI, backgroundColor: 'rgba(248,113,113,0.08)' }]}>
          <Ikon name={yazdi ? 'checkmark-circle' : 'create-outline'} size={18} color={yazdi ? KIRMIZI : colors.text.secondary} />
          <TextInput
            style={styles.kpGirdi}
            value={text}
            onChangeText={setText}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={t('"SİL" yaz')}
            placeholderTextColor={colors.text.secondary}
            maxLength={10}
          />
        </View>
      </ScrollView>
      <Pressable style={[styles.silBtn, !ok && { opacity: 0.35, shadowOpacity: 0 }]} disabled={!ok} onPress={sil}>
        {mesgul ? <ActivityIndicator color="#FFFFFF" /> : <Ikon name="trash-outline" size={18} color="#FFFFFF" />}
        <Text style={styles.silBtnYazi}>{mesgul ? t('Siliniyor') : t('Hesabımı kalıcı olarak sil')}</Text>
      </Pressable>
    </CamPanel>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 2 },

  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: karanlik ? 'rgba(255,255,255,0.08)' : colors.background.card, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '800', color: colors.text.primary },
  idCard: { alignItems: 'center', gap: 6, backgroundColor: KART, borderWidth: 1, borderColor: ince(0.22), borderRadius: 26, padding: spacing.lg, paddingTop: spacing.xl },
  avatarHalka: { width: 92, height: 92, borderRadius: 46, borderWidth: 2, borderColor: ince(0.55), alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  avatar: { width: 78, height: 78, borderRadius: 39, backgroundColor: VURGU, alignItems: 'center', justifyContent: 'center' },
  editBtn: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 36, height: 36, borderRadius: 18, backgroundColor: ince(0.12), alignItems: 'center', justifyContent: 'center' },
  sizePreview: { color: colors.text.primary, textAlign: 'center', paddingVertical: 4 },
  infoBox: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: ince(0.1), borderRadius: 14, padding: spacing.sm },
  primaryBtn: { alignItems: 'center', backgroundColor: VURGU, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  primaryText: { color: VURGU_YAZI, fontWeight: '800', letterSpacing: 1 },
  avatarText: { fontSize: 32, fontWeight: '800', color: VURGU_YAZI },
  avatarPerde: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' },
  kameraRozet: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: VURGU,
    borderWidth: 3,
    borderColor: KART,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fotoLink: { fontSize: 13, fontWeight: '700', color: VURGU, marginTop: -2 },
  name: { fontSize: 22, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.3 },
  verRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  member: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },


  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: karanlik ? '#C7D2FE' : VURGU, marginTop: spacing.md, marginLeft: 4, textTransform: 'uppercase' },
  group: { backgroundColor: KART, borderWidth: 1, borderColor: KENAR, borderRadius: 22, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  satirH: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  ayracH: { borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.edge },
  hapH: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  hapHYazi: { fontSize: 11, fontWeight: '800' },
  okH: { width: 26, height: 26, borderRadius: 13, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.surface, alignItems: 'center', justifyContent: 'center' },
  divider: { borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, paddingTop: spacing.sm },
  rowIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: ince(0.12), alignItems: 'center', justifyContent: 'center' },
  rowLabel: { ...typography.bodyMedium, color: colors.text.primary },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  segment: { flexDirection: 'row', backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : tint(0.06), borderWidth: 1, borderColor: KENAR, borderRadius: radius.full, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.full },
  segActive: { backgroundColor: karanlik ? ince(0.18) : colors.primary.pressed, borderWidth: 1, borderColor: karanlik ? ince(0.4) : 'transparent' },
  segText: { ...typography.caption, fontWeight: '600', color: colors.text.secondary },
  segTextActive: { color: karanlik ? '#E0E7FF' : colors.text.inverse },

  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', backgroundColor: colors.negative.background, borderRadius: radius.full, paddingVertical: 14, marginTop: spacing.lg },
  logoutText: { fontWeight: '700', color: colors.negative.text },
  version: { fontSize: 11, color: colors.text.secondary, textAlign: 'center', marginTop: spacing.sm, lineHeight: 16 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: karanlik ? '#111114' : colors.surface, borderTopWidth: 1, borderColor: KENAR, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 1.5 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: tint(0.15) },
  kuralSatir: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rowBetweenKp: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kapatBtn: { borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, minWidth: 64, alignItems: 'center' },
  kapatYazi: { fontSize: 12, fontWeight: '800', color: '#F87171' },
  hepsiBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)', backgroundColor: 'rgba(248,113,113,0.06)', borderRadius: 999, paddingVertical: 12 },
  silUst: { alignItems: 'center', gap: 6, paddingVertical: spacing.sm, overflow: 'hidden' },
  silIsik: { position: 'absolute', top: -70, width: 200, height: 200, borderRadius: 100, backgroundColor: '#F87171', opacity: 0.1 },
  silIkon: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(248,113,113,0.14)', borderWidth: 1, borderColor: 'rgba(248,113,113,0.4)', alignItems: 'center', justifyContent: 'center' },
  silIndir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'center', borderWidth: 1, borderColor: ince(0.4), backgroundColor: ince(0.08), borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  silBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EF4444',
    borderRadius: radius.full,
    paddingVertical: 15,
    marginTop: spacing.sm,
    shadowColor: '#EF4444',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  silBtnYazi: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  sssKart: { backgroundColor: karanlik ? '#121215' : colors.surface, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, borderRadius: 18, padding: spacing.sm + 2, gap: spacing.sm },
  sssUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sssOk: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  sssCevap: { fontSize: 14, lineHeight: 21, color: colors.text.secondary, paddingLeft: 40 },
  kpUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  kpAvatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: ince(0.5) },
  kpAvatarYazi: { fontSize: 20, fontWeight: '800', color: VURGU_YAZI },
  kpEtiket: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: VURGU, textTransform: 'uppercase', marginTop: spacing.xs, marginLeft: 4 },
  kpAlan: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: ince(0.25), backgroundColor: karanlik ? '#121215' : colors.surface, borderRadius: 16, paddingHorizontal: spacing.md },
  kpGirdi: { flex: 1, paddingVertical: 14, fontSize: 16, fontWeight: '600', color: colors.text.primary, outlineWidth: 0 },
  kpKart: { backgroundColor: karanlik ? '#121215' : colors.surface, borderWidth: 1, borderColor: karanlik ? 'rgba(255,255,255,0.06)' : colors.edge, borderRadius: 16, paddingHorizontal: spacing.sm + 2 },
  kpSatir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  kpAyrac: { borderTopWidth: 1, borderTopColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.line },
  kpIkon: { width: 32, height: 32, borderRadius: 16, backgroundColor: ince(0.12), alignItems: 'center', justifyContent: 'center' },
  kpDeger: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  kpHap: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  kpHapYazi: { fontSize: 11, fontWeight: '800' },
  kpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: VURGU,
    borderRadius: radius.full,
    paddingVertical: 15,
    marginTop: spacing.sm,
    shadowColor: VURGU,
    shadowOpacity: karanlik ? 0.55 : 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  kpBtnYazi: { fontSize: 15, fontWeight: '800', color: VURGU_YAZI },
  sheetTitle: { ...typography.bodyMedium, fontSize: 18, color: colors.text.primary },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm },
  warnIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.negative.background, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.text.secondary, marginTop: spacing.xs },
  salt: { flexDirection: 'row', alignItems: 'center', gap: 6, opacity: 0.8 },
  input: { borderWidth: 1, borderColor: ince(0.25), backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface, borderRadius: 14, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text.primary, outlineWidth: 0 },
  dangerBtn: { alignItems: 'center', backgroundColor: colors.negative.text, borderRadius: radius.full, paddingVertical: 15, marginTop: spacing.xs },
  dangerText: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 1 },
  cancel: { alignItems: 'center', padding: spacing.sm },
  cancelText: { fontWeight: '700', color: colors.text.secondary },

  body: { ...typography.body, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
