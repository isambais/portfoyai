import { t as tx, YEREL } from '@/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';

import { hataMetni } from '@/api/istemci';
import { type VarlikDetayi, type VarlikDonemi, varlikApi } from '@/api/varlik';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { KIRMIZI, VarlikGrafik, YESIL } from '@/components/varlik-grafik';
import { favoriler, useFavoriler } from '@/hooks/use-favoriler';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors, spacing } from '@/theme';
import { formatTL } from '@/utils/format';

// Varlık sayfası: gerçek gün sonu fiyatlarıyla çizgi / mum grafik, pozisyonun, getiri ve risk, temettü, AI önerisi.
// 5 yıllık seri bir kez çekilir; dönem değişince istemcide kesilir (bekleme yok).
const R = renkler('#38BDF8', '#0284C7', '#04202E', '#BAE6FD'); // gök mavisi
const S = stiller(R);
const YES = YESIL;
const KIR = KIRMIZI;
const DONEMLER: VarlikDonemi[] = ['1H', '1A', '3A', '1Y', '5Y'];
const DONEM_GUN: Record<VarlikDonemi, number> = { '1H': 7, '1A': 31, '3A': 92, '1Y': 366, '5Y': 1830 };
const DONEM_AD: Record<VarlikDonemi, string> = { '1H': tx('son 1 hafta'), '1A': tx('son 1 ay'), '3A': tx('son 3 ay'), '1Y': tx('son 1 yıl'), '5Y': tx('son 5 yıl') };

const para = (n: number) =>
  '₺' + n.toLocaleString(YEREL, { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: n >= 1000 ? 0 : 2 });
const yuzde = (x: number, isaret = true) =>
  `${isaret && x > 0 ? '+' : x < 0 ? '−' : ''}%${Math.abs(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}`;
const gunYaz = (iso: string, yil = false) =>
  new Date(iso + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'short', ...(yil ? { year: 'numeric' } : {}) });
const adet = (n: number) => n.toLocaleString(YEREL, { maximumFractionDigits: 4 });

export default function VarlikEkrani() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const sembol = String(name ?? '').toUpperCase();
  const { secili } = usePortfoyler();
  const favs = useFavoriler();
  const fav = favs.includes(sembol);

  const [donem, setDonem] = useState<VarlikDonemi>('3A');
  const [tur, setTur] = useState<'cizgi' | 'mum'>('cizgi');
  const [d, setD] = useState<VarlikDetayi | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    setHata(null);
    varlikApi.detay(sembol, '5Y', secili?.id).then(setD, (e) => setHata(hataMetni(e)));
  }, [sembol, secili?.id]);

  const seri = useMemo(() => {
    const t = d?.seri ?? [];
    if (!t.length) return t;
    const bas = new Date(t[t.length - 1].g + 'T12:00:00');
    bas.setDate(bas.getDate() - DONEM_GUN[donem]);
    const iso = bas.toISOString().slice(0, 10);
    return t.filter((m) => m.g >= iso);
  }, [d, donem]);

  const favBtn = (
    <Pressable
      onPress={() => favoriler.degistir(sembol)}
      hitSlop={10}
      style={[S.ikonDaire, { width: 38, height: 38 }]}
      accessibilityLabel={fav ? tx('Favorilerden çıkar') : tx('Favorilere ekle')}
    >
      <Ikon name={fav ? 'star' : 'star-outline'} size={19} color={fav ? '#FDE68A' : colors.text.primary} />
    </Pressable>
  );

  if (!d) {
    return (
      <RenkliEkran r={R} baslik={sembol} sag={favBtn}>
        {hata ? <Text style={S.hata}>{hata}</Text> : <ActivityIndicator color={R.VURGU} style={{ marginTop: 40 }} />}
      </RenkliEkran>
    );
  }

  const hisse = d.tur === 'stock';
  const p = d.pozisyon;
  const r52 = d.risk.yuksek_52 && d.risk.dusuk_52 && d.son_fiyat ? (d.son_fiyat - d.risk.dusuk_52) / (d.risk.yuksek_52 - d.risk.dusuk_52 || 1) : null;

  const islem: { ad: string; ikon: IkonAdi; git: () => void; rozet?: number }[] = [
    { ad: 'Al', ikon: 'add', git: () => router.push({ pathname: '/al-sat', params: { varlik: d.sembol, yon: 'al' } }) },
    { ad: tx('Sat'), ikon: 'remove', git: () => router.push({ pathname: '/al-sat', params: { varlik: d.sembol, yon: 'sat' } }) },
    { ad: tx('Şartlı emir'), ikon: 'flash', git: () => router.push({ pathname: '/emir-kurali', params: { tur: 'limit', varlik: d.sembol } }) },
    {
      ad: tx('Alarm'),
      ikon: 'notifications-outline',
      rozet: d.alarm_sayisi,
      git: () => router.push({ pathname: '/alarm/kur', params: { sembol: d.sembol } }),
    },
  ];

  return (
    <RenkliEkran r={R} baslik={tx('Varlık')} alt={d.sektor ?? undefined} sag={favBtn}>
      {/* ── Fiyat + grafik (tek kart) ── */}
      <View style={[S.kart, { paddingHorizontal: 0, paddingTop: spacing.md }]}>
        <View style={[S.row, { paddingHorizontal: spacing.md, flexWrap: 'nowrap' }]}>
          <AssetLogo name={d.sembol} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={[S.bodyMedium, { fontWeight: '700' }]} numberOfLines={1}>
              {d.ad}
            </Text>
            <Text style={S.caption}>{d.son_gun ? tx('Son kapanış · {a}', { a: gunYaz(d.son_gun) }) : tx('Fiyat yok')}</Text>
          </View>
          <View style={S.hap}>
            <Text style={S.hapText}>{d.sembol}</Text>
          </View>
        </View>
        <VarlikGrafik seri={seri} tur={tur} renk={R.VURGU} islemler={p?.islemler} donemAd={DONEM_AD[donem]} />
        <View style={[S.rowBetween, { paddingHorizontal: spacing.md }]}>
          <View style={[S.segment, { flex: 1 }]}>
            {DONEMLER.map((k) => (
              <Pressable key={k} style={[S.segmentItem, donem === k && S.segmentOn]} onPress={() => setDonem(k)}>
                <Text style={[S.segmentText, donem === k && S.segmentTextOn]}>{k}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={() => setTur(tur === 'cizgi' ? 'mum' : 'cizgi')}
            style={[S.ikonDaire, { width: 36, height: 36 }]}
            accessibilityLabel={tur === 'cizgi' ? tx('Mum grafiğe geç') : tx('Çizgi grafiğe geç')}
          >
            <Ikon name={tur === 'cizgi' ? 'stats-chart' : 'chart-line'} size={17} color={R.VURGU_ACIK} />
          </Pressable>
        </View>
        {(p?.islemler.length ?? 0) > 0 && (
          <View style={[S.row, { paddingHorizontal: spacing.md }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: YES }} />
            <Text style={S.caption}>{tx('Aldığın gün')}</Text>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: KIR, marginLeft: 8 }} />
            <Text style={S.caption}>{tx('Sattığın gün')}</Text>
          </View>
        )}
      </View>

      {/* ── Hızlı işlemler (tek kart, 4 sütun) ── */}
      <View style={[S.kart, { flexDirection: 'row', paddingHorizontal: 4 }]}>
        {islem.map((x) => (
          <Pressable key={x.ad} onPress={x.git} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 4 }} accessibilityLabel={x.ad}>
            <View style={S.ikonDaire}>
              <Ikon name={x.ikon} size={19} color={R.VURGU_ACIK} />
              {!!x.rozet && (
                <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: R.VURGU, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: R.VURGU_YAZI }}>{x.rozet}</Text>
                </View>
              )}
            </View>
            <Text style={[S.caption, { color: colors.text.primary, fontWeight: '600' }]} numberOfLines={1}>
              {x.ad}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* ── Pozisyonun ── */}
      {p && p.miktar > 0 && (
        <>
          <Text style={S.bolum}>{tx('Pozisyonun')}</Text>
          <View style={S.kart}>
            <View style={S.rowBetween}>
              <View>
                <Text style={S.caption}>{tx('Değeri')}</Text>
                <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text.primary }}>{p.deger !== null ? formatTL(p.deger) : '—'}</Text>
              </View>
              {p.kar_zarar !== null && (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={S.caption}>{tx('Kâr / zarar')}</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: p.kar_zarar >= 0 ? YES : KIR }}>
                    {p.kar_zarar >= 0 ? '+' : '−'}
                    {formatTL(Math.abs(p.kar_zarar))}
                  </Text>
                  {p.kar_zarar_yuzde !== null && (
                    <Text style={[S.caption, { color: p.kar_zarar >= 0 ? YES : KIR }]}>{yuzde(p.kar_zarar_yuzde)}</Text>
                  )}
                </View>
              )}
            </View>
            <View style={[S.ayrac, { marginVertical: 4 }]} />
            <View style={{ flexDirection: 'row' }}>
              {[
                [tx('Adet'), adet(p.miktar)],
                [tx('Ort. maliyet'), p.ort_maliyet !== null ? para(p.ort_maliyet) : '—'],
                [tx('Portföyde'), p.pay !== null ? yuzde(p.pay, false) : '—'],
              ].map(([k, v]) => (
                <View key={k} style={{ flex: 1, gap: 2 }}>
                  <Text style={S.caption}>{k}</Text>
                  <Text style={[S.bodyMedium, { fontWeight: '700' }]}>{v}</Text>
                </View>
              ))}
            </View>
            {p.pay !== null && (
              <View style={{ height: 6, borderRadius: 3, backgroundColor: R.HAFIF(0.12), overflow: 'hidden' }}>
                <View style={{ width: `${Math.min(100, p.pay * 100)}%`, height: 6, backgroundColor: R.VURGU, borderRadius: 3 }} />
              </View>
            )}
          </View>
        </>
      )}

      {/* ── Getiri ── */}
      <Text style={S.bolum}>{tx('Getiri')}</Text>
      <View style={[S.kart, { gap: 0 }]}>
        <View style={[S.rowBetween, { paddingBottom: 8 }]}>
          <Text style={[S.caption, { flex: 1 }]}>{tx('Dönem')}</Text>
          <Text style={[S.caption, { width: 80, textAlign: 'right' }]}>{d.sembol}</Text>
          <Text style={[S.caption, { width: 80, textAlign: 'right' }]}>BIST 100</Text>
        </View>
        {d.getiriler.map((g) => {
          const iyi = g.varlik !== null && g.xu100 !== null && g.varlik > g.xu100;
          return (
            <View key={g.donem} style={[S.rowBetween, S.ayrac, { paddingVertical: 10 }]}>
              <Text style={[S.bodyMedium, { flex: 1 }]}>{g.donem === '1A' ? '1 ay' : g.donem === '3A' ? '3 ay' : g.donem === '1Y' ? tx('1 yıl') : tx('5 yıl')}</Text>
              <Text style={{ width: 80, textAlign: 'right', fontWeight: '700', color: g.varlik === null ? colors.text.secondary : g.varlik >= 0 ? YES : KIR }}>
                {g.varlik === null ? '—' : yuzde(g.varlik)}
              </Text>
              <Text style={{ width: 80, textAlign: 'right', color: colors.text.secondary }}>{g.xu100 === null ? '—' : yuzde(g.xu100)}</Text>
              <View style={{ width: 18, alignItems: 'flex-end' }}>{iyi && <Ikon name="checkmark" size={14} color={YES} />}</View>
            </View>
          );
        })}
      </View>

      {/* ── Risk ── */}
      <Text style={S.bolum}>{tx('Risk · son 1 yıl')}</Text>
      <View style={S.kart}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={[S.ic, { flex: 1 }]}>
            <Text style={S.caption}>{tx('Yıllık dalgalanma')}</Text>
            <Text style={[S.bodyMedium, { fontWeight: '800' }]}>{d.risk.oynaklik !== null ? yuzde(d.risk.oynaklik, false) : '—'}</Text>
          </View>
          <View style={[S.ic, { flex: 1 }]}>
            <Text style={S.caption}>{tx('En büyük düşüş')}</Text>
            <Text style={[S.bodyMedium, { fontWeight: '800', color: KIR }]}>{d.risk.en_buyuk_dusus !== null ? yuzde(d.risk.en_buyuk_dusus) : '—'}</Text>
          </View>
        </View>
        {r52 !== null && (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Text style={S.caption}>{tx('52 haftalık aralık')}</Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <View
                style={{
                  position: 'absolute',
                  left: `${Math.max(0, Math.min(100, r52 * 100))}%`,
                  top: -4,
                  marginLeft: -7,
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: R.VURGU,
                  borderWidth: 2,
                  borderColor: '#000',
                }}
              />
            </View>
            <View style={S.rowBetween}>
              <Text style={S.caption}>{para(d.risk.dusuk_52!)}</Text>
              <Text style={S.caption}>{para(d.risk.yuksek_52!)}</Text>
            </View>
          </View>
        )}
      </View>

      {/* ── Temettü (yalnız hisse) ── */}
      {hisse && (
        <>
          <Text style={S.bolum}>{tx('Temettü')}</Text>
          <View style={S.kart}>
            {d.temettuler.length === 0 ? (
              <Text style={S.caption}>{tx('Son dönemde temettü dağıtmadı.')}</Text>
            ) : (
              <>
                {d.temettu_verimi !== null && (
                  <View style={S.rowBetween}>
                    <Text style={S.body}>{tx('Son 12 ay verimi')}</Text>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: R.VURGU_ACIK }}>{yuzde(d.temettu_verimi, false)}</Text>
                  </View>
                )}
                {d.temettuler.slice(0, 4).map((t) => (
                  <View key={t.gun} style={[S.rowBetween, S.ayrac, { paddingTop: 8 }]}>
                    <Text style={S.caption}>{gunYaz(t.gun, true)}</Text>
                    <Text style={S.bodyMedium}>{tx('Hisse başı {a}', { a: para(t.tutar) })}</Text>
                  </View>
                ))}
              </>
            )}
          </View>
        </>
      )}

      {/* ── AI önerisi ── */}
      {d.oneri && secili && (
        <>
          <Text style={S.bolum}>{tx('AI önerisi')}</Text>
          <Pressable style={S.kart} onPress={() => router.push({ pathname: '/oneri/[id]', params: { id: secili.id } })}>
            <View style={S.rowBetween}>
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={S.caption}>{tx('Şu an')}</Text>
                <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text.primary }}>%{d.oneri.simdi.toLocaleString(YEREL)}</Text>
              </View>
              <Ikon name="arrow-forward" size={18} color={colors.text.secondary} />
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={S.caption}>{tx('Önerilen')}</Text>
                <Text style={{ fontSize: 22, fontWeight: '800', color: R.VURGU_ACIK }}>%{d.oneri.oneri.toLocaleString(YEREL)}</Text>
              </View>
            </View>
            <Text style={[S.caption, { textAlign: 'center' }]}>
              {d.oneri.oneri > d.oneri.simdi ? tx('Artırılması öneriliyor') : d.oneri.oneri < d.oneri.simdi ? tx('Azaltılması öneriliyor') : tx('Değişiklik önerilmiyor')} ·{' '}
              {gunYaz(d.oneri.tarih)} · {d.oneri.durum}
            </Text>
          </Pressable>
        </>
      )}

      <Text style={[S.caption, { textAlign: 'center', marginTop: 4 }]}>{tx('Fiyatlar gün sonu kapanışıdır, TL.')}</Text>
    </RenkliEkran>
  );
}
