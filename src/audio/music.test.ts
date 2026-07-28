import { VOLUMES } from './soundLogic';
import {
  CROSSFADE_MS,
  MUSIC_TRACKS,
  MUSIC_VOLUME,
  fadeSteps,
  isQuieterThanEveryCue,
  trackForContext,
  trackForLevel,
} from './musicLogic';

/**
 * Tests target musicLogic only: no expo-audio, no device, no real playback —
 * the same boundary sound.test.ts holds.
 */

describe('trackForLevel', () => {
  it('maps the easy tier, matching the four-pet pool', () => {
    // Boundaries come from the pet pool in src/game/levels/index.ts, so they are
    // pinned here: a change to the pools should break this test, not drift.
    expect(trackForLevel(1)).toBe('level-easy');
    expect(trackForLevel(5)).toBe('level-easy');
  });

  it('maps the middle tier', () => {
    expect(trackForLevel(6)).toBe('level-mid');
    expect(trackForLevel(12)).toBe('level-mid');
  });

  it('maps the hard tier', () => {
    expect(trackForLevel(13)).toBe('level-hard');
    expect(trackForLevel(20)).toBe('level-hard');
  });

  it('switches exactly at each tier boundary', () => {
    expect(trackForLevel(5)).not.toBe(trackForLevel(6));
    expect(trackForLevel(12)).not.toBe(trackForLevel(13));
  });

  it('returns a track for an id beyond the last level', () => {
    // More levels may be added later; the music must not become undefined.
    expect(MUSIC_TRACKS).toContain(trackForLevel(21));
    expect(MUSIC_TRACKS).toContain(trackForLevel(999));
  });

  it('returns a track for a nonsensical id rather than crashing', () => {
    expect(MUSIC_TRACKS).toContain(trackForLevel(0));
    expect(MUSIC_TRACKS).toContain(trackForLevel(-3));
  });
});

describe('trackForContext', () => {
  it('is SILENT during the age gate', () => {
    // A neutral screen asking a child for their birth year must not be scored.
    expect(trackForContext({ needAgeGate: true, activeLevelId: null })).toBeNull();
    expect(trackForContext({ needAgeGate: true, activeLevelId: 3 })).toBeNull();
  });

  it('plays the menu track when no level is active', () => {
    expect(trackForContext({ needAgeGate: false, activeLevelId: null })).toBe('menu');
  });

  it('plays the level track for the active level tier', () => {
    expect(trackForContext({ needAgeGate: false, activeLevelId: 2 })).toBe('level-easy');
    expect(trackForContext({ needAgeGate: false, activeLevelId: 8 })).toBe('level-mid');
    expect(trackForContext({ needAgeGate: false, activeLevelId: 17 })).toBe('level-hard');
  });

  it('keeps the same track across levels within a tier', () => {
    // This is what stops the music restarting when the player taps "Lanjut".
    const a = trackForContext({ needAgeGate: false, activeLevelId: 1 });
    const b = trackForContext({ needAgeGate: false, activeLevelId: 4 });
    expect(a).toBe(b);
  });

  it('gives the age gate priority over an active level', () => {
    // Mirrors App.tsx's render precedence: gate first, whatever else is set.
    expect(trackForContext({ needAgeGate: true, activeLevelId: 1 })).toBeNull();
  });
});

describe('MUSIC_VOLUME', () => {
  it('sits below every sound effect, including the quietest', () => {
    // soundLogic states "Ambient cues sit well below the ones that reward"; music
    // is more ambient than `fall`, the quietest cue at 0.35.
    expect(MUSIC_VOLUME).toBeLessThan(VOLUMES.fall);
    expect(isQuieterThanEveryCue()).toBe(true);
  });

  it('is audible rather than effectively muted', () => {
    expect(MUSIC_VOLUME).toBeGreaterThan(0.05);
  });
});

describe('fadeSteps', () => {
  it('ends exactly on the target', () => {
    // A fade that stops near its target leaves the music permanently wrong.
    const steps = fadeSteps(0, MUSIC_VOLUME);
    expect(steps[steps.length - 1]).toBe(MUSIC_VOLUME);
  });

  it('rises monotonically when fading in', () => {
    const steps = fadeSteps(0, 0.2);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    }
  });

  it('falls monotonically when fading out', () => {
    const steps = fadeSteps(0.2, 0);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!).toBeLessThan(steps[i - 1]!);
    }
  });

  it('excludes the starting value, so the first step already moves', () => {
    expect(fadeSteps(0, 1)[0]).toBeGreaterThan(0);
  });

  it('never overshoots the target', () => {
    for (const value of fadeSteps(0, MUSIC_VOLUME)) {
      expect(value).toBeLessThanOrEqual(MUSIC_VOLUME);
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it('produces a sane number of steps for the default crossfade', () => {
    // Coarse on purpose: each step is a JS->native bridge write.
    const steps = fadeSteps(0, 0.2);
    expect(steps.length).toBeGreaterThan(4);
    expect(steps.length).toBeLessThan(40);
  });

  it('jumps straight to the target for a zero or negative duration', () => {
    // Guards against dividing by zero and against an empty ramp, which would
    // leave the volume wherever it happened to be.
    expect(fadeSteps(0, 0.2, 0)).toEqual([0.2]);
    expect(fadeSteps(0, 0.2, -100)).toEqual([0.2]);
    expect(fadeSteps(0, 0.2, CROSSFADE_MS, 0)).toEqual([0.2]);
  });

  it('handles a no-op fade without producing a gap', () => {
    const steps = fadeSteps(0.18, 0.18);
    expect(steps.every((value) => value === 0.18)).toBe(true);
  });
});
