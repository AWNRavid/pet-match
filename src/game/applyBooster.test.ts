import { getCell, makeCell, resetTileIds } from './board';
import { hasMatches } from './matcher';
import { createRng } from './rng';
import { applyBooster, hasValidMove } from './resolver';
import { Board, PetType, PowerUp } from './types';

const C = PetType.Cat;
const D = PetType.Dog;
const R = PetType.Rabbit;
const B = PetType.Bird;
const T = PetType.Turtle;

/** A checkerboard has no natural matches, so any clearing is the booster's. */
function checkerboard(rows: number, cols: number): Board {
  const grid = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => makeCell((row + col) % 2 === 0 ? C : D)),
  );
  return { rows, cols, grid };
}

beforeEach(() => resetTileIds());

describe('applyBooster', () => {
  it('rejects a booster with no power', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 3, col: 3 }, PowerUp.None, createRng(1));
    expect(result.accepted).toBe(false);
    expect(result.events).toHaveLength(0);
  });

  it('rejects a target outside the board', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 99, col: 0 }, PowerUp.Bomb, createRng(1));
    expect(result.accepted).toBe(false);
  });

  it('a horizontal rocket clears the whole row it is aimed at', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 4, col: 2 }, PowerUp.RocketH, createRng(1));
    expect(result.accepted).toBe(true);

    const trigger = result.events.find((e) => e.type === 'powerUpTrigger');
    expect(trigger).toBeDefined();
    if (trigger?.type === 'powerUpTrigger') {
      // Every one of the 8 cells in that row is cleared.
      const rowCleared = trigger.cleared.filter((p) => p.row === 4);
      expect(rowCleared).toHaveLength(8);
    }
  });

  it('a vertical rocket clears the whole column', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 2, col: 5 }, PowerUp.RocketV, createRng(1));
    const trigger = result.events.find((e) => e.type === 'powerUpTrigger');
    if (trigger?.type === 'powerUpTrigger') {
      const colCleared = trigger.cleared.filter((p) => p.col === 5);
      expect(colCleared).toHaveLength(8);
    } else {
      throw new Error('expected a trigger');
    }
  });

  it('a bomb clears a 3x3 area around the target', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 4, col: 4 }, PowerUp.Bomb, createRng(1));
    const trigger = result.events.find((e) => e.type === 'powerUpTrigger');
    if (trigger?.type === 'powerUpTrigger') {
      // A centred 3x3 hits 9 cells.
      expect(trigger.cleared.length).toBeGreaterThanOrEqual(9);
    } else {
      throw new Error('expected a trigger');
    }
  });

  it('a bomb at a corner clips to the board edge', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 0, col: 0 }, PowerUp.Bomb, createRng(1));
    const trigger = result.events.find((e) => e.type === 'powerUpTrigger');
    if (trigger?.type === 'powerUpTrigger') {
      // Only the in-bounds quarter of the 3x3 exists: 4 cells.
      expect(trigger.cleared.length).toBe(4);
    } else {
      throw new Error('expected a trigger');
    }
  });

  it('a rainbow clears every tile sharing the tapped pet', () => {
    // Board where cats sit on a known set of cells.
    const rows: PetType[][] = [
      [C, D, C, D, R, B, T, D],
      [D, R, B, T, D, C, D, C],
      [C, D, R, B, T, D, C, D],
      [D, C, D, R, B, T, D, C],
      [R, D, C, D, R, B, T, D],
      [B, R, D, C, D, R, B, T],
      [T, B, R, D, C, D, R, B],
      [D, T, B, R, D, C, D, R],
    ];
    const board: Board = {
      rows: 8,
      cols: 8,
      grid: rows.map((row) => row.map((pet) => makeCell(pet))),
    };
    const catCount = rows.flat().filter((p) => p === C).length;

    // Tap a cat tile.
    const result = applyBooster(board, { row: 0, col: 0 }, PowerUp.Rainbow, createRng(1));
    const trigger = result.events.find((e) => e.type === 'powerUpTrigger');
    if (trigger?.type === 'powerUpTrigger') {
      expect(trigger.cleared.length).toBe(catCount);
    } else {
      throw new Error('expected a trigger');
    }
  });

  it('leaves a full, playable board after any booster, across seeds', () => {
    for (let seed = 0; seed < 60; seed++) {
      const board = checkerboard(8, 8);
      const result = applyBooster(board, { row: 3, col: 3 }, PowerUp.Bomb, createRng(seed));
      expect(result.accepted).toBe(true);

      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          expect(getCell(result.board, { row, col })).not.toBeNull();
        }
      }
      expect(hasMatches(result.board)).toBe(false);
      expect(hasValidMove(result.board)).toBe(true);
    }
  });

  it('does not mutate the input board', () => {
    const board = checkerboard(6, 6);
    const snapshot = board.grid.map((row) => row.map((cell) => cell?.pet));
    applyBooster(board, { row: 2, col: 2 }, PowerUp.Bomb, createRng(1));
    expect(board.grid.map((row) => row.map((cell) => cell?.pet))).toEqual(snapshot);
  });

  it('scores the tiles the booster clears', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 4, col: 4 }, PowerUp.Bomb, createRng(1));
    expect(result.score).toBeGreaterThan(0);
  });

  it('reports the cleared count including the blast', () => {
    const board = checkerboard(8, 8);
    const result = applyBooster(board, { row: 4, col: 2 }, PowerUp.RocketH, createRng(1));
    // At least the 8 tiles of the row.
    expect(result.totalCleared).toBeGreaterThanOrEqual(8);
  });
});
