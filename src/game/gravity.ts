import { getCell, makeCell, setCell } from './board';
import { Rng } from './rng';
import { ALL_PETS, Board, PetType, Position } from './types';

export interface FallMove {
  from: Position;
  to: Position;
  id: number;
}

export interface SpawnedCell {
  at: Position;
  pet: PetType;
  id: number;
}

/**
 * Drops every tile into the lowest free slot in its column.
 *
 * Works bottom-up per column with a write cursor, so each tile moves at most
 * once and the reported moves are exactly what the render layer should animate.
 */
export function applyGravity(board: Board): FallMove[] {
  const moves: FallMove[] = [];

  for (let col = 0; col < board.cols; col++) {
    let writeRow = board.rows - 1;
    for (let row = board.rows - 1; row >= 0; row--) {
      const cell = getCell(board, { row, col });
      if (!cell) continue;

      if (row !== writeRow) {
        setCell(board, { row, col }, null);
        setCell(board, { row: writeRow, col }, cell);
        moves.push({ from: { row, col }, to: { row: writeRow, col }, id: cell.id });
      }
      writeRow--;
    }
  }

  return moves;
}

/**
 * Fills the holes left at the top of each column after gravity.
 *
 * Refill deliberately does NOT avoid creating matches: a cascade landing into a
 * fresh match is a core part of how match-3 feels. The resolver loops until the
 * board settles.
 */
export function refillBoard(
  board: Board,
  rng: Rng,
  petPool: readonly PetType[] = ALL_PETS,
): SpawnedCell[] {
  const spawned: SpawnedCell[] = [];

  for (let col = 0; col < board.cols; col++) {
    for (let row = 0; row < board.rows; row++) {
      if (getCell(board, { row, col })) continue;
      const pet = rng.pick(petPool);
      const cell = makeCell(pet);
      setCell(board, { row, col }, cell);
      spawned.push({ at: { row, col }, pet, id: cell.id });
    }
  }

  return spawned;
}
