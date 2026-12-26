// "Neyi takip etmek istersin?" paneli — Ana Sayfa'daki favori kartları için.
// Hız için: kendi bileşeni (Ana Sayfa her dokunuşta yeniden çizilmez), seçimler panelde tutulur ve
// panel kapanınca tek seferde kaydedilir; liste FlatList ile yalnız görünen satırları çizer, satırlar memo.
import { t, YEREL } from '@/i18n';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AssetLogo } from '@/components/asset-logo';
import { CamPanel } from '@/components/cam-panel';
import { Ikon } from '@/components/ikon';
import { PressScale } from '@/components/motion';
import { favoriler } from '@/hooks/use-favoriler';
import { colors, karanlik, spacing } from '@/theme';
import { formatPct, formatTL } from '@/utils/format';

export type TakipOgesi = { key: string; name: string; group: string; price: number; changePct: number; unit: string };
const SARI = '#FACC15';

const Satir = memo(function Satir({ m, on, ilk, onBas }: { m: TakipOgesi; on: boolean; ilk: boolean; onBas: (k: string) => void }) {
  const up = m.changePct >= 0;
  return (
    <Pressable
      style={({ pressed }) => [st.satir, !ilk && st.ayrac, on && st.satirOn, pressed && { opacity: 0.6 }]}
      onPress={() => onBas(m.key)}
      accessibilityLabel={`${m.name}, ${on ? 'takipte, çıkar' : 'takip et'}`}
    >
      <AssetLogo name={m.key} size={38} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={st.ad} numberOfLines={1}>
          {m.name}
        </Text>
        <Text style={st.alt}>{t(m.group)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        <Text style={st.fiyat}>{m.unit === 'puan' ? m.price.toLocaleString(YEREL, { maximumFractionDigits: 0 }) : formatTL(m.price)}</Text>
        <Text style={[st.alt, { color: up ? '#4ADE80' : '#F87171', fontWeight: '700' }]}>
          {up ? '+' : '−'}
          {formatPct(Math.abs(m.changePct))}
        </Text>
      </View>
      <View style={[st.yildiz, on && st.yildizOn]}>
        <Ikon name={on ? 'star' : 'star-outline'} size={17} color={on ? SARI : colors.text.secondary} />
      </View>
    </Pressable>
  );
});

export function TakipPaneli({ acik, onKapat, liste, vurgu, vurguAcik, vurguYazi }: { acik: boolean; onKapat: () => void; liste: TakipOgesi[]; vurgu: string; vurguAcik: string; vurguYazi: string }) {
  const [secili, setSecili] = useState<string[]>([]);
  const [ara, setAra] = useState('');
  const [grup, setGrup] = useState<string | null>(null);
  const acildi = useCallback(() => {
    setSecili(favoriler.hepsi());
    setAra('');
    setGrup(null);
  }, []);
  const bas = useCallback((k: string) => setSecili((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k])), []);
  const kapat = () => {
    favoriler.ayarla(secili); // seçimler tek seferde kaydedilir
    onKapat();
  };
  const gruplar = useMemo(() => Array.from(new Set(liste.map((m) => m.group).filter(Boolean))), [liste]);
  const gorunen = useMemo(() => {
    const q = ara.trim().toLocaleLowerCase(YEREL);
    return liste.filter((m) => (!grup || m.group === grup) && (!q || m.name.toLocaleLowerCase(YEREL).includes(q) || m.key.toLowerCase().includes(q)));
  }, [liste, ara, grup]);
  const seciliSet = useMemo(() => new Set(secili), [secili]);

  return (
    <CamPanel acik={acik} sabit onKapat={kapat} onAcildi={acildi}>
      <View style={st.ust}>
        <View style={st.daire}>
          <Ikon name="star" size={18} color={SARI} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.baslik}>Neyi takip etmek istersin?</Text>
          <Text style={st.alt}>{t('Seçtiklerin Ana Sayfa\'da ve Piyasa\'da görünür')}</Text>
        </View>
        <View style={[st.sayi, { backgroundColor: vurgu + '24' }]}>
          <Text style={[st.sayiText, { color: vurguAcik }]}>{t('{a} seçili', { a: secili.length })}</Text>
        </View>
      </View>
      <View style={st.arama}>
        <Ikon name="search" size={16} color={colors.text.secondary} />
        <TextInput
          style={st.aramaGirdi}
          value={ara}
          onChangeText={setAra}
          placeholder={t('Altın, dolar, THYAO…')}
          placeholderTextColor={colors.text.secondary}
          accessibilityLabel={t('Varlık ara')}
        />
        {ara !== '' && (
          <Pressable onPress={() => setAra('')} hitSlop={8} accessibilityLabel={t('Aramayı temizle')}>
            <Ikon name="close-circle" size={18} color={colors.text.secondary} />
          </Pressable>
        )}
      </View>
      <View style={st.cipler}>
        {[null, ...gruplar].map((g) => {
          const on = grup === g;
          return (
            <Pressable key={g ?? 'tum'} onPress={() => setGrup(g)} style={[st.cip, on && { backgroundColor: vurgu, borderColor: vurgu }]}>
              <Text style={[st.cipText, on && { color: vurguYazi }]}>{g ?? t('Tümü')}</Text>
            </Pressable>
          );
        })}
      </View>
      <FlatList
        style={{ flex: 1 }}
        data={gorunen}
        keyExtractor={(m) => m.key}
        renderItem={({ item, index }) => <Satir m={item} on={seciliSet.has(item.key)} ilk={index === 0} onBas={bas} />}
        extraData={seciliSet}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        automaticallyAdjustKeyboardInsets
        ListEmptyComponent={<Text style={[st.alt, { textAlign: 'center', padding: spacing.lg }]}>{t('Sonuç yok.')}</Text>}
      />
      <PressScale style={[st.tamam, { backgroundColor: vurgu, shadowColor: vurgu }]} onPress={kapat}>
        <Ikon name="checkmark" size={18} color={vurguYazi} />
        <Text style={[st.tamamText, { color: vurguYazi }]}>{t('Tamam')}</Text>
      </PressScale>
    </CamPanel>
  );
}

const CIZGI = karanlik ? 'rgba(255,255,255,0.08)' : colors.edge;
const st = StyleSheet.create({
  ust: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  daire: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(250,204,21,0.14)' },
  baslik: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.text.primary, letterSpacing: -0.3 },
  alt: { fontSize: 12, color: colors.text.secondary },
  sayi: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  sayiText: { fontSize: 11, fontWeight: '800' },
  arama: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: CIZGI, backgroundColor: karanlik ? 'rgba(255,255,255,0.05)' : colors.surface },
  aramaGirdi: { flex: 1, paddingVertical: 11, fontSize: 15, color: colors.text.primary },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: { borderWidth: 1, borderColor: CIZGI, backgroundColor: karanlik ? 'rgba(255,255,255,0.04)' : colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  cipText: { fontSize: 12, fontWeight: '700', color: colors.text.primary },
  satir: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: 11, paddingHorizontal: 6, borderRadius: 14 },
  satirOn: { backgroundColor: 'rgba(250,204,21,0.06)' },
  ayrac: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  ad: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
  fiyat: { fontSize: 14, fontWeight: '700', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  yildiz: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: CIZGI },
  yildizOn: { backgroundColor: 'rgba(250,204,21,0.16)', borderColor: 'rgba(250,204,21,0.4)' },
  tamam: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 999, height: 50, shadowOpacity: karanlik ? 0.55 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  tamamText: { fontSize: 15, fontWeight: '800' },
});
