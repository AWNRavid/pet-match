import { createBoard, getCell, makeCell, resetTileIds, setCell } from './board';
import { applyGravity, refillBoard } from './gravity';
import { createRng } from './rng';
import { Board, PetType } from './types';

const C = PetType.Cat;
const D = PetType.Dog;
const R = PetType.Rabbit;

function boardFrom(rows: (PetType | null)[][]): Board {
  return {
    rows: rows.length,
    cols: rows[0]?.length ?? 0,
    grid: rows.map((row) => row.map((pet) => (pet === null ? null : makeCell(pet)))),
  };
}

beforeEach(() => resetTileIds());

describe('applyGravity', () => {
  it('drops a tile into the hole beneath it', () => {
    const board = boardFrom([
      [C],
      [null],
      [null],
    ]);
    const moves = applyGravity(board);
    expect(getCell(board, { row: 2, col: 0 })?.pet).toBe(C);
    expect(getCell(board, { row: 0, col: 0 })).toBeNull();
    expect(moves).toHaveLength(1);
    expect(moves[0]?.from).toEqual({ row: 0, col: 0 });
    expect(moves[0]?.to).toEqual({ row: 2, col: 0 });
  });

  it('preserves stacking order within a column', () => {
    const board = boardFrom([
      [C],
      [D],
      [null],
      [null],
    ]);
    applyGravity(board);
    expect(getCell(board, { row: 2, col: 0 })?.pet).toBe(C);
    expect(getCell(board, { row: 3, col: 0 })?.pet).toBe(D);
  });

  it('closes a hole in the middle of a column', () => {
    const board = boardFrom([
      [C],
      [null],
      [D],
    ]);
    applyGravity(board);
    expect(getCell(board, { row: 1, col: 0 })?.pet).toBe(C);
    expect(getCell(board, { row: 2, col: 0 })?.pet).toBe(D);
    expect(getCell(board, { row: 0, col: 0 })).toBeNull();
  });

  it('treats columns independently', () => {
    const board = boardFrom([
      [C, D],
      [null, R],
    ]);
    applyGravity(board);
    expect(getCell(board, { row: 1, col: 0 })?.pet).toBe(C);
    expect(getCell(board, { row: 0, col: 1 })?.pet).toBe(D);
    expect(getCell(board, { row: 1, col: 1 })?.pet).toBe(R);
  });

  it('reports no moves when nothing can fall', () => {
    const board = boardFrom([
      [C, D],
      [R, C],
    ]);
    expect(applyGravity(board)).toHaveLength(0);
  });

  it('preserves tile ids as tiles fall', () => {
    const board = boardFrom([[C], [null]]);
    const originalId = getCell(board, { row: 0, col: 0 })?.id;
    const moves = applyGravity(board);
    expect(moves[0]?.id).toBe(originalId);
    expect(getCell(board, { row: 1, col: 0 })?.id).toBe(originalId);
  });

  it('never loses or duplicates a tile', () => {
    const board = createBoard(8, 8, createRng(21));

    // Punch out a scattered set of tiles. The index formula can revisit a cell,
    // so count the removals actually performed rather than assuming the loop
    // count equals the number of holes.
    let removed = 0;
    for (let i = 0; i < 20; i++) {
      const pos = { row: i % 8, col: (i * 3) % 8 };
      if (getCell(board, pos)) {
        setCell(board, pos, null);
        removed++;
      }
    }

    const idsBefore = new Set<number>();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const cell = getCell(board, { row, col });
        if (cell) idsBefore.add(cell.id);
      }
    }

    applyGravity(board);

    const idsAfter = new Set<number>();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const cell = getCell(board, { row, col });
        if (cell) idsAfter.add(cell.id);
      }
    }

    expect(idsAfter.size).toBe(64 - removed);
    expect([...idsAfter].sort()).toEqual([...idsBefore].sort());
  });

  it('leaves holes only at the top of a column', () => {
    const board = createBoard(8, 8, createRng(33));
    for (let i = 0; i < 20; i++) {
      setCell(board, { row: i % 8, col: (i * 3) % 8 }, null);
    }
    applyGravity(board);

    for (let col = 0; col < 8; col++) {
      let seenTile = false;
      for (let row = 0; row < 8; row++) {
        const filled = getCell(board, { row, col }) !== null;
        if (filled) seenTile = true;
        // Once a tile appears, no hole may appear below it.
        else if (seenTile) throw new Error(`hole below a tile at col ${col}, row ${row}`);
      }
    }
  });
});

describe('refillBoard', () => {
  it('fills every hole', () => {
    const board = boardFrom([
      [null, null],
      [null, C],
    ]);
    const spawned = refillBoard(board, createRng(1));
    expect(spawned).toHaveLength(3);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        expect(getCell(board, { row, col })).not.toBeNull();
      }
    }
  });

  it('only spawns pets from the pool', () => {
    const board = boardFrom([
      [null, null],
      [null, null],
    ]);
    const pool = [PetType.Turtle, PetType.Hamster];
    refillBoard(board, createRng(2), pool);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        expect(pool).toContain(getCell(board, { row, col })?.pet);
      }
    }
  });

  it('leaves existing tiles untouched', () => {
    const board = boardFrom([
      [null, null],
      [null, C],
    ]);
    const keepId = getCell(board, { row: 1, col: 1 })?.id;
    refillBoard(board, createRng(3));
    expect(getCell(board, { row: 1, col: 1 })?.id).toBe(keepId);
    expect(getCell(board, { row: 1, col: 1 })?.pet).toBe(C);
  });

  it('is deterministic for a given seed', () => {
    const build = () => {
      resetTileIds();
      const board = boardFrom([
        [null, null],
        [null, null],
      ]);
      refillBoard(board, createRng(77));
      return board.grid.map((row) => row.map((cell) => cell?.pet));
    };
    expect(build()).toEqual(build());
  });

  it('does nothing on a full board', () => {
    const board = boardFrom([
      [C, D],
      [R, C],
    ]);
    expect(refillBoard(board, createRng(1))).toHaveLength(0);
  });
});
