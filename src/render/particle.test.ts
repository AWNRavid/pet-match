import {
  BEAM_LIFE_MS,
  BEAM_THICKNESS_FRACTION,
  BOMB_REACH_MULTIPLIER,
  BOOSTER_BURST_COUNT,
  HOLD_FRACTION,
  MAX_PARTICLES,
  PARTICLE_LIFE_MS,
  PER_BURST,
  RAINBOW_COLORS,
  SHOCKWAVE_LIFE_MS,
  SHOCKWAVE_REACH,
  SPARKLE_LIFE_MS,
  SPARKLE_STAGGER_MS,
  beamGeometry,
  burstPattern,
  burstsAllowed,
  isExpired,
  sparkleOrder,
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

/*
 * Per-booster effects.
 *
 * All four boosters used to draw the identical ring, so a bomb, a rocket and a
 * rainbow were indistinguishable. These guard the maths behind telling them
 * apart. Everything here is pure — the Skia shapes themselves cannot be tested,
 * since jest.config.js matches only *.test.ts and a .tsx test would be silently
 * skipped.
 */

describe('beamGeometry', () => {
  const TILE = 64;

  it('lays a horizontal beam along the x axis', () => {
    const geo = beamGeometry({ x: 100, y: 200 }, { x: 400, y: 200 }, TILE, true);
    expect(geo.horizontal).toBe(true);
    expect(geo.cx).toBe(250);
    expect(geo.cy).toBe(200);
  });

  it('lays a vertical beam along the y axis', () => {
    const geo = beamGeometry({ x: 100, y: 100 }, { x: 100, y: 500 }, TILE, false);
    expect(geo.horizontal).toBe(false);
    expect(geo.cx).toBe(100);
    expect(geo.cy).toBe(300);
  });

  it('measures the span along the sweep axis, ignoring the other', () => {
    const horizontal = beamGeometry({ x: 0, y: 0 }, { x: 300, y: 0 }, TILE, true);
    const vertical = beamGeometry({ x: 0, y: 0 }, { x: 0, y: 300 }, TILE, false);
    expect(horizontal.length).toBe(vertical.length);
  });

  it('overhangs by a full tile so the end tiles are covered', () => {
    // Stopping at the extreme tile CENTRES would leave their outer halves bare,
    // making the beam look short of the tiles it just cleared.
    const geo = beamGeometry({ x: 0, y: 0 }, { x: 300, y: 0 }, TILE, true);
    expect(geo.length).toBe(300 + TILE);
  });

  it('still has length for a single-tile clear', () => {
    const geo = beamGeometry({ x: 100, y: 100 }, { x: 100, y: 100 }, TILE, true);
    expect(geo.length).toBe(TILE);
  });

  it('scales thickness with tile size', () => {
    const small = beamGeometry({ x: 0, y: 0 }, { x: 100, y: 0 }, 32, true);
    const large = beamGeometry({ x: 0, y: 0 }, { x: 100, y: 0 }, 64, true);
    expect(large.thickness).toBeCloseTo(small.thickness * 2);
    expect(small.thickness).toBeCloseTo(32 * BEAM_THICKNESS_FRACTION);
  });

  it('stays thinner than a tile, so the beam reads as a bar not a block', () => {
    expect(BEAM_THICKNESS_FRACTION).toBeLessThan(1);
  });

  it('is unaffected by the order of the two endpoints', () => {
    const a = beamGeometry({ x: 400, y: 0 }, { x: 100, y: 0 }, TILE, true);
    const b = beamGeometry({ x: 100, y: 0 }, { x: 400, y: 0 }, TILE, true);
    expect(a.length).toBe(b.length);
    expect(a.cx).toBe(b.cx);
  });
});

describe('sparkleOrder', () => {
  const origin = { row: 4, col: 4 };

  it('puts the tile nearest the tap first', () => {
    const cleared = [
      { row: 0, col: 0 },
      { row: 4, col: 5 },
      { row: 7, col: 7 },
    ];
    expect(sparkleOrder(cleared, origin)[0]).toEqual({ row: 4, col: 5 });
  });

  it('orders strictly outward from the tap', () => {
    const cleared = [
      { row: 7, col: 4 },
      { row: 5, col: 4 },
      { row: 6, col: 4 },
    ];
    expect(sparkleOrder(cleared, origin)).toEqual([
      { row: 5, col: 4 },
      { row: 6, col: 4 },
      { row: 7, col: 4 },
    ]);
  });

  it('is deterministic — no Math.random, like the rest of the engine', () => {
    const cleared = [
      { row: 1, col: 6 },
      { row: 6, col: 1 },
      { row: 2, col: 2 },
    ];
    expect(sparkleOrder(cleared, origin)).toEqual(sparkleOrder(cleared, origin));
  });

  it('breaks ties by row then column, so equal distances never shuffle', () => {
    // Four tiles all exactly one step away.
    const cleared = [
      { row: 5, col: 4 },
      { row: 3, col: 4 },
      { row: 4, col: 5 },
      { row: 4, col: 3 },
    ];
    expect(sparkleOrder(cleared, origin)).toEqual([
      { row: 3, col: 4 },
      { row: 4, col: 3 },
      { row: 4, col: 5 },
      { row: 5, col: 4 },
    ]);
  });

  it('does not mutate the input', () => {
    const cleared = [
      { row: 7, col: 7 },
      { row: 4, col: 5 },
    ];
    const before = [...cleared];
    sparkleOrder(cleared, origin);
    expect(cleared).toEqual(before);
  });

  it('survives an empty clear', () => {
    expect(sparkleOrder([], origin)).toEqual([]);
  });

  it('includes the tapped tile itself when it is cleared', () => {
    const cleared = [{ row: 4, col: 4 }, { row: 0, col: 0 }];
    expect(sparkleOrder(cleared, origin)[0]).toEqual(origin);
  });
});

describe('per-booster effect tuning', () => {
  it('gives the bomb a wider reach than the standard ring', () => {
    // Otherwise a bomb and a plain trigger look the same.
    expect(BOMB_REACH_MULTIPLIER).toBeGreaterThan(1);
  });

  it('keeps every effect shorter than a dot burst', () => {
    // An effect outliving the burst it accompanies would linger after the tiles
    // have already fallen.
    expect(BEAM_LIFE_MS).toBeLessThan(PARTICLE_LIFE_MS);
    expect(SPARKLE_LIFE_MS).toBeLessThan(PARTICLE_LIFE_MS);
  });

  it('staggers sparkles closely enough to read as one wave', () => {
    // A dozen tiles at this gap still finishes well inside the clear animation.
    expect(SPARKLE_STAGGER_MS).toBeLessThan(100);
    expect(SPARKLE_STAGGER_MS * 12).toBeLessThan(PARTICLE_LIFE_MS);
  });

  it('offers six distinct rainbow colours', () => {
    expect(RAINBOW_COLORS).toHaveLength(6);
    expect(new Set(RAINBOW_COLORS).size).toBe(6);
  });
});

describe('burstsAllowed budget with an explicit per-burst size', () => {
  it('accounts for the larger booster burst', () => {
    // THE REGRESSION THIS FILE EXISTS FOR: the budget always divided by
    // PER_BURST (5) even when the caller would spend BOOSTER_BURST_COUNT (8),
    // so a booster cascade could sail past MAX_PARTICLES on the busiest frames.
    const allowed = burstsAllowed(0, 100, BOOSTER_BURST_COUNT);
    expect(allowed * BOOSTER_BURST_COUNT).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it('is stricter for a booster than for a normal match', () => {
    expect(burstsAllowed(0, 100, BOOSTER_BURST_COUNT)).toBeLessThan(
      burstsAllowed(0, 100, PER_BURST),
    );
  });

  it('never exceeds the cap at any occupancy, for either burst size', () => {
    for (let active = 0; active <= MAX_PARTICLES; active += 5) {
      for (const size of [PER_BURST, BOOSTER_BURST_COUNT]) {
        const allowed = burstsAllowed(active, 50, size);
        expect(active + allowed * size).toBeLessThanOrEqual(MAX_PARTICLES);
      }
    }
  });

  it('defaults to the normal burst size when unspecified', () => {
    expect(burstsAllowed(0, 100)).toBe(burstsAllowed(0, 100, PER_BURST));
  });

  it('never divides by zero', () => {
    expect(() => burstsAllowed(0, 10, 0)).not.toThrow();
    expect(burstsAllowed(0, 10, 0)).toBeGreaterThanOrEqual(0);
  });
});
