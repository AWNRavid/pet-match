import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

interface ResultOverlayProps {
  visible: boolean;
  won: boolean;
  stars: number;
  score: number;
  hasNextLevel: boolean;
  onRetry: () => void;
  onNext: () => void;
  onHome: () => void;
}

/**
 * End-of-level screen.
 *
 * Deliberately free of any purchase prompt. Offering something to buy right
 * after a child loses exploits frustration, and that moment is exactly what
 * regulators single out — so the only actions here are retry, next and home.
 */
export function ResultOverlay({
  visible,
  won,
  stars,
  score,
  hasNextLevel,
  onRetry,
  onNext,
  onHome,
}: ResultOverlayProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onHome}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.heading}>{won ? 'Hebat!' : 'Coba Lagi Ya!'}</Text>

          <View style={styles.starRow}>
            {[0, 1, 2].map((index) => (
              <Text key={index} style={index < stars ? styles.starOn : styles.starOff}>
                ★
              </Text>
            ))}
          </View>

          <Text style={styles.scoreLabel}>Skor</Text>
          <Text style={styles.scoreValue}>{score}</Text>

          <Text style={styles.encouragement}>
            {won
              ? 'Kamu berhasil mengumpulkan cukup poin!'
              : 'Belum cukup poin. Kamu pasti bisa!'}
          </Text>

          {/* A gift for playing well — never a purchase offer. */}
          {won && stars >= 3 ? (
            <View style={styles.reward}>
              <Text style={styles.rewardText}>🎁 Kamu dapat 1 Bom gratis!</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable style={[styles.button, styles.secondary]} onPress={onRetry}>
              <Text style={styles.secondaryText}>Ulangi</Text>
            </Pressable>
            {won && hasNextLevel ? (
              <Pressable style={[styles.button, styles.primary]} onPress={onNext}>
                <Text style={styles.primaryText}>Lanjut</Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable onPress={onHome} style={styles.homeLink}>
            <Text style={styles.homeText}>Kembali ke daftar level</Text>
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
    maxWidth: 360,
    backgroundColor: '#2B3A67',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  heading: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  starRow: { flexDirection: 'row', marginTop: 12, gap: 6 },
  starOn: { color: '#FFD23D', fontSize: 40 },
  starOff: { color: '#54689F', fontSize: 40 },
  scoreLabel: { color: '#8FA6DD', fontSize: 13, marginTop: 14 },
  scoreValue: { color: '#FFFFFF', fontSize: 34, fontWeight: '900' },
  encouragement: {
    color: '#BFD3FF',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 20,
  },
  reward: {
    backgroundColor: '#1F7A34',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 18,
    marginTop: 14,
  },
  rewardText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 22 },
  button: { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 16, minWidth: 120 },
  primary: { backgroundColor: '#4CAF50' },
  secondary: { backgroundColor: '#3D549B' },
  primaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  secondaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  homeLink: { marginTop: 16, padding: 8 },
  homeText: { color: '#8FA6DD', fontSize: 14 },
});
