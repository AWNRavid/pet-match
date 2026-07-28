import { Entitlements } from '../state/entitlements';

/**
 * Translates RevenueCat's answer into this game's entitlements.
 *
 * RevenueCat reports what a player is ENTITLED TO, not what they bought. That
 * distinction matters here: the catalogue in products.ts sells three products,
 * but "Paket Sahabat" alone unlocks all three benefits. Mapping products would
 * mean re-deriving that bundling in the app; mapping entitlements means the
 * dashboard owns it, and the bundle can be changed without shipping an update.
 *
 * So the dashboard is configured with three entitlements, and friend_pack is
 * attached to all three:
 *
 *   unlimited_lives  → unlimitedLives
 *   remove_ads       → removedAds
 *   daily_boosters   → dailyBoosters (3)
 *
 * This is a pure function of the active entitlement ids, which keeps it fully
 * testable without a native module or a store account.
 */

/** Entitlement identifiers as configured in the RevenueCat dashboard. */
export const ENTITLEMENT_IDS = {
  unlimitedLives: 'unlimited_lives',
  removedAds: 'remove_ads',
  dailyBoosters: 'daily_boosters',
} as const;

/** How many boosters the daily_boosters entitlement grants per day. */
export const DAILY_BOOSTER_GRANT = 3;

/**
 * Maps active entitlement ids to the entitlements to apply.
 *
 * Returns a FULL Entitlements object, never a partial one. This is the
 * important property: the result reflects exactly what RevenueCat currently
 * says the player owns, so an entitlement that has lapsed or been refunded
 * comes back false and gets revoked. A partial result would only ever add
 * entitlements and could never take one away.
 *
 * Unknown ids are ignored — the dashboard may offer entitlements a given app
 * version predates, and that must not crash it.
 */
export function mapActiveEntitlements(activeEntitlementIds: readonly string[]): Entitlements {
  const active = new Set(activeEntitlementIds);
  return {
    unlimitedLives: active.has(ENTITLEMENT_IDS.unlimitedLives),
    removedAds: active.has(ENTITLEMENT_IDS.removedAds),
    dailyBoosters: active.has(ENTITLEMENT_IDS.dailyBoosters) ? DAILY_BOOSTER_GRANT : 0,
  };
}

/** Shape of the slice of RevenueCat's CustomerInfo that we depend on. */
export interface CustomerInfoLike {
  entitlements?: {
    active?: Record<string, unknown>;
  };
}

/**
 * Pulls the active entitlement ids out of a CustomerInfo object.
 *
 * Tolerant of a missing or malformed shape: a player with no purchases and a
 * response we failed to understand should both yield "owns nothing", never a
 * crash in the middle of a purchase.
 */
export function activeIdsFromCustomerInfo(info: CustomerInfoLike | null | undefined): string[] {
  const active = info?.entitlements?.active;
  if (!active || typeof active !== 'object') return [];
  return Object.keys(active);
}

/** Convenience: CustomerInfo straight to entitlements. */
export function mapCustomerInfo(info: CustomerInfoLike | null | undefined): Entitlements {
  return mapActiveEntitlements(activeIdsFromCustomerInfo(info));
}
