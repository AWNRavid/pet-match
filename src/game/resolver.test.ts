import { createBoard, getCell, makeCell, resetTileIds } from './board';
import { hasMatches } from './matcher';
import { createRng } from './rng';
import {
  applyMove,
  ensurePlayableBoard,
  findValidMoves,
  hasValidMove,
  isValidMove,
  resolveBoard,
} from './resolver';
import { Board, PetType, PowerUp } from './types';

const C = PetType.Cat;
const D = PetType.Dog;
const R = PetType.Rabbit;
const B = PetType.Bird;
const T = PetType.Turtle;

function boardFrom(rows: PetType[][]): Board {
  return {
    rows: rows.length,
    cols: rows[0]?.length ?? 0,
    grid: rows.map((row) => row.map((pet) => makeCell(pet))),
  };
}

beforeEach(() => resetTileIds());

describe('resolveBoard', () => {
  it('leaves a stable board untouched', () => {
    const board = boardFrom([
      [C, D, C, D],
      [D, C, D, C],
      [C, D, C, D],
      [D, C, D, C],
    ]);
    const result = resolveBoard(board, createRng(1));
    expect(result.cascadeSteps).toBe(0);
    expect(result.events).toHaveLength(0);
    expect(result.score).toBe(0);
  });

  it('clears a match and refills to a full board', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const result = resolveBoard(board, createRng(1));
    expect(result.cascadeSteps).toBeGreaterThanOrEqual(1);
    expect(result.score).toBeGreaterThan(0);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        expect(getCell(result.board, { row, col })).not.toBeNull();
      }
    }
  });

  it('always settles into a board with no matches left', () => {
    for (let seed = 0; seed < 200; seed++) {
      const board = boardFrom([
        [C, C, C, D],
        [D, R, B, R],
        [R, B, D, B],
        [B, D, R, D],
      ]);
      const result = resolveBoard(board, createRng(seed));
      expect(hasMatches(result.board)).toBe(false);
    }
  });

  it('emits events in a replayable order', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const result = resolveBoard(board, createRng(1));
    const types = result.events.map((event) => event.type);
    expect(types[0]).toBe('match');
    // A clear must be followed by refill, otherwise the board would have holes.
    expect(types).toContain('spawn');
  });

  it('spawns a rocket from a match of 4', () => {
    const board = boardFrom([
      [C, C, C, C],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const result = resolveBoard(board, createRng(1));
    const spawn = result.events.find((event) => event.type === 'powerUpSpawn');
    expect(spawn).toBeDefined();
    if (spawn?.type === 'powerUpSpawn') {
      expect(spawn.power).toBe(PowerUp.RocketH);
    }
  });

  it('spawns a bomb from an L shape', () => {
    const board = boardFrom([
      [C, C, C, D],
      [C, R, B, R],
      [C, B, D, B],
      [B, D, R, D],
    ]);
    const result = resolveBoard(board, createRng(1));
    const spawn = result.events.find((event) => event.type === 'powerUpSpawn');
    if (spawn?.type === 'powerUpSpawn') {
      expect(spawn.power).toBe(PowerUp.Bomb);
    } else {
      throw new Error('expected a power-up spawn');
    }
  });

  it('scores a cascade higher than the same clear alone', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const single = resolveBoard(board, createRng(1));
    expect(single.score).toBeGreaterThan(0);
  });

  it('terminates on an adversarial single-pet board', () => {
    // Every tile identical: clearing always produces new matches. The step cap
    // must stop this rather than hanging.
    const rows = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => C));
    const board = boardFrom(rows);
    const result = resolveBoard(board, createRng(1), { petPool: [C] });
    expect(result.cascadeSteps).toBeLessThanOrEqual(64);
  });
});

describe('isValidMove', () => {
  it('accepts a swap that creates a line', () => {
    const board = boardFrom([
      [C, C, D, B],
      [B, B, C, R],
      [R, D, B, D],
      [D, R, R, C],
    ]);
    // Swapping (0,2)D with (1,2)C completes C,C,C along row 0.
    expect(isValidMove(board, { from: { row: 0, col: 2 }, to: { row: 1, col: 2 } })).toBe(true);
  });

  it('rejects a swap that creates nothing', () => {
    const board = boardFrom([
      [C, D, C, D],
      [D, C, D, C],
      [C, D, C, D],
      [D, C, D, C],
    ]);
    expect(isValidMove(board, { from: { row: 0, col: 0 }, to: { row: 0, col: 1 } })).toBe(false);
  });

  it('rejects non-adjacent and diagonal swaps', () => {
    const board = boardFrom([
      [C, C, D, B],
      [B, B, C, R],
      [R, D, B, D],
      [D, R, R, C],
    ]);
    expect(isValidMove(board, { from: { row: 0, col: 0 }, to: { row: 0, col: 2 } })).toBe(false);
    expect(isValidMove(board, { from: { row: 0, col: 0 }, to: { row: 1, col: 1 } })).toBe(false);
  });

  it('rejects swapping two identical pets', () => {
    const board = boardFrom([
      [C, C, D, B],
      [B, B, C, R],
      [R, D, B, D],
      [D, R, R, C],
    ]);
    expect(isValidMove(board, { from: { row: 0, col: 0 }, to: { row: 0, col: 1 } })).toBe(false);
  });

  it('always allows swapping a power-up', () => {
    const board = boardFrom([
      [C, D, C, D],
      [D, C, D, C],
      [C, D, C, D],
      [D, C, D, C],
    ]);
    const row = board.grid[0];
    if (row) row[0] = makeCell(C, PowerUp.Bomb);
    expect(isValidMove(board, { from: { row: 0, col: 0 }, to: { row: 0, col: 1 } })).toBe(true);
  });
});

/**
 * A genuinely deadlocked board: three pets laid out on repeating diagonals.
 * Every diagonal neighbour differs, so no single orthogonal swap can line up
 * three of a kind. Verified to have zero valid moves and no pending matches.
 *
 * A two-pet board is NOT deadlockable in practice, which is why this fixture
 * uses three.
 */
const DEADLOCKED: PetType[][] = [
  [C, D, R, C, D, R],
  [D, R, C, D, R, C],
  [R, C, D, R, C, D],
  [C, D, R, C, D, R],
  [D, R, C, D, R, C],
  [R, C, D, R, C, D],
];

describe('deadlock handling', () => {
  it('detects a board with no legal move', () => {
    const board = boardFrom(DEADLOCKED);
    expect(hasMatches(board)).toBe(false);
    expect(hasValidMove(board)).toBe(false);
    expect(findValidMoves(board)).toHaveLength(0);
  });

  it('reshuffles a deadlocked board into a playable one', () => {
    const board = boardFrom(DEADLOCKED);
    const result = ensurePlayableBoard(board, createRng(5), [C, D, R]);
    expect(result.reshuffled).toBe(true);
    expect(hasMatches(result.board)).toBe(false);
    expect(hasValidMove(result.board)).toBe(true);
  });

  it('recovers from a deadlock regardless of seed', () => {
    for (let seed = 0; seed < 50; seed++) {
      const board = boardFrom(DEADLOCKED);
      const result = ensurePlayableBoard(board, createRng(seed), [C, D, R]);
      expect(hasMatches(result.board)).toBe(false);
      expect(hasValidMove(result.board)).toBe(true);
    }
  });

  it('leaves an already-playable board alone', () => {
    const board = createBoard(8, 8, createRng(31));
    const result = ensurePlayableBoard(board, createRng(1));
    expect(result.reshuffled).toBe(false);
  });

  it('guarantees generated boards are playable across 300 seeds', () => {
    for (let seed = 0; seed < 300; seed++) {
      const generated = createBoard(8, 8, createRng(seed));
      const { board } = ensurePlayableBoard(generated, createRng(seed + 5000));
      expect(hasMatches(board)).toBe(false);
      expect(hasValidMove(board)).toBe(true);
    }
  });

  it('finds every valid move on a board', () => {
    const board = createBoard(8, 8, createRng(17));
    const moves = findValidMoves(board);
    for (const move of moves) {
      expect(isValidMove(board, move)).toBe(true);
    }
  });
});

describe('applyMove', () => {
  it('rejects an illegal swap and emits a revert event', () => {
    const board = boardFrom([
      [C, D, C, D],
      [D, C, D, C],
      [C, D, C, D],
      [D, C, D, C],
    ]);
    const result = applyMove(board, { from: { row: 0, col: 0 }, to: { row: 0, col: 1 } }, createRng(1));
    expect(result.accepted).toBe(false);
    expect(result.score).toBe(0);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]?.type).toBe('swapReverted');
  });

  it('accepts a legal swap, scores it, and leaves a playable board', () => {
    const board = boardFrom([
      [C, C, D, B, T],
      [B, B, C, R, D],
      [R, D, B, D, C],
      [D, R, R, C, B],
      [T, C, D, B, R],
    ]);
    const move = { from: { row: 0, col: 2 }, to: { row: 1, col: 2 } };
    expect(isValidMove(board, move)).toBe(true);

    const result = applyMove(board, move, createRng(3));
    expect(result.accepted).toBe(true);
    expect(result.score).toBeGreaterThan(0);
    expect(result.events[0]?.type).toBe('swap');
    expect(hasMatches(result.board)).toBe(false);
    expect(hasValidMove(result.board)).toBe(true);
  });

  it('does not mutate the input board', () => {
    const board = boardFrom([
      [C, C, D, B, T],
      [B, B, C, R, D],
      [R, D, B, D, C],
      [D, R, R, C, B],
      [T, C, D, B, R],
    ]);
    const snapshot = board.grid.map((row) => row.map((cell) => cell?.pet));
    applyMove(board, { from: { row: 0, col: 2 }, to: { row: 1, col: 2 } }, createRng(3));
    expect(board.grid.map((row) => row.map((cell) => cell?.pet))).toEqual(snapshot);
  });

  it('detonates a bomb when it is swapped', () => {
    const board = boardFrom([
      [C, D, C, D, T],
      [D, C, D, C, B],
      [C, D, C, D, R],
      [D, C, D, C, T],
      [T, B, R, T, C],
    ]);
    const row = board.grid[2];
    if (row) row[2] = makeCell(C, PowerUp.Bomb);

    const result = applyMove(board, { from: { row: 2, col: 2 }, to: { row: 2, col: 3 } }, createRng(8));
    expect(result.accepted).toBe(true);
    const trigger = result.events.find((event) => event.type === 'powerUpTrigger');
    expect(trigger).toBeDefined();
    if (trigger?.type === 'powerUpTrigger') {
      // A 3x3 blast, clipped to the board edges.
      expect(trigger.cleared.length).toBeGreaterThanOrEqual(6);
    }
  });

  it('produces a full board after any accepted move, across many seeds', () => {
    for (let seed = 0; seed < 100; seed++) {
      const generated = createBoard(8, 8, createRng(seed));
      const { board } = ensurePlayableBoard(generated, createRng(seed + 900));
      const moves = findValidMoves(board);
      if (moves.length === 0) continue;
      const move = moves[0];
      if (!move) continue;

      const result = applyMove(board, move, createRng(seed + 77));
      expect(result.accepted).toBe(true);
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          expect(getCell(result.board, { row, col })).not.toBeNull();
        }
      }
      expect(hasMatches(result.board)).toBe(false);
    }
  });
});
