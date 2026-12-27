// Şartlı emirler (v1.15): fiyat eşiğe gelince emir kendiliğinden verilir.
//  · Şartlı emir: "≤ fiyata düşerse al" / "≥ fiyatı geçerse sat" (aracı kurumlardaki limit / şartlı emir)
//  · Koruma: zarar durdur (ortalama maliyetin %X altı) / kâr al (%X üstü)
// Kapanış fiyatına bakılır; emir bir sonraki iş günü kapanışında gerçekleşir.
import { t as tx, YEREL } from '@/i18n';
import { useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { emirApi, formatMiktar, type Pozisyon } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { type Fiyat, piyasaApi } from '@/api/piyasa';
import { portfoyApi } from '@/api/portfoy';
import { type Sartli, type SartliTur, talimatApi } from '@/api/talimat';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors } from '@/theme';
import { formatTL } from '@/utils/format';

const R = renkler('#F59E0B', '#D97706', '#2A1A02', '#FDE68A');
const S = stiller(R);
const TUR_AD: Record<SartliTur, string> = { limit_al: tx('Düşerse al'), limit_sat: tx('Yükselirse sat'), zarar_durdur: tx('Zarar durdur'), kar_al: 'Kâr al' };
const DURUM_RENK: Record<Sartli['durum'], string> = {
  bekliyor: R.VURGU,
  tetiklendi: colors.positive.text,
  iptal: colors.text.secondary,
  başarısız: colors.negative.text,
};
const yuzdeYaz = (x: number) => `%${Math.abs(x * 100).toLocaleString(YEREL, { maximumFractionDigits: 1 })}`;
const sayiOku = (t: string) => Number(t.replace(/\./g, '').replace(',', '.')) || 0;

export default function EmirKuraliEkrani() {
  const prm = useLocalSearchParams<{ tur?: string; varlik?: string }>();
  const { secili } = usePortfoyler();
  const [sekme, setSekme] = useState<'limit' | 'koruma'>(prm.tur === 'koruma' ? 'koruma' : 'limit');
  const [liste, setListe] = useState<Sartli[] | null>(null);
  const [evren, setEvren] = useState<string[]>([]);
  const [poz, setPoz] = useState<Pozisyon[]>([]);
  const [fiyatlar, setFiyatlar] = useState<Record<string, Fiyat>>({});
  const [hata, setHata] = useState<string | null>(null);
  // form
  const [yon, setYon] = useState<'al' | 'sat'>('al');
  const [korumaTur, setKorumaTur] = useState<'zarar_durdur' | 'kar_al'>('zarar_durdur');
  const [varlik, setVarlik] = useState<string | null>(prm.varlik ?? null);
  const [esik, setEsik] = useState('');
  const [yuzde, setYuzde] = useState('10');
  const [tutar, setTutar] = useState('1000');
  const [miktar, setMiktar] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const yukle = useCallback(() => {
    if (!secili) return;
    setHata(null);
    talimatApi.sartliListe(secili.id).then(setListe, (e) => setHata(hataMetni(e)));
    portfoyApi.detay(secili.id).then((d) => setEvren(d.varliklar), () => setEvren([]));
    emirApi.pozisyonlar(secili.id).then((p) => setPoz(p.pozisyonlar), () => setPoz([]));
    piyasaApi.fiyatlar().then((f) => setFiyatlar(Object.fromEntries(f.map((x) => [x.sembol, x]))), () => {});
  }, [secili?.id]);
  useFocusEffect(yukle);

  // Seçilebilecek varlıklar: alışta evren, satışta ve korumada elindekiler
  const secenek = sekme === 'limit' && yon === 'al' ? evren : poz.map((x) => x.varlik);
  const secilen = varlik && secenek.includes(varlik) ? varlik : (secenek[0] ?? null);
  const elde = poz.find((x) => x.varlik === secilen);
  const son = secilen ? (elde?.son_fiyat ?? fiyatlar[secilen]?.fiyat ?? null) : null;
  const tur: SartliTur = sekme === 'koruma' ? korumaTur : yon === 'al' ? 'limit_al' : 'limit_sat';

  // Eşik: limitte yazılan fiyat, korumada ortalama maliyetin ±%X'i
  const esikDeger = useMemo(() => {
    if (sekme === 'limit') return sayiOku(esik);
    const y = sayiOku(yuzde) / 100;
    if (!elde?.ort_maliyet || !y) return 0;
    return elde.ort_maliyet * (korumaTur === 'zarar_durdur' ? 1 - y : 1 + y);
  }, [sekme, esik, yuzde, elde?.ort_maliyet, korumaTur]);
  const asagi = tur === 'limit_al' || tur === 'zarar_durdur';
  const tersYon = son !== null && esikDeger > 0 && (asagi ? son <= esikDeger : son >= esikDeger);
  const gecerli =
    !!secilen && esikDeger > 0 && !tersYon && (tur !== 'limit_al' || sayiOku(tutar) >= 10) && (sekme === 'limit' || sayiOku(yuzde) > 0);

  async function kur() {
    if (!secili || !secilen || !gecerli) return;
    setKaydediliyor(true);
    try {
      await talimatApi.sartliKur(secili.id, {
        varlik: secilen,
        tur,
        ...(sekme === 'limit' ? { fiyat: esikDeger } : { yuzde: sayiOku(yuzde) }),
        ...(tur === 'limit_al' ? { tutar: sayiOku(tutar) } : miktar ? { miktar: sayiOku(miktar) } : {}),
      });
      setEsik('');
      setMiktar('');
      yukle();
    } catch (e) {
      Uyari.alert(tx('Kurulamadı'), hataMetni(e));
    } finally {
      setKaydediliyor(false);
    }
  }
  function iptal(x: Sartli) {
    if (!secili) return;
    Uyari.alert(tx('Şartlı emir iptal edilsin mi?'), `${TUR_AD[x.tur]} · ${x.varlik} · ${formatTL(x.esik)}`, [
      { text: tx('Vazgeç'), style: 'cancel' },
      { text: tx('İptal et'), style: 'destructive', onPress: () => talimatApi.sartliIptal(secili.id, x.id).then(yukle, (e) => Uyari.alert(tx('İptal edilemedi'), hataMetni(e))) },
    ]);
  }

  const gosterilen = (liste ?? []).filter((x) => (sekme === 'limit' ? x.tur.startsWith('limit') : !x.tur.startsWith('limit')));
  const hizli = sekme === 'limit' ? (yon === 'al' ? [-3, -5, -10] : [3, 5, 10]) : [];

  return (
    <RenkliEkran r={R} baslik={tx('Emir kuralları')} alt={secili?.ad}>
      <View style={S.segment}>
        {(
          [
            ['limit', tx('Şartlı emir')],
            ['koruma', tx('Zarar durdur · Kâr al')],
          ] as const
        ).map(([k, ad]) => (
          <Pressable key={k} style={[S.segmentItem, sekme === k && S.segmentOn]} onPress={() => setSekme(k)}>
            <Text style={[S.segmentText, sekme === k && S.segmentTextOn]}>{ad}</Text>
          </Pressable>
        ))}
      </View>

      {/* ── Yeni kural ── */}
      <View style={S.kart}>
        <View style={S.hap}>
          <Text style={S.hapText}>{sekme === 'limit' ? tx('FİYAT GELİNCE EMİR VER') : tx('ELİNDEKİNİ KORU')}</Text>
        </View>
        <Text style={S.caption}>
          {sekme === 'limit'
            ? tx('Kapanış fiyatı eşiğe gelince emir kendiliğinden verilir. Sürekli ekrana bakmana gerek kalmaz.')
            : tx('Elindeki yatırım belirlediğin kadar düşerse ya da kazandırırsa kendiliğinden satılır.')}
        </Text>

        {sekme === 'limit' ? (
          <View style={S.segment}>
            {(['al', 'sat'] as const).map((x) => (
              <Pressable key={x} style={[S.segmentItem, yon === x && S.segmentOn]} onPress={() => setYon(x)}>
                <Text style={[S.segmentText, yon === x && S.segmentTextOn]}>{x === 'al' ? tx('Düşerse al') : tx('Yükselirse sat')}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={S.segment}>
            {(['zarar_durdur', 'kar_al'] as const).map((x) => (
              <Pressable key={x} style={[S.segmentItem, korumaTur === x && S.segmentOn]} onPress={() => setKorumaTur(x)}>
                <Text style={[S.segmentText, korumaTur === x && S.segmentTextOn]}>{TUR_AD[x]}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {secenek.length === 0 ? (
          <View style={S.ozet}>
            <Text style={S.caption}>{sekme === 'limit' && yon === 'al' ? tx('Portföyünün yatırım evreni boş.') : tx('Elinde satılacak bir yatırım yok. Önce Al / Sat ile al.')}</Text>
          </View>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
              {secenek.map((v) => (
                <Pressable key={v} onPress={() => setVarlik(v)} style={[S.chip, secilen === v && S.chipOn]}>
                  <Text style={[S.chipText, secilen === v && S.chipTextOn]}>{v}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={S.ic}>
              <View style={S.rowBetween}>
                <Text style={S.caption}>{tx('Son kapanış')}</Text>
                <Text style={S.bodyMedium}>{son !== null ? formatTL(son) : '—'}</Text>
              </View>
              {elde && (
                <View style={S.rowBetween}>
                  <Text style={S.caption}>{tx('Elindeki · ort. maliyet')}</Text>
                  <Text style={S.caption}>
                    {formatMiktar(elde.miktar)} · {elde.ort_maliyet !== null ? formatTL(elde.ort_maliyet) : '—'}
                  </Text>
                </View>
              )}
            </View>

            {sekme === 'limit' ? (
              <>
                <Text style={S.bodyMedium}>{yon === 'al' ? tx('Bu fiyata düşerse al (₺)') : tx('Bu fiyatı geçerse sat (₺)')}</Text>
                <TextInput style={S.girdi} value={esik} onChangeText={setEsik} keyboardType="decimal-pad" placeholder={son ? son.toFixed(2) : '0'} placeholderTextColor={colors.text.secondary} />
                {son !== null && (
                  <View style={S.row}>
                    {hizli.map((p) => (
                      <Pressable key={p} style={S.chip} onPress={() => setEsik((son * (1 + p / 100)).toFixed(2).replace('.', ','))}>
                        <Text style={S.chipText}>
                          {p > 0 ? '+' : '−'}%{Math.abs(p)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            ) : (
              <>
                <Text style={S.bodyMedium}>{korumaTur === 'zarar_durdur' ? tx('Aldığın fiyattan yüzde kaç düşerse?') : tx('Aldığın fiyattan yüzde kaç kazandırırsa?')}</Text>
                <View style={S.row}>
                  {[5, 10, 15, 20, 30].map((p) => (
                    <Pressable key={p} style={[S.chip, sayiOku(yuzde) === p && S.chipOn]} onPress={() => setYuzde(String(p))}>
                      <Text style={[S.chipText, sayiOku(yuzde) === p && S.chipTextOn]}>%{p}</Text>
                    </Pressable>
                  ))}
                  <TextInput style={[S.girdi, { width: 76, paddingVertical: 6, fontSize: 15, textAlign: 'center' }]} value={yuzde} onChangeText={(t) => setYuzde(t.replace(/[^\d,]/g, '').slice(0, 4))} keyboardType="decimal-pad" />
                </View>
              </>
            )}

            {tur === 'limit_al' ? (
              <>
                <Text style={S.bodyMedium}>Ne kadarlık alınsın? (₺)</Text>
                <TextInput style={S.girdi} value={tutar} onChangeText={(t) => setTutar(t.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" />
              </>
            ) : (
              <>
                <Text style={S.bodyMedium}>{tx('Kaç adet satılsın?')}</Text>
                <TextInput
                  style={S.girdi}
                  value={miktar}
                  onChangeText={setMiktar}
                  keyboardType="decimal-pad"
                  placeholder={elde ? tx('Boş bırak: tamamı ({a})', { a: formatMiktar(elde.miktar) }) : tx('Tamamı')}
                  placeholderTextColor={colors.text.secondary}
                />
              </>
            )}

            {esikDeger > 0 && son !== null && (
              <View style={[S.ozet, tersYon && { borderColor: 'rgba(248,113,113,0.4)', backgroundColor: 'rgba(248,113,113,0.08)' }]}>
                {tersYon ? (
                  <Text style={S.hata}>Son fiyat zaten {asagi ? tx('eşiğin altında') : tx('eşiğin üstünde')}; eşiği {asagi ? tx('son fiyatın altına') : tx('son fiyatın üstüne')} koy.</Text>
                ) : (
                  <>
                    <Text style={S.body}>{tx('{a} kapanışta', { a: secilen })}<Text style={{ fontWeight: '800' }}>{formatTL(esikDeger)}</Text> {asagi ? tx('ve altına inerse') : tx('ve üstüne çıkarsa')}{' '}
                      {tur === 'limit_al' ? tx('{a} alınır.', { a: formatTL(sayiOku(tutar)) }) : miktar ? tx('{a} adet satılır.', { a: miktar }) : tx('tamamı satılır.')}
                    </Text>
                    <Text style={S.caption}>{tx('Şu an eşiğe {a} uzak. Emir bir sonraki iş günü kapanışında gerçekleşir; fiyat farklı olabilir.', { a: yuzdeYaz(son / esikDeger - 1) })}</Text>
                  </>
                )}
              </View>
            )}
            <Pressable style={[S.anaBtn, (!gecerli || kaydediliyor) && S.pasif]} disabled={!gecerli || kaydediliyor} onPress={kur}>
              <Ikon name={sekme === 'limit' ? 'flag' : 'shield-checkmark'} size={18} color={R.VURGU_YAZI} />
              <Text style={S.anaBtnText}>{kaydediliyor ? tx('Kuruluyor…') : tx('Kuralı kur')}</Text>
            </Pressable>
          </>
        )}
      </View>

      {/* ── Kurallarım ── */}
      {hata && <Text style={S.hata}>{hata}</Text>}
      {liste === null && !hata && <ActivityIndicator color={R.VURGU} />}
      {gosterilen.length > 0 && (
        <>
          <Text style={S.bolum}>{tx('Kuralların')}</Text>
          <View style={S.kart}>
            {gosterilen.map((x, i) => (
              <View key={x.id} style={[S.satir, i > 0 && S.ayrac, x.durum !== 'bekliyor' && { opacity: 0.65 }]}>
                <AssetLogo name={x.varlik} size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={S.rowBetween}>
                    <Text style={S.bodyMedium}>
                      {TUR_AD[x.tur]} · {x.varlik}
                    </Text>
                    <View style={[S.hap, { backgroundColor: DURUM_RENK[x.durum] + '22' }]}>
                      <Text style={[S.hapText, { color: DURUM_RENK[x.durum] }]}>{x.durum}</Text>
                    </View>
                  </View>
                  <Text style={S.caption}>
                    Eşik {formatTL(x.esik)}
                    {x.yuzde !== null ? ` (%${x.yuzde})` : ''} · {x.tur === 'limit_al' ? formatTL(x.tutar ?? 0) : x.miktar !== null ? tx('{a} adet', { a: formatMiktar(x.miktar) }) : tx('tamamı')}
                  </Text>
                  <View style={S.rowBetween}>
                    <Text style={[S.caption, { flex: 1 }]}>
                      {x.durum === 'bekliyor' && x.uzaklik !== null
                        ? tx('Son fiyat {a} · eşiğe {b} uzak', { a: formatTL(x.son_fiyat ?? 0), b: yuzdeYaz(x.uzaklik) })
                        : x.durum === 'tetiklendi'
                          ? tx('{a} kapanışında tetiklendi, emir verildi', { a: x.tetiklendi ?? '' })
                          : x.not_ ?? ''}
                    </Text>
                    {x.durum === 'bekliyor' && (
                      <Pressable style={S.iptalBtn} onPress={() => iptal(x)} hitSlop={6}>
                        <Text style={S.iptalText}>{tx('İptal')}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            ))}
          </View>
        </>
      )}
    </RenkliEkran>
  );
}
