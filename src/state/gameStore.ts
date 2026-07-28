import { create } from 'zustand';
import { createBoard } from '../game/board';
import { LevelDefinition } from '../game/levels';
import { createRng } from '../game/rng';
import { applyBooster, applyMove, ensurePlayableBoard } from '../game/resolver';
import { starsForScore } from '../game/scoring';
import { Board, GameEvent, Move, Position, PowerUp } from '../game/types';
import { useBoosterStore } from './boosterStore';

export type GameStatus = 'idle' | 'playing' | 'won' | 'lost';

interface GameState {
  level: LevelDefinition | null;
  board: Board | null;
  score: number;
  movesLeft: number;
  status: GameStatus;
  selected: Position | null;
  stars: number;

  /**
   * The move just resolved, waiting to be animated.
   *
   * The engine computes a whole move up front, but committing its final board
   * immediately would skip every intermediate state — which is exactly why the
   * board used to jump with no animation. Instead the events are parked here,
   * the render layer plays them, and `commitPending` applies the result.
   */
  pendingEvents: GameEvent[] | null;
  pendingBoard: Board | null;
  /** Blocks input while a cascade is animating. */
  busy: boolean;

  /**
   * A booster the player has picked but not yet aimed.
   *
   * While set, the next tile tapped detonates this booster there instead of
   * starting a swap. Null means normal match-3 play.
   */
  armedBooster: PowerUp | null;

  startLevel: (level: LevelDefinition) => void;
  selectTile: (pos: Position) => void;
  clearSelection: () => void;
  attemptMove: (move: Move) => void;
  commitPending: () => void;
  /** Ends a already-won level early, banking the stars earned so far. */
  finishEarly: () => void;
  /** Picks up a booster to aim. */
  armBooster: (power: PowerUp) => void;
  /** Puts an aimed booster back down. */
  cancelBooster: () => void;
  /** Detonates the armed booster at a tile. Does not spend a move. */
  useBoosterAt: (pos: Position) => void;
  reset: () => void;
}

/**
 * Seed source for in-game randomness (refills after the initial board).
 *
 * The initial board uses the level's fixed seed so every player sees the same
 * opening, but refills advance from a counter so repeated plays of one level
 * do not replay an identical cascade.
 */
let refillCounter = 0;

export const useGameStore = create<GameState>((set, get) => ({
  level: null,
  board: null,
  score: 0,
  movesLeft: 0,
  status: 'idle',
  selected: null,
  stars: 0,
  pendingEvents: null,
  pendingBoard: null,
  busy: false,
  armedBooster: null,

  startLevel: (level) => {
    const generated = createBoard(level.rows, level.cols, createRng(level.seed), level.petPool);
    const { board } = ensurePlayableBoard(generated, createRng(level.seed + 1), level.petPool);
    refillCounter = 0;

    set({
      level,
      board,
      score: 0,
      movesLeft: level.moves,
      status: 'playing',
      selected: null,
      stars: 0,
      pendingEvents: null,
      pendingBoard: null,
      busy: false,
      armedBooster: null,
    });
  },

  selectTile: (pos) => {
    const { busy, status } = get();
    if (busy || status !== 'playing') return;
    set({ selected: pos });
  },

  clearSelection: () => set({ selected: null }),

  attemptMove: (move) => {
    const state = get();
    const { board, level, status, busy } = state;
    if (!board || !level || status !== 'playing' || busy) return;

    refillCounter += 1;
    const rng = createRng(level.seed * 7919 + refillCounter);
    const result = applyMove(board, move, rng, level.petPool);

    if (!result.accepted) {
      // Illegal swap: still animate the bounce-back, but nothing else changes.
      set({
        selected: null,
        pendingEvents: result.events,
        pendingBoard: board,
        busy: true,
      });
      return;
    }

    // Score and moves update immediately so the HUD responds to the tap, while
    // the board itself waits for the animation to finish.
    const score = state.score + result.score;
    const movesLeft = state.movesLeft - 1;
    const stars = starsForScore(score, level.starThresholds);

    set({
      score,
      movesLeft,
      stars,
      selected: null,
      pendingEvents: result.events,
      pendingBoard: result.board,
      busy: true,
    });
  },

  /** Applies the animated move's result. Called when the animation finishes. */
  commitPending: () => {
    const state = get();
    const { pendingBoard, level } = state;
    if (!pendingBoard || !level) {
      set({ pendingEvents: null, pendingBoard: null, busy: false });
      return;
    }

    /**
     * Win/lose is decided here rather than in attemptMove so the result screen
     * never appears on top of a still-running cascade.
     *
     * Passing the one-star target guarantees the win but does NOT end the
     * level: the remaining moves are how a player climbs to two and three
     * stars. Ending immediately (an earlier attempt at removing purposeless
     * swipes) made the higher stars unreachable — every level scored exactly
     * one star. The player can stop early via `finishEarly`.
     */
    let nextStatus: GameStatus = state.status;
    if (state.status === 'playing' && state.movesLeft <= 0) {
      nextStatus = state.score >= level.starThresholds[0] ? 'won' : 'lost';
    }

    set({
      board: pendingBoard,
      status: nextStatus,
      pendingEvents: null,
      pendingBoard: null,
      busy: false,
    });
  },

  finishEarly: () => {
    const state = get();
    // Only meaningful once the level is already won; guards a stray tap.
    if (state.status !== 'playing' || state.busy || !state.level) return;
    if (state.score < state.level.starThresholds[0]) return;
    set({ status: 'won' });
  },

  armBooster: (power) => {
    const { busy, status } = get();
    if (busy || status !== 'playing') return;
    // Picking up a booster cancels any half-started swap selection.
    set({ armedBooster: power, selected: null });
  },

  cancelBooster: () => set({ armedBooster: null }),

  useBoosterAt: (pos) => {
    const state = get();
    const { board, level, status, busy, armedBooster } = state;
    if (!board || !level || status !== 'playing' || busy || armedBooster === null) return;

    // Spend the booster from inventory first; if none are available, ignore.
    const spent = useBoosterStore.getState().use(armedBooster);
    if (!spent) {
      set({ armedBooster: null });
      return;
    }

    refillCounter += 1;
    const rng = createRng(level.seed * 7919 + refillCounter);
    const result = applyBooster(board, pos, armedBooster, rng, level.petPool);

    if (!result.accepted) {
      set({ armedBooster: null });
      return;
    }

    // Score updates, but moves do NOT — a booster is a gift, not a turn.
    const score = state.score + result.score;
    const stars = starsForScore(score, level.starThresholds);

    set({
      score,
      stars,
      selected: null,
      armedBooster: null,
      pendingEvents: result.events,
      pendingBoard: result.board,
      busy: true,
    });
  },

  reset: () =>
    set({
      level: null,
      board: null,
      score: 0,
      movesLeft: 0,
      status: 'idle',
      selected: null,
      stars: 0,
      pendingEvents: null,
      pendingBoard: null,
      busy: false,
      armedBooster: null,
    }),
}));
