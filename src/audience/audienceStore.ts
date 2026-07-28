import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import { AudienceMode, modeForBirthYear, sanitiseMode } from './audienceLogic';

/**
 * Persistent audience mode (child vs adult).
 *
 * Set once, from the neutral age screen, and never changeable from inside the
 * app afterwards — a child must not be able to flip themselves to adult mode.
 * The only reset is the developer debug gate.
 */

const storage = createMMKV({ id: 'pet-match-audience' });
const STORAGE_KEY = 'audience.v1';

interface StoredAudience {
  mode: AudienceMode;
  /** Kept for audit only; never transmitted anywhere. */
  birthYear: number | null;
}

function load(): StoredAudience {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return { mode: 'unknown', birthYear: null };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAudience>;
    return {
      mode: sanitiseMode(parsed.mode),
      birthYear: typeof parsed.birthYear === 'number' ? parsed.birthYear : null,
    };
  } catch {
    return { mode: 'unknown', birthYear: null };
  }
}

function persist(value: StoredAudience): void {
  storage.set(STORAGE_KEY, JSON.stringify(value));
}

interface AudienceState extends StoredAudience {
  /** True once the player has passed the age screen. */
  isSet: () => boolean;
  isChild: () => boolean;
  /** Records the birth year from the age screen and locks the mode in. */
  submitBirthYear: (birthYear: number, currentYear: number) => AudienceMode;
  /** Developer-only reset, wired to the debug gate. */
  resetAudience: () => void;
}

export const useAudienceStore = create<AudienceState>((set, get) => ({
  ...load(),

  isSet: () => get().mode !== 'unknown',
  isChild: () => get().mode === 'child',

  submitBirthYear: (birthYear, currentYear) => {
    const mode = modeForBirthYear(birthYear, currentYear);
    // Only lock in a definite result; an invalid year leaves the gate showing.
    if (mode === 'unknown') return 'unknown';
    const next: StoredAudience = { mode, birthYear };
    persist(next);
    set(next);
    return mode;
  },

  resetAudience: () => {
    const fresh: StoredAudience = { mode: 'unknown', birthYear: null };
    persist(fresh);
    set(fresh);
  },
}));
