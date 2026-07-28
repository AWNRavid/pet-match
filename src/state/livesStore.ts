import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import { hasUnlimitedLives } from './entitlements';
import {
  FULL_LIVES,
  LivesSnapshot,
  MAX_LIVES,
  regenerate,
  sanitise,
  spend,
} from './livesLogic';

export { MAX_LIVES, REGEN_MINUTES, REGEN_MS } from './livesLogic';

/**
 * Persistent lives, wrapping the pure rules in livesLogic.
 *
 * A note on trusting the device clock: `Date.now()` can be moved backwards to
 * farm free lives. That is accepted here. Using server time would block play
 * whenever the child is offline, which harms far more players than the handful
 * who would cheat a twenty-minute timer. Server validation arrives in the
 * monetisation phase, and only for paid entitlements.
 */

const storage = createMMKV({ id: 'pet-match-lives' });
const STORAGE_KEY = 'lives.v1';

function load(): LivesSnapshot {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return { ...FULL_LIVES };
  try {
    const parsed = JSON.parse(raw) as Partial<LivesSnapshot>;
    return sanitise(parsed.lives, parsed.nextLifeAt);
  } catch {
    // Corrupt save: start full rather than locking a child out of the game.
    return { ...FULL_LIVES };
  }
}

function persist(value: LivesSnapshot): void {
  storage.set(STORAGE_KEY, JSON.stringify(value));
}

interface LivesState extends LivesSnapshot {
  /** Applies pending regeneration. Safe and cheap to call often. */
  refresh: () => void;
  /** Spends a life after a loss. No-op with unlimited lives. */
  consumeLife: () => void;
  /** Lives available now; Infinity when the player owns unlimited. */
  livesRemaining: () => number;
  /** Milliseconds until the next life, or null when full / unlimited. */
  msUntilNextLife: () => number | null;
  canPlay: () => boolean;
  refillAll: () => void;
}

export const useLivesStore = create<LivesState>((set, get) => {
  const initial = regenerate(load(), Date.now());
  persist(initial);

  return {
    ...initial,

    refresh: () => {
      const { lives, nextLifeAt } = get();
      const next = regenerate({ lives, nextLifeAt }, Date.now());
      if (next.lives !== lives || next.nextLifeAt !== nextLifeAt) {
        persist(next);
        set(next);
      }
    },

    consumeLife: () => {
      // Owning unlimited lives bypasses the system entirely.
      if (hasUnlimitedLives()) return;

      const now = Date.now();
      const { lives, nextLifeAt } = get();
      const next = spend(regenerate({ lives, nextLifeAt }, now), now);
      persist(next);
      set(next);
    },

    livesRemaining: () => (hasUnlimitedLives() ? Number.POSITIVE_INFINITY : get().lives),

    msUntilNextLife: () => {
      if (hasUnlimitedLives()) return null;
      const { nextLifeAt, lives } = get();
      if (lives >= MAX_LIVES || nextLifeAt === null) return null;
      return Math.max(0, nextLifeAt - Date.now());
    },

    canPlay: () => hasUnlimitedLives() || get().lives > 0,

    refillAll: () => {
      persist({ ...FULL_LIVES });
      set({ ...FULL_LIVES });
    },
  };
});
