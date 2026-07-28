import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import {
  Entitlements,
  NONE,
  hasAny,
  merge,
  parseStored,
  serialise,
} from './entitlementsLogic';

/**
 * What the player owns, persisted.
 *
 * This is the single source of truth for entitlements, and deliberately the
 * ONLY place that knows anything about purchases. Game logic asks questions
 * like "does this player have unlimited lives?" and never learns where the
 * answer comes from.
 *
 * The rules themselves live in entitlementsLogic.ts, matching the
 * livesLogic/livesStore split; this file is only the MMKV binding and the
 * zustand store around them.
 */

const storage = createMMKV({ id: 'pet-match-entitlements' });
const STORAGE_KEY = 'entitlements.v1';

/** Re-exported so existing importers keep working after the logic split. */
export type { Entitlements };

function load(): Entitlements {
  return parseStored(storage.getString(STORAGE_KEY));
}

function persist(value: Entitlements): void {
  storage.set(STORAGE_KEY, serialise(value));
}

interface EntitlementState extends Entitlements {
  /**
   * Grants entitlements. The one door through which a purchase (real or
   * simulated) flips what the player owns. The purchase layer calls this; game
   * logic never does.
   *
   * Merges, so it can only ever add. Correct for a purchase, which grants and
   * takes nothing away.
   */
  applyEntitlements: (next: Partial<Entitlements>) => void;
  /**
   * Replaces entitlements wholesale with what the store reports.
   *
   * Needed because a real store is authoritative in both directions: a refund
   * or a lapsed entitlement has to be revoked, and the merging behaviour of
   * applyEntitlements can never take something away. Used by the live purchase
   * layer, which always holds a complete picture from RevenueCat.
   */
  replaceEntitlements: (next: Entitlements) => void;
  /** Test hook: pretend a purchase happened. Same mechanism, dev intent. */
  setDebugEntitlements: (next: Partial<Entitlements>) => void;
  clearAll: () => void;
}

export const useEntitlements = create<EntitlementState>((set, get) => ({
  ...load(),

  applyEntitlements: (next) => {
    const merged = merge(get(), next);
    persist(merged);
    set(merged);
  },

  replaceEntitlements: (next) => {
    persist(next);
    set(next);
  },

  setDebugEntitlements: (next) => {
    const merged = merge(get(), next);
    persist(merged);
    set(merged);
  },

  clearAll: () => {
    persist({ ...NONE });
    set({ ...NONE });
  },
}));

/*
 * Plain function accessors.
 *
 * Non-React callers (livesStore, and later the ad layer) need to read
 * entitlements outside a component, so these read the store directly rather
 * than through a hook.
 */

export function hasUnlimitedLives(): boolean {
  return useEntitlements.getState().unlimitedLives;
}

export function hasRemovedAds(): boolean {
  return useEntitlements.getState().removedAds;
}

export function dailyBoosterCount(): number {
  return useEntitlements.getState().dailyBoosters;
}

/** True when the player owns anything at all — used to hide upsell UI. */
export function hasAnyPurchase(): boolean {
  return hasAny(useEntitlements.getState());
}
