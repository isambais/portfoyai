// UC-34: Günün kartı — uygulamadaki özelliklere bağlı 1 dakikalık kartlar + finans sözlüğü.
// İçerik ve ilerleme backend'den (config/ogren.json + lesson_progress). Her kart ilgili ekrana götürür.
import { t, YEREL } from '@/i18n';
import { router } from 'expo-router';
import { useFocusEffect } from '@/hooks/odak';
import { useCallback, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ActivityIndicator } from '@/components/yukleniyor';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { hataMetni } from '@/api/istemci';
import { type Ogren, type OgrenKart, ogrenApi } from '@/api/ogren';
import { Ikon } from '@/components/ikon';
import { RenkliEkran, renkler, stiller } from '@/components/renkli-ekran';
import { colors } from '@/theme';

const R = renkler('#FCD34D', '#B45309', '#2A1E02', '#FEF3C7');
const S = stiller(R);

export default function LearnScreen() {
  const [veri, setVeri] = useState<Ogren | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [tumKartlar, setTumKartlar] = useState(false);
  const [tumSozluk, setTumSozluk] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setHata(null);
      ogrenApi.getir().then(setVeri, (e) => setHata(hataMetni(e)));
    }, []),
  );

  function isaretle(k: OgrenKart, v: boolean) {
    setVeri((d) => (d ? { ...d, tamamlanan: d.tamamlanan + (v ? 1 : -1), kartlar: d.kartlar.map((x) => (x.id === k.id ? { ...x, tamamlandi: v } : x)) } : d));
    (v ? ogrenApi.tamamla(k.id) : ogrenApi.geriAl(k.id)).catch(() => ogrenApi.getir().then(setVeri, () => {}));
  }

  if (!veri) {
    return (
      <RenkliEkran r={R} baslik={t('Öğren')} alt={t('1 dakikalık kartlar')}>
        {hata ? <Text style={S.hata}>{hata}</Text> : <ActivityIndicator color={R.VURGU} />}
      </RenkliEkran>
    );
  }

  const gunun = veri.kartlar.find((k) => k.id === veri.gunun_karti) ?? veri.kartlar[0];
  const digerleri = veri.kartlar.filter((k) => k.id !== gunun.id);
  const toplam = veri.kartlar.length;
  const terms = veri.sozluk.filter((g) => g.terim.toLocaleLowerCase(YEREL).includes(q.toLocaleLowerCase(YEREL)));
  // Sayfa uzamasın: önce birkaç tane, "Tümünü gör" ile hepsi. Aramada bütün eşleşenler görünür.
  const ILK_KART = 3;
  const ILK_TERIM = 4;
  const gorunenKartlar = tumKartlar ? digerleri : digerleri.slice(0, ILK_KART);
  const gorunenTerimler = q || tumSozluk ? terms : terms.slice(0, ILK_TERIM);
  const Tumu = ({ acik, sayi, onPress }: { acik: boolean; sayi: number; onPress: () => void }) => (
    <Pressable onPress={onPress} hitSlop={8} style={[S.row, { justifyContent: 'center', paddingVertical: 10 }]}>
      <Text style={[S.caption, { color: R.VURGU, fontWeight: '700' }]}>{acik ? t('Daha az göster') : t('Tümünü gör ({a})', { a: sayi })}</Text>
      <Ikon name={acik ? 'chevron-up' : 'chevron-down'} size={14} color={R.VURGU} />
    </Pressable>
  );

  const Icerik = ({ k }: { k: OgrenKart }) => (
    <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={{ gap: 10 }}>
      <Text style={S.body}>{k.metin}</Text>
      <View style={S.ozet}>
        <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1, color: R.VURGU_ACIK }}>{t('ÖRNEK')}</Text>
        <Text style={S.body}>{k.ornek}</Text>
      </View>
      <Pressable style={[S.ic, { flexDirection: 'row', alignItems: 'center', gap: 10 }]} onPress={() => router.push(k.uygulamada.yol as never)}>
        <Ikon name="arrow-forward" size={16} color={R.VURGU} />
        <View style={{ flex: 1 }}>
          <Text style={S.bodyMedium}>{t('Uygulamada gör: {a}', { a: k.uygulamada.ad })}</Text>
          <Text style={S.caption}>{k.uygulamada.not_}</Text>
        </View>
      </Pressable>
      {!k.tamamlandi ? (
        <Pressable style={[S.anaBtn, { paddingVertical: 11 }]} onPress={() => isaretle(k, true)}>
          <Ikon name="checkmark" size={16} color={R.VURGU_YAZI} />
          <Text style={S.anaBtnText}>{t('Anladım')}</Text>
        </Pressable>
      ) : (
        <Pressable style={S.row} onPress={() => isaretle(k, false)} hitSlop={6}>
          <Ikon name="checkmark-circle" size={16} color={colors.positive.text} />
          <Text style={[S.caption, { color: colors.positive.text, fontWeight: '700' }]}>{t('Tamamlandı')}</Text>
          <Text style={S.caption}>{t('· geri al')}</Text>
        </Pressable>
      )}
    </Animated.View>
  );

  return (
    <RenkliEkran
      r={R}
      baslik={t('Öğren')}
      alt={t('1 dakikalık kartlarla, uygulamadaki her şeyin mantığı')}
      sag={
        <View style={S.hap}>
          <Text style={S.hapText}>
            {veri.tamamlanan}/{toplam}
          </Text>
        </View>
      }
    >
      {/* ── İlerleme ── */}
      <View style={{ gap: 6 }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: R.HAFIF(0.12), overflow: 'hidden' }}>
          <View style={{ height: 6, borderRadius: 3, width: `${(veri.tamamlanan / toplam) * 100}%`, backgroundColor: R.VURGU }} />
        </View>
        <Text style={S.caption}>{veri.tamamlanan === toplam ? t('Hepsini tamamladın.') : t('{a} kart kaldı', { a: toplam - veri.tamamlanan })}</Text>
      </View>

      {/* ── Günün kartı ── */}
      <View style={[S.kart, { borderColor: R.HAFIF(0.4) }]}>
        <View style={S.rowBetween}>
          <View style={S.hap}>
            <Text style={S.hapText}>{t('GÜNÜN KARTI')}</Text>
          </View>
          <Text style={S.caption}>{gunun.dk} dk</Text>
        </View>
        <View style={S.satir}>
          <View style={[S.ikonDaire, { width: 46, height: 46, borderRadius: 23 }]}>
            <Ikon name={gunun.tamamlandi ? 'checkmark-circle' : 'bulb'} size={22} color={gunun.tamamlandi ? colors.positive.text : R.VURGU} />
          </View>
          <Text style={[S.bodyMedium, { flex: 1, fontSize: 18, lineHeight: 24 }]}>{gunun.baslik}</Text>
        </View>
        <Icerik k={gunun} />
      </View>

      {/* ── Diğer kartlar: tek kartta kısa satırlar ── */}
      <Text style={S.bolum}>{t('Diğer kartlar')}</Text>
      <View style={[S.kart, { paddingVertical: 4 }]}>
        {gorunenKartlar.map((k, i) => {
          const acik = open === k.id;
          return (
            <View key={k.id} style={i > 0 && S.ayrac}>
              <Pressable style={S.satir} onPress={() => setOpen(acik ? null : k.id)}>
                <View style={[S.ikonDaire, { width: 34, height: 34 }, k.tamamlandi && { backgroundColor: 'rgba(52,211,153,0.14)' }]}>
                  <Ikon name={k.tamamlandi ? 'checkmark-circle' : 'bulb'} size={16} color={k.tamamlandi ? colors.positive.text : R.VURGU} />
                </View>
                <Text style={[S.bodyMedium, { flex: 1 }]} numberOfLines={acik ? 3 : 1}>
                  {k.baslik}
                </Text>
                <Ikon name={acik ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.secondary} />
              </Pressable>
              {acik && (
                <View style={{ paddingBottom: 12 }}>
                  <Icerik k={k} />
                </View>
              )}
            </View>
          );
        })}
        {digerleri.length > ILK_KART && <Tumu acik={tumKartlar} sayi={digerleri.length} onPress={() => setTumKartlar(!tumKartlar)} />}
      </View>

      {/* ── Sözlük ── */}
      <Text style={S.bolum}>{t('Finans sözlüğü')}</Text>
      <View style={S.kart}>
        <View style={[S.ic, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2, borderRadius: 999, borderColor: R.HAFIF(0.25) }]}>
          <Ikon name="search" size={16} color={colors.text.secondary} />
          <TextInput
            style={{ flex: 1, paddingVertical: 10, fontSize: 14, color: colors.text.primary }}
            value={q}
            onChangeText={setQ}
            placeholder={t('{a} terim içinde ara', { a: veri.sozluk.length })}
            placeholderTextColor={colors.text.secondary}
          />
        </View>
        {gorunenTerimler.map((g, i) => (
          <View key={g.terim} style={[{ paddingVertical: 10, gap: 2 }, i > 0 && S.ayrac]}>
            <Text style={S.bodyMedium}>{g.terim}</Text>
            <Text style={S.caption}>{g.anlam}</Text>
          </View>
        ))}
        {terms.length === 0 && <Text style={S.caption}>{t('Bulunamadı.')}</Text>}
        {!q && terms.length > ILK_TERIM && <Tumu acik={tumSozluk} sayi={terms.length} onPress={() => setTumSozluk(!tumSozluk)} />}
      </View>
    </RenkliEkran>
  );
}
