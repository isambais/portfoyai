// Temettü (v1.15): elindeki hisselerin dağıttığı temettü sanal portföyüne eklensin mi, aynı hisseye mi yatırılsın?
// Örnek gerçek uygulama: Robinhood "Dividend reinvestment (DRIP)".
import { t, YEREL } from '@/i18n';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { type Temettu, temettuApi } from '@/api/durum';
import { hataMetni } from '@/api/istemci';
import { type TemettuAyari, type TemettuMod, talimatApi } from '@/api/talimat';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors } from '@/theme';
import { formatTL } from '@/utils/format';

const R = renkler('#A78BFA', '#7C3AED', '#1B0F38', '#DDD6FE');
const S = stiller(R);
const MODLAR: { k: TemettuMod; ad: string; alt: string; ikon: 'close-circle-outline' | 'wallet-outline' | 'repeat' }[] = [
  { k: 'kapali', ad: t('Kapalı'), alt: t('Temettü portföyüne eklenmez.'), ikon: 'close-circle-outline' },
  { k: 'nakit', ad: t('Nakde ekle'), alt: t('Temettü sanal bakiyene eklenir; istediğin gibi kullanırsın.'), ikon: 'wallet-outline' },
  { k: 'yeniden', ad: t('Aynı hisseye yatır'), alt: t('Temettü eklenir ve aynı hisseden alış emri verilir (en az 10 ₺).'), ikon: 'repeat' },
];
const gunYaz = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'long', year: 'numeric' });
const oran = (x: number) => `%${(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;

export default function TemettuEkrani() {
  const { secili } = usePortfoyler();
  const [ayar, setAyar] = useState<TemettuAyari | null>(null);
  const [tahmin, setTahmin] = useState<Temettu | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(() => {
    if (!secili) return;
    setHata(null);
    talimatApi.temettuAyari(secili.id).then(setAyar, (e) => setHata(hataMetni(e)));
    temettuApi.getir(secili.id).then(setTahmin, () => setTahmin(null));
  }, [secili?.id]);
  useFocusEffect(yukle);

  async function sec(m: TemettuMod) {
    if (!secili || !ayar || ayar.mod === m) return;
    setAyar({ ...ayar, mod: m });
    try {
      setAyar(await talimatApi.temettuKaydet(secili.id, m));
    } catch (e) {
      Uyari.alert(t('Kaydedilemedi'), hataMetni(e));
      yukle();
    }
  }

  return (
    <RenkliEkran r={R} baslik={t('Temettü')} alt={secili?.ad}>
      {/* ── Yılda ne kadar? (son 12 aya göre) ── */}
      <View style={[S.kart, { alignItems: 'center' }]}>
        <View style={[S.hap, { alignSelf: 'center' }]}>
          <Text style={S.hapText}>{t('YILDA YAKLAŞIK')}</Text>
        </View>
        {tahmin === null ? (
          <ActivityIndicator color={R.VURGU} />
        ) : (
          <>
            <Text style={{ fontSize: 34, fontWeight: '700', color: colors.text.primary }}>{formatTL(tahmin.toplam_yillik)}</Text>
            <Text style={[S.caption, { textAlign: 'center' }]}>
              {tahmin.hisseler.length === 0
                ? t('Elinde hisse yok. Temettüyü yalnız hisseler öder.')
                : `Elindeki hisselerin son 12 ayda dağıttığına göre${tahmin.verim !== null ? ` · verim ${oran(tahmin.verim)}` : ''}`}
            </Text>
          </>
        )}
      </View>

      {/* ── Ne olsun? ── */}
      <Text style={S.bolum}>{t('Temettü gelince')}</Text>
      {hata && <Text style={S.hata}>{hata}</Text>}
      {ayar === null && !hata && <ActivityIndicator color={R.VURGU} />}
      {ayar && (
        <View style={S.kart}>
          {MODLAR.map((m, i) => {
            const on = ayar.mod === m.k;
            return (
              <Pressable key={m.k} style={[S.satir, i > 0 && S.ayrac]} onPress={() => sec(m.k)}>
                <View style={[S.ikonDaire, !on && { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
                  <Ikon name={m.ikon} size={18} color={on ? R.VURGU : colors.text.secondary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[S.bodyMedium, on && { color: R.VURGU_ACIK, fontWeight: '800' }]}>{m.ad}</Text>
                  <Text style={S.caption}>{m.alt}</Text>
                </View>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? R.VURGU : colors.text.secondary, alignItems: 'center', justifyContent: 'center' }}>
                  {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: R.VURGU }} />}
                </View>
              </Pressable>
            );
          })}
          {ayar.mod !== 'kapali' && ayar.baslangic && (
            <View style={S.ozet}>
              <Text style={S.caption}>{t('{a}\'den sonraki temettüler eklenir. Hak kullanım gününden önce elinde olan adet sayılır; tutar brüttür.', { a: gunYaz(ayar.baslangic) })}</Text>
            </View>
          )}
        </View>
      )}

      {/* ── Hisselerin ── */}
      {tahmin && tahmin.hisseler.length > 0 && (
        <>
          <Text style={S.bolum}>{t('Hisselerin')}</Text>
          <View style={S.kart}>
            {tahmin.hisseler.map((h, i) => (
              <View key={h.varlik} style={[S.satir, i > 0 && S.ayrac]}>
                <AssetLogo name={h.varlik} size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={S.bodyMedium}>{h.varlik}</Text>
                  <Text style={S.caption} numberOfLines={2}>
                    {h.odemedi ? t('Son 3 yılda temettü ödemedi') : `Son ödeme ${h.son_odeme ? gunYaz(h.son_odeme) : '—'}${h.genelde ? ` · genelde ${h.genelde}` : ''}`}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[S.bodyMedium, h.sana_yillik > 0 && { color: colors.positive.text }]}>{h.sana_yillik > 0 ? `≈ ${formatTL(h.sana_yillik)}` : '—'}</Text>
                  <Text style={S.caption}>{h.verim ? t('verim {a}', { a: oran(h.verim) }) : ''}</Text>
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {/* ── Eklenenler ── */}
      {ayar && ayar.odemeler.length > 0 && (
        <>
          <Text style={S.bolum}>{t('Portföyüne eklenenler · {a}', { a: formatTL(ayar.toplam) })}</Text>
          <View style={S.kart}>
            {ayar.odemeler.map((o, i) => (
              <View key={o.varlik + o.gun} style={[S.rowBetween, { paddingVertical: 8 }, i > 0 && S.ayrac]}>
                <View style={{ flex: 1 }}>
                  <Text style={S.body}>{o.varlik}</Text>
                  <Text style={S.caption}>
                    {gunYaz(o.gun)} · {o.adet.toLocaleString(YEREL, { maximumFractionDigits: 4 })} adet{o.yeniden ? ' · yeniden yatırıldı' : ''}
                  </Text>
                </View>
                <Text style={[S.bodyMedium, { color: colors.positive.text }]}>+{formatTL(o.tutar)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      {tahmin && <Text style={S.caption}>{tahmin.not_}</Text>}
    </RenkliEkran>
  );
}
