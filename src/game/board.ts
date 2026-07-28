import { ALL_PETS, Board, Cell, Grid, PetType, Position, PowerUp } from './types';
import { Rng, shuffleInPlace } from './rng';

/**
 * Monotonic tile id source. Ids give each tile a stable identity across falls
 * and refills so the render layer can animate a specific tile rather than
 * diffing positions.
 */
let nextTileId = 1;

export function createTileId(): number {
  return nextTileId++;
}

/** Test-only: makes id sequences predictable across test cases. */
export function resetTileIds(): void {
  nextTileId = 1;
}

export function makeCell(pet: PetType, power: PowerUp = PowerUp.None): Cell {
  return { pet, power, id: createTileId() };
}

export function inBounds(board: Board, pos: Position): boolean {
  return pos.row >= 0 && pos.row < board.rows && pos.col >= 0 && pos.col < board.cols;
}

export function getCell(board: Board, pos: Position): Cell | null {
  if (!inBounds(board, pos)) return null;
  const row = board.grid[pos.row];
  return row ? (row[pos.col] ?? null) : null;
}

export function setCell(board: Board, pos: Position, cell: Cell | null): void {
  if (!inBounds(board, pos)) return;
  const row = board.grid[pos.row];
  if (row) row[pos.col] = cell;
}

export function cloneBoard(board: Board): Board {
  const grid: Grid = board.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  return { rows: board.rows, cols: board.cols, grid };
}

export function positionsEqual(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col;
}

export function isAdjacent(a: Position, b: Position): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return dr + dc === 1;
}

/** Swaps two cells in place. Does not validate adjacency — callers do that. */
export function swapCells(board: Board, a: Position, b: Position): void {
  const cellA = getCell(board, a);
  const cellB = getCell(board, b);
  setCell(board, a, cellB);
  setCell(board, b, cellA);
}

export function forEachPosition(board: Board, fn: (pos: Position, cell: Cell | null) => void): void {
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const pos = { row, col };
      fn(pos, getCell(board, pos));
    }
  }
}

/**
 * True if placing `pet` at `pos` would complete a line of 3+ with tiles already
 * on the board. Used during generation to build a board that starts with no
 * matches, which avoids an ugly auto-cascade the instant a level opens.
 */
function wouldCreateMatch(board: Board, pos: Position, pet: PetType): boolean {
  const countRun = (dRow: number, dCol: number): number => {
    let count = 0;
    let r = pos.row + dRow;
    let c = pos.col + dCol;
    while (r >= 0 && r < board.rows && c >= 0 && c < board.cols) {
      const cell = getCell(board, { row: r, col: c });
      if (!cell || cell.pet !== pet) break;
      count++;
      r += dRow;
      c += dCol;
    }
    return count;
  };

  const horizontal = 1 + countRun(0, -1) + countRun(0, 1);
  const vertical = 1 + countRun(-1, 0) + countRun(1, 0);
  return horizontal >= 3 || vertical >= 3;
}

/**
 * Builds a board with no starting matches.
 *
 * For each cell we shuffle the candidate pets and take the first that does not
 * complete a line. If every pet would match (rare, but possible in a corner) we
 * accept the last candidate; `ensurePlayableBoard` resolves any residue.
 */
export function createBoard(
  rows: number,
  cols: number,
  rng: Rng,
  petPool: readonly PetType[] = ALL_PETS,
): Board {
  if (petPool.length < 3) {
    throw new Error('A board needs at least 3 distinct pets to be playable');
  }

  const grid: Grid = Array.from({ length: rows }, () => Array<Cell | null>(cols).fill(null));
  const board: Board = { rows, cols, grid };

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const candidates = shuffleInPlace([...petPool], rng);
      const pos = { row, col };
      let chosen = candidates[candidates.length - 1] as PetType;
      for (const pet of candidates) {
        if (!wouldCreateMatch(board, pos, pet)) {
          chosen = pet;
          break;
        }
      }
      setCell(board, pos, makeCell(chosen));
    }
  }

  return board;
}

/** Every orthogonally adjacent swap on the board. */
export function allPossibleMoves(board: Board): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      // Only right and down, so each pair is produced exactly once.
      if (col + 1 < board.cols) {
        moves.push({ from: { row, col }, to: { row, col: col + 1 } });
      }
      if (row + 1 < board.rows) {
        moves.push({ from: { row, col }, to: { row: row + 1, col } });
      }
    }
  }
  return moves;
}

/** Randomly reorders existing tiles, preserving the multiset of pets. */
export function reshuffleBoard(board: Board, rng: Rng): Board {
  const cells: Cell[] = [];
  forEachPosition(board, (_pos, cell) => {
    if (cell) cells.push(cell);
  });

  shuffleInPlace(cells, rng);

  const next = cloneBoard(board);
  let index = 0;
  for (let row = 0; row < next.rows; row++) {
    for (let col = 0; col < next.cols; col++) {
      const cell = cells[index++];
      setCell(next, { row, col }, cell ?? null);
    }
  }
  return next;
}
