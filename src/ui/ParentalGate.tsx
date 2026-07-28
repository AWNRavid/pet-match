import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { isCorrect, makeChallenge } from './parentalGateLogic';

interface ParentalGateProps {
  visible: boolean;
  /** A changing value (e.g. Date.now()) so the challenge differs each time. */
  seed: number;
  onPass: () => void;
  onCancel: () => void;
}

/**
 * Stands in front of a purchase in child mode.
 *
 * A short multiplication an adult clears in a second but a young child cannot
 * pass by accident. Deliberately not a purchase prompt itself — it only decides
 * whether the buy flow may continue.
 */
export function ParentalGate({ visible, seed, onPass, onCancel }: ParentalGateProps) {
  const challenge = useMemo(() => makeChallenge(seed), [seed]);
  const [wrong, setWrong] = useState(false);

  const handlePick = (value: number) => {
    if (isCorrect(challenge, value)) {
      setWrong(false);
      onPass();
    } else {
      setWrong(true);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.heading}>Untuk Orang Tua</Text>
          <Text style={styles.body}>Selesaikan soal ini untuk melanjutkan.</Text>

          <Text style={styles.question}>
            {challenge.a} × {challenge.b} = ?
          </Text>

          <View style={styles.options}>
            {challenge.options.map((value) => (
              <Pressable
                key={value}
                onPress={() => handlePick(value)}
                accessibilityRole="button"
                style={styles.option}
              >
                <Text style={styles.optionText}>{value}</Text>
              </Pressable>
            ))}
          </View>

          {wrong ? <Text style={styles.wrong}>Salah, coba lagi.</Text> : null}

          <Pressable onPress={onCancel} style={styles.cancel}>
            <Text style={styles.cancelText}>Batal</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#0A122EDD',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#2B3A67',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  heading: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  body: { color: '#BFD3FF', fontSize: 14, textAlign: 'center', marginTop: 8 },
  question: { color: '#FFD23D', fontSize: 40, fontWeight: '900', marginTop: 18 },
  options: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 20 },
  option: {
    backgroundColor: '#3D549B',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 26,
    margin: 4,
    minWidth: 76,
    alignItems: 'center',
  },
  optionText: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  wrong: { color: '#FF8A8A', fontSize: 14, marginTop: 14 },
  cancel: { marginTop: 18, padding: 8 },
  cancelText: { color: '#8FA6DD', fontSize: 15 },
});
