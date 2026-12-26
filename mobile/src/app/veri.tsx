import { t, YEREL } from '@/i18n';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { hataMetni } from '@/api/istemci';
import { type ModelIzleme, type SistemDurumu, sistemApi } from '@/api/sistem';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { PerformansGrafik } from '@/components/performans-grafik';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { ActivityIndicator } from '@/components/yukleniyor';
import { colors, radius, spacing } from '@/theme';

// UC-36: Veri güncelliği ve kaynağı · İP8 canlı izleme — backend: /api/v1/sistem/durum ve /api/v1/sistem/model-izleme
// Sistem tasarımı, çok renkli: her bölümün kendi rengi var (kaynaklar mavi, güncelleme yeşil, canlı model mor, model sarı).
const MAVI = '#38BDF8';
const YESIL = '#34D399';
const MOR = '#C084FC';
const SARI = '#FBBF24';
const KIRMIZI = '#F87171';
const R = renkler(MOR, '#9333EA', '#1E0533', '#E9D5FF');
const S = stiller(R);
const CIZGI = [MOR, MAVI, SARI]; // karşılaştırılan yöntemlerin renkleri

const hx = (h: string, o: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${o})`;
};
const tarih = (s: string | null) => (s ? new Date(s).toLocaleString(YEREL, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const gunYaz = (s: string) => new Date(s).toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });
const pct = (v: number) => `${v >= 0 ? '+' : '−'}%${Math.abs(v * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;

// Karşılaştırılan yöntemlerin kullanıcıya görünen adları (teknik adlar backend'de kalır)
const sadeAd = (ad: string) =>
  ad.startsWith('Markowitz') ? t('Yapay zeka modeli') : ad.startsWith('1/N') ? t('Eşit böl') : ad.startsWith('XU100') ? t('Sadece borsa') : ad.split(' (')[0];

// Kaynak durumu → renk, ikon, kısa yazı
const durumu = (d: string) =>
  d === 'ok' || d === 'partial'
    ? { renk: YESIL, ikon: 'checkmark-circle' as IkonAdi, yazi: t('Güncel') }
    : d === 'ertelendi'
      ? { renk: colors.text.secondary, ikon: 'pause-circle' as IkonAdi, yazi: t('Kapalı') }
      : { renk: SARI, ikon: 'time' as IkonAdi, yazi: t('Gecikti') };

function Bolum({ renk, children }: { renk: string; children: string }) {
  return <Text style={[S.bolum, { color: renk }]}>{children}</Text>;
}

export default function DataScreen() {
  const [d, setD] = useState<SistemDurumu | null>(null);
  const [iz, setIz] = useState<ModelIzleme | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      setHata(null);
      sistemApi.durum().then(setD, (e) => setHata(hataMetni(e)));
      sistemApi.modelIzleme().then(setIz, () => setIz({ durum: 'veri_yok' }));
    }, []),
  );
  const eski = d?.kaynaklar.filter((k) => k.durum === 'failed' || k.durum === 'yok') ?? [];
  const z = d?.zamanlayici.son;
  const basarili = z?.sonuc === 'basarili';

  return (
    <RenkliEkran r={R} baslik={t('Veri ve model')} alt={t('Yapay zeka neye bakıyor?')} isiklar={[MAVI, MOR, YESIL, SARI]}>
      {hata && <Text style={[S.hata, { textAlign: 'center' }]}>{hata}</Text>}
      {!d && !hata && <ActivityIndicator color={MOR} style={{ marginVertical: spacing.xl }} />}

      {d && (
        <>
          {/* ── GENEL DURUM ── */}
          <View style={[S.kart, st.hero, { borderColor: hx(eski.length ? SARI : YESIL, 0.3) }]}>
            <View style={[st.heroIsik, { backgroundColor: eski.length ? SARI : YESIL }]} pointerEvents="none" />
            <View style={[st.heroIkon, { backgroundColor: hx(eski.length ? SARI : YESIL, 0.16) }]}>
              <Ikon name={eski.length ? 'warning' : 'checkmark-circle'} size={26} color={eski.length ? SARI : YESIL} />
            </View>
            <Text style={st.heroBaslik}>{eski.length ? t('{a} gecikti', { a: eski.map((s) => s.ad).join(', ') }) : t('Veriler güncel')}</Text>
            <Text style={[S.caption, { textAlign: 'center' }]}>
              {eski.length ? t('Öneriler son bilinen değerlerle hesaplanıyor.') : t('Fiyatlar her gün 19:15\'te kendiliğinden yenilenir.')}
            </Text>
          </View>

          {/* ── VERİ KAYNAKLARI ── */}
          <Bolum renk={MAVI}>{t('Veri kaynakları')}</Bolum>
          <View style={[S.kart, { borderColor: hx(MAVI, 0.18), paddingVertical: spacing.xs, gap: 0 }]}>
            {d.kaynaklar.map((k, i) => {
              const dr = durumu(k.durum);
              return (
                <View key={k.ad} style={[st.kaynak, i > 0 && S.ayrac]}>
                  <View style={[st.ikonDaire, { backgroundColor: hx(dr.renk === colors.text.secondary ? '#94A3B8' : dr.renk, 0.14) }]}>
                    <Ikon name={dr.ikon} size={18} color={dr.renk} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={S.rowBetween}>
                      <Text style={st.ad}>{k.ad}</Text>
                      <Text style={[st.durumYazi, { color: dr.renk }]}>{dr.yazi}</Text>
                    </View>
                    <Text style={S.caption} numberOfLines={1}>
                      {k.kaynak}
                      {k.guncelleme ? ` · ${tarih(k.guncelleme)}` : ''}
                    </Text>
                    {k.tamlik != null && (
                      <View style={st.tamlikSatir}>
                        <View style={st.iz}>
                          <View style={[st.dolu, { width: `${k.tamlik}%`, backgroundColor: k.tamlik >= 98 ? MAVI : SARI }]} />
                        </View>
                        <Text style={[st.tamlikYazi, { color: k.tamlik >= 98 ? MAVI : SARI }]}>%{k.tamlik.toLocaleString(YEREL)}</Text>
                      </View>
                    )}
                    {k.tamlik != null && <Text style={st.kucuk}>{t('Bugün fiyatı gelen varlıklar')}</Text>}
                    {k.not_ && k.tamlik == null && <Text style={st.kucuk}>{k.not_}</Text>}
                  </View>
                </View>
              );
            })}
          </View>

          {/* ── GÜNLÜK GÜNCELLEME ── */}
          <Bolum renk={YESIL}>{t('Günlük güncelleme')}</Bolum>
          <View style={st.izgara}>
            {[
              { ad: t('Son çalışma'), deger: z ? tarih(z.baslangic) : t('Henüz yok'), alt: z ? (basarili ? t('başarılı') : z.sonuc) : '', renk: z && !basarili ? KIRMIZI : YESIL, ikon: 'refresh' as IkonAdi },
              { ad: t('Süre'), deger: z ? `${Math.floor(z.sure_sn / 60)} dk ${Math.round(z.sure_sn % 60)} sn` : '—', alt: '', renk: MAVI, ikon: 'time' as IkonAdi },
              {
                ad: t('Son 7 gün'),
                deger: `${d.zamanlayici.son_7_basarili}/${d.zamanlayici.son_7}`,
                alt: t('başarılı'),
                renk: d.zamanlayici.son_7_basarili === d.zamanlayici.son_7 ? YESIL : SARI,
                ikon: 'calendar' as IkonAdi,
              },
              {
                ad: t('Sunucu'),
                deger: d.api.p95_ms != null ? `${Math.round(d.api.p95_ms)} ms` : t('{a} istek', { a: d.api.istek }),
                alt: d.api.hata_orani != null ? t('hata %{a}', { a: (d.api.hata_orani * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 }) }) : t('son 24 saat'),
                renk: MOR,
                ikon: 'pulse' as IkonAdi,
              },
            ].map((x) => (
              <View key={x.ad} style={[S.ic, st.kutu, { borderColor: hx(x.renk, 0.25) }]}>
                <View style={S.rowBetween}>
                  <Text style={S.caption}>{x.ad}</Text>
                  <Ikon name={x.ikon} size={14} color={x.renk} />
                </View>
                <Text style={st.kutuDeger} numberOfLines={1} adjustsFontSizeToFit>{x.deger}</Text>
                {x.alt ? <Text style={[st.kucuk, { color: x.renk }]}>{x.alt}</Text> : null}
              </View>
            ))}
          </View>
        </>
      )}

      {/* ── CANLI MODEL ── */}
      {iz && (
        <>
          <Bolum renk={MOR}>{t('Model canlıda nasıl gidiyor?')}</Bolum>
          <View style={[S.kart, { borderColor: hx(MOR, 0.2) }]}>
            {iz.durum === 'ok' ? (
              <>
                <Text style={S.caption}>{t('{a}’dan beri · {b} gün. Modelin daha önce hiç görmediği veri.', { a: gunYaz(iz.baslangic), b: iz.gun })}</Text>
                <PerformansGrafik
                  gunler={iz.gunler}
                  seriler={Object.entries(iz.modeller).map(([ad, m], i) => ({ ad: sadeAd(ad), degerler: m.seri.map((v) => v * 100), renk: CIZGI[i % CIZGI.length], kesikli: i > 0 && ad.startsWith('1/N') }))}
                />
                <View style={st.uclu}>
                  {Object.entries(iz.modeller).map(([ad, m], i) => {
                    const c = CIZGI[i % CIZGI.length];
                    return (
                      <View key={ad} style={[S.ic, st.yontem, { borderColor: hx(c, 0.3) }]}>
                        <View style={st.row}>
                          <View style={[st.nokta, { backgroundColor: c }]} />
                          <Text style={st.yontemAd} numberOfLines={1}>{sadeAd(ad)}</Text>
                        </View>
                        <Text style={[st.kutuDeger, { color: m.TL.getiri >= 0 ? YESIL : KIRMIZI }]}>{pct(m.TL.getiri)}</Text>
                        {m.USD && <Text style={st.kucuk}>dolarla {pct(m.USD.getiri)}</Text>}
                      </View>
                    );
                  })}
                </View>
                <Text style={[st.kucuk, { textAlign: 'center' }]}>{t('Ayda bir yeniden dağıtılır, masraf dahil. Geçmiş sonuçlar garanti değildir.')}</Text>
              </>
            ) : (
              <View style={st.bos}>
                <Ikon name="time" size={20} color={MOR} />
                <Text style={[S.caption, { flex: 1 }]}>{iz.aciklama ?? t('Henüz hesaplanmadı. İlk günlük güncellemeden sonra burada görünür.')}</Text>
              </View>
            )}
          </View>
        </>
      )}

      {/* ── MODEL ── */}
      {d?.model && (
        <>
          <Bolum renk={SARI}>{t('Model')}</Bolum>
          <View style={[S.kart, { borderColor: hx(SARI, 0.2) }]}>
            <View style={st.modelUst}>
              <View style={[st.ikonDaire, { width: 44, height: 44, borderRadius: 22, backgroundColor: hx(SARI, 0.15) }]}>
                <Ikon name="sparkles" size={20} color={SARI} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.ad}>{d.model.ad ?? t('Yayındaki model')}</Text>
                <View style={[S.hap, { backgroundColor: hx(SARI, 0.14), marginTop: 4 }]}>
                  <Text style={[S.hapText, { color: SARI }]}>{t('Sürüm {a}', { a: d.model.surum })}</Text>
                </View>
              </View>
            </View>
            <View style={st.ikili}>
              <View style={[S.ic, { flex: 1 }]}>
                <Text style={S.caption}>{t('Doğrulandı')}</Text>
                <Text style={st.kutuDeger}>{new Date(d.model.egitim).toLocaleDateString(YEREL)}</Text>
              </View>
              <View style={[S.ic, { flex: 1 }]}>
                <Text style={S.caption}>{t('Son verisi')}</Text>
                <Text style={st.kutuDeger}>{new Date(d.model.veri_sonu).toLocaleDateString(YEREL)}</Text>
              </View>
            </View>
            <Text style={st.kucuk}>{t('Her öneride son 1 yılın fiyatlarına bakar.')}</Text>
          </View>
        </>
      )}
    </RenkliEkran>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hero: { alignItems: 'center', paddingVertical: spacing.lg, overflow: 'hidden', gap: 6 },
  heroIsik: { position: 'absolute', top: -100, width: 240, height: 240, borderRadius: 120, opacity: 0.12 },
  heroIkon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  heroBaslik: { fontSize: 20, fontWeight: '800', color: colors.text.primary, textAlign: 'center' },
  kaynak: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
  ikonDaire: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  ad: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  durumYazi: { fontSize: 12, fontWeight: '800' },
  tamlikSatir: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  iz: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  dolu: { height: 6, borderRadius: 3 },
  tamlikYazi: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kucuk: { fontSize: 11, color: colors.text.secondary },
  izgara: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kutu: { width: '48%', flexGrow: 1 },
  kutuDeger: { fontSize: 16, fontWeight: '800', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  uclu: { flexDirection: 'row', gap: spacing.sm },
  yontem: { flex: 1 },
  yontemAd: { flex: 1, fontSize: 11, fontWeight: '700', color: colors.text.secondary },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  bos: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.md },
  modelUst: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ikili: { flexDirection: 'row', gap: spacing.sm },
});
