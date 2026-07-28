/**
 * Pure particle maths — no Skia, no Reanimated, no device.
 *
 * Split out so the spawn pattern and the budget rule can be unit-tested; the
 * budget in particular is what protects framerate on a 3GB Android phone and
 * is worth guarding with a test rather than trusting.
 */

/**
 * Hard cap on live particles.
 *
 * A big cascade can clear 20+ tiles at once. Without a ceiling the particle
 * count explodes exactly when the board is already busiest, which is the worst
 * possible moment to drop frames.
 */
export const MAX_PARTICLES = 60;

/** Particles emitted per cleared tile. */
export const PER_BURST = 5;

/**
 * How long a particle lives, in ms.
 *
 * Deliberately long. The first version faded over ~420ms, which testers found
 * too quick to notice — the reward barely registered. A burst should linger
 * long enough that a child clearly sees "something happened here".
 */
export const PARTICLE_LIFE_MS = 750;

/**
 * Fraction of the life spent at full opacity before the fade begins.
 *
 * Holding then fading keeps the dot solid and readable for most of its life,
 * instead of being half-transparent the moment it appears.
 */
export const HOLD_FRACTION = 0.45;

/** Downward drift applied over the life, as a fraction of tile size. */
export const GRAVITY_FRACTION = 0.35;

/**
 * Shockwave tuning — the expanding ring at a booster's detonation point.
 *
 * A booster clearing many tiles used to look the same as an ordinary match.
 * The shockwave is what makes it read as an explosion instead.
 */
export const SHOCKWAVE_LIFE_MS = 600;
/** How far the ring expands, as a multiple of tile size. */
export const SHOCKWAVE_REACH = 2.2;
/** Extra dots a booster burst throws compared with a normal match. */
export const BOOSTER_BURST_COUNT = 8;

export interface ParticleSeed {
  /** Offset from the tile centre at the end of the particle's life. */
  dx: number;
  dy: number;
  radius: number;
}

/**
 * Fixed radial spray directions.
 *
 * Deterministic rather than random: the burst reads as a deliberate pop, and
 * the engine's no-Math.random rule is respected here too. Reach and dot size
 * are larger than the first version so the effect is actually visible in
 * motion rather than a faint flicker.
 */
export function burstPattern(tileSize: number, count: number = PER_BURST): ParticleSeed[] {
  const seeds: ParticleSeed[] = [];
  const spread = tileSize * 0.95;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
    // Alternating reach makes the ring look organic instead of mechanical.
    const reach = spread * (i % 2 === 0 ? 1 : 0.7);
    seeds.push({
      dx: Math.cos(angle) * reach,
      dy: Math.sin(angle) * reach,
      radius: tileSize * (i % 2 === 0 ? 0.12 : 0.09),
    });
  }
  return seeds;
}

/**
 * How many bursts fit in the remaining budget.
 *
 * Returning a count rather than silently truncating lets the caller decide
 * which tiles get a burst — the earliest cleared ones, which are the ones a
 * player is actually looking at.
 */
export function burstsAllowed(activeCount: number, requested: number): number {
  const room = Math.max(0, MAX_PARTICLES - activeCount);
  const affordable = Math.floor(room / PER_BURST);
  return Math.min(requested, affordable);
}

/** True once a particle spawned at `bornAt` has outlived its life. */
export function isExpired(bornAt: number, now: number, life: number = PARTICLE_LIFE_MS): boolean {
  return now - bornAt >= life;
}
