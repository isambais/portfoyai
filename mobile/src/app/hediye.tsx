// Hediye hisse / altın gönder (v1.16): elindeki bir yatırımın bir kısmını, PortföyAI kullanan bir arkadaşına hediye et.
// Arkadaşının ilk sanal portföyüne, bugünkü fiyatla eklenir. Garanti BBVA "hediye altın", Robinhood "gift stock" gibi.
import { t as tx, YEREL } from '@/i18n';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Uyari } from '@/components/uyari';
import { ActivityIndicator } from '@/components/yukleniyor';

import { ekApi, type Hediye } from '@/api/ek';
import { emirApi, formatMiktar, type Pozisyon } from '@/api/emir';
import { hataMetni } from '@/api/istemci';
import { AssetLogo } from '@/components/asset-logo';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { usePortfoyler } from '@/hooks/use-portfoyler';
import { colors } from '@/theme';
import { formatTL } from '@/utils/format';

const R = renkler('#F472B6', '#DB2777', '#2A0718', '#FBCFE8');
const S = stiller(R);
const sayiOku = (t: string) => Number(t.replace(/\./g, '').replace(',', '.')) || 0;
const zamanYaz = (iso: string) => new Date(iso).toLocaleDateString(YEREL, { day: 'numeric', month: 'long' });

export default function HediyeEkrani() {
  const { secili } = usePortfoyler();
  const [poz, setPoz] = useState<Pozisyon[] | null>(null);
  const [liste, setListe] = useState<Hediye[]>([]);
  const [eposta, setEposta] = useState('');
  const [varlik, setVarlik] = useState<string | null>(null);
  const [miktar, setMiktar] = useState('');
  const [not, setNot] = useState('');
  const [gidiyor, setGidiyor] = useState(false);

  const yukle = useCallback(() => {
    if (!secili) return;
    emirApi.pozisyonlar(secili.id).then((p) => setPoz(p.pozisyonlar), () => setPoz([]));
    ekApi.hediyeler().then(setListe, () => setListe([]));
  }, [secili?.id]);
  useFocusEffect(yukle);

  const secilen = (poz ?? []).find((x) => x.varlik === (varlik ?? poz?.[0]?.varlik));
  const adet = sayiOku(miktar);
  const deger = secilen?.son_fiyat ? adet * secilen.son_fiyat : 0;
  const epostaGecerli = /^\S+@\S+\.\S+$/.test(eposta.trim());
  const gecerli = !!secilen && epostaGecerli && adet > 0 && adet <= secilen.miktar;

  function gonder() {
    if (!secili || !secilen || !gecerli) return;
    Uyari.alert(tx('Hediye gönderilsin mi?'), tx('{a} {b} (≈ {c}) → {d}\nGeri alınamaz.', { a: formatMiktar(adet), b: secilen.varlik, c: formatTL(deger), d: eposta.trim() }), [
      { text: tx('Vazgeç'), style: 'cancel' },
      {
        text: tx('Gönder'),
        onPress: async () => {
          setGidiyor(true);
          try {
            await ekApi.hediyeGonder(secili.id, { eposta: eposta.trim(), varlik: secilen.varlik, miktar: adet, ...(not.trim() ? { not: not.trim() } : {}) });
            setMiktar('');
            setNot('');
            yukle();
          } catch (e) {
            Uyari.alert(tx('Gönderilemedi'), hataMetni(e));
          } finally {
            setGidiyor(false);
          }
        },
      },
    ]);
  }

  return (
    <RenkliEkran r={R} baslik={tx('Hediye gönder')} alt={tx('Hisse ya da altın')}>
      <View style={S.kart}>
        <View style={S.hap}>
          <Text style={S.hapText}>{tx('ARKADAŞINA HEDİYE ET')}</Text>
        </View>
        <Text style={S.caption}>{tx('Elindeki yatırımdan bir parça, PortföyAI kullanan arkadaşının portföyüne bugünkü fiyatla eklenir. Sanal paradır.')}</Text>

        <Text style={S.bodyMedium}>Kime? (e-posta)</Text>
        <TextInput
          style={[S.girdi, { fontSize: 16, fontWeight: '500' }]}
          value={eposta}
          onChangeText={setEposta}
          placeholder="arkadas@ornek.com"
          placeholderTextColor={colors.text.secondary}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <Text style={S.bodyMedium}>Ne hediye edeceksin?</Text>
        {poz === null ? (
          <ActivityIndicator color={R.VURGU} />
        ) : poz.length === 0 ? (
          <Text style={S.caption}>{tx('Elinde hediye edebileceğin bir yatırım yok. Önce Al / Sat ile al.')}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
            {poz.map((x) => (
              <Pressable key={x.varlik} onPress={() => setVarlik(x.varlik)} style={[S.chip, secilen?.varlik === x.varlik && S.chipOn]}>
                <Text style={[S.chipText, secilen?.varlik === x.varlik && S.chipTextOn]}>{x.varlik}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {secilen && (
          <>
            <View style={S.rowBetween}>
              <Text style={S.caption}>
                Elinde {formatMiktar(secilen.miktar)} · {secilen.son_fiyat !== null ? formatTL(secilen.son_fiyat) : '—'}
              </Text>
              <Pressable onPress={() => setMiktar(String(secilen.miktar).replace('.', ','))} hitSlop={8}>
                <Text style={[S.caption, { color: R.VURGU, fontWeight: '700' }]}>{tx('Tümü')}</Text>
              </Pressable>
            </View>
            <TextInput style={S.girdi} value={miktar} onChangeText={setMiktar} keyboardType="decimal-pad" placeholder={tx('Adet')} placeholderTextColor={colors.text.secondary} />
            {adet > secilen.miktar && <Text style={S.hata}>{tx('Elindekinden fazla.')}</Text>}
          </>
        )}

        <Text style={S.bodyMedium}>Not (isteğe bağlı)</Text>
        <TextInput
          style={[S.girdi, { fontSize: 15, fontWeight: '400' }]}
          value={not}
          onChangeText={(t) => setNot(t.slice(0, 140))}
          placeholder={tx('Doğum günün kutlu olsun!')}
          placeholderTextColor={colors.text.secondary}
        />

        {gecerli && secilen && (
          <View style={S.ozet}>
            <Text style={S.body}>
              {formatMiktar(adet)} {secilen.varlik} <Text style={{ fontWeight: '800' }}>≈ {formatTL(deger)}</Text>
            </Text>
            <Text style={S.caption}>Senin portföyünden düşer; arkadaşının portföyüne bu fiyatla eklenir. Arkadaşına bildirim gider.</Text>
          </View>
        )}
        <Pressable style={[S.anaBtn, (!gecerli || gidiyor) && S.pasif]} disabled={!gecerli || gidiyor} onPress={gonder}>
          <Ikon name="send" size={18} color={R.VURGU_YAZI} />
          <Text style={S.anaBtnText}>{gidiyor ? tx('Gönderiliyor…') : tx('Hediyeyi gönder')}</Text>
        </Pressable>
      </View>

      {liste.length > 0 && (
        <>
          <Text style={S.bolum}>{tx('Hediyelerin')}</Text>
          <View style={S.kart}>
            {liste.map((h, i) => (
              <View key={h.id} style={[S.satir, i > 0 && S.ayrac]}>
                <AssetLogo name={h.varlik} size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={S.bodyMedium}>
                    {h.yon === 'giden' ? tx('{a} kişisine', { a: h.kisi }) : tx('{a} sana', { a: h.kisi })} · {h.varlik}
                  </Text>
                  <Text style={S.caption} numberOfLines={2}>
                    {zamanYaz(h.zaman)} · {formatMiktar(h.miktar)} adet{h.not_ ? ` · “${h.not_}”` : ''}
                  </Text>
                </View>
                <Text style={[S.bodyMedium, { color: h.yon === 'gelen' ? colors.positive.text : colors.text.secondary }]}>
                  {h.yon === 'gelen' ? '+' : '−'}
                  {formatTL(h.deger)}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </RenkliEkran>
  );
}
