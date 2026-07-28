import {
  allPossibleMoves,
  cloneBoard,
  getCell,
  isAdjacent,
  makeCell,
  positionsEqual,
  reshuffleBoard,
  setCell,
  swapCells,
} from './board';
import { applyGravity, refillBoard } from './gravity';
import { findMatches, hasMatches } from './matcher';
import { Rng } from './rng';
import { scoreForGroups, scoreForPowerUpTiles } from './scoring';
import {
  ALL_PETS,
  Board,
  GameEvent,
  MatchGroup,
  Move,
  PetType,
  Position,
  PowerUp,
  ResolveResult,
} from './types';

/** Guards against a pathological cascade looping forever. */
const MAX_CASCADE_STEPS = 64;
const MAX_RESHUFFLE_ATTEMPTS = 32;

const keyOf = (pos: Position): string => `${pos.row},${pos.col}`;

/**
 * Expands the tiles a power-up destroys.
 *
 * Detonations chain: if a blast covers another power-up, that one also fires.
 * A visited set keeps a rocket-hits-rocket pair from recursing endlessly.
 */
function collectPowerUpBlast(
  board: Board,
  origin: Position,
  power: PowerUp,
  visited: Set<string>,
): Position[] {
  const cleared: Position[] = [];
  const queue: { pos: Position; power: PowerUp }[] = [{ pos: origin, power }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;

    const targets: Position[] = [];
    switch (current.power) {
      case PowerUp.RocketH:
        for (let col = 0; col < board.cols; col++) targets.push({ row: current.pos.row, col });
        break;
      case PowerUp.RocketV:
        for (let row = 0; row < board.rows; row++) targets.push({ row, col: current.pos.col });
        break;
      case PowerUp.Bomb:
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            targets.push({ row: current.pos.row + dr, col: current.pos.col + dc });
          }
        }
        break;
      case PowerUp.Rainbow: {
        const cell = getCell(board, current.pos);
        const pet = cell?.pet;
        if (pet !== undefined) {
          for (let row = 0; row < board.rows; row++) {
            for (let col = 0; col < board.cols; col++) {
              const target = getCell(board, { row, col });
              if (target && target.pet === pet) targets.push({ row, col });
            }
          }
        }
        break;
      }
      default:
        break;
    }

    for (const target of targets) {
      const cell = getCell(board, target);
      if (!cell) continue;
      const key = keyOf(target);
      if (visited.has(key)) continue;
      visited.add(key);
      cleared.push(target);

      // Chain into any power-up caught in the blast.
      if (cell.power !== PowerUp.None) {
        queue.push({ pos: target, power: cell.power });
      }
    }
  }

  return cleared;
}

/**
 * Runs the cascade until the board is stable.
 *
 * Emits an ordered event stream rather than only returning the final board, so
 * the render layer can replay each step as animation. This is the seam that
 * keeps game rules independent of presentation.
 */
export function resolveBoard(
  input: Board,
  rng: Rng,
  options: { swapAnchor?: Position; petPool?: readonly PetType[]; startStep?: number } = {},
): ResolveResult {
  const petPool = options.petPool ?? ALL_PETS;
  const board = cloneBoard(input);
  const events: GameEvent[] = [];
  let score = 0;
  let totalCleared = 0;
  let step = options.startStep ?? 0;
  let cascadeSteps = 0;

  while (step < MAX_CASCADE_STEPS) {
    // The swap anchor only matters for the first pass; later cascades have no
    // player-driven tile to bias power-up placement toward.
    const anchor = cascadeSteps === 0 ? options.swapAnchor : undefined;
    const groups = findMatches(board, anchor);
    if (groups.length === 0) break;

    const visited = new Set<string>();
    const clearedThisStep: Position[] = [];

    // Tiles that will host a new power-up survive the clear that created them.
    const spawnPlan: { at: Position; power: PowerUp; pet: PetType }[] = [];
    const protectedKeys = new Set<string>();
    for (const group of groups) {
      if (group.awards !== PowerUp.None) {
        spawnPlan.push({ at: group.origin, power: group.awards, pet: group.pet });
        protectedKeys.add(keyOf(group.origin));
      }
    }

    // Detonate any power-ups that were part of the matched tiles.
    const detonations: { at: Position; power: PowerUp; cleared: Position[] }[] = [];
    for (const group of groups) {
      for (const pos of group.positions) {
        const cell = getCell(board, pos);
        if (cell && cell.power !== PowerUp.None && !protectedKeys.has(keyOf(pos))) {
          const blast = collectPowerUpBlast(board, pos, cell.power, visited);
          if (blast.length > 0) {
            detonations.push({ at: pos, power: cell.power, cleared: blast });
          }
        }
      }
    }

    for (const group of groups) {
      for (const pos of group.positions) {
        const key = keyOf(pos);
        if (protectedKeys.has(key) || visited.has(key)) continue;
        visited.add(key);
        clearedThisStep.push(pos);
      }
    }

    const blastCleared = detonations.reduce((total, d) => total + d.cleared.length, 0);
    const stepScore = scoreForGroups(groups, cascadeSteps) + scoreForPowerUpTiles(blastCleared, cascadeSteps);
    score += stepScore;

    const allCleared = [...clearedThisStep, ...detonations.flatMap((d) => d.cleared)];
    totalCleared += allCleared.length;

    events.push({
      type: 'match',
      step,
      groups,
      cleared: allCleared,
      scoreDelta: stepScore,
    });

    for (const detonation of detonations) {
      events.push({
        type: 'powerUpTrigger',
        step,
        at: detonation.at,
        power: detonation.power,
        cleared: detonation.cleared,
      });
    }

    for (const pos of allCleared) {
      setCell(board, pos, null);
    }

    // Place newly earned power-ups where their match originated.
    for (const plan of spawnPlan) {
      setCell(board, plan.at, makeCell(plan.pet, plan.power));
      events.push({
        type: 'powerUpSpawn',
        step,
        at: plan.at,
        power: plan.power,
        pet: plan.pet,
      });
    }

    const falls = applyGravity(board);
    if (falls.length > 0) {
      events.push({ type: 'fall', step, moves: falls });
    }

    const spawnedCells = refillBoard(board, rng, petPool);
    if (spawnedCells.length > 0) {
      events.push({ type: 'spawn', step, cells: spawnedCells });
    }

    cascadeSteps++;
    step++;
  }

  return { board, events, score, cascadeSteps, totalCleared };
}

/** True if this swap produces at least one match — i.e. the move is legal. */
export function isValidMove(board: Board, move: Move, petPool: readonly PetType[] = ALL_PETS): boolean {
  if (!isAdjacent(move.from, move.to)) return false;

  const from = getCell(board, move.from);
  const to = getCell(board, move.to);
  if (!from || !to) return false;

  // A power-up swap is always legal: it detonates rather than needing a line.
  if (from.power !== PowerUp.None || to.power !== PowerUp.None) return true;
  if (from.pet === to.pet) return false;

  const probe = cloneBoard(board);
  swapCells(probe, move.from, move.to);
  void petPool;
  return hasMatches(probe);
}

export function findValidMoves(board: Board, petPool: readonly PetType[] = ALL_PETS): Move[] {
  return allPossibleMoves(board).filter((move) => isValidMove(board, move, petPool));
}

export function hasValidMove(board: Board, petPool: readonly PetType[] = ALL_PETS): boolean {
  return allPossibleMoves(board).some((move) => isValidMove(board, move, petPool));
}

/**
 * Guarantees the board is playable: no pending matches and at least one legal
 * move. Reshuffles until both hold, so a child is never shown a dead board.
 */
export function ensurePlayableBoard(
  input: Board,
  rng: Rng,
  petPool: readonly PetType[] = ALL_PETS,
): { board: Board; reshuffled: boolean } {
  let board = cloneBoard(input);
  let reshuffled = false;

  for (let attempt = 0; attempt < MAX_RESHUFFLE_ATTEMPTS; attempt++) {
    if (!hasMatches(board) && hasValidMove(board, petPool)) {
      return { board, reshuffled };
    }
    board = reshuffleBoard(board, rng);
    reshuffled = true;
  }

  // Fall back to settling whatever matches remain rather than looping forever.
  const settled = resolveBoard(board, rng, { petPool });
  return { board: settled.board, reshuffled: true };
}

/**
 * Applies a player swap.
 *
 * On an illegal swap the board is returned unchanged with a `swapReverted`
 * event, which the render layer plays as the familiar bounce-back animation.
 */
export function applyMove(
  input: Board,
  move: Move,
  rng: Rng,
  petPool: readonly PetType[] = ALL_PETS,
): ResolveResult & { accepted: boolean } {
  if (!isValidMove(input, move, petPool)) {
    return {
      board: cloneBoard(input),
      events: [{ type: 'swapReverted', from: move.from, to: move.to }],
      score: 0,
      cascadeSteps: 0,
      totalCleared: 0,
      accepted: false,
    };
  }

  const board = cloneBoard(input);
  swapCells(board, move.from, move.to);

  const events: GameEvent[] = [{ type: 'swap', from: move.from, to: move.to }];

  // Swapping a power-up detonates it directly instead of matching a line.
  const movedTo = getCell(board, move.to);
  const movedFrom = getCell(board, move.from);
  let preScore = 0;
  let preCleared = 0;

  const directDetonation = (pos: Position, power: PowerUp) => {
    const visited = new Set<string>();
    const blast = collectPowerUpBlast(board, pos, power, visited);
    if (blast.length === 0) return;
    events.push({ type: 'powerUpTrigger', step: 0, at: pos, power, cleared: blast });
    for (const target of blast) setCell(board, target, null);
    preScore += scoreForPowerUpTiles(blast.length, 0);
    preCleared += blast.length;
  };

  if (movedTo && movedTo.power !== PowerUp.None) {
    directDetonation(move.to, movedTo.power);
  }
  if (movedFrom && movedFrom.power !== PowerUp.None && getCell(board, move.from)) {
    directDetonation(move.from, movedFrom.power);
  }

  if (preCleared > 0) {
    const falls = applyGravity(board);
    if (falls.length > 0) events.push({ type: 'fall', step: 0, moves: falls });
    const spawned = refillBoard(board, rng, petPool);
    if (spawned.length > 0) events.push({ type: 'spawn', step: 0, cells: spawned });
  }

  const resolved = resolveBoard(board, rng, {
    swapAnchor: move.to,
    petPool,
    startStep: preCleared > 0 ? 1 : 0,
  });

  const playable = ensurePlayableBoard(resolved.board, rng, petPool);
  const allEvents = [...events, ...resolved.events];
  if (playable.reshuffled) {
    allEvents.push({ type: 'reshuffle', step: resolved.cascadeSteps });
  }

  return {
    board: playable.board,
    events: allEvents,
    score: resolved.score + preScore,
    cascadeSteps: resolved.cascadeSteps,
    totalCleared: resolved.totalCleared + preCleared,
    accepted: true,
  };
}

/**
 * Detonates an inventory booster at a chosen tile, without a swap.
 *
 * This is the one engine addition for the booster-inventory feature. It does
 * NOT change any match-3 rule — it reuses the exact detonation path that a
 * board-born power-up already takes in applyMove (collectPowerUpBlast →
 * gravity → refill → cascade), just triggered by a tap instead of a match.
 *
 * The returned shape matches applyMove, so the animation, sound and particle
 * layers replay it with no new code. Using a booster never consumes a move —
 * that is a UI concern, and this function has no notion of a move counter.
 */
export function applyBooster(
  input: Board,
  at: Position,
  power: PowerUp,
  rng: Rng,
  petPool: readonly PetType[] = ALL_PETS,
): ResolveResult & { accepted: boolean } {
  const origin = getCell(input, at);
  if (power === PowerUp.None || !origin) {
    return {
      board: cloneBoard(input),
      events: [],
      score: 0,
      cascadeSteps: 0,
      totalCleared: 0,
      accepted: false,
    };
  }

  const board = cloneBoard(input);

  // Stamp the booster onto the tapped tile so a Rainbow clears that tile's pet,
  // and a rocket/bomb originates exactly where the player aimed.
  setCell(board, at, makeCell(origin.pet, power));

  const events: GameEvent[] = [];
  const visited = new Set<string>();
  const blast = collectPowerUpBlast(board, at, power, visited);

  events.push({ type: 'powerUpTrigger', step: 0, at, power, cleared: blast });
  for (const target of blast) setCell(board, target, null);

  const preScore = scoreForPowerUpTiles(blast.length, 0);
  const preCleared = blast.length;

  const falls = applyGravity(board);
  if (falls.length > 0) events.push({ type: 'fall', step: 0, moves: falls });
  const spawned = refillBoard(board, rng, petPool);
  if (spawned.length > 0) events.push({ type: 'spawn', step: 0, cells: spawned });

  // The blast can land tiles into fresh matches, so run the normal cascade.
  const resolved = resolveBoard(board, rng, { petPool, startStep: 1 });

  const playable = ensurePlayableBoard(resolved.board, rng, petPool);
  const allEvents = [...events, ...resolved.events];
  if (playable.reshuffled) {
    allEvents.push({ type: 'reshuffle', step: resolved.cascadeSteps });
  }

  return {
    board: playable.board,
    events: allEvents,
    score: resolved.score + preScore,
    cascadeSteps: resolved.cascadeSteps,
    totalCleared: resolved.totalCleared + preCleared,
    accepted: true,
  };
}

/** Re-exported so callers can compare positions without importing board.ts. */
export { positionsEqual };
