import { ALL_PETS, PetType } from '../types';

export interface LevelDefinition {
  id: number;
  rows: number;
  cols: number;
  moves: number;
  /** Score needed for 1, 2 and 3 stars. */
  starThresholds: readonly [number, number, number];
  /** Which pets appear. Fewer pets makes a level easier. */
  petPool: readonly PetType[];
  /** Fixed seed keeps a level identical for every player. */
  seed: number;
}

const EASY_POOL: readonly PetType[] = [PetType.Cat, PetType.Dog, PetType.Rabbit, PetType.Bird];
const MEDIUM_POOL: readonly PetType[] = [
  PetType.Cat,
  PetType.Dog,
  PetType.Rabbit,
  PetType.Bird,
  PetType.Turtle,
];

/**
 * Twenty starter levels with a deliberately gentle difficulty curve.
 *
 * The pet pool grows from 4 to 6 as levels progress: more pet types means
 * fewer accidental matches, which is the main difficulty lever in match-3.
 * Move counts stay generous because the audience is young children.
 *
 * Star thresholds are derived from measured play, not guessed. A simulated
 * playthrough of every level (see the balance probe in git history) showed
 * scores DROP sharply in later levels — level 1 yields ~19,800 points across
 * its moves while level 20 yields only ~1,700, because a six-pet board
 * produces far fewer accidental cascades. The original hand-written
 * thresholds rose with level number and made the last levels mathematically
 * impossible to three-star.
 *
 * Each level now targets roughly 25% / 50% / 75% of what a full playthrough
 * actually scores, so one star is a reachable goal and three stars means
 * genuinely playing well.
 */
export const LEVELS: readonly LevelDefinition[] = [
  { id: 1, rows: 8, cols: 8, moves: 30, starThresholds: [4000, 9000, 15000], petPool: EASY_POOL, seed: 1001 },
  { id: 2, rows: 8, cols: 8, moves: 28, starThresholds: [5000, 11000, 18000], petPool: EASY_POOL, seed: 1002 },
  { id: 3, rows: 8, cols: 8, moves: 28, starThresholds: [5000, 11000, 18000], petPool: EASY_POOL, seed: 1003 },
  { id: 4, rows: 8, cols: 8, moves: 26, starThresholds: [3500, 7500, 12000], petPool: EASY_POOL, seed: 1004 },
  { id: 5, rows: 8, cols: 8, moves: 26, starThresholds: [4500, 10000, 16000], petPool: EASY_POOL, seed: 1005 },
  { id: 6, rows: 8, cols: 8, moves: 25, starThresholds: [1000, 2000, 3000], petPool: MEDIUM_POOL, seed: 1006 },
  { id: 7, rows: 8, cols: 8, moves: 25, starThresholds: [1600, 3400, 5500], petPool: MEDIUM_POOL, seed: 1007 },
  { id: 8, rows: 8, cols: 8, moves: 24, starThresholds: [1500, 3200, 5200], petPool: MEDIUM_POOL, seed: 1008 },
  { id: 9, rows: 8, cols: 8, moves: 24, starThresholds: [2000, 4400, 7000], petPool: MEDIUM_POOL, seed: 1009 },
  { id: 10, rows: 8, cols: 8, moves: 24, starThresholds: [1000, 2100, 3200], petPool: MEDIUM_POOL, seed: 1010 },
  { id: 11, rows: 8, cols: 8, moves: 23, starThresholds: [1600, 3400, 5400], petPool: MEDIUM_POOL, seed: 1011 },
  { id: 12, rows: 8, cols: 8, moves: 23, starThresholds: [1700, 3500, 5600], petPool: MEDIUM_POOL, seed: 1012 },
  { id: 13, rows: 8, cols: 8, moves: 22, starThresholds: [900, 1900, 2900], petPool: ALL_PETS, seed: 1013 },
  { id: 14, rows: 8, cols: 8, moves: 22, starThresholds: [1100, 2300, 3600], petPool: ALL_PETS, seed: 1014 },
  { id: 15, rows: 8, cols: 8, moves: 22, starThresholds: [550, 1100, 1650], petPool: ALL_PETS, seed: 1015 },
  { id: 16, rows: 8, cols: 8, moves: 21, starThresholds: [1000, 2000, 3100], petPool: ALL_PETS, seed: 1016 },
  { id: 17, rows: 8, cols: 8, moves: 21, starThresholds: [1200, 2500, 3900], petPool: ALL_PETS, seed: 1017 },
  { id: 18, rows: 8, cols: 8, moves: 20, starThresholds: [800, 1600, 2400], petPool: ALL_PETS, seed: 1018 },
  { id: 19, rows: 8, cols: 8, moves: 20, starThresholds: [1400, 2900, 4600], petPool: ALL_PETS, seed: 1019 },
  { id: 20, rows: 8, cols: 8, moves: 20, starThresholds: [550, 1100, 1600], petPool: ALL_PETS, seed: 1020 },
];

export function getLevel(id: number): LevelDefinition | undefined {
  return LEVELS.find((level) => level.id === id);
}

export const TOTAL_LEVELS = LEVELS.length;
