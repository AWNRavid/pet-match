import {
  BOOSTER_BURST_COUNT,
  HOLD_FRACTION,
  MAX_PARTICLES,
  PARTICLE_LIFE_MS,
  PER_BURST,
  SHOCKWAVE_LIFE_MS,
  SHOCKWAVE_REACH,
  burstPattern,
  burstsAllowed,
  isExpired,
} from './particleLogic';

describe('burstPattern', () => {
  it('emits the expected number of particles', () => {
    expect(burstPattern(64)).toHaveLength(PER_BURST);
  });

  it('honours a custom particle count', () => {
    expect(burstPattern(64, BOOSTER_BURST_COUNT)).toHaveLength(BOOSTER_BURST_COUNT);
  });

  it('throws a fuller burst for a booster than a normal match', () => {
    expect(BOOSTER_BURST_COUNT).toBeGreaterThan(PER_BURST);
  });

  it('spreads particles in different directions', () => {
    const seeds = burstPattern(64);
    const angles = seeds.map((s) => Math.round(Math.atan2(s.dy, s.dx) * 100));
    expect(new Set(angles).size).toBe(seeds.length);
  });

  it('scales the spray with tile size', () => {
    const small = burstPattern(32);
    const large = burstPattern(128);
    const reach = (s: { dx: number; dy: number }) => Math.hypot(s.dx, s.dy);
    expect(reach(large[0]!)).toBeGreaterThan(reach(small[0]!));
  });

  it('keeps every particle within roughly one tile of the centre', () => {
    // A burst that flies far past its tile reads as a glitch, not an effect.
    // A burst reaches out to about one tile so it feels lively, but must not
    // fly clear across the board and read as a glitch.
    const tile = 64;
    for (const seed of burstPattern(tile)) {
      expect(Math.hypot(seed.dx, seed.dy)).toBeLessThanOrEqual(tile * 1.2);
    }
  });

  it('gives every particle a positive radius', () => {
    for (const seed of burstPattern(64)) {
      expect(seed.radius).toBeGreaterThan(0);
    }
  });

  it('is deterministic', () => {
    expect(burstPattern(64)).toEqual(burstPattern(64));
  });
});

describe('burstsAllowed', () => {
  it('permits every burst when the budget is empty', () => {
    expect(burstsAllowed(0, 3)).toBe(3);
  });

  it('never exceeds what was requested', () => {
    expect(burstsAllowed(0, 2)).toBe(2);
  });

  it('caps bursts when the budget is nearly full', () => {
    // This is the guard that protects framerate on a 3GB phone.
    const nearlyFull = MAX_PARTICLES - PER_BURST;
    expect(burstsAllowed(nearlyFull, 10)).toBe(1);
  });

  it('permits nothing once the budget is exhausted', () => {
    expect(burstsAllowed(MAX_PARTICLES, 5)).toBe(0);
  });

  it('permits nothing when somehow over budget', () => {
    expect(burstsAllowed(MAX_PARTICLES + 50, 5)).toBe(0);
  });

  it('never lets a big cascade exceed the cap', () => {
    // 20 tiles cleared at once must not spawn 100 particles.
    const allowed = burstsAllowed(0, 20);
    expect(allowed * PER_BURST).toBeLessThanOrEqual(MAX_PARTICLES);
  });
});

describe('particle lifetime', () => {
  it('lives long enough to be noticed', () => {
    // The first version (420ms) was reported as too quick to see.
    expect(PARTICLE_LIFE_MS).toBeGreaterThanOrEqual(600);
  });

  it('spends a meaningful slice at full opacity before fading', () => {
    // Holding solid first is what keeps the dot readable rather than a flicker.
    expect(HOLD_FRACTION).toBeGreaterThan(0.3);
    expect(HOLD_FRACTION).toBeLessThan(1);
  });
});

describe('shockwave', () => {
  it('expands well beyond a single tile so it reads as a blast', () => {
    expect(SHOCKWAVE_REACH).toBeGreaterThan(2);
  });

  it('is quicker than a dot burst, so it snaps rather than lingers', () => {
    expect(SHOCKWAVE_LIFE_MS).toBeLessThan(PARTICLE_LIFE_MS);
  });
});

describe('isExpired', () => {
  const T0 = 1_700_000_000_000;

  it('is alive before its life elapses', () => {
    expect(isExpired(T0, T0 + PARTICLE_LIFE_MS - 1)).toBe(false);
  });

  it('expires exactly at the end of its life', () => {
    expect(isExpired(T0, T0 + PARTICLE_LIFE_MS)).toBe(true);
  });

  it('stays expired long afterwards', () => {
    expect(isExpired(T0, T0 + PARTICLE_LIFE_MS * 100)).toBe(true);
  });
});
