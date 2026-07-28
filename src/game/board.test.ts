import {
  allPossibleMoves,
  cloneBoard,
  createBoard,
  getCell,
  inBounds,
  isAdjacent,
  makeCell,
  reshuffleBoard,
  resetTileIds,
  setCell,
  swapCells,
} from './board';
import { hasMatches } from './matcher';
import { createRng } from './rng';
import { ALL_PETS, Board, PetType } from './types';

beforeEach(() => resetTileIds());

function petCounts(board: Board): Map<PetType, number> {
  const counts = new Map<PetType, number>();
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const cell = getCell(board, { row, col });
      if (cell) counts.set(cell.pet, (counts.get(cell.pet) ?? 0) + 1);
    }
  }
  return counts;
}

describe('createBoard', () => {
  it('fills every cell of the requested size', () => {
    const board = createBoard(8, 8, createRng(1));
    expect(board.rows).toBe(8);
    expect(board.cols).toBe(8);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        expect(getCell(board, { row, col })).not.toBeNull();
      }
    }
  });

  it('never starts with a match, across 1000 seeds', () => {
    for (let seed = 0; seed < 1000; seed++) {
      const board = createBoard(8, 8, createRng(seed));
      expect(hasMatches(board)).toBe(false);
    }
  });

  it('is deterministic for a given seed', () => {
    const a = createBoard(8, 8, createRng(4242));
    resetTileIds();
    const b = createBoard(8, 8, createRng(4242));
    const petsOf = (board: Board) => board.grid.map((row) => row.map((cell) => cell?.pet));
    expect(petsOf(a)).toEqual(petsOf(b));
  });

  it('only uses pets from the supplied pool', () => {
    const pool = [PetType.Cat, PetType.Dog, PetType.Rabbit];
    const board = createBoard(8, 8, createRng(11), pool);
    for (const pet of petCounts(board).keys()) {
      expect(pool).toContain(pet);
    }
  });

  it('rejects a pool too small to build a playable board', () => {
    expect(() => createBoard(8, 8, createRng(1), [PetType.Cat, PetType.Dog])).toThrow();
  });
});

describe('board helpers', () => {
  it('detects orthogonal adjacency only', () => {
    expect(isAdjacent({ row: 0, col: 0 }, { row: 0, col: 1 })).toBe(true);
    expect(isAdjacent({ row: 0, col: 0 }, { row: 1, col: 0 })).toBe(true);
    expect(isAdjacent({ row: 0, col: 0 }, { row: 1, col: 1 })).toBe(false);
    expect(isAdjacent({ row: 0, col: 0 }, { row: 0, col: 0 })).toBe(false);
    expect(isAdjacent({ row: 0, col: 0 }, { row: 0, col: 2 })).toBe(false);
  });

  it('bounds-checks positions', () => {
    const board = createBoard(4, 4, createRng(1));
    expect(inBounds(board, { row: 0, col: 0 })).toBe(true);
    expect(inBounds(board, { row: 3, col: 3 })).toBe(true);
    expect(inBounds(board, { row: -1, col: 0 })).toBe(false);
    expect(inBounds(board, { row: 4, col: 0 })).toBe(false);
  });

  it('returns null for out-of-bounds reads instead of throwing', () => {
    const board = createBoard(4, 4, createRng(1));
    expect(getCell(board, { row: -1, col: 0 })).toBeNull();
    expect(getCell(board, { row: 99, col: 0 })).toBeNull();
  });

  it('clones deeply so edits do not leak back', () => {
    const board = createBoard(4, 4, createRng(1));
    const copy = cloneBoard(board);
    const originalId = getCell(board, { row: 0, col: 0 })?.id;

    // Assert on tile id rather than pet: the generator may legitimately place
    // any pet at (0,0), so a pet comparison could pass or fail by coincidence.
    const replacement = makeCell(PetType.Turtle);
    setCell(copy, { row: 0, col: 0 }, replacement);

    expect(getCell(copy, { row: 0, col: 0 })?.id).toBe(replacement.id);
    expect(getCell(board, { row: 0, col: 0 })?.id).toBe(originalId);
    expect(getCell(board, { row: 0, col: 0 })).not.toBe(getCell(copy, { row: 0, col: 0 }));
  });

  it('clones cells by value, not by reference', () => {
    const board = createBoard(4, 4, createRng(1));
    const copy = cloneBoard(board);
    const original = getCell(board, { row: 1, col: 1 });
    const cloned = getCell(copy, { row: 1, col: 1 });
    expect(cloned).toEqual(original);
    expect(cloned).not.toBe(original);
  });

  it('swaps two cells', () => {
    const board = createBoard(4, 4, createRng(1));
    const a = { row: 0, col: 0 };
    const b = { row: 0, col: 1 };
    const petA = getCell(board, a)?.pet;
    const petB = getCell(board, b)?.pet;
    swapCells(board, a, b);
    expect(getCell(board, a)?.pet).toBe(petB);
    expect(getCell(board, b)?.pet).toBe(petA);
  });

  it('enumerates each adjacent pair exactly once', () => {
    const board = createBoard(3, 3, createRng(1));
    // 3x3 grid: 6 horizontal pairs + 6 vertical pairs.
    expect(allPossibleMoves(board)).toHaveLength(12);
  });

  it('preserves the pet multiset when reshuffling', () => {
    const board = createBoard(8, 8, createRng(5));
    const before = petCounts(board);
    const after = petCounts(reshuffleBoard(board, createRng(9)));
    expect([...after.entries()].sort()).toEqual([...before.entries()].sort());
  });

  it('gives every tile a unique id', () => {
    const board = createBoard(8, 8, createRng(3));
    const ids = new Set<number>();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const cell = getCell(board, { row, col });
        if (cell) ids.add(cell.id);
      }
    }
    expect(ids.size).toBe(64);
  });

  it('supports every pet in the default pool', () => {
    expect(ALL_PETS).toHaveLength(6);
  });
});
