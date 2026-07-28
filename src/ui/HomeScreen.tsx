import React, { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LEVELS, LevelDefinition } from '../game/levels';
import { useProgressStore } from '../state/progressStore';
import { useLivesStore } from '../state/livesStore';
import { useEntitlements } from '../state/entitlements';
import { useBoosterStore } from '../state/boosterStore';
import { useSoundStore } from '../audio/soundStore';
import { PET_VISUALS } from '../game/pets';
import { ALL_PETS } from '../game/types';
import { LivesBar } from './LivesBar';

interface HomeScreenProps {
  onSelectLevel: (level: LevelDefinition) => void;
  /** Raised when a level is tapped with no lives left. */
  onOutOfLives: () => void;
  /** Opens the shop. */
  onOpenStore: () => void;
}

/** Taps on the footer needed to toggle debug entitlements. */
const DEBUG_TAP_COUNT = 7;

function Stars({ count }: { count: number }) {
  return (
    <View style={styles.starRow}>
      {[0, 1, 2].map((index) => (
        <Text key={index} style={index < count ? styles.starOn : styles.starOff}>
          ★
        </Text>
      ))}
    </View>
  );
}

export function HomeScreen({ onSelectLevel, onOutOfLives, onOpenStore }: HomeScreenProps) {
  const stars = useProgressStore((state) => state.stars);
  const highestUnlocked = useProgressStore((state) => state.highestUnlocked);
  const totalStars = useProgressStore((state) => state.totalStars());
  const canPlay = useLivesStore((state) => state.canPlay());
  const refreshLives = useLivesStore((state) => state.refresh);
  const unlimitedLives = useEntitlements((state) => state.unlimitedLives);
  const setDebugEntitlements = useEntitlements((state) => state.setDebugEntitlements);
  const soundEnabled = useSoundStore((state) => state.soundEnabled);
  const toggleSound = useSoundStore((state) => state.toggleSound);
  const musicEnabled = useSoundStore((state) => state.musicEnabled);
  const toggleMusic = useSoundStore((state) => state.toggleMusic);

  const handleSelect = useCallback(
    (level: LevelDefinition) => {
      // Regeneration may have completed while this screen sat idle.
      refreshLives();
      if (!useLivesStore.getState().canPlay()) {
        onOutOfLives();
        return;
      }
      onSelectLevel(level);
    },
    [onSelectLevel, onOutOfLives, refreshLives],
  );

  /**
   * Hidden debug gate: seven taps on the footer toggles test mode.
   *
   * Test mode grants unlimited lives AND fills every booster to the cap, so the
   * whole "already purchased / stocked up" experience can be exercised before
   * any billing code exists.
   */
  const tapCount = useRef(0);
  const [debugNote, setDebugNote] = useState<string | null>(null);
  const handleDebugTap = useCallback(() => {
    tapCount.current += 1;
    if (tapCount.current < DEBUG_TAP_COUNT) return;
    tapCount.current = 0;
    const next = !unlimitedLives;
    setDebugEntitlements({ unlimitedLives: next });
    useBoosterStore.getState().setDebugStock(next);
    setDebugNote(
      next
        ? 'Debug AKTIF: nyawa ∞ + semua booster penuh'
        : 'Debug mati: nyawa & booster kembali normal',
    );
    setTimeout(() => setDebugNote(null), 2800);
  }, [unlimitedLives, setDebugEntitlements]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Pet Match</Text>
      <Text style={styles.subtitle}>Cocokkan 3 hewan yang sama!</Text>

      <Pressable onPress={onOpenStore} style={styles.storeButton} accessibilityRole="button">
        <Text style={styles.storeButtonText}>🛍️ Toko</Text>
      </Pressable>

      <View style={styles.petPreview}>
        {ALL_PETS.map((pet) => {
          const visual = PET_VISUALS[pet];
          return (
            <View key={pet} style={styles.petChip}>
              <View style={[styles.petDot, { backgroundColor: visual.color }]} />
              <Text style={styles.petName}>{visual.name}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.totalStarsBox}>
          <Text style={styles.totalStarsValue}>★ {totalStars}</Text>
          <Text style={styles.totalStarsLabel}>total bintang</Text>
        </View>
        <View style={styles.livesBox}>
          <LivesBar />
          <Text style={styles.totalStarsLabel}>nyawa</Text>
        </View>
        <Pressable
          onPress={toggleSound}
          style={styles.muteBox}
          accessibilityRole="button"
          accessibilityLabel={soundEnabled ? 'Matikan suara' : 'Nyalakan suara'}
        >
          <Text style={styles.muteIcon}>{soundEnabled ? '🔊' : '🔇'}</Text>
          <Text style={styles.totalStarsLabel}>suara</Text>
        </Pressable>
        {/*
          Music mutes separately from sound effects. A repeating loop is the thing
          a parent tires of first, while the effects are gameplay feedback worth
          keeping — one button for both would force giving up the useful half.
        */}
        <Pressable
          onPress={toggleMusic}
          style={styles.muteBox}
          accessibilityRole="button"
          accessibilityLabel={musicEnabled ? 'Matikan musik' : 'Nyalakan musik'}
        >
          <Text style={[styles.muteIcon, !musicEnabled && styles.muteIconOff]}>♪</Text>
          <Text style={styles.totalStarsLabel}>musik</Text>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {LEVELS.map((level) => {
          const unlocked = level.id <= highestUnlocked;
          const earned = stars[level.id] ?? 0;
          return (
            <Pressable
              key={level.id}
              disabled={!unlocked}
              onPress={() => handleSelect(level)}
              accessibilityRole="button"
              accessibilityLabel={`Level ${level.id}${unlocked ? '' : ' terkunci'}`}
              style={({ pressed }) => [
                styles.levelCard,
                !unlocked && styles.levelCardLocked,
                // Dim playable levels when out of lives, so the reason a tap
                // does nothing is visible before it is tapped.
                unlocked && !canPlay && styles.levelCardNoLives,
                pressed && unlocked && styles.levelCardPressed,
              ]}
            >
              <Text style={[styles.levelNumber, !unlocked && styles.levelNumberLocked]}>
                {unlocked ? level.id : '🔒'}
              </Text>
              {unlocked ? <Stars count={earned} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Pressable onPress={handleDebugTap} style={styles.footer}>
        <Text style={styles.footerText}>Pet Match v1.0</Text>
      </Pressable>
      {debugNote ? <Text style={styles.debugNote}>{debugNote}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2B3A67' },
  content: { padding: 20, paddingBottom: 48 },
  title: { color: '#FFFFFF', fontSize: 40, fontWeight: '900', textAlign: 'center', marginTop: 16 },
  subtitle: { color: '#BFD3FF', fontSize: 16, textAlign: 'center', marginTop: 6 },
  storeButton: {
    alignSelf: 'center',
    backgroundColor: '#4CAF50',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 28,
    marginTop: 14,
  },
  storeButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  petPreview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 18,
    gap: 8,
  },
  petChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B2647',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 10,
    margin: 3,
  },
  petDot: { width: 14, height: 14, borderRadius: 7, marginRight: 6 },
  petName: { color: '#DCE6FF', fontSize: 12, fontWeight: '600' },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 36,
    marginTop: 20,
  },
  totalStarsBox: { alignItems: 'center' },
  livesBox: { alignItems: 'center' },
  muteBox: { alignItems: 'center', padding: 4 },
  muteIcon: { fontSize: 24, color: '#FFFFFF' },
  // The speaker cue swaps emoji when muted; ♪ has no muted variant, so it dims
  // instead. Dimming rather than hiding keeps the button findable in the row.
  muteIconOff: { color: '#54689F' },
  totalStarsValue: { color: '#FFD23D', fontSize: 26, fontWeight: '900' },
  totalStarsLabel: { color: '#8FA6DD', fontSize: 12, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 20, gap: 12 },
  levelCard: {
    width: 78,
    height: 78,
    borderRadius: 18,
    backgroundColor: '#3D549B',
    alignItems: 'center',
    justifyContent: 'center',
    margin: 6,
  },
  levelCardLocked: { backgroundColor: '#243156' },
  levelCardNoLives: { opacity: 0.45 },
  levelCardPressed: { backgroundColor: '#4E68BE', transform: [{ scale: 0.96 }] },
  footer: { alignItems: 'center', marginTop: 28, paddingVertical: 24, paddingHorizontal: 40 },
  footerText: { color: '#556299', fontSize: 13 },
  debugNote: { color: '#FFD23D', fontSize: 13, textAlign: 'center', marginTop: 4 },
  levelNumber: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  levelNumberLocked: { fontSize: 22 },
  starRow: { flexDirection: 'row', marginTop: 2 },
  starOn: { color: '#FFD23D', fontSize: 14 },
  starOff: { color: '#54689F', fontSize: 14 },
});
