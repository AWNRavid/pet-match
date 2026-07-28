import {
  MIN_REPEAT_MS,
  SOUND_KEYS,
  SoundKey,
  VOLUMES,
  cueForClear,
  mayPlay,
  pitchForStep,
  starsCrossed,
  volumeForStep,
} from './soundLogic';

/** Tests target soundLogic only: no expo-audio, no device, no real playback. */

describe('cueForClear', () => {
  it('uses the match cue for the player own move', () => {
    expect(cueForClear(0)).toBe('match');
  });

  it('uses the cascade cue for every chain reaction after it', () => {
    expect(cueForClear(1)).toBe('cascade');
    expect(cueForClear(5)).toBe('cascade');
  });

  it('treats a negative step defensively as the first clear', () => {
    expect(cueForClear(-1)).toBe('match');
  });
});

describe('pitchForStep', () => {
  it('starts at normal pitch', () => {
    expect(pitchForStep(0)).toBe(1);
  });

  it('rises with cascade depth so a chain feels like it builds', () => {
    expect(pitchForStep(2)).toBeGreaterThan(pitchForStep(1));
  });

  it('caps so a long chain never turns shrill', () => {
    expect(pitchForStep(50)).toBeLessThanOrEqual(1.6);
  });

  it('never drops below normal for a negative step', () => {
    expect(pitchForStep(-5)).toBe(1);
  });
});

describe('volumeForStep', () => {
  it('returns the base volume at step zero', () => {
    expect(volumeForStep('match', 0)).toBe(VOLUMES.match);
  });

  it('grows slightly with cascade depth', () => {
    expect(volumeForStep('match', 3)).toBeGreaterThan(volumeForStep('match', 0));
  });

  it('never exceeds full volume', () => {
    for (const key of SOUND_KEYS) {
      expect(volumeForStep(key, 100)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps ambient cues quieter than reward cues', () => {
    // The refill rustle must not compete with the match it follows.
    expect(VOLUMES.fall).toBeLessThan(VOLUMES.match);
    expect(VOLUMES.fall).toBeLessThan(VOLUMES.star);
  });
});

describe('mayPlay', () => {
  const T0 = 1_700_000_000_000;

  it('allows a cue that has never played', () => {
    expect(mayPlay(new Map(), 'match', T0)).toBe(true);
  });

  it('blocks a repeat inside the minimum gap', () => {
    const last = new Map<SoundKey, number>([['match', T0]]);
    expect(mayPlay(last, 'match', T0 + MIN_REPEAT_MS - 1)).toBe(false);
  });

  it('allows a repeat once the gap has passed', () => {
    const last = new Map<SoundKey, number>([['match', T0]]);
    expect(mayPlay(last, 'match', T0 + MIN_REPEAT_MS)).toBe(true);
  });

  it('rate-limits each cue independently', () => {
    // A blocked match must not silence the booster firing alongside it.
    const last = new Map<SoundKey, number>([['match', T0]]);
    expect(mayPlay(last, 'booster', T0)).toBe(true);
  });

  it('honours a custom gap', () => {
    const last = new Map<SoundKey, number>([['fall', T0]]);
    expect(mayPlay(last, 'fall', T0 + 100, 140)).toBe(false);
    expect(mayPlay(last, 'fall', T0 + 140, 140)).toBe(true);
  });
});

describe('starsCrossed', () => {
  const thresholds = [1000, 2000, 3000] as const;

  it('reports nothing when no threshold is passed', () => {
    expect(starsCrossed(0, 500, thresholds)).toEqual([]);
  });

  it('reports the first star when it is reached', () => {
    expect(starsCrossed(900, 1000, thresholds)).toEqual([1]);
  });

  it('reports several stars when one cascade jumps past them', () => {
    // A big chain can clear two thresholds at once and must not skip a cue.
    expect(starsCrossed(0, 2500, thresholds)).toEqual([1, 2]);
  });

  it('does not re-report a star already earned', () => {
    expect(starsCrossed(1500, 1800, thresholds)).toEqual([]);
  });

  it('reports all three when a move clears the whole ladder', () => {
    expect(starsCrossed(0, 9999, thresholds)).toEqual([1, 2, 3]);
  });
});
