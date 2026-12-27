import { t as tx, YEREL } from '@/i18n';
import { Ikon, KUTUSUZ } from '@/components/ikon';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hedefApi } from '@/api/hedef';
import { hataMetni } from '@/api/istemci';
import { kimlikApi } from '@/api/kimlik';
import { GoalSheet, addMonths } from '@/components/hedef-sheet';
import { Kutlama, kutlanacak } from '@/components/kutlama';
import { HedefCubuk } from '@/components/hedef-cubuk';
import { H, SARI, useHedefZemini } from '@/components/hedef-renk';
import { RenkliEkran, renkler } from '@/components/renkli-ekran';
import { Notice } from '@/components/notice';
import { type Goal, TODAY_YM } from '@/data/mock';
import { karanlik, radius, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';
import { goalStats } from '@/utils/goals';

// Sayfa kabuğu: turuncu; ışıklar turuncu + sarı
const R = renkler('#FB923C', '#EA580C', '#2A1204', '#FED7AA');

// UC-08 · FR-019 / FR-020 / FR-021
export default function GoalsScreen() {
  useHedefZemini();
  const [goals, setGoals] = useState<Goal[] | null>(null); // null: yükleniyor
  const [hata, setHata] = useState<string | null>(null);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [kutla, setKutla] = useState<Goal | null>(null);
  const [ad, setAd] = useState<string | null>(null);
  const [tamamGoster, setTamamGoster] = useState(false);
  const [aylik, setAylik] = useState<number[]>([]); // son 8 ay eklenen para

  const guncelle = (yeni: Goal[]) => {
    setGoals(yeni);
    setKutla(kutlanacak(yeni));
  };
  const yukle = useCallback(() => {
    setHata(null);
    hedefApi.listele().then(guncelle, (e) => setHata(hataMetni(e)));
    hedefApi.aylik().then((a) => setAylik(a.map((x) => x.tutar)), () => setAylik([]));
    kimlikApi.ben().then((b) => setAd(b.ad_soyad.split(' ')[0]), () => setAd(null));
  }, []);
  useFocusEffect(yukle);

  if (!goals) {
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

  const stats = goals.map(goalStats);
  const aktifler = goals.map((g, i) => ({ g, s: stats[i] })).filter((x) => !x.s.done);
  const bitenler = goals.map((g, i) => ({ g, s: stats[i] })).filter((x) => x.s.done);
  const toplam = goals.reduce((t, g) => t + g.saved, 0);
  const buAy = aylik[aylik.length - 1] ?? 0; // bu ay hedeflere eklenen para

  // Sıradaki otomatik ödeme (en yakın tarih)
  const otomatikler = aktifler.filter(({ g }) => g.auto && !g.portfolio);
  const ilkTarih = otomatikler.map(({ g }) => g.auto!.next).sort()[0];
  const siradaki = otomatikler.filter(({ g }) => g.auto!.next === ilkTarih);
  // Planın en çok gerisinde kalan hedef
  const geride = aktifler
    .filter(({ g, s }) => !g.portfolio && !s.onTrack)
    .map(({ g, s }) => ({ g, eksik: Math.round(g.target * s.expected - g.saved) }))
    .filter((x) => x.eksik > 0)
    .sort((a, b) => b.eksik - a.eksik)[0];

  const openNew = () =>
    setEditing({ id: '', name: '', icon: 'star', target: 100000, saved: 0, due: addMonths(TODAY_YM, 24), created: TODAY_YM });
  const ac = (g: Goal) => router.push({ pathname: '/hedef/[id]', params: { id: g.id } });
  const liste = tamamGoster ? bitenler : aktifler;

  return (
    <>
      <RenkliEkran r={R} isiklar={[H.turuncu, SARI]} baslik={tx('Hedeflerim')} alt={ad ? tx('Merhaba {a}', { a: ad }) : undefined}>
          <Text style={styles.baslik}>
            {tx('Hedeflerine bugün')} <Text style={{ color: H.turuncu }}>bir</Text> <Text style={{ color: SARI }}>{tx('adım')}</Text> {tx('daha yaklaş')}
          </Text>

          {/* ── Toplam birikim ── */}
          <View style={[styles.kart, { alignItems: 'center', paddingVertical: spacing.lg }]}>
            <View style={styles.hap}>
              <Text style={styles.hapText}>{tx('TOPLAM BİRİKİM')}</Text>
            </View>
            <Text style={styles.toplamTutar}>{formatTL0(toplam)}</Text>
            {buAy > 0 && (
              <View style={[styles.buAy, { backgroundColor: 'rgba(250,204,21,0.12)' }]}>
                <Text style={[styles.buAyText, { color: SARI }]}>Bu ay +{formatTL0(buAy)}</Text>
              </View>
            )}
            {goals.length > 0 && (
              <View style={{ alignSelf: 'stretch', gap: 6, marginTop: spacing.xs }}>
                <HedefCubuk oran={goals.reduce((t, g) => t + Math.min(g.saved, g.target), 0) / Math.max(1, goals.reduce((t, g) => t + g.target, 0))} yukseklik={8} />
                <Text style={[styles.etiket, { textAlign: 'center' }]}>Tüm hedeflerinin %{Math.round((goals.reduce((t, g) => t + Math.min(g.saved, g.target), 0) / Math.max(1, goals.reduce((t, g) => t + g.target, 0))) * 100)}'i birikti</Text>
              </View>
            )}
          </View>

          {/* ── Sıradaki ödeme ── */}
          {siradaki.length > 0 && (
            <View style={styles.kart}>
              <View style={styles.satirArasi}>
                <Text style={styles.etiket}>{tx('Sıradaki otomatik ödeme')}</Text>
                <Text style={styles.etiket}>{new Date(ilkTarih).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' })}</Text>
              </View>
              {siradaki.map(({ g }) => (
                <View key={g.id} style={styles.satirArasi}>
                  <Text style={styles.ad} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text style={styles.tutar}>{formatTL0(g.auto!.amount)}</Text>
                </View>
              ))}
            </View>
          )}

          {/* ── Geride kalan hedef ── */}
          {geride && (
            <View style={[styles.kart, { backgroundColor: H.turuncuAcik, borderColor: 'transparent' }]}>
              <Text style={styles.ad}>{tx('{a} hedefi planın {b} gerisinde.', { a: geride.g.name, b: formatTL0(geride.eksik) })}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Pressable style={[styles.siyahBtn, { flex: 1, height: 42 }]} onPress={() => router.push({ pathname: '/hedef/ekle', params: { id: geride.g.id } })}>
                  <Text style={styles.siyahBtnText}>{tx('Para ekle')}</Text>
                </Pressable>
                <Pressable style={[styles.beyazBtn, { flex: 1 }]} onPress={() => setEditing(geride.g)}>
                  <Text style={styles.beyazBtnText}>{tx('Planı güncelle')}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* ── Hedefler ── */}
          <View style={styles.kart}>
            <View style={styles.satirArasi}>
              <Text style={styles.kartBaslik}>{tamamGoster ? tx('Tamamlanan hedeflerin') : tx('Aktif hedeflerin')}</Text>
              {bitenler.length > 0 && (
                <Pressable onPress={() => setTamamGoster(!tamamGoster)} hitSlop={8}>
                  <Text style={[styles.etiket, { color: H.turuncu, fontWeight: '700' }]}>{tamamGoster ? tx('Aktifler') : tx('Tamamlanan ({a})', { a: bitenler.length })}</Text>
                </Pressable>
              )}
            </View>
            {liste.length === 0 && <Text style={[styles.etiket, { paddingVertical: spacing.md }]}>{tamamGoster ? tx('Tamamlanan hedef yok.') : tx('Henüz hedef yok. + ile ekle.')}</Text>}
            {liste.map(({ g, s }, i) => (
              <Pressable key={g.id} style={({ pressed }) => [styles.hedef, i > 0 && styles.ayrac, pressed && { opacity: 0.6 }]} onPress={() => ac(g)}>
                <View style={styles.hedefUst}>
                  <View style={[styles.simge, KUTUSUZ, { backgroundColor: i % 2 ? 'rgba(250,204,21,0.12)' : H.turuncuAcik }]}>
                    <Ikon name={g.icon} size={20} color={i % 2 ? SARI : H.turuncu} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ad} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={[styles.etiket, !s.done && !s.onTrack && { color: H.kirmizi }]}>
                      {s.done ? tx('Tamamlandı') : g.portfolio ? tx('Portföy: {a}', { a: g.portfolio.name }) : !s.onTrack ? tx('Planın gerisinde') : tx('{a} ay kaldı', { a: s.left })}
                    </Text>
                  </View>
                  <Ikon name="chevron-forward" size={18} color={H.ikinci} />
                </View>
                <View style={styles.satirArasi}>
                  <Text style={styles.tutar}>
                    {formatTL0(g.saved)} <Text style={styles.hedefTutar}>/ {formatTL0(g.target)}</Text>
                  </Text>
                  <View style={styles.yuzde}>
                    <Text style={[styles.yuzdeText, s.done && { color: SARI }]}>%{Math.round(s.progress * 100)}</Text>
                  </View>
                </View>
                <HedefCubuk oran={s.progress} />
              </Pressable>
            ))}
          </View>
      </RenkliEkran>

      {/* ── Yeni hedef: sağ altta parlayan turuncu yuvarlak buton ── */}
      <Pressable style={styles.fab} onPress={openNew} accessibilityLabel={tx('Yeni hedef')}>
        <Ikon name="add" size={28} color={H.siyahUstu} />
      </Pressable>

      <Kutlama hedef={kutla} onKapat={() => setKutla(null)} />
      <GoalSheet
        key={editing ? editing.id || 'new' : 'none'}
        goal={editing}
        onClose={() => setEditing(null)}
        onSave={async (g) => {
          guncelle(await (g.id ? hedefApi.degistir(g) : hedefApi.olustur(g)));
          setEditing(null);
        }}
        onDelete={async (id) => {
          guncelle(await hedefApi.sil(id));
          setEditing(null);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: H.zemin },
  ust: { flexDirection: 'row' },
  geri: { width: 44, height: 44, borderRadius: 22, backgroundColor: H.kart, alignItems: 'center', justifyContent: 'center' },
  selam: { fontSize: 15, color: H.ikinci },
  baslik: { fontSize: 26, lineHeight: 33, fontWeight: '700', color: H.yazi, letterSpacing: -0.5 },
  hap: { backgroundColor: H.turuncuAcik, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  hapText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: R.VURGU_ACIK },
  toplam: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: H.kart, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: H.kenar },
  toplamCizgi: { width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: H.turuncu },
  toplamTutar: { fontSize: 38, fontWeight: '800', color: H.yazi, letterSpacing: -0.5 },
  buAy: { backgroundColor: H.turuncuAcik, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  buAyText: { fontSize: 12, fontWeight: '600', color: H.turuncu },
  kart: { backgroundColor: H.kart, borderRadius: 22, padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderColor: H.kenar },
  kartBaslik: { fontSize: 16, fontWeight: '500', color: H.yazi },
  satirArasi: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  etiket: { fontSize: 13, color: H.ikinci },
  ad: { flex: 1, fontSize: 15, fontWeight: '500', color: H.yazi },
  tutar: { fontSize: 14, fontWeight: '500', color: H.yazi },
  hedefTutar: { fontSize: 13, fontWeight: '400', color: H.ikinci },
  hedef: { gap: 8, paddingVertical: spacing.sm + 2 },
  ayrac: { borderTopWidth: 1, borderTopColor: H.cizgi },
  hedefUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  simge: { width: 42, height: 42, borderRadius: 21, backgroundColor: H.simgeZemin, alignItems: 'center', justifyContent: 'center' },
  yuzde: { borderRadius: radius.full, borderWidth: 1, borderColor: H.kenar, paddingHorizontal: 8, paddingVertical: 2 },
  yuzdeText: { fontSize: 12, color: H.ikinci },
  cubuk: { height: 6, borderRadius: 4, backgroundColor: H.iz, overflow: 'hidden' },
  dolu: { height: 6, borderRadius: 3, backgroundColor: H.turuncu },
  fab: { position: 'absolute', right: spacing.lg, bottom: spacing.xl, width: 58, height: 58, borderRadius: 29, backgroundColor: H.siyah, alignItems: 'center', justifyContent: 'center', shadowColor: H.siyah, shadowOpacity: karanlik ? 0.6 : 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 4 } },
  siyahBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: H.siyah, borderRadius: radius.full, height: 52 },
  siyahBtnText: { color: H.siyahUstu, fontWeight: '800', fontSize: 15 },
  beyazBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 1, borderColor: H.kenar, borderRadius: radius.full, height: 42 },
  beyazBtnText: { color: H.yazi, fontWeight: '600', fontSize: 14 },
});
