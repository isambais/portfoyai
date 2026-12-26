// Portföyler arası para aktar (v1.16): bir sanal portföyün nakdini diğerine taşı — bankalardaki virman gibi.
import { t as tx } from '@/i18n';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { ekApi } from '@/api/ek';
import { emirApi } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { portfoyleriYenile, usePortfoyler } from '@/hooks/use-portfoyler';
import { colors } from '@/theme';
import { formatTL } from '@/utils/format';

const R = renkler('#34D399', '#059669', '#022C1E', '#A7F3D0');
const S = stiller(R);
const sayiOku = (t: string) => Number(t.replace(/\./g, '').replace(',', '.')) || 0;

export default function AktarEkrani() {
  const { liste, secili } = usePortfoyler();
  const digerleri = liste.filter((x) => x.id !== secili?.id && x.tur !== 'gerçek');
  const [hedef, setHedef] = useState<string | null>(null);
  const [tutar, setTutar] = useState('');
  const [serbest, setSerbest] = useState<number | null>(null);
  const [gidiyor, setGidiyor] = useState(false);
  const [bitti, setBitti] = useState<{ tutar: number; ad: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!secili) return;
      emirApi.pozisyonlar(secili.id).then((p) => setSerbest(p.kullanilabilir_nakit), () => setSerbest(secili.nakit));
    }, [secili?.id, secili?.nakit]),
  );

  const secilenHedef = digerleri.find((x) => x.id === (hedef ?? digerleri[0]?.id));
  const sayi = sayiOku(tutar);
  const gecerli = !!secilenHedef && sayi > 0 && serbest !== null && sayi <= serbest;

  async function aktar() {
    if (!secili || !secilenHedef || !gecerli) return;
    setGidiyor(true);
    try {
      await ekApi.aktar(secili.id, secilenHedef.id, sayi);
      await portfoyleriYenile();
      setBitti({ tutar: sayi, ad: secilenHedef.ad });
      setTutar('');
    } catch (e) {
      Uyari.alert(tx('Aktarılamadı'), hataMetni(e));
    } finally {
      setGidiyor(false);
    }
  }

  return (
    <RenkliEkran r={R} baslik={tx('Para aktar')} alt={tx('Portföylerin arasında')}>
      {!secili ? (
        <ActivityIndicator color={R.VURGU} />
      ) : digerleri.length === 0 ? (
        <View style={[S.kart, { alignItems: 'center' }]}>
          <View style={S.ikonDaire}>
            <Ikon name="swap-horizontal" size={20} color={R.VURGU} />
          </View>
          <Text style={S.bodyMedium}>{tx('Başka portföyün yok')}</Text>
          <Text style={[S.caption, { textAlign: 'center' }]}>Para aktarmak için en az iki sanal portföyün olmalı. Örneğin tx('Birikim') ya da tx('Emeklilik') diye ayrı bir portföy aç.</Text>
          <Pressable style={[S.anaBtn, { alignSelf: 'stretch' }]} onPress={() => router.push('/portfoy-yeni')}>
            <Ikon name="add" size={18} color={R.VURGU_YAZI} />
            <Text style={S.anaBtnText}>{tx('Yeni portföy oluştur')}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {bitti && (
            <View style={S.ozet}>
              <View style={S.row}>
                <Ikon name="checkmark-circle" size={18} color={colors.positive.text} />
                <Text style={S.bodyMedium}>{tx('{a} "{b}" portföyüne aktarıldı.', { a: formatTL(bitti.tutar), b: bitti.ad })}</Text>
              </View>
            </View>
          )}

          {/* Kimden → Nereye */}
          <View style={S.kart}>
            <Text style={S.caption}>{tx('Kimden')}</Text>
            <View style={S.ic}>
              <Text style={S.bodyMedium}>{secili.ad}</Text>
              <Text style={S.caption}>{tx('Aktarılabilir {a}', { a: serbest !== null ? formatTL(serbest) : '…' })}</Text>
            </View>
            <View style={{ alignItems: 'center', marginVertical: -4 }}>
              <View style={[S.ikonDaire, { width: 34, height: 34 }]}>
                <Ikon name="arrow-down" size={16} color={R.VURGU} />
              </View>
            </View>
            <Text style={S.caption}>{tx('Nereye')}</Text>
            {digerleri.map((x) => {
              const on = secilenHedef?.id === x.id;
              return (
                <Pressable key={x.id} style={[S.ic, on && { borderColor: R.VURGU, backgroundColor: R.HAFIF(0.08) }]} onPress={() => setHedef(x.id)}>
                  <View style={S.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[S.bodyMedium, on && { color: R.VURGU_ACIK }]}>{x.ad}</Text>
                      <Text style={S.caption}>{tx('Nakit')} {formatTL(x.nakit)}</Text>
                    </View>
                    {on && <Ikon name="checkmark-circle" size={20} color={R.VURGU} weight="fill" />}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={S.kart}>
            <View style={S.rowBetween}>
              <Text style={S.bodyMedium}>Tutar (₺)</Text>
              {serbest !== null && serbest > 0 && (
                <Pressable onPress={() => setTutar(String(Math.floor(serbest)))} hitSlop={8}>
                  <Text style={[S.caption, { color: R.VURGU, fontWeight: '700' }]}>{tx('Tümü')}</Text>
                </Pressable>
              )}
            </View>
            <TextInput style={S.girdi} value={tutar} onChangeText={(t) => setTutar(t.replace(/[^\d,]/g, '').slice(0, 10))} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.text.secondary} />
            {serbest !== null && sayi > serbest && <Text style={S.hata}>{tx('En fazla {a} aktarabilirsin (bekleyen alış emirleri düşüldü).', { a: formatTL(serbest) })}</Text>}
            {gecerli && secilenHedef && (
              <Text style={S.caption}>
                Sonra: {secili.ad} {formatTL(secili.nakit - sayi)} · {secilenHedef.ad} {formatTL(secilenHedef.nakit + sayi)}
              </Text>
            )}
            <Pressable style={[S.anaBtn, (!gecerli || gidiyor) && S.pasif]} disabled={!gecerli || gidiyor} onPress={aktar}>
              <Ikon name="swap-horizontal" size={18} color={R.VURGU_YAZI} />
              <Text style={S.anaBtnText}>{gidiyor ? tx('Aktarılıyor…') : tx('Aktar')}</Text>
            </Pressable>
            <Text style={S.caption}>Sanal paradır. Aktarılan tutar iki portföyde de kazanç sayılmaz; eklenen ya da çekilen para sayılır.</Text>
          </View>
        </>
      )}
    </RenkliEkran>
  );
}
