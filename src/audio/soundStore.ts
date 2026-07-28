import { create } from 'zustand';
import { createMMKV } from 'react-native-mmkv';
import { initAudio, setSoundEnabled } from './sounds';
import { setMusicEnabled } from './music';

const storage = createMMKV({ id: 'pet-match-audio' });
const STORAGE_KEY = 'audio.v1';

interface StoredAudio {
  soundEnabled: boolean;
  /** Reserved for background music, which is not implemented yet. */
  musicEnabled: boolean;
}

const DEFAULTS: StoredAudio = { soundEnabled: true, musicEnabled: true };

function load(): StoredAudio {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return { ...DEFAULTS };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAudio>;
    return {
      soundEnabled: parsed.soundEnabled ?? true,
      musicEnabled: parsed.musicEnabled ?? true,
    };
  } catch {
    // Corrupt save: fall back to sound on, matching a fresh install.
    return { ...DEFAULTS };
  }
}

function persist(value: StoredAudio): void {
  storage.set(STORAGE_KEY, JSON.stringify(value));
}

interface AudioState extends StoredAudio {
  toggleSound: () => void;
  setSound: (value: boolean) => void;
  /** Music is muted separately: it repeats, sound effects are gameplay feedback. */
  toggleMusic: () => void;
  setMusic: (value: boolean) => void;
}

export const useSoundStore = create<AudioState>((set, get) => {
  const initial = load();
  // Push the stored preferences into the players before anything can play.
  //
  // Preferences only — deliberately no playback starts here. This factory body
  // runs the first time any component reads the store, which may be before the
  // age gate has cleared; App.tsx owns the decision of when music may play.
  setSoundEnabled(initial.soundEnabled);
  setMusicEnabled(initial.musicEnabled);
  void initAudio();

  /** Writes the whole record, so adding a field cannot be half-persisted. */
  const save = (next: StoredAudio) => {
    persist({ soundEnabled: next.soundEnabled, musicEnabled: next.musicEnabled });
  };

  return {
    ...initial,

    toggleSound: () => get().setSound(!get().soundEnabled),

    setSound: (value) => {
      setSoundEnabled(value);
      save({ ...get(), soundEnabled: value });
      set({ soundEnabled: value });
    },

    toggleMusic: () => get().setMusic(!get().musicEnabled),

    setMusic: (value) => {
      // Unlike sound effects, this stops or resumes audio already playing.
      setMusicEnabled(value);
      save({ ...get(), musicEnabled: value });
      set({ musicEnabled: value });
    },
  };
});
