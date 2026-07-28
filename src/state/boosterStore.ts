import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import { PowerUp } from '../game/types';
import { dailyBoosterCount } from './entitlements';
import {
  BOOSTER_KINDS,
  BoosterInventory,
  DAILY_GIFT,
  MAX_PER_KIND,
  THREE_STAR_GIFT,
  consume,
  countOf,
  dailyDue,
  emptyInventory,
  grant,
  sanitiseInventory,
} from './boosterLogic';

const storage = createMMKV({ id: 'pet-match-boosters' });
const STORAGE_KEY = 'boosters.v1';

interface StoredBoosters {
  inventory: BoosterInventory;
  /** When the last daily gift was granted. */
  lastDailyGrant: number | null;
}

function load(): StoredBoosters {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return { inventory: emptyInventory(), lastDailyGrant: null };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredBoosters>;
    return {
      inventory: sanitiseInventory(parsed.inventory),
      lastDailyGrant:
        typeof parsed.lastDailyGrant === 'number' ? parsed.lastDailyGrant : null,
    };
  } catch {
    return { inventory: emptyInventory(), lastDailyGrant: null };
  }
}

function persist(value: StoredBoosters): void {
  storage.set(STORAGE_KEY, JSON.stringify(value));
}

interface BoosterState extends StoredBoosters {
  /** Free stock held, plus the daily allowance from a purchase. */
  available: (power: PowerUp) => number;
  /** Spends one booster. No-op when none are available. */
  use: (power: PowerUp) => boolean;
  /** Awards the three-star gift. */
  grantThreeStar: () => void;
  /** Grants the daily gift if due. Returns what was granted, or null. */
  claimDailyIfDue: () => { power: PowerUp; count: number } | null;
  /** Test hook: fills every booster kind to the cap. Empties it when off. */
  setDebugStock: (full: boolean) => void;
}

export const useBoosterStore = create<BoosterState>((set, get) => {
  const initial = load();

  return {
    ...initial,

    available: (power) => {
      // Owning the "Sahabat" pack (dailyBoosterCount) tops up every kind, so a
      // purchaser always has boosters on hand without touching their free stock.
      const bought = dailyBoosterCount();
      return countOf(get().inventory, power) + bought;
    },

    use: (power) => {
      // Spend the purchased allowance first — it refills daily anyway, so there
      // is no reason to burn the player's earned free stock ahead of it.
      const bought = dailyBoosterCount();
      const free = countOf(get().inventory, power);
      if (bought <= 0 && free <= 0) return false;

      if (free > 0) {
        const inventory = consume(get().inventory, power);
        const next = { inventory, lastDailyGrant: get().lastDailyGrant };
        persist(next);
        set(next);
      }
      // When only the purchased allowance is left there is nothing to deduct —
      // it is an allowance, not a consumable.
      return true;
    },

    grantThreeStar: () => {
      const inventory = grant(get().inventory, THREE_STAR_GIFT.power, THREE_STAR_GIFT.count);
      const next = { inventory, lastDailyGrant: get().lastDailyGrant };
      persist(next);
      set(next);
    },

    claimDailyIfDue: () => {
      const now = Date.now();
      if (!dailyDue(get().lastDailyGrant, now)) return null;
      const inventory = grant(get().inventory, DAILY_GIFT.power, DAILY_GIFT.count);
      const next = { inventory, lastDailyGrant: now };
      persist(next);
      set(next);
      return DAILY_GIFT;
    },

    setDebugStock: (full) => {
      // "Unlimited" is capped at MAX_PER_KIND (99). For testing every booster
      // reads as effectively endless, and the ceiling keeps the store sane.
      let inventory = emptyInventory();
      if (full) {
        for (const kind of BOOSTER_KINDS) {
          inventory = grant(inventory, kind, MAX_PER_KIND);
        }
      }
      const next = { inventory, lastDailyGrant: get().lastDailyGrant };
      persist(next);
      set(next);
    },
  };
});
