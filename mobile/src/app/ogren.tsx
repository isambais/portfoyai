import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GradientBg } from '@/components/gradient-bg';
import { ScreenHeader } from '@/components/screen-header';
import { mockGlossary, mockLessons } from '@/data/mock';
import { colors, radius, spacing, typography } from '@/theme';

// UC-34: 1 dakikalık eğitim kartları + finans sözlüğü (artık sekme değil, Ana Sayfa'dan açılıyor)
export default function LearnScreen() {
  const [open, setOpen] = useState<string | null>(mockLessons[0].id);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const terms = mockGlossary.filter((g) => g.term.toLocaleLowerCase('tr-TR').includes(q.toLocaleLowerCase('tr-TR')));

  return (
    <View style={styles.screen}>
      <GradientBg />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Öğren" />
          <Text style={styles.lead}>1 dakikalık kartlarla finansın temelleri.</Text>

          <View style={styles.progress}>
            <Text style={styles.small}>
              {done.size}/{mockLessons.length} kart tamamlandı
            </Text>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${(done.size / mockLessons.length) * 100}%` }]} />
            </View>
          </View>

          {mockLessons.map((l) => {
            const isOpen = open === l.id;
            const isDone = done.has(l.id);
            return (
              <Pressable key={l.id} style={[styles.glass, isOpen && styles.cardOpen]} onPress={() => setOpen(isOpen ? null : l.id)}>
                <View style={styles.row}>
                  <Ionicons name={isDone ? 'checkmark-circle' : 'book-outline'} size={20} color={isDone ? colors.positive.text : colors.accent.default} />
                  <Text style={[styles.cardHeading, { flex: 1 }]}>{l.title}</Text>
                  <Text style={styles.small}>{l.minutes} dk</Text>
                </View>
                {isOpen && (
                  <>
                    <Text style={styles.body}>{l.body}</Text>
                    <View style={styles.example}>
                      <Text style={styles.exampleLabel}>ÖRNEK</Text>
                      <Text style={styles.body}>{l.example}</Text>
                    </View>
                    {!isDone && (
                      <Pressable style={styles.doneBtn} onPress={() => setDone(new Set([...done, l.id]))}>
                        <Text style={styles.doneText}>ANLADIM</Text>
                      </Pressable>
                    )}
                  </>
                )}
              </Pressable>
            );
          })}

          <View style={styles.glass}>
            <Text style={styles.cardHeading}>Finans sözlüğü</Text>
            <View style={styles.search}>
              <Ionicons name="search" size={16} color={colors.text.secondary} />
              <TextInput style={styles.searchInput} value={q} onChangeText={setQ} placeholder="Terim ara" placeholderTextColor={colors.text.secondary} />
            </View>
            {terms.map((g) => (
              <View key={g.term} style={styles.term}>
                <Text style={styles.bodyMedium}>{g.term}</Text>
                <Text style={styles.small}>{g.meaning}</Text>
              </View>
            ))}
            {terms.length === 0 && <Text style={styles.small}>Bulunamadı.</Text>}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lead: { ...typography.body, color: colors.text.secondary },
  progress: { gap: 6 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,41,59,0.08)', overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.positive.text },
  glass: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardOpen: { backgroundColor: '#FFFFFF', borderColor: colors.accent.default },
  cardHeading: { ...typography.bodyMedium, fontSize: 16, color: colors.text.primary },
  example: { backgroundColor: colors.accent.light, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  exampleLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: colors.accent.default },
  doneBtn: { alignSelf: 'flex-start', backgroundColor: colors.primary.pressed, borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: 8 },
  doneText: { color: colors.text.inverse, fontWeight: '700', fontSize: 12, letterSpacing: 0.8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.edge, borderRadius: radius.full, paddingHorizontal: spacing.md },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14, color: colors.text.primary, outlineWidth: 0 },
  term: { borderTopWidth: 1, borderTopColor: colors.edge, paddingTop: spacing.sm, gap: 2 },
  body: { ...typography.body, color: colors.text.primary },
  bodyMedium: { ...typography.bodyMedium, color: colors.text.primary },
  small: { fontSize: 11, color: colors.text.secondary },
});
