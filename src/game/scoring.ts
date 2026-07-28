import { MatchGroup } from './types';

/**
 * Score tuning lives here so balance can be adjusted in one place.
 *
 * Values are deliberately generous and the curve is gentle: the target audience
 * is primary-school children, so the feedback should feel rewarding rather than
 * punishing.
 */
export const SCORING = {
  /** Points per cleared tile. */
  perTile: 20,
  /** Bonus for the shape of the match. */
  shapeBonus: {
    line3: 0,
    line4: 40,
    line5: 120,
    LT: 80,
  },
  /**
   * Multiplier applied at each cascade step. Step 0 is the player's own match,
   * so it scores at 1x; every chain reaction after that is worth more.
   */
  cascadeMultipliers: [1, 1.5, 2, 2.5, 3],
  /** Points per tile removed by a power-up detonation. */
  perPowerUpTile: 30,
} as const;

export function cascadeMultiplier(step: number): number {
  const table = SCORING.cascadeMultipliers;
  const index = Math.min(step, table.length - 1);
  return table[index] ?? 1;
}

/** Score for one cascade step, given every group cleared in that step. */
export function scoreForGroups(groups: MatchGroup[], step: number): number {
  const base = groups.reduce((total, group) => {
    return total + group.positions.length * SCORING.perTile + SCORING.shapeBonus[group.shape];
  }, 0);
  return Math.round(base * cascadeMultiplier(step));
}

export function scoreForPowerUpTiles(tileCount: number, step: number): number {
  return Math.round(tileCount * SCORING.perPowerUpTile * cascadeMultiplier(step));
}

/** Star rating for a finished level. Thresholds come from the level definition. */
export function starsForScore(score: number, thresholds: readonly [number, number, number]): number {
  if (score >= thresholds[2]) return 3;
  if (score >= thresholds[1]) return 2;
  if (score >= thresholds[0]) return 1;
  return 0;
}
