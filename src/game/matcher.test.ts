import { makeCell, resetTileIds } from './board';
import { findMatches, hasMatches } from './matcher';
import { Board, PetType, PowerUp } from './types';

const C = PetType.Cat;
const D = PetType.Dog;
const R = PetType.Rabbit;
const B = PetType.Bird;

/** Builds a board from a compact literal grid, for readable test fixtures. */
function boardFrom(rows: PetType[][]): Board {
  return {
    rows: rows.length,
    cols: rows[0]?.length ?? 0,
    grid: rows.map((row) => row.map((pet) => makeCell(pet))),
  };
}

beforeEach(() => resetTileIds());

describe('findMatches', () => {
  it('finds a horizontal line of 3 and awards nothing', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.shape).toBe('line3');
    expect(groups[0]?.awards).toBe(PowerUp.None);
    expect(groups[0]?.positions).toHaveLength(3);
  });

  it('finds a vertical line of 3', () => {
    const board = boardFrom([
      [C, D, R, B],
      [C, R, B, D],
      [C, B, D, R],
      [D, R, B, C],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.positions).toHaveLength(3);
    expect(groups[0]?.positions.every((p) => p.col === 0)).toBe(true);
  });

  it('awards a horizontal rocket for a line of 4', () => {
    const board = boardFrom([
      [C, C, C, C],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.shape).toBe('line4');
    expect(groups[0]?.awards).toBe(PowerUp.RocketH);
  });

  it('awards a vertical rocket for a vertical line of 4', () => {
    const board = boardFrom([
      [C, D, R, B],
      [C, R, B, D],
      [C, B, D, R],
      [C, R, B, D],
    ]);
    const groups = findMatches(board);
    expect(groups[0]?.shape).toBe('line4');
    expect(groups[0]?.awards).toBe(PowerUp.RocketV);
  });

  it('awards a rainbow for a straight line of 5', () => {
    const board = boardFrom([
      [C, C, C, C, C],
      [D, R, B, R, D],
      [R, B, D, B, R],
      [B, D, R, D, B],
      [D, R, B, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.shape).toBe('line5');
    expect(groups[0]?.awards).toBe(PowerUp.Rainbow);
  });

  it('merges an L shape into a single group awarding a bomb', () => {
    // Cats form a vertical run in column 0 plus a horizontal run along row 0.
    const board = boardFrom([
      [C, C, C, D],
      [C, R, B, R],
      [C, B, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.shape).toBe('LT');
    expect(groups[0]?.awards).toBe(PowerUp.Bomb);
    // 3 vertical + 3 horizontal sharing the corner = 5 unique tiles.
    expect(groups[0]?.positions).toHaveLength(5);
  });

  it('merges a T shape into a single group', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, C, B, R],
      [R, C, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.shape).toBe('LT');
    expect(groups[0]?.awards).toBe(PowerUp.Bomb);
    expect(groups[0]?.positions).toHaveLength(5);
  });

  it('places the L/T origin at the intersection', () => {
    const board = boardFrom([
      [C, C, C, D],
      [C, R, B, R],
      [C, B, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board);
    expect(groups[0]?.origin).toEqual({ row: 0, col: 0 });
  });

  it('prefers the swapped tile as the power-up origin', () => {
    const board = boardFrom([
      [C, C, C, C],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    const groups = findMatches(board, { row: 0, col: 3 });
    expect(groups[0]?.origin).toEqual({ row: 0, col: 3 });
  });

  it('reports two separate groups for unconnected matches', () => {
    const board = boardFrom([
      [C, C, C, D, B],
      [B, R, B, R, D],
      [R, B, D, B, R],
      [D, D, D, R, B],
      [B, R, B, D, R],
    ]);
    const groups = findMatches(board);
    expect(groups).toHaveLength(2);
  });

  it('returns nothing on a board with no lines', () => {
    const board = boardFrom([
      [C, D, C, D],
      [D, C, D, C],
      [C, D, C, D],
      [D, C, D, C],
    ]);
    expect(findMatches(board)).toHaveLength(0);
    expect(hasMatches(board)).toBe(false);
  });

  it('does not match across a hole', () => {
    const board = boardFrom([
      [C, C, C, D],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    // Punch out the middle tile, breaking the run into 1 + 1.
    const row = board.grid[0];
    if (row) row[1] = null;
    expect(hasMatches(board)).toBe(false);
  });

  it('does not treat a run of exactly 2 as a match', () => {
    const board = boardFrom([
      [C, C, D, B],
      [D, R, B, R],
      [R, B, D, B],
      [B, D, R, D],
    ]);
    expect(hasMatches(board)).toBe(false);
  });
});
