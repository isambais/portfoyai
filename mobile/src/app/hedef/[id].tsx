// Hedef detayı — sistem tasarımı (turuncu + sarı): büyük tutar kartı, turuncudan sarıya çubuk, işlem butonları,
// bilgi satırları ve açılır geçmiş listesi. UC-08 · FR-019–021
import { t as tx, YEREL } from '@/i18n';
import { Ikon, type IkonAdi, KUTUSUZ } from '@/components/ikon';
import { router, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { UyariAlani } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hedefApi, type HareketTuru, type HedefDetayi, type HedefHareketi } from '@/api/hedef';
import { hataMetni } from '@/api/istemci';
import { HedefCubuk } from '@/components/hedef-cubuk';
import { H, SARI, useHedefZemini } from '@/components/hedef-renk';
import { RenkliEkran, renkler } from '@/components/renkli-ekran';
import { addMonths, GoalSheet } from '@/components/hedef-sheet';
import { Kutlama, kutlanacak } from '@/components/kutlama';
import { Notice } from '@/components/notice';
import { type Goal, TODAY_YM } from '@/data/mock';
import { karanlik, radius, spacing } from '@/theme';

const R = renkler('#FB923C', '#EA580C', '#2A1204', '#FED7AA');
import { formatTL0 } from '@/utils/format';
import { goalStats, monthsBetween, ymText } from '@/utils/goals';

const GUN = 24 * 3600 * 1000;
const TUR: Record<HareketTuru, { ad: string; simge: IkonAdi }> = {
  baslangic: { ad: tx('Açılış bakiyesi'), simge: 'flag-outline' },
  ekleme: { ad: tx('Para yatırma'), simge: 'arrow-down' },
  cekme: { ad: tx('Para çekme'), simge: 'arrow-up' },
  otomatik: { ad: tx('Otomatik birikim'), simge: 'repeat' },
  duzeltme: { ad: tx('Bakiye düzeltme'), simge: 'create-outline' },
};
const tarihMetni = (iso: string) => new Date(iso).toLocaleDateString(YEREL, { day: 'numeric', month: 'short', year: 'numeric' });
const saatMetni = (iso: string) => new Date(iso).toLocaleTimeString(YEREL, { hour: '2-digit', minute: '2-digit' });
const isaretli = (n: number) => `${n > 0 ? '+' : '−'}${formatTL0(Math.abs(n))}`;

// Bu hızla ne zaman biter? Son 90 günün net birikimi (açılış hariç) aylığa çevrilir; hareket yoksa otomatik tutar.
function tahmin(g: Goal, hareketler: HedefHareketi[]): number | null {
  const simdi = Date.now();
  const son = hareketler.filter((h) => h.tur !== 'baslangic' && simdi - new Date(h.tarih).getTime() <= 90 * GUN);
  const ilk = hareketler.length ? new Date(hareketler[hareketler.length - 1].tarih).getTime() : simdi;
  const gunSayisi = Math.min(90, Math.max(30, (simdi - ilk) / GUN));
  let hiz = son.reduce((t, h) => t + h.tutar, 0) / (gunSayisi / 30);
  if (hiz <= 0 && g.auto) hiz = g.auto.amount;
  return hiz > 0 ? Math.ceil(Math.max(0, g.target - g.saved) / hiz) : null;
}

export default function HedefDetay() {
  useHedefZemini();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<HedefDetayi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'oto' | 'duzenle' | null>(null);
  const [kutla, setKutla] = useState<Goal | null>(null);
  const [acik, setAcik] = useState<string | null>(null); // açılan geçmiş satırı

  const goster = (x: HedefDetayi) => {
    setD(x);
    setKutla(kutlanacak([x.hedef]));
  };
  const yukle = useCallback(() => {
    setHata(null);
    hedefApi.detay(id).then(goster, (e) => setHata(hataMetni(e)));
  }, [id]);
  useFocusEffect(yukle);

  if (!d) {
    return (
      <View style={[styles.screen, { justifyContent: 'center', padding: spacing.lg }]}>
        {hata ? (
          <View style={{ gap: spacing.md }}>
            <Notice variant="danger" message={hata} />
            <Pressable style={styles.siyahBtn} onPress={yukle}>
              <Text style={styles.siyahBtnText}>{tx('Tekrar dene')}</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={H.turuncu} />
        )}
      </View>
    );
  }

  const g = d.hedef;
  const s = goalStats(g);
  const fark = g.saved - g.target * s.expected;
  const ay = s.done ? null : tahmin(g, d.hareketler);
  const bitis = ay != null ? addMonths(TODAY_YM, ay) : null;
  const gecikme = bitis ? monthsBetween(g.due, bitis) : 0;
  const [tam, kurus] = new Intl.NumberFormat(YEREL, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(g.saved).split(',');

  const islemler: { ad: string; simge: IkonAdi; onPress: () => void; kapali?: boolean }[] = g.portfolio
    ? [{ ad: tx('Düzenle'), simge: 'create-outline', onPress: () => setSheet('duzenle') }]
    : [
        { ad: tx('Para ekle'), simge: 'add', onPress: () => router.push({ pathname: '/hedef/ekle', params: { id: g.id } }) },
        { ad: tx('Para çek'), simge: 'arrow-up', onPress: () => router.push({ pathname: '/hedef/ekle', params: { id: g.id, tur: 'cek' } }), kapali: g.saved <= 0 },
        { ad: tx('Otomatik'), simge: 'repeat', onPress: () => setSheet('oto') },
      ];

  const duzenleBtn = (
    <Pressable style={styles.yuvarlak} onPress={() => setSheet('duzenle')} accessibilityLabel={tx('Düzenle')} hitSlop={6}>
      <Ikon name="create-outline" size={18} color={R.VURGU_ACIK} />
    </Pressable>
  );

  return (
    <>
      <RenkliEkran r={R} isiklar={[H.turuncu, SARI]} baslik={tx('Hedef detayı')} alt={g.name} sag={duzenleBtn}>
          {/* ── Tutar kartı ── */}
          <View style={[styles.kart, styles.ustKart]}>
            <View style={styles.simgeKutu}>
              <Ikon name={g.icon} size={22} color={H.turuncu} />
            </View>
            <Text style={styles.ad}>{g.name}</Text>
            <View style={styles.hap}>
              <Text style={styles.hapText}>
                {(s.done ? tx('Tamamlandı') : g.portfolio ? tx('Portföy: {a}', { a: g.portfolio.name }) : tx('{a} · {b} ay kaldı', { a: ymText(g.due), b: s.left })).toLocaleUpperCase(YEREL)}
              </Text>
            </View>
            <Text style={styles.tutar}>
              {tam}
              <Text style={styles.kurus}>,{kurus} TL</Text>
            </Text>
            <View style={styles.hedefSatir}>
              <Text style={styles.etiket}>Hedef: {formatTL0(g.target)}</Text>
              <Text style={[styles.etiket, { color: SARI, fontWeight: '800' }]}>%{Math.round(s.progress * 100)}</Text>
            </View>
            <HedefCubuk oran={s.progress} yukseklik={10} />
          </View>

          {/* ── İşlemler (tek kart) ── */}
          <View style={[styles.kart, styles.islemler]}>
            {islemler.map((x, i) => (
              <Pressable key={x.ad} style={[styles.islem, x.kapali && { opacity: 0.35 }]} disabled={x.kapali} onPress={x.onPress}>
                <View style={[styles.islemDaire, { backgroundColor: i % 2 ? 'rgba(250,204,21,0.12)' : H.turuncuAcik }]}>
                  <Ikon name={x.simge} size={20} color={i % 2 ? SARI : H.turuncu} />
                </View>
                <Text style={styles.islemAd}>{x.ad}</Text>
              </Pressable>
            ))}
          </View>

          <>
            {/* ── Bilgiler ── */}
            {!s.done && <Text style={styles.bolum}>{tx('Plan')}</Text>}
            {!s.done && (
              <View style={styles.kart}>
                <Bilgi etiket={tx('Kalan')} deger={formatTL0(Math.max(0, g.target - g.saved))} />
                <Bilgi etiket={tx('Aylık gereken')} deger={formatTL0(s.monthly)} />
                <Bilgi
                  etiket={tx('Durum')}
                  deger={fark >= 0 ? tx('Planın önünde') : tx('Planın gerisinde ({a})', { a: formatTL0(-fark) })}
                  renk={fark >= 0 ? H.yesil : H.kirmizi}
                />
                <Bilgi etiket={tx('Tahmini bitiş')} deger={bitis ? ymText(bitis) : '—'} renk={bitis && gecikme > 0 ? H.kirmizi : undefined} />
                <Bilgi etiket={tx('Enflasyonla tutar')} deger={formatTL0(s.futureCost)} />
                {!g.portfolio && (
                  <Bilgi etiket={tx('Otomatik birikim')} deger={g.auto ? tx('Her ayın {a}\'i · {b}', { a: g.auto.day, b: formatTL0(g.auto.amount) }) : tx('Kapalı')} onPress={() => setSheet('oto')} />
                )}
                <Bilgi
                  etiket={tx('Birikim seçenekleri')}
                  deger={tx('Karşılaştır')}
                  renk={SARI}
                  son
                  onPress={() =>
                    router.push({
                      pathname: '/arac/nerede',
                      params: { baslangic: String(Math.round(g.saved)), aylik: String(Math.round(s.monthly)), yil: String(Math.max(1, Math.ceil(s.left / 12))) },
                    })
                  }
                />
              </View>
            )}

            {/* ── Geçmiş ── */}
            <Text style={styles.bolum}>{tx('Geçmiş')}</Text>
            <View style={styles.kart}>
              {d.hareketler.length === 0 && <Text style={[styles.etiket, { paddingVertical: spacing.sm }]}>{tx('Hareket yok.')}</Text>}
              {d.hareketler.map((h, i) => {
                const arti = h.tutar > 0;
                const ac = acik === h.id;
                return (
                  <Pressable key={h.id} style={[styles.hareket, i > 0 && styles.ayrac]} onPress={() => setAcik(ac ? null : h.id)}>
                    <View style={styles.hareketUst}>
                      <View style={[styles.hareketSimge, KUTUSUZ, { backgroundColor: arti ? 'rgba(74,222,128,0.12)' : H.turuncuAcik }]}>
                        <Ikon name={TUR[h.tur].simge} size={17} color={arti ? H.yesil : H.turuncu} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.hareketAd}>{TUR[h.tur].ad}</Text>
                        <Text style={styles.etiket}>{tarihMetni(h.tarih)}</Text>
                      </View>
                      <Text style={[styles.hareketTutar, { color: arti ? H.yesil : H.yazi }]}>{isaretli(h.tutar)}</Text>
                      <Ikon name={ac ? 'chevron-up' : 'chevron-down'} size={16} color={H.ikinci} />
                    </View>
                    {ac && (
                      <View style={styles.hareketDetay}>
                        <Detay etiket={tx('İşlem')} deger={TUR[h.tur].ad} />
                        <Detay etiket={tx('Tarih')} deger={`${tarihMetni(h.tarih)} · ${saatMetni(h.tarih)}`} />
                        <Detay etiket={tx('Durum')} deger={tx('Başarılı')} renk={H.yesil} />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </>
      </RenkliEkran>

      <Kutlama hedef={kutla} onKapat={() => setKutla(null)} />
      <OtoSheet
        visible={sheet === 'oto'}
        oto={g.auto ?? null}
        onClose={() => setSheet(null)}
        onKaydet={async (tutar, gun) => goster(await hedefApi.otomatikAc(g.id, tutar, gun))}
        onKapat={async () => goster(await hedefApi.otomatikKapat(g.id))}
      />
      <GoalSheet
        key={sheet === 'duzenle' ? 'acik' : 'kapali'}
        goal={sheet === 'duzenle' ? g : null}
        onClose={() => setSheet(null)}
        onSave={async (yeni) => {
          await hedefApi.degistir(yeni);
          setSheet(null);
          yukle();
        }}
        onDelete={async (hid) => {
          await hedefApi.sil(hid);
          setSheet(null);
          router.back();
        }}
      />
    </>
  );
}

function Bilgi({ etiket, deger, renk, son, onPress }: { etiket: string; deger: string; renk?: string; son?: boolean; onPress?: () => void }) {
  const icerik = (
    <>
      <Text style={styles.bilgiEtiket}>{etiket}</Text>
      <Text style={[styles.bilgiDeger, renk && { color: renk }]} numberOfLines={1}>
        {deger}
      </Text>
      {onPress && <Ikon name="chevron-forward" size={16} color={H.ikinci} />}
    </>
  );
  return onPress ? (
    <Pressable style={({ pressed }) => [styles.bilgi, !son && styles.ayracAlt, pressed && { opacity: 0.6 }]} onPress={onPress}>
      {icerik}
    </Pressable>
  ) : (
    <View style={[styles.bilgi, !son && styles.ayracAlt]}>{icerik}</View>
  );
}

function Detay({ etiket, deger, renk }: { etiket: string; deger: string; renk?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.etiket}>{etiket}</Text>
      <Text style={[styles.hareketAd, renk && { color: renk }]}>{deger}</Text>
    </View>
  );
}

// Otomatik birikim: aylık tutar + ödeme günü (1–28)
function OtoSheet({
  visible,
  oto,
  onClose,
  onKaydet,
  onKapat,
}: {
  visible: boolean;
  oto: Goal['auto'];
  onClose: () => void;
  onKaydet: (tutar: number, gun: number) => Promise<void>;
  onKapat: () => Promise<void>;
}) {
  const [tutar, setTutar] = useState('1000');
  const [gun, setGun] = useState(1);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setTutar(String(Math.round(oto?.amount ?? 1000)));
    setGun(oto?.day ?? 1);
    setHata(null);
  }, [visible]);
  const n = Number(tutar) || 0;
  const calis = async (fn: () => Promise<void>) => {
    setBusy(true);
    setHata(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setHata(hataMetni(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.perde} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.tutamak} />
        <Text style={styles.sheetBaslik}>{tx('Otomatik birikim')}</Text>
        <Text style={styles.etiket}>{tx('Her ay seçtiğin gün hedefe eklenir. Hedef tamamlanınca durur.')}</Text>
        <Text style={[styles.etiket, { marginTop: spacing.sm }]}>{tx('Aylık tutar')}</Text>
        <View style={styles.tutarKutu}>
          <TextInput
            style={styles.tutarGiris}
            value={n ? new Intl.NumberFormat(YEREL).format(n) : ''}
            onChangeText={(x) => setTutar(x.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={H.ikinci}
            accessibilityLabel={tx('Aylık tutar')}
          />
          <Text style={styles.tl}>TL</Text>
        </View>
        <Text style={[styles.etiket, { marginTop: spacing.sm }]}>{tx('Ödeme günü')}</Text>
        <View style={styles.adim}>
          <Pressable style={styles.adimBtn} onPress={() => setGun(Math.max(1, gun - 1))} accessibilityLabel={tx('Bir gün önce')}>
            <Ikon name="remove" size={20} color={H.yazi} />
          </Pressable>
          <Text style={styles.adimDeger}>{gun}</Text>
          <Pressable style={styles.adimBtn} onPress={() => setGun(Math.min(28, gun + 1))} accessibilityLabel={tx('Bir gün sonra')}>
            <Ikon name="add" size={20} color={H.yazi} />
          </Pressable>
        </View>
        {hata && <Notice variant="danger" message={hata} />}
        <Pressable style={[styles.siyahBtn, (n <= 0 || busy) && { opacity: 0.4 }]} disabled={n <= 0 || busy} onPress={() => calis(() => onKaydet(n, gun))}>
          {busy ? <ActivityIndicator color={H.siyahUstu} /> : <Text style={styles.siyahBtnText}>{oto ? tx('Kaydet') : tx('Başlat')}</Text>}
        </Pressable>
        {oto && (
          <Pressable style={{ alignItems: 'center', padding: spacing.sm }} disabled={busy} onPress={() => calis(onKapat)}>
            <Text style={{ fontWeight: '600', color: H.kirmizi }}>{tx('Otomatik birikimi durdur')}</Text>
          </Pressable>
        )}
      </View>
      <UyariAlani />
      </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: H.zemin },
  ustKart: { alignItems: 'center', paddingVertical: spacing.lg, gap: 6 },
  hap: { backgroundColor: H.turuncuAcik, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  hapText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: R.VURGU_ACIK },
  yuvarlak: { width: 38, height: 38, borderRadius: 19, backgroundColor: H.turuncuAcik, alignItems: 'center', justifyContent: 'center' },
  simgeKutu: { width: 52, height: 52, borderRadius: 26, backgroundColor: H.turuncuAcik, borderWidth: 1, borderColor: 'rgba(251,146,60,0.3)', alignItems: 'center', justifyContent: 'center' },
  ad: { fontSize: 16, fontWeight: '700', color: H.yazi },
  etiket: { fontSize: 13, color: H.ikinci },
  tutar: { fontSize: 40, fontWeight: '800', color: H.yazi, letterSpacing: -0.8, marginTop: spacing.xs },
  kurus: { fontSize: 20, fontWeight: '500', color: H.ikinci },
  hedefSatir: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: spacing.sm },
  islemler: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: spacing.md },
  islem: { flex: 1, alignItems: 'center', gap: 6 },
  islemDaire: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  islemAd: { fontSize: 12, fontWeight: '600', color: H.yazi },
  kart: { backgroundColor: H.kart, borderRadius: 22, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: H.kenar },
  bilgi: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 13 },
  bilgiEtiket: { flex: 1, fontSize: 14, color: H.ikinci },
  bilgiDeger: { fontSize: 14, fontWeight: '700', color: H.yazi, maxWidth: '62%' },
  ayracAlt: { borderBottomWidth: 1, borderBottomColor: H.cizgi },
  ayrac: { borderTopWidth: 1, borderTopColor: H.cizgi },
  bolum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: R.VURGU_ACIK, marginTop: spacing.sm, marginLeft: 4 },
  hareket: { paddingVertical: spacing.sm + 2, gap: spacing.sm },
  hareketUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hareketSimge: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  hareketAd: { fontSize: 14, fontWeight: '600', color: H.yazi },
  hareketTutar: { fontSize: 14, fontWeight: '800' },
  hareketDetay: { marginLeft: 46, gap: spacing.sm, paddingBottom: spacing.xs },
  siyahBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: H.siyah, borderRadius: radius.full, height: 52, shadowColor: H.siyah, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  siyahBtnText: { color: H.siyahUstu, fontWeight: '800', fontSize: 15 },
  perde: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: H.kart, borderWidth: 1, borderColor: H.kenar, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: spacing.lg, paddingBottom: spacing.xl * 1.5, gap: spacing.xs },
  tutamak: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginBottom: spacing.sm },
  sheetBaslik: { fontSize: 20, fontWeight: '700', color: H.yazi },
  tutarKutu: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: H.tus, borderRadius: 16, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: H.kenar },
  tutarGiris: { flex: 1, fontSize: 24, fontWeight: '700', color: H.yazi, paddingVertical: 12, outlineWidth: 0 },
  tl: { fontSize: 16, color: H.ikinci },
  adim: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg, marginBottom: spacing.sm },
  adimBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: H.turuncuAcik, alignItems: 'center', justifyContent: 'center' },
  adimDeger: { fontSize: 26, fontWeight: '800', color: SARI, minWidth: 44, textAlign: 'center' },
});
