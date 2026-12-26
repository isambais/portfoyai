import { t, YEREL } from '@/i18n';
import { Ikon } from '@/components/ikon';
import { Directory } from 'expo-file-system';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { bildirimApi, type BildirimAyarlari } from '@/api/bildirim';
import { hataMetni } from '@/api/istemci';
import { type AylikRapor, type DisaAktarDonem, type OneCikan, raporApi } from '@/api/rapor';
import { AssetLogo } from '@/components/asset-logo';
import { PressScale } from '@/components/motion';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, karanlik, spacing } from '@/theme';
import { formatTL0 } from '@/utils/format';

// Raporlarım (FR-051 / FR-052 / FR-117) — sistem tasarımı, mercan rengi: ortada büyük getiri kartı,
// altında karşılaştırma, AI kararları, öne çıkanlar ve geçmiş aylar. Veriler backend'den (raporlar.py).
const R = renkler('#FB7185', '#E11D48', '#2A0710', '#FECDD3');
const S = stiller(R);
const YES = karanlik ? '#4ADE80' : colors.positive.text;
const KIR = karanlik ? '#F87171' : colors.negative.text;
const SARI = karanlik ? '#FBBF24' : colors.warning.text;

const AYLAR = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const ayAdi = (ay: string) => {
  const [y, m] = ay.split('-').map(Number);
  return `${AYLAR[m - 1]} ${y}`;
};
// 0.042 → "+%4,2"
const pct = (v: number | null) =>
  v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}%${Math.abs(v * 100).toFixed(1).replace('.', ',')}`;
const tl = (v: number) => (v >= 0 ? '+' : '−') + formatTL0(Math.abs(v));
const kararSayisi = (r: AylikRapor) => r.uygulanan + r.duzenlenen + r.reddedilen;

// Paylaşılacak kısa özet (WhatsApp, e-posta, not...)
function ozetMetni(r: AylikRapor) {
  const satir = [
    t('PortföyAI · {a} raporu{b}', { a: ayAdi(r.ay), b: r.suruyor ? ' (ay sürüyor)' : '' }),
    t('Getiri: {a} ({b})', { a: pct(r.getiri), b: tl(r.degisim_tl) }),
    t('BIST 100: {a} · Enflasyon: {b}', { a: pct(r.xu100_getiri), b: pct(r.enflasyon_getiri) }),
    t('AI kararları: {a} uygulandı, {b} düzenlendi, {c} reddedildi', { a: r.uygulanan, b: r.duzenlenen, c: r.reddedilen }),
  ];
  if (r.en_iyi) satir.push(t('En iyi: {a} {b}', { a: r.en_iyi.ad, b: pct(r.en_iyi.getiri) }));
  if (r.en_kotu) satir.push(t('En kötü: {a} {b}', { a: r.en_kotu.ad, b: pct(r.en_kotu.getiri) }));
  satir.push(t('Bu bir simülasyondur; yatırım tavsiyesi değildir.'));
  return satir.join('\n');
}

// BIST 100 ile kıyas cümlesi
function kiyas(r: AylikRapor) {
  if (r.getiri === null || r.xu100_getiri === null) return null;
  const fark = (r.getiri - r.xu100_getiri) * 100;
  const puan = Math.abs(fark).toFixed(1).replace('.', ',');
  if (Math.abs(fark) < 0.05) return { metin: t('BIST 100 ile aynı getiriyi elde ettin.'), iyi: true };
  return fark > 0
    ? { metin: t('BIST 100\'ü {a} puan geçtin.', { a: puan }), iyi: true }
    : { metin: t('BIST 100\'ün {a} puan gerisinde kaldın.', { a: puan }), iyi: false };
}

const RANGES: { label: string; donem: DisaAktarDonem }[] = [
  { label: 'Bu ay', donem: 'bu_ay' },
  { label: t('Son 3 ay'), donem: 'son_3_ay' },
  { label: t('Tümü'), donem: 'tumu' },
];
type ExportState = { durum: 'idle' | 'busy' | 'done' | 'error'; mesaj?: string };

export default function ReportsScreen() {
  const { secili } = usePortfoyler();
  const [raporlar, setRaporlar] = useState<AylikRapor[] | null>(null); // null: yükleniyor
  const [hata, setHata] = useState<string | null>(null);
  const [secilenAy, setSecilenAy] = useState<string | null>(null); // null: en yeni ay
  const [ayar, setAyar] = useState<BildirimAyarlari | null>(null);
  const [exp, setExp] = useState<ExportState>({ durum: 'idle' });

  const yukle = useCallback(() => {
    if (!secili) {
      setRaporlar([]);
      return;
    }
    setHata(null);
    raporApi.listele(secili.id).then(setRaporlar, (e) => {
      setRaporlar([]);
      setHata(hataMetni(e));
    });
  }, [secili?.id]);
  useFocusEffect(
    useCallback(() => {
      yukle();
      bildirimApi.ayarlar().then(setAyar, () => setAyar(null));
    }, [yukle]),
  );

  const r = raporlar?.find((x) => x.ay === secilenAy) ?? raporlar?.[0] ?? null;

  // İşlem geçmişini CSV olarak telefona kaydet: kullanıcı dönemi ve klasörü seçer
  const disaAktar = async (donem: DisaAktarDonem) => {
    if (!secili) return;
    setExp({ durum: 'busy' });
    try {
      const d = await raporApi.islemlerCsv(secili.id, donem);
      if (d.satir === 0) return setExp({ durum: 'error', mesaj: t('Bu dönemde işlem yok.') });
      try {
        const klasor = await Directory.pickDirectoryAsync();
        await klasor.createFile(d.ad, 'text/csv').write(d.icerik);
        setExp({ durum: 'done', mesaj: t('{a} kaydedildi ({b} satır).', { a: d.ad, b: d.satir }) });
      } catch {
        // Klasör seçilemediyse (iOS ya da iptal): metni paylaş menüsüyle gönder
        await Share.share({ title: d.ad, message: d.icerik });
        setExp({ durum: 'idle' });
      }
    } catch (e) {
      setExp({ durum: 'error', mesaj: hataMetni(e) });
    }
  };
  const disaAktarSor = () =>
    Uyari.alert(t('İşlem geçmişini indir'), t('Hangi dönem?'), [
      ...RANGES.map((x) => ({ text: x.label, onPress: () => disaAktar(x.donem) })),
      { text: t('Vazgeç'), style: 'cancel' as const },
    ]);

  const haftalikDegistir = (v: boolean) => {
    if (!ayar) return;
    const eski = ayar;
    setAyar({ ...ayar, haftalik_eposta: v });
    bildirimApi.ayarKaydet({ ...ayar, haftalik_eposta: v }).then(setAyar, () => setAyar(eski));
  };

  const paylas = r ? (
    <Pressable onPress={() => Share.share({ message: ozetMetni(r) }).catch(() => {})} hitSlop={10} style={[S.ikonDaire, { width: 38, height: 38 }]} accessibilityLabel={t('Raporu paylaş')}>
      <Ikon name="share-outline" size={18} color={R.VURGU_ACIK} />
    </Pressable>
  ) : undefined;

  return (
    <RenkliEkran r={R} baslik={t('Raporlarım')} alt={secili?.ad} sag={paylas}>
      {raporlar === null ? (
        <ActivityIndicator style={{ marginVertical: spacing.xl }} color={R.VURGU} />
      ) : !r ? (
        <View style={[S.kart, { alignItems: 'center' }]}>
          <View style={S.ikonDaire}>
            <Ikon name="document-text-outline" size={20} color={R.VURGU_ACIK} />
          </View>
          <Text style={[S.bodyMedium, { fontWeight: '700' }]}>{hata ? t('Raporlar yüklenemedi') : t('Henüz rapor yok')}</Text>
          <Text style={[S.caption, { textAlign: 'center' }]}>
            {hata ??
              (secili ? t('Portföyün ilk iş gününü tamamlayınca ilk aylık raporun burada görünür.') : t('Rapor görmek için önce bir portföy oluştur.'))}
          </Text>
          {hata && (
            <PressScale style={[S.anaBtn, { paddingHorizontal: spacing.lg, alignSelf: 'center' }]} onPress={yukle}>
              <Ikon name="refresh" size={16} color={R.VURGU_YAZI} />
              <Text style={S.anaBtnText}>{t('Tekrar dene')}</Text>
            </PressScale>
          )}
        </View>
      ) : (
        <>
          {/* ── Büyük getiri kartı ── */}
          <View style={[S.kart, { alignItems: 'center', paddingVertical: spacing.lg }]}>
            <View style={[S.hap, { alignSelf: 'center' }]}>
              <Text style={S.hapText}>
                {ayAdi(r.ay).toLocaleUpperCase(YEREL)}
                {r.suruyor ? ' · AY SÜRÜYOR' : ''}
              </Text>
            </View>
            <Text style={st.big}>{pct(r.getiri)}</Text>
            <View style={[st.pill, { backgroundColor: (r.degisim_tl >= 0 ? YES : KIR) + '22' }]}>
              <Text style={[st.pillText, { color: r.degisim_tl >= 0 ? YES : KIR }]}>{tl(r.degisim_tl)} piyasadan</Text>
            </View>
            {r.eklenen_tl > 0 && <Text style={[S.caption, { textAlign: 'center' }]}>{t('Eklediğin {a} getiri sayılmadı.', { a: formatTL0(r.eklenen_tl) })}</Text>}
          </View>

          {/* ── Karşılaştırma ── */}
          <Text style={S.bolum}>{t('Karşılaştırma')}</Text>
          <View style={S.kart}>
            <Bars r={r} />
            {kiyas(r) && (
              <View style={[S.ozet, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                <Ikon name={kiyas(r)!.iyi ? 'trending-up' : 'trending-down'} size={16} color={kiyas(r)!.iyi ? YES : KIR} />
                <Text style={[S.caption, { flex: 1, color: kiyas(r)!.iyi ? YES : KIR }]}>{kiyas(r)!.metin}</Text>
              </View>
            )}
          </View>

          {/* ── AI kararları ── */}
          <Text style={S.bolum}>{t('AI kararların')}</Text>
          <View style={S.kart}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Dec n={r.uygulanan} label="uygulandı" color={YES} />
              <Dec n={r.duzenlenen} label="düzenlendi" color={SARI} />
              <Dec n={r.reddedilen} label="reddedildi" color={KIR} />
            </View>
            {r.kendi_islem > 0 && <Text style={S.caption}>{t('Ayrıca {a} kez kendin al/sat yaptın.', { a: r.kendi_islem })}</Text>}
          </View>

          {/* ── Öne çıkanlar ── */}
          {(r.en_iyi || r.en_kotu) && (
            <>
              <Text style={S.bolum}>{t('Öne çıkanlar')}</Text>
              <View style={[S.kart, { paddingVertical: spacing.xs, gap: 0 }]}>
                {r.en_iyi && <Highlight label={t('En iyi')} o={r.en_iyi} last={!r.en_kotu} />}
                {r.en_kotu && <Highlight label={t('En kötü')} o={r.en_kotu} last />}
              </View>
            </>
          )}

          {/* ── Geçmiş aylar: dokununca üstte o ay açılır ── */}
          {raporlar.length > 1 && (
            <>
              <Text style={S.bolum}>{t('Geçmiş aylar')}</Text>
              <View style={[S.kart, st.list]}>
                {raporlar.map((x, i) => {
                  const on = x.ay === r.ay;
                  const up = (x.getiri ?? 0) >= 0;
                  const n = kararSayisi(x);
                  return (
                    <Pressable
                      key={x.ay}
                      style={[st.listRow, i < raporlar.length - 1 && st.divider, on && { backgroundColor: R.HAFIF(0.08) }]}
                      onPress={() => setSecilenAy(x.ay)}
                      accessibilityState={{ selected: on }}
                    >
                      <View style={[S.ikonDaire, { width: 36, height: 36 }, !on && { backgroundColor: R.IC }]}>
                        <Ikon name="document-text-outline" size={18} color={on ? R.VURGU_ACIK : colors.text.secondary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[S.bodyMedium, on && { color: R.VURGU_ACIK, fontWeight: '700' }]}>{ayAdi(x.ay)}</Text>
                        <Text style={S.caption}>
                          {x.suruyor ? 'Ay sürüyor · ' : ''}
                          {x.getiri === null ? t('Kuruluş ayı') : n > 0 ? t('{a} AI kararı', { a: n }) : t('AI kararı yok')}
                        </Text>
                      </View>
                      {x.getiri === null ? (
                        <Text style={S.caption}>—</Text>
                      ) : (
                        <View style={[st.pill, { backgroundColor: (up ? YES : KIR) + '22' }]}>
                          <Text style={[st.pillText, { color: up ? YES : KIR }]}>{pct(x.getiri)}</Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </>
      )}

      {/* ── Dışa aktar + haftalık e-posta ── */}
      <Text style={S.bolum}>{t('Paylaş ve indir')}</Text>
      <View style={[S.kart, st.list]}>
        <Pressable style={[st.listRow, st.divider]} onPress={disaAktarSor} disabled={!secili || exp.durum === 'busy'}>
          <View style={[S.ikonDaire, { width: 36, height: 36 }]}>
            <Ikon name="download-outline" size={18} color={R.VURGU_ACIK} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.bodyMedium}>{t('İşlem geçmişini indir')}</Text>
            <Text style={[S.caption, exp.durum === 'error' && { color: KIR }, exp.durum === 'done' && { color: YES }]}>
              {exp.durum === 'busy' ? t('Hazırlanıyor…') : (exp.mesaj ?? t('CSV · Excel\'de açılır'))}
            </Text>
          </View>
          {exp.durum === 'busy' ? (
            <ActivityIndicator size="small" color={R.VURGU} />
          ) : (
            <Ikon name="chevron-forward" size={16} color={colors.text.secondary} />
          )}
        </Pressable>
        <View style={st.listRow}>
          <View style={[S.ikonDaire, { width: 36, height: 36 }]}>
            <Ikon name="mail-outline" size={18} color={R.VURGU_ACIK} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.bodyMedium}>{t('Haftalık e-posta')}</Text>
            <Text style={S.caption}>Her pazartesi 09:00</Text>
          </View>
          <Switch value={!!ayar?.haftalik_eposta} onValueChange={haftalikDegistir} disabled={!ayar} trackColor={{ true: R.VURGU }} />
        </View>
      </View>
    </RenkliEkran>
  );
}

// ── Küçük parçalar ─────────────────────────────────────────────────────
function Bars({ r }: { r: AylikRapor }) {
  const satirlar = [
    { label: t('Portföyün'), v: r.getiri, color: R.VURGU },
    { label: 'BIST 100', v: r.xu100_getiri, color: '#94A3B8' },
    { label: t('Enflasyon'), v: r.enflasyon_getiri, color: '#52525B' },
  ];
  const max = Math.max(...satirlar.map((x) => Math.abs(x.v ?? 0)), 0.0001);
  return (
    <View style={{ gap: spacing.sm + 2 }}>
      {satirlar.map((x) => (
        <View key={x.label} style={st.barRow}>
          <Text style={st.barLabel}>{x.label}</Text>
          <View style={[st.barTrack, { backgroundColor: R.IC }]}>
            <View style={[st.barFill, { width: `${(Math.abs(x.v ?? 0) / max) * 100}%`, backgroundColor: (x.v ?? 0) < 0 ? KIR : x.color }]} />
          </View>
          <Text style={st.barVal}>{pct(x.v)}</Text>
        </View>
      ))}
    </View>
  );
}

function Dec({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={[S.ic, { flex: 1, alignItems: 'center' }]}>
      <Text style={{ fontSize: 22, fontWeight: '800', color }}>{n}</Text>
      <Text style={S.caption}>{label}</Text>
    </View>
  );
}

function Highlight({ label, o, last }: { label: string; o: OneCikan; last?: boolean }) {
  const up = o.getiri >= 0;
  return (
    <View style={[st.hlRow, !last && st.divider]}>
      <AssetLogo name={o.varlik} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={S.caption}>{label}</Text>
        <Text style={S.bodyMedium} numberOfLines={1}>
          {o.ad}
        </Text>
      </View>
      <View style={[st.pill, { backgroundColor: (up ? YES : KIR) + '22' }]}>
        <Text style={[st.pillText, { color: up ? YES : KIR }]}>{pct(o.getiri)}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  big: { fontSize: 46, lineHeight: 54, fontWeight: '800', letterSpacing: -1, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 13, fontWeight: '700' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  barLabel: { width: 76, fontSize: 13, color: colors.text.secondary },
  barTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  barVal: { width: 56, textAlign: 'right', fontSize: 13, fontWeight: '700', color: colors.text.primary },
  hlRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingVertical: spacing.sm + 2 },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.md, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: R.AYRAC },
});
