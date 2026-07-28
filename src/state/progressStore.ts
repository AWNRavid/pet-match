import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import { TOTAL_LEVELS } from '../game/levels';

// MMKV 4 exposes a createMMKV() factory; the `new MMKV()` constructor from
// earlier versions was removed.
const storage = createMMKV({ id: 'pet-match-progress' });
const STORAGE_KEY = 'progress.v1';

interface StoredProgress {
  /** Best star count per level id. */
  stars: Record<number, number>;
  /** Best score per level id. */
  bestScores: Record<number, number>;
  highestUnlocked: number;
}

interface ProgressState extends StoredProgress {
  recordResult: (levelId: number, stars: number, score: number) => void;
  isUnlocked: (levelId: number) => boolean;
  totalStars: () => number;
  resetProgress: () => void;
}

function load(): StoredProgress {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return { stars: {}, bestScores: {}, highestUnlocked: 1 };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredProgress>;
    return {
      stars: parsed.stars ?? {},
      bestScores: parsed.bestScores ?? {},
      highestUnlocked: parsed.highestUnlocked ?? 1,
    };
  } catch {
    // Corrupt save: start fresh rather than crashing into a broken game.
    return { stars: {}, bestScores: {}, highestUnlocked: 1 };
  }
}

function persist(state: StoredProgress): void {
  storage.set(STORAGE_KEY, JSON.stringify(state));
}

export const useProgressStore = create<ProgressState>((set, get) => ({
  ...load(),

  recordResult: (levelId, stars, score) => {
    const state = get();
    // Only ever improve a record — replaying a level must never lower it.
    const bestStars = Math.max(state.stars[levelId] ?? 0, stars);
    const bestScore = Math.max(state.bestScores[levelId] ?? 0, score);
    const highestUnlocked =
      stars > 0
        ? Math.min(Math.max(state.highestUnlocked, levelId + 1), TOTAL_LEVELS)
        : state.highestUnlocked;

    const next: StoredProgress = {
      stars: { ...state.stars, [levelId]: bestStars },
      bestScores: { ...state.bestScores, [levelId]: bestScore },
      highestUnlocked,
    };

    persist(next);
    set(next);
  },

  isUnlocked: (levelId) => levelId <= get().highestUnlocked,

  totalStars: () => Object.values(get().stars).reduce((sum, value) => sum + value, 0),

  resetProgress: () => {
    const fresh: StoredProgress = { stars: {}, bestScores: {}, highestUnlocked: 1 };
    persist(fresh);
    set(fresh);
  },
}));
