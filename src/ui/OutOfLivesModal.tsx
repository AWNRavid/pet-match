import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLivesStore } from '../state/livesStore';
import { formatCountdown } from './LivesBar';

interface OutOfLivesModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Shown when a child runs out of lives.
 *
 * Deliberately contains no purchase offer and no "watch an ad" button. The
 * only thing on offer is the truth — how long until a life returns — and a way
 * back. Selling to a child at the moment they have been locked out is exactly
 * the pattern regulators single out, and it is the wrong thing to do besides.
 */
export function OutOfLivesModal({ visible, onClose }: OutOfLivesModalProps) {
  const nextLifeAt = useLivesStore((state) => state.nextLifeAt);
  const refresh = useLivesStore((state) => state.refresh);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!visible || nextLifeAt === null) {
      setRemaining(null);
      return;
    }

    const tick = () => {
      const ms = nextLifeAt - Date.now();
      if (ms <= 0) {
        refresh();
        setRemaining(null);
      } else {
        setRemaining(ms);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [visible, nextLifeAt, refresh]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.hearts}>♥</Text>
          <Text style={styles.heading}>Nyawa Habis</Text>
          <Text style={styles.body}>
            Istirahat dulu sebentar ya! Nyawa akan kembali dengan sendirinya.
          </Text>

          {remaining !== null ? (
            <View style={styles.timerBox}>
              <Text style={styles.timerLabel}>Nyawa berikutnya dalam</Text>
              <Text style={styles.timerValue}>{formatCountdown(remaining)}</Text>
            </View>
          ) : null}

          <Pressable style={styles.button} onPress={onClose} accessibilityRole="button">
            <Text style={styles.buttonText}>Kembali</Text>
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
    padding: 26,
    alignItems: 'center',
  },
  hearts: { color: '#4A5B8F', fontSize: 52 },
  heading: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', marginTop: 6 },
  body: {
    color: '#BFD3FF',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 21,
  },
  timerBox: { alignItems: 'center', marginTop: 18 },
  timerLabel: { color: '#8FA6DD', fontSize: 13 },
  timerValue: { color: '#FFD23D', fontSize: 34, fontWeight: '900' },
  button: {
    backgroundColor: '#3D549B',
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 16,
    marginTop: 22,
  },
  buttonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
});
