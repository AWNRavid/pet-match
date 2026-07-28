import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAudienceStore } from '../audience/audienceStore';
import { isValidBirthYear } from '../audience/audienceLogic';

interface AgeGateScreenProps {
  /** Current year, injected so it is testable and deterministic. */
  currentYear: number;
  onDone: () => void;
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/**
 * Neutral age screen, shown once before anything else.
 *
 * This is a legal gate, not a UX flourish, and it follows the FTC's rules to
 * the letter:
 *   - It asks for a birth month and year, NOT "are you a child?".
 *   - Nothing is preselected and there is no default — the continue button is
 *     inert until the player makes a real choice.
 *   - No text hints which answer keeps which features open.
 *   - Once submitted the result is locked; App.tsx never shows this again and
 *     there is no back button to retry with a different age.
 *
 * The year list is presented newest-first only for scrolling convenience; that
 * is not a default — no value is selected until tapped.
 */
export function AgeGateScreen({ currentYear, onDone }: AgeGateScreenProps) {
  const submitBirthYear = useAudienceStore((state) => state.submitBirthYear);
  const [month, setMonth] = useState<number | null>(null);
  const [year, setYear] = useState<number | null>(null);

  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = currentYear; y >= currentYear - 100; y--) list.push(y);
    return list;
  }, [currentYear]);

  const canContinue = month !== null && year !== null && isValidBirthYear(year, currentYear);

  const handleContinue = () => {
    if (year === null || !isValidBirthYear(year, currentYear)) return;
    const mode = submitBirthYear(year, currentYear);
    if (mode !== 'unknown') onDone();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Selamat datang!</Text>
      <Text style={styles.subtitle}>Kapan kamu lahir?</Text>

      <Text style={styles.label}>Bulan</Text>
      <View style={styles.monthGrid}>
        {MONTHS.map((name, index) => {
          const value = index + 1;
          const selected = month === value;
          return (
            <Pressable
              key={value}
              onPress={() => setMonth(value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.monthChip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Tahun</Text>
      <ScrollView style={styles.yearScroll} contentContainerStyle={styles.yearContent}>
        {years.map((y) => {
          const selected = year === y;
          return (
            <Pressable
              key={y}
              onPress={() => setYear(y)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.yearChip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{y}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        onPress={handleContinue}
        disabled={!canContinue}
        accessibilityRole="button"
        style={[styles.continueButton, !canContinue && styles.continueDisabled]}
      >
        <Text style={styles.continueText}>Lanjut</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2B3A67', padding: 24 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', textAlign: 'center', marginTop: 24 },
  subtitle: { color: '#BFD3FF', fontSize: 17, textAlign: 'center', marginTop: 8, marginBottom: 20 },
  label: { color: '#8FA6DD', fontSize: 14, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthChip: {
    backgroundColor: '#3D549B',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    margin: 3,
  },
  yearScroll: { maxHeight: 220, marginBottom: 8 },
  yearContent: { paddingVertical: 4 },
  yearChip: {
    backgroundColor: '#3D549B',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 6,
    alignItems: 'center',
  },
  chipSelected: { backgroundColor: '#FFD23D' },
  chipText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  chipTextSelected: { color: '#2B3A67', fontWeight: '900' },
  continueButton: {
    backgroundColor: '#4CAF50',
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  continueDisabled: { backgroundColor: '#3A4A73', opacity: 0.5 },
  continueText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
});
