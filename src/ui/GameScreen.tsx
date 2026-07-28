import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, Pressable } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { BoardCanvas, boardMetrics, pointToPosition } from '../render/BoardCanvas';
import { useBoardAnimation } from '../render/useBoardAnimation';
import { LevelDefinition } from '../game/levels';
import { useGameStore } from '../state/gameStore';
import { useProgressStore } from '../state/progressStore';
import { useLivesStore } from '../state/livesStore';
import { useBoosterStore } from '../state/boosterStore';
import { isAdjacent } from '../game/board';
import { starsForScore } from '../game/scoring';
import { Position } from '../game/types';
import { LivesBar } from './LivesBar';
import { playSound } from '../audio/sounds';
import { starsCrossed } from '../audio/soundLogic';
import { useSoundStore } from '../audio/soundStore';
import { BoosterBar } from './BoosterBar';
import { boosterMeta } from './boosterMeta';

interface GameScreenProps {
  level: LevelDefinition;
  onExit: () => void;
  onFinished: (stars: number, score: number) => void;
}

/** Minimum drag distance before a swipe registers, in px. */
const SWIPE_THRESHOLD = 12;

export function GameScreen({ level, onExit, onFinished }: GameScreenProps) {
  const { width, height } = useWindowDimensions();
  const board = useGameStore((state) => state.board);
  const score = useGameStore((state) => state.score);
  const movesLeft = useGameStore((state) => state.movesLeft);
  const status = useGameStore((state) => state.status);
  const selected = useGameStore((state) => state.selected);
  const stars = useGameStore((state) => state.stars);
  const busy = useGameStore((state) => state.busy);
  const pendingEvents = useGameStore((state) => state.pendingEvents);
  const pendingBoard = useGameStore((state) => state.pendingBoard);
  const startLevel = useGameStore((state) => state.startLevel);
  const selectTile = useGameStore((state) => state.selectTile);
  const clearSelection = useGameStore((state) => state.clearSelection);
  const attemptMove = useGameStore((state) => state.attemptMove);
  const commitPending = useGameStore((state) => state.commitPending);
  const onFinishEarly = useGameStore((state) => state.finishEarly);
  const armedBooster = useGameStore((state) => state.armedBooster);
  const armBooster = useGameStore((state) => state.armBooster);
  const cancelBooster = useGameStore((state) => state.cancelBooster);
  const recordResult = useProgressStore((state) => state.recordResult);
  const soundEnabled = useSoundStore((state) => state.soundEnabled);
  const toggleSound = useSoundStore((state) => state.toggleSound);

  // Leave room for the HUD above and the footer below. The HUD now carries a
  // star row and a pass banner, so the board gets a slightly smaller share.
  const canvasSize = useMemo(() => Math.min(width - 24, height * 0.5), [width, height]);

  const metrics = useMemo(
    () => (board ? boardMetrics(board, canvasSize) : { tileSize: 0, padding: 0 }),
    [board, canvasSize],
  );

  const { tiles, particles, version, particleVersion, resetToBoard, playEvents } =
    useBoardAnimation(metrics);

  useEffect(() => {
    startLevel(level);
  }, [level, startLevel]);

  /**
   * Boards that the tile map is already in sync with.
   *
   * A board reaches the map one of two ways: seeded outright (level start or
   * retry), or arrived at by animating a move. Recording both here keeps the
   * seeding effect from wiping out the positions an animation just produced.
   */
  const syncedBoardRef = useRef<unknown>(null);

  useEffect(() => {
    if (!board || metrics.tileSize === 0) return;
    if (syncedBoardRef.current === board) return;
    resetToBoard(board);
    syncedBoardRef.current = board;
  }, [board, metrics.tileSize, resetToBoard]);

  /**
   * Play each resolved move as animation, then let the store commit it.
   *
   * The cleanup is deliberately NOT returned from this effect. Finishing an
   * animation calls commitPending, which sets pendingEvents back to null and
   * re-runs this effect — a returned cleanup would then cancel the timers of
   * the run that just triggered it. Cancellation is handled on unmount only.
   */
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!pendingEvents || !pendingBoard || !board || metrics.tileSize === 0) return;
    // `board` is the pre-move board the engine started from; occupancy is
    // seeded from it so every event resolves to the right tile.
    cancelRef.current =
      playEvents(pendingEvents, board, pendingBoard, () => {
        cancelRef.current = null;
        // Mark the board as synced BEFORE committing, so the seeding effect
        // sees it as already in place and does not snap tiles back.
        syncedBoardRef.current = pendingBoard;
        commitPending();
      }) ?? null;
    // `board` is intentionally excluded: it changes only when commitPending
    // runs, which would otherwise restart the animation that just finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEvents, pendingBoard, metrics.tileSize, playEvents, commitPending]);

  // Stop any in-flight animation when the screen goes away.
  useEffect(() => {
    return () => {
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, []);

  /**
   * Settles the level exactly once, and only for THIS level.
   *
   * Two things are guarded here, and the second is subtler than it looks.
   *
   * The ref stops a re-render from settling the same level twice — without it a
   * defeat would spend a second life.
   *
   * The store is then re-read rather than trusted from the render snapshot. When
   * the player advances, App swaps `activeLevel`, and because GameScreen is keyed
   * by level id React mounts a fresh instance. That instance's first render still
   * sees the PREVIOUS level's `status: 'won'` — startLevel() runs in an effect, so
   * it has not landed yet — while `settledRef` is a brand-new `false`. The old
   * code therefore fired onFinished() immediately and the result overlay
   * reappeared, which is why "Lanjut" needed pressing twice. Reading getState()
   * and matching the level id makes a stale snapshot unable to settle anything.
   *
   * The three conditions below are mirrored by shouldSettle() in
   * src/state/levelSettle.test.ts — keep them in step.
   */
  const settledLevelRef = useRef<number | null>(null);
  useEffect(() => {
    // Deliberately not the `status`/`stars`/`score` props from the render
    // snapshot: those may describe the level this instance has already replaced.
    const live = useGameStore.getState();

    if (live.status !== 'won' && live.status !== 'lost') {
      settledLevelRef.current = null;
      return;
    }
    // The store is still reporting a different level — this instance's
    // startLevel() has not run yet. Its result is not ours to settle.
    if (live.level?.id !== level.id) return;
    if (settledLevelRef.current === level.id) return;
    settledLevelRef.current = level.id;

    recordResult(level.id, live.stars, live.score);
    // A life is only spent on defeat — a child who plays well is never stalled.
    if (live.status === 'lost') useLivesStore.getState().consumeLife();
    // Three stars earns a free booster, so playing well is its own reward.
    if (live.status === 'won' && live.stars >= 3) useBoosterStore.getState().grantThreeStar();
    playSound(live.status === 'won' ? 'win' : 'lose');
    onFinished(live.stars, live.score);
  }, [status, stars, score, level.id, recordResult, onFinished]);

  /**
   * Celebrates each star as it is earned.
   *
   * Tracked against the previous score so a single huge cascade that jumps two
   * thresholds still fires, and so a star never re-fires on re-render.
   */
  const previousScoreRef = useRef(0);
  useEffect(() => {
    if (status !== 'playing') {
      previousScoreRef.current = 0;
      return;
    }
    const crossed = starsCrossed(previousScoreRef.current, score, level.starThresholds);
    previousScoreRef.current = score;
    if (crossed.length > 0) playSound('star');
  }, [score, status, level.starThresholds]);

  const handleTouch = useCallback(
    (x: number, y: number, phase: 'begin' | 'end') => {
      if (!board || useGameStore.getState().busy) return;
      const pos = pointToPosition(board, canvasSize, x, y);

      // With a booster armed, a tap aims it instead of selecting. A tap outside
      // the board cancels — the easiest way for a child to back out.
      const armed = useGameStore.getState().armedBooster;
      if (armed !== null) {
        if (phase !== 'begin') return;
        if (pos) useGameStore.getState().useBoosterAt(pos);
        else useGameStore.getState().cancelBooster();
        return;
      }

      if (!pos) {
        if (phase === 'end') clearSelection();
        return;
      }

      if (phase === 'begin') {
        selectTile(pos);
        return;
      }

      const current = useGameStore.getState().selected;
      if (!current) return;

      if (isAdjacent(current, pos)) {
        attemptMove({ from: current, to: pos });
      } else {
        clearSelection();
      }
    },
    [board, canvasSize, selectTile, clearSelection, attemptMove],
  );

  const handleSwipe = useCallback(
    (startX: number, startY: number, dx: number, dy: number) => {
      if (!board || useGameStore.getState().busy) return;
      // A swipe while aiming a booster is ignored; the tap handler owns that mode.
      if (useGameStore.getState().armedBooster !== null) return;
      const from = pointToPosition(board, canvasSize, startX, startY);
      if (!from) return;

      // Resolve the swipe to a single axis so a diagonal drag still moves one tile.
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const to: Position = horizontal
        ? { row: from.row, col: from.col + (dx > 0 ? 1 : -1) }
        : { row: from.row + (dy > 0 ? 1 : -1), col: from.col };

      if (to.row < 0 || to.row >= board.rows || to.col < 0 || to.col >= board.cols) {
        clearSelection();
        return;
      }
      attemptMove({ from, to });
    },
    [board, canvasSize, attemptMove, clearSelection],
  );

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin((event) => {
          runOnJS(handleTouch)(event.x, event.y, 'begin');
        })
        .onEnd((event) => {
          const distance = Math.hypot(event.translationX, event.translationY);
          if (distance >= SWIPE_THRESHOLD) {
            runOnJS(handleSwipe)(
              event.x - event.translationX,
              event.y - event.translationY,
              event.translationX,
              event.translationY,
            );
          } else {
            runOnJS(handleTouch)(event.x, event.y, 'end');
          }
        }),
    [handleTouch, handleSwipe],
  );

  if (!board) return null;

  const [oneStar, twoStar, threeStar] = level.starThresholds;
  const earnedStars = starsForScore(score, level.starThresholds);
  const hasPassed = score >= oneStar;

  // Show progress toward the NEXT star, so there is always something to chase.
  const nextTarget = score < oneStar ? oneStar : score < twoStar ? twoStar : threeStar;
  const previousTarget = score < oneStar ? 0 : score < twoStar ? oneStar : twoStar;
  const span = Math.max(1, nextTarget - previousTarget);
  const progress =
    earnedStars >= 3 ? 1 : Math.min(1, Math.max(0, (score - previousTarget) / span));

  return (
    <View style={styles.container}>
      <View style={styles.hud}>
        <Pressable onPress={onExit} style={styles.backButton} accessibilityRole="button">
          <Text style={styles.backText}>‹ Keluar</Text>
        </Pressable>
        <Text style={styles.levelLabel}>Level {level.id}</Text>
        <View style={styles.hudRight}>
          <Pressable
            onPress={toggleSound}
            style={styles.muteButton}
            accessibilityRole="button"
            accessibilityLabel={soundEnabled ? 'Matikan suara' : 'Nyalakan suara'}
          >
            <Text style={styles.muteIcon}>{soundEnabled ? '🔊' : '🔇'}</Text>
          </Pressable>
          <View style={styles.movesBox}>
            <Text style={styles.movesValue}>{movesLeft}</Text>
            <Text style={styles.movesLabel}>langkah</Text>
          </View>
        </View>
      </View>

      <View style={styles.scoreRow}>
        <Text style={styles.score}>{score}</Text>
        {earnedStars < 3 ? <Text style={styles.scoreTarget}>/ {nextTarget}</Text> : null}
      </View>

      {/* Stars fill as thresholds are passed, so there is always a next goal. */}
      <View style={styles.starRow}>
        {[0, 1, 2].map((index) => (
          <Text key={index} style={index < earnedStars ? styles.starOn : styles.starOff}>
            ★
          </Text>
        ))}
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${progress * 100}%` },
            earnedStars >= 3 && styles.progressFillFull,
          ]}
        />
      </View>

      <View style={styles.livesRow}>
        <LivesBar compact />
      </View>

      {hasPassed ? (
        <Pressable onPress={onFinishEarly} style={styles.passedBanner} accessibilityRole="button">
          <Text style={styles.passedText}>
            {earnedStars >= 3 ? '★ Bintang penuh!' : 'Lulus! Terus main untuk bintang berikutnya'}
          </Text>
          <Text style={styles.passedAction}>Ketuk di sini untuk selesai</Text>
        </Pressable>
      ) : null}

      <GestureDetector gesture={gesture}>
        <View style={styles.boardWrapper}>
          <BoardCanvas
            board={board}
            size={canvasSize}
            selected={busy ? null : selected}
            tiles={tiles}
            particles={particles}
            version={version}
            particleVersion={particleVersion}
          />
        </View>
      </GestureDetector>

      {armedBooster !== null ? (
        <Pressable style={styles.armBanner} onPress={cancelBooster} accessibilityRole="button">
          <Text style={styles.armText}>
            Pilih hewan untuk {boosterMeta(armedBooster)?.name ?? 'booster'}
          </Text>
          <Text style={styles.armCancel}>Ketuk di sini untuk batal</Text>
        </Pressable>
      ) : (
        <Text style={styles.hint}>Geser hewan untuk menukar posisi</Text>
      )}

      <BoosterBar armed={armedBooster} onArm={(power) => (armedBooster === power ? cancelBooster() : armBooster(power))} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2B3A67', paddingTop: 8 },
  hud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  backButton: { paddingVertical: 8, paddingRight: 12, minWidth: 88 },
  backText: { color: '#BFD3FF', fontSize: 17, fontWeight: '600' },
  levelLabel: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  hudRight: { flexDirection: 'row', alignItems: 'center', minWidth: 88, justifyContent: 'flex-end' },
  muteButton: { padding: 6, marginRight: 4 },
  muteIcon: { fontSize: 20 },
  movesBox: { alignItems: 'center' },
  movesValue: { color: '#FFD23D', fontSize: 26, fontWeight: '900', lineHeight: 28 },
  movesLabel: { color: '#BFD3FF', fontSize: 12 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: 10 },
  livesRow: { alignItems: 'center', marginTop: 4 },
  score: { color: '#FFFFFF', fontSize: 32, fontWeight: '900' },
  scoreTarget: { color: '#8FA6DD', fontSize: 16, marginLeft: 6 },
  progressTrack: {
    height: 10,
    marginHorizontal: 32,
    marginTop: 8,
    borderRadius: 5,
    backgroundColor: '#1B2647',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#4CAF50', borderRadius: 5 },
  progressFillFull: { backgroundColor: '#FFD23D' },
  starRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 },
  starOn: { color: '#FFD23D', fontSize: 22 },
  starOff: { color: '#3F4E7D', fontSize: 22 },
  passedBanner: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#1F7A34',
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 18,
    marginTop: 8,
  },
  passedText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  passedAction: { color: '#B8E6C2', fontSize: 11, marginTop: 1 },
  boardWrapper: { alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  hint: { color: '#8FA6DD', textAlign: 'center', marginTop: 14, fontSize: 14 },
  armBanner: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#4E3A8F',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFD23D',
    paddingVertical: 8,
    paddingHorizontal: 20,
    marginTop: 12,
  },
  armText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  armCancel: { color: '#D8C6FF', fontSize: 12, marginTop: 1 },
});
