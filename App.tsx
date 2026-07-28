import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppState, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './src/ui/HomeScreen';
import { GameScreen } from './src/ui/GameScreen';
import { ResultOverlay } from './src/ui/ResultOverlay';
import { OutOfLivesModal } from './src/ui/OutOfLivesModal';
import { AgeGateScreen } from './src/ui/AgeGateScreen';
import { StoreScreen } from './src/ui/StoreScreen';
import { getLevel, LevelDefinition, TOTAL_LEVELS } from './src/game/levels';
import { useGameStore } from './src/state/gameStore';
import { useLivesStore } from './src/state/livesStore';
import { useBoosterStore } from './src/state/boosterStore';
import { useAudienceStore } from './src/audience/audienceStore';
import { initPurchases } from './src/iap/purchases';
import { playTrack } from './src/audio/music';
import { trackForContext } from './src/audio/musicLogic';

/** The device's current year, for the age gate's birth-year maths. */
const CURRENT_YEAR = new Date().getFullYear();

interface LevelResult {
  stars: number;
  score: number;
}

export default function App() {
  const [activeLevel, setActiveLevel] = useState<LevelDefinition | null>(null);
  const [result, setResult] = useState<LevelResult | null>(null);
  const [outOfLives, setOutOfLives] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const resetGame = useGameStore((state) => state.reset);
  const startLevel = useGameStore((state) => state.startLevel);

  // The neutral age screen must clear before anything else is shown. Checking a
  // local flag as well as the store means a fresh set takes effect immediately.
  const audienceSet = useAudienceStore((state) => state.mode !== 'unknown');
  const [gatePassed, setGatePassed] = useState(false);
  const needAgeGate = !audienceSet && !gatePassed;

  // Bring the purchase layer up once (simulation mode until an API key exists).
  useEffect(() => {
    void initPurchases();
  }, []);

  /*
   * Background music follows the screen.
   *
   * Driven from here rather than from GameScreen on purpose. GameScreen is keyed
   * by level id, so it remounts when advancing a level but NOT on retry —
   * controlling music there would restart the loop inconsistently. Keyed off
   * `activeLevel` at this level, moving between levels in the same tier leaves the
   * music untouched.
   *
   * playTrack() is a no-op when the requested track is already playing, so running
   * this on every relevant change is safe.
   */
  useEffect(() => {
    // Called regardless of the mute setting, so the intended track is always
    // recorded. Muting lives inside the music layer: it pauses the player but
    // remembers what was playing, which is what lets un-muting resume the right
    // track immediately instead of waiting for the next screen change. Reading
    // musicEnabled here would add a subscription that changes nothing.
    playTrack(trackForContext({ needAgeGate, activeLevelId: activeLevel?.id ?? null }));
  }, [needAgeGate, activeLevel]);

  /**
   * Award lives earned while the app was backgrounded.
   *
   * Regeneration is computed from a stored timestamp, so nothing ticks while
   * the app is closed — this is where that elapsed time gets applied.
   */
  useEffect(() => {
    const refreshTimed = () => {
      useLivesStore.getState().refresh();
      // The daily booster gift is claimed the same way lives regenerate: on
      // launch and whenever the app returns to the foreground.
      useBoosterStore.getState().claimDailyIfDue();
    };
    refreshTimed();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshTimed();
    });
    return () => subscription.remove();
  }, []);

  /** True only if a life is available; shows the out-of-lives modal if not. */
  const ensureLife = useCallback((): boolean => {
    const lives = useLivesStore.getState();
    lives.refresh();
    if (useLivesStore.getState().canPlay()) return true;
    setOutOfLives(true);
    return false;
  }, []);

  const handleExit = useCallback(() => {
    resetGame();
    setActiveLevel(null);
    setResult(null);
  }, [resetGame]);

  const handleFinished = useCallback((stars: number, score: number) => {
    setResult({ stars, score });
  }, []);

  const handleRetry = useCallback(() => {
    if (!activeLevel) return;
    // Retrying costs a life like any other attempt, so it must be checked too.
    setResult(null);
    if (!ensureLife()) {
      resetGame();
      setActiveLevel(null);
      return;
    }
    startLevel(activeLevel);
  }, [activeLevel, startLevel, ensureLife, resetGame]);

  const handleNext = useCallback(() => {
    if (!activeLevel) return;
    const next = getLevel(activeLevel.id + 1);
    setResult(null);
    if (!next) {
      handleExit();
      return;
    }
    if (!ensureLife()) {
      resetGame();
      setActiveLevel(null);
      return;
    }
    setActiveLevel(next);
  }, [activeLevel, handleExit, ensureLife, resetGame]);

  const handleSelectLevel = useCallback(
    (level: LevelDefinition) => {
      if (!ensureLife()) return;
      setActiveLevel(level);
    },
    [ensureLife],
  );

  const hasNextLevel = activeLevel ? activeLevel.id < TOTAL_LEVELS : false;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <StatusBar style="light" />
          <View style={styles.root}>
            {needAgeGate ? (
              <AgeGateScreen currentYear={CURRENT_YEAR} onDone={() => setGatePassed(true)} />
            ) : storeOpen ? (
              <StoreScreen onClose={() => setStoreOpen(false)} />
            ) : activeLevel ? (
              <GameScreen
                key={activeLevel.id}
                level={activeLevel}
                onExit={handleExit}
                onFinished={handleFinished}
              />
            ) : (
              <HomeScreen
                onSelectLevel={handleSelectLevel}
                onOutOfLives={() => setOutOfLives(true)}
                onOpenStore={() => setStoreOpen(true)}
              />
            )}
          </View>

          <ResultOverlay
            visible={result !== null}
            won={(result?.stars ?? 0) > 0}
            stars={result?.stars ?? 0}
            score={result?.score ?? 0}
            hasNextLevel={hasNextLevel}
            onRetry={handleRetry}
            onNext={handleNext}
            onHome={handleExit}
          />

          <OutOfLivesModal visible={outOfLives} onClose={() => setOutOfLives(false)} />
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#2B3A67' },
});
