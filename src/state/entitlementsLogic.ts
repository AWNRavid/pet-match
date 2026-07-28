/**
 * Pure entitlement rules — no storage, no React, no React Native.
 *
 * Split from entitlements.ts for the same reason livesLogic is split from
 * livesStore: these rules decide what a player owns, which makes them the part
 * where a bug costs real money in either direction — granting something unpaid
 * for, or withholding something bought. Kept here they are unit-testable without
 * MMKV or a device.
 */

export interface Entitlements {
  /** Removes the lives system entirely. */
  unlimitedLives: boolean;
  /** Removes ads (adult mode only; children never see ads regardless). */
  removedAds: boolean;
  /**
   * Boosters granted each day. Refills automatically rather than depleting,
   * so owning it never creates pressure to buy again.
   */
  dailyBoosters: number;
}

/** Owning nothing. The starting point, and the fallback for any bad input. */
export const NONE: Entitlements = {
  unlimitedLives: false,
  removedAds: false,
  dailyBoosters: 0,
};

/**
 * Parses a persisted entitlements string.
 *
 * Takes the raw string rather than reading storage itself, which is what makes
 * it testable. Every failure mode — missing, empty, malformed JSON, valid JSON
 * of the wrong shape — resolves to NONE.
 *
 * The bias is deliberate and one-directional: a corrupt save must never grant
 * an entitlement the player did not buy. Wrongly withholding a purchase is
 * recoverable (the player taps "Pulihkan Pembelian"); wrongly granting one is a
 * silent revenue leak that also lets a tampered save unlock everything.
 */
export function parseStored(raw: string | undefined | null): Entitlements {
  if (!raw) return { ...NONE };
  try {
    const parsed = JSON.parse(raw) as Partial<Entitlements> | null;
    if (parsed === null || typeof parsed !== 'object') return { ...NONE };
    return {
      // Each field is validated by type, not merely defaulted: JSON.parse will
      // happily produce a string or object here from a hand-edited save.
      unlimitedLives: parsed.unlimitedLives === true,
      removedAds: parsed.removedAds === true,
      dailyBoosters:
        typeof parsed.dailyBoosters === 'number' &&
        Number.isFinite(parsed.dailyBoosters) &&
        parsed.dailyBoosters > 0
          ? Math.floor(parsed.dailyBoosters)
          : 0,
    };
  } catch {
    return { ...NONE };
  }
}

/** Serialises for storage. Paired with parseStored. */
export function serialise(value: Entitlements): string {
  return JSON.stringify(value);
}

/**
 * Merges a partial grant over what the player already owns.
 *
 * Can only ever ADD, because an absent field falls back to the current value.
 * That is correct for a purchase — buying "Hapus Iklan" must not revoke
 * unlimited lives bought earlier — but it is why a live store must not use this:
 * see replaceEntitlements in entitlements.ts for the revoking path a refund
 * needs.
 */
export function merge(current: Entitlements, next: Partial<Entitlements>): Entitlements {
  return {
    unlimitedLives: next.unlimitedLives ?? current.unlimitedLives,
    removedAds: next.removedAds ?? current.removedAds,
    dailyBoosters: next.dailyBoosters ?? current.dailyBoosters,
  };
}

/** True when the player owns anything at all — used to hide upsell UI. */
export function hasAny(value: Entitlements): boolean {
  return value.unlimitedLives || value.removedAds || value.dailyBoosters > 0;
}
