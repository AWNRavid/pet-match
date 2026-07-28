import { PowerUp } from '../game/types';

/**
 * Pure booster-inventory rules — no storage, no React, no device.
 *
 * Split from boosterStore for the same reason as livesLogic: the grant, spend
 * and daily-claim rules are the part worth testing, and they test without MMKV
 * or a real clock.
 */

/** The boosters a player can hold. None is not stockable. */
export const BOOSTER_KINDS: readonly PowerUp[] = [
  PowerUp.RocketH,
  PowerUp.RocketV,
  PowerUp.Bomb,
  PowerUp.Rainbow,
];

export type BoosterInventory = Record<number, number>;

/** How long between daily gifts, in ms. Slightly under 24h so it drifts earlier. */
export const DAILY_PERIOD_MS = 20 * 60 * 60 * 1000;

/** Booster given by the daily gift. Rockets are the gentlest, so start there. */
export const DAILY_GIFT: { power: PowerUp; count: number } = {
  power: PowerUp.RocketH,
  count: 1,
};

/** Booster awarded for finishing a level with three stars. */
export const THREE_STAR_GIFT: { power: PowerUp; count: number } = {
  power: PowerUp.Bomb,
  count: 1,
};

/** Upper bound so a hoarder cannot stockpile an absurd number. */
export const MAX_PER_KIND = 99;

export function emptyInventory(): BoosterInventory {
  const inv: BoosterInventory = {};
  for (const kind of BOOSTER_KINDS) inv[kind] = 0;
  return inv;
}

/** Reads a count, treating unknown/missing kinds as zero. */
export function countOf(inv: BoosterInventory, power: PowerUp): number {
  return inv[power] ?? 0;
}

/** Adds boosters, clamped to the per-kind ceiling. Returns a new inventory. */
export function grant(inv: BoosterInventory, power: PowerUp, n: number): BoosterInventory {
  if (n <= 0) return inv;
  const next = { ...inv };
  next[power] = Math.min(MAX_PER_KIND, countOf(inv, power) + n);
  return next;
}

/** Removes one booster if any are held. Returns a new inventory. */
export function consume(inv: BoosterInventory, power: PowerUp): BoosterInventory {
  const current = countOf(inv, power);
  if (current <= 0) return inv;
  const next = { ...inv };
  next[power] = current - 1;
  return next;
}

/** True once a daily gift is due again. */
export function dailyDue(lastGrant: number | null, now: number): boolean {
  if (lastGrant === null) return true;
  return now - lastGrant >= DAILY_PERIOD_MS;
}

/** Repairs a loaded inventory, tolerating corrupt or partial saves. */
export function sanitiseInventory(raw: unknown): BoosterInventory {
  const inv = emptyInventory();
  if (raw && typeof raw === 'object') {
    for (const kind of BOOSTER_KINDS) {
      const value = (raw as Record<string, unknown>)[String(kind)];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        inv[kind] = Math.min(MAX_PER_KIND, Math.floor(value));
      }
    }
  }
  return inv;
}
