import { t, YEREL, t as tx } from '@/i18n';
import { Ikon, KUTUSUZ } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hataMetni } from '@/api/istemci';
import { type KartDegisikligi, type KartDetayi, kartApi } from '@/api/kart';
import { type Ben, kimlikApi } from '@/api/kimlik';
import { FormSheet } from '@/components/kart-sheet';
import { PressScale } from '@/components/motion';
import { agAdi, KART_RENK, KartGorunum, skt } from '@/components/sanal-kart';
import { ScreenHeader } from '@/components/screen-header';
import { GradientBg } from '@/components/gradient-bg';
import { portfoyGuncelle, usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, spacing, typography } from '@/theme';
import { formatTL0 } from '@/utils/format';

// Sanal kart detayı: kart + sahibi, bu kartın hareketleri, ayarlar (kullanıma açık, aylık limit, ad, tasarım, iptal)
type Form = null | 'yukle' | 'ad' | 'limit';
const EN_FAZLA = 1_000_000;
const tarih = (iso: string) => new Date(iso).toLocaleString(YEREL, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function KartDetayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { secili } = usePortfoyler();
  const [kart, setKart] = useState<KartDetayi | null>(null);
  const [ben, setBen] = useState<Ben | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(null);

  const yukle = useCallback(() => {
    if (!secili || !id) return;
    kartApi.detay(secili.id, id).then(setKart, (e) => setHata(hataMetni(e)));
  }, [secili?.id, id]);
  useFocusEffect(
    useCallback(() => {
      yukle();
      kimlikApi.ben().then(setBen, () => setBen(null));
    }, [yukle]),
  );

  const degistir = async (b: KartDegisikligi) => {
    if (!secili || !kart) return;
    await kartApi.degistir(secili.id, kart.id, b);
    yukle();
  };
  const aktifDegistir = (v: boolean) => {
    if (!kart) return;
    setKart({ ...kart, aktif: v }); // hemen göster, olmazsa geri al
    degistir({ aktif: v }).catch((e) => {
      setKart({ ...kart, aktif: !v });
      Uyari.alert(t('Kaydedilemedi'), hataMetni(e));
    });
  };
  const iptal = () =>
    Uyari.alert(t('"{a}" iptal edilsin mi?', { a: kart?.ad ?? '' }), tx('Bu kartla yüklediğin para bakiyende kalır; sadece kart silinir. Bu işlem geri alınamaz.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      {
        text: t('Kartı iptal et'),
        style: 'destructive',
        onPress: async () => {
          try {
            await kartApi.sil(secili!.id, kart!.id);
            router.back();
          } catch (e) {
            Uyari.alert(t('İptal edilemedi'), hataMetni(e));
          }
        },
      },
    ]);

  if (!kart) {
    return (
      <View style={styles.screen}>
        <GradientBg />
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <View style={styles.content}>
            <ScreenHeader title={t('Sanal kart')} />
            {hata ? <Text style={styles.small}>{hata}</Text> : <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.accent.default} />}
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const renk = KART_RENK[kart.renk];
  const limitDoluluk = kart.aylik_limit ? Math.min(1, kart.bu_ay_yuklenen / kart.aylik_limit) : 0;

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader
            title={kart.ad}
            right={
              <Pressable
                style={styles.info}
                hitSlop={8}
                accessibilityLabel="Sanal kart nedir?"
                onPress={() =>
                  Uyari.alert(
                    'Sanal kart nedir?',
                    t('Sanal paranı ceplere ayırmak içindir (Harçlık, Birikim, Tatil…). Gerçek bir banka kartı değildir, ödeme yapılamaz. Kart numarası istenmez; son 4 haneyi uygulama rastgele verir.'),
                  )
                }
              >
                <Ikon name="information-circle-outline" size={24} color={colors.text.primary} />
              </Pressable>
            }
          />

          {/* ── KART + SAHİBİ ── */}
          <View style={styles.ozet}>
            <KartGorunum genislik={118} ad={kart.ad} renk={kart.renk} tasarim={kart.tasarim} ag={kart.ag} son4={kart.son4} sade kapali={!kart.aktif} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.sahip} numberOfLines={1}>{ben?.ad_soyad ?? ' '}</Text>
              <Text style={styles.no}>•••• •••• •••• {kart.son4}</Text>
              <Text style={styles.small}>
                SKT: {skt(kart.olusturma)} · {agAdi(kart.ag)} · {kart.aktif ? t('Sanal kart') : t('Kullanıma kapalı')}
              </Text>
            </View>
          </View>

          <View style={styles.toplam}>
            <View>
              <Text style={styles.small}>{t('Bu kartla yüklenen')}</Text>
              <Text style={styles.toplamDeger}>{formatTL0(kart.yuklenen)}</Text>
            </View>
            <PressScale
              style={[styles.yukleBtn, { backgroundColor: renk }, !kart.aktif && styles.off]}
              disabled={!kart.aktif}
              onPress={() => setForm('yukle')}
              accessibilityLabel={t('Bu kartla para yükle')}
            >
              <Ikon name="add" size={18} color="#FFFFFF" />
              <Text style={styles.yukleText}>{t('Para yükle')}</Text>
            </PressScale>
          </View>
          {!kart.aktif && <Text style={[styles.small, { color: colors.warning.text }]}>{t('Kart kullanıma kapalı. Yükleme yapmak için aşağıdan aç.')}</Text>}

          {/* ── HAREKETLER ── */}
          <Text style={styles.section}>{t('BU KARTIN HAREKETLERİ')}</Text>
          {kart.hareketler.length === 0 ? (
            <View style={styles.bos}>
              <Ikon name="card-outline" size={34} color={colors.text.secondary} />
              <Text style={styles.small}>{t('Bu kart ile henüz para yüklemedin.')}</Text>
            </View>
          ) : (
            <View style={styles.liste}>
              {kart.hareketler.map((h, i) => (
                <View key={h.zaman + i} style={[styles.satir, i < kart.hareketler.length - 1 && styles.cizgi]}>
                  <View style={[styles.ikon, { backgroundColor: renk }, KUTUSUZ]}>
                    <Ikon name="arrow-down" size={18} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.satirBaslik}>{t('Para yükleme')}</Text>
                    <Text style={styles.small}>{t('{a} kartı', { a: kart.ad })}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.satirBaslik, { color: colors.positive.text, fontWeight: '700' }]}>+{formatTL0(h.tutar)}</Text>
                    <Text style={styles.small}>{tarih(h.zaman)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* ── AYARLAR ── */}
          <View style={styles.liste}>
            <View style={[styles.ayar, styles.cizgi]}>
              <Text style={styles.ayarBaslik}>{t('Kullanıma açık')}</Text>
              <Switch value={kart.aktif} onValueChange={aktifDegistir} trackColor={{ true: colors.accent.default }} />
            </View>
            <Pressable style={[styles.ayar, styles.cizgi]} onPress={() => setForm('limit')}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.ayarBaslik}>{t('Aylık yükleme limiti')}</Text>
                <Text style={styles.small}>
                  {kart.aylik_limit ? `Bu ay ${formatTL0(kart.bu_ay_yuklenen)} / ${formatTL0(kart.aylik_limit)}` : t('Sınırsız · bir ayda bu kartla ne kadar yüklenebileceğini belirle')}
                </Text>
                {kart.aylik_limit && (
                  <View style={styles.bar}>
                    <View style={[styles.barDolu, { width: `${limitDoluluk * 100}%`, backgroundColor: limitDoluluk >= 1 ? colors.negative.icon : renk }]} />
                  </View>
                )}
              </View>
              <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
            </Pressable>
            <Pressable style={[styles.ayar, styles.cizgi]} onPress={() => router.push({ pathname: '/kart/yeni', params: { id: kart.id } })}>
              <Text style={styles.ayarBaslik}>{t('Kart tasarımını değiştir')}</Text>
              <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
            </Pressable>
            <Pressable style={[styles.ayar, styles.cizgi]} onPress={() => setForm('ad')}>
              <Text style={styles.ayarBaslik}>{t('Kart adını belirle')}</Text>
              <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
            </Pressable>
            <Pressable style={styles.ayar} onPress={iptal}>
              <Text style={[styles.ayarBaslik, { color: colors.negative.text }]}>{t('Kartı iptal et')}</Text>
              <Ikon name="chevron-forward" size={18} color={colors.text.secondary} />
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>

      <FormSheet
        visible={form === 'yukle'}
        baslik={t('Bu kartla para yükle')}
        aciklama={kart.aylik_limit ? t('Bu ay en fazla {a} daha yükleyebilirsin.', { a: formatTL0(Math.max(0, kart.aylik_limit - kart.bu_ay_yuklenen)) }) : undefined}
        tur="tutar"
        baslangic="1000"
        hizli={[500, 1000, 2500, 5000]}
        renk={renk}
        buton={(d) => (Number(d) > 0 ? t('{a} yükle', { a: formatTL0(Number(d)) }) : t('Tutar gir'))}
        gecerli={(d) => Number(d) > 0 && Number(d) <= EN_FAZLA}
        onKaydet={async (d) => {
          portfoyGuncelle(await kartApi.yukle(secili!.id, kart.id, Number(d)));
          yukle();
        }}
        onClose={() => setForm(null)}
      />
      <FormSheet
        visible={form === 'ad'}
        baslik={t('Kart adını belirle')}
        tur="yazi"
        baslangic={kart.ad}
        buton={() => t('Kaydet')}
        gecerli={(d) => d.trim().length > 0}
        onKaydet={(d) => degistir({ ad: d.trim() })}
        onClose={() => setForm(null)}
      />
      <FormSheet
        visible={form === 'limit'}
        baslik={t('Aylık yükleme limiti')}
        aciklama={t('Bu kartla bir ayda en fazla ne kadar yüklenebilsin? Ay başında sıfırlanır.')}
        tur="tutar"
        baslangic={String(Math.round(kart.aylik_limit ?? 5000))}
        hizli={[1000, 2500, 5000, 10000]}
        buton={() => t('Limiti kaydet')}
        gecerli={(d) => Number(d) > 0 && Number(d) <= EN_FAZLA}
        ikinci={kart.aylik_limit ? { metin: t('Limiti kaldır (sınırsız)'), tehlikeli: true, onPress: () => degistir({ limiti_kaldir: true }) } : undefined}
        onKaydet={(d) => degistir({ aylik_limit: Number(d) })}
        onClose={() => setForm(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  small: { ...typography.caption, color: colors.text.secondary },
  info: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.45 },

  ozet: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  sahip: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  no: { fontSize: 15, fontWeight: '600', letterSpacing: 0.5, color: colors.text.primary },

  toplam: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toplamDeger: { fontSize: 26, fontWeight: '600', color: colors.text.primary },
  yukleBtn: { height: 46, paddingHorizontal: 18, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 6 },
  yukleText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },

  section: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, color: colors.text.secondary, marginTop: spacing.sm },
  bos: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  liste: { backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.edge, overflow: 'hidden' },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.md, paddingVertical: 13 },
  cizgi: { borderBottomWidth: 1, borderBottomColor: colors.line },
  ikon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  satirBaslik: { fontSize: 15, color: colors.text.primary },

  ayar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 17, justifyContent: 'space-between' },
  ayarBaslik: { fontSize: 16, fontWeight: '600', color: colors.text.primary },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.background.card, overflow: 'hidden', marginTop: 4 },
  barDolu: { height: '100%', borderRadius: 3 },
});
