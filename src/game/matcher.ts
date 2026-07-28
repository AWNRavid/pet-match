import { getCell, positionsEqual } from './board';
import { Board, Cell, MatchGroup, MatchShape, PetType, Position, PowerUp } from './types';

interface Run {
  pet: PetType;
  positions: Position[];
  orientation: 'h' | 'v';
}

const keyOf = (pos: Position): string => `${pos.row},${pos.col}`;

/** Collects every horizontal and vertical run of 3+ same-pet tiles. */
function findRuns(board: Board): Run[] {
  const runs: Run[] = [];

  const flush = (current: Position[], pet: PetType | null, orientation: 'h' | 'v') => {
    if (pet !== null && current.length >= 3) {
      runs.push({ pet, positions: [...current], orientation });
    }
  };

  for (let row = 0; row < board.rows; row++) {
    let current: Position[] = [];
    let pet: PetType | null = null;
    for (let col = 0; col < board.cols; col++) {
      const cell = getCell(board, { row, col });
      if (cell && cell.pet === pet) {
        current.push({ row, col });
      } else {
        flush(current, pet, 'h');
        pet = cell ? cell.pet : null;
        current = cell ? [{ row, col }] : [];
      }
    }
    flush(current, pet, 'h');
  }

  for (let col = 0; col < board.cols; col++) {
    let current: Position[] = [];
    let pet: PetType | null = null;
    for (let row = 0; row < board.rows; row++) {
      const cell = getCell(board, { row, col });
      if (cell && cell.pet === pet) {
        current.push({ row, col });
      } else {
        flush(current, pet, 'v');
        pet = cell ? cell.pet : null;
        current = cell ? [{ row, col }] : [];
      }
    }
    flush(current, pet, 'v');
  }

  return runs;
}

/**
 * Decides which power-up a merged group awards.
 *
 * Order matters: an L/T intersection is checked before raw length, so a 5-tile
 * L shape yields a Bomb rather than a Rainbow. Rainbow is reserved for a true
 * straight line of 5.
 */
function classify(group: Run[], mergedSize: number): { shape: MatchShape; awards: PowerUp } {
  const hasHorizontal = group.some((run) => run.orientation === 'h');
  const hasVertical = group.some((run) => run.orientation === 'v');

  if (hasHorizontal && hasVertical) {
    return { shape: 'LT', awards: PowerUp.Bomb };
  }

  const orientation = group[0]?.orientation ?? 'h';
  if (mergedSize >= 5) {
    return { shape: 'line5', awards: PowerUp.Rainbow };
  }
  if (mergedSize === 4) {
    // A horizontal 4 gives a horizontal rocket, which clears the row it lies in.
    return { shape: 'line4', awards: orientation === 'h' ? PowerUp.RocketH : PowerUp.RocketV };
  }
  return { shape: 'line3', awards: PowerUp.None };
}

/**
 * Picks where a power-up spawns. When the player caused the match we spawn at
 * the swapped tile, which is what players expect; otherwise we fall back to the
 * intersection of an L/T, then the middle of the run.
 */
function chooseOrigin(positions: Position[], group: Run[], swapAnchor?: Position): Position {
  if (swapAnchor && positions.some((pos) => positionsEqual(pos, swapAnchor))) {
    return swapAnchor;
  }

  const horizontal = group.filter((run) => run.orientation === 'h');
  const vertical = group.filter((run) => run.orientation === 'v');
  if (horizontal.length > 0 && vertical.length > 0) {
    for (const h of horizontal) {
      for (const v of vertical) {
        const intersection = h.positions.find((hp) =>
          v.positions.some((vp) => positionsEqual(hp, vp)),
        );
        if (intersection) return intersection;
      }
    }
  }

  return positions[Math.floor(positions.length / 2)] as Position;
}

/**
 * Finds all matches on the board, merging runs that share a tile so an L or T
 * shape is reported as one group rather than two overlapping lines.
 *
 * `swapAnchor` is the tile the player just moved; it only influences where a
 * power-up spawns, never whether something matches.
 */
export function findMatches(board: Board, swapAnchor?: Position): MatchGroup[] {
  const runs = findRuns(board);
  if (runs.length === 0) return [];

  // Union-find over runs, joined when they share at least one position.
  const parent = runs.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root] as number;
    let cursor = index;
    while (parent[cursor] !== cursor) {
      const next = parent[cursor] as number;
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  const owner = new Map<string, number>();
  runs.forEach((run, index) => {
    for (const pos of run.positions) {
      const key = keyOf(pos);
      const existing = owner.get(key);
      if (existing === undefined) {
        owner.set(key, index);
      } else {
        union(existing, index);
      }
    }
  });

  const clusters = new Map<number, Run[]>();
  runs.forEach((run, index) => {
    const root = find(index);
    const bucket = clusters.get(root);
    if (bucket) bucket.push(run);
    else clusters.set(root, [run]);
  });

  const groups: MatchGroup[] = [];
  for (const group of clusters.values()) {
    const seen = new Set<string>();
    const positions: Position[] = [];
    for (const run of group) {
      for (const pos of run.positions) {
        const key = keyOf(pos);
        if (!seen.has(key)) {
          seen.add(key);
          positions.push(pos);
        }
      }
    }

    const { shape, awards } = classify(group, positions.length);
    groups.push({
      pet: group[0]?.pet as PetType,
      positions,
      shape,
      origin: chooseOrigin(positions, group, swapAnchor),
      awards,
    });
  }

  return groups;
}

export function hasMatches(board: Board): boolean {
  return findRuns(board).length > 0;
}

/** True if this pet type appears anywhere — used by Rainbow targeting. */
export function findCellsOfPet(board: Board, pet: PetType): Position[] {
  const found: Position[] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const cell: Cell | null = getCell(board, { row, col });
      if (cell && cell.pet === pet) found.push({ row, col });
    }
  }
  return found;
}
