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

/*
 * Per-booster effect tuning.
 *
 * All four boosters used to look identical — a bomb was visually just a large
 * match plus a ring, and the ring took its colour from the first cleared pet, so
 * nothing tied the effect to the booster that caused it. These constants drive
 * the shapes that tell them apart.
 *
 * Every effect life is kept under PARTICLE_LIFE_MS so an effect never outlives
 * the burst it accompanies.
 */

/** Rocket: how long the sweeping beam stays visible. */
export const BEAM_LIFE_MS = 420;
/** Rocket: beam thickness as a fraction of tile size. */
export const BEAM_THICKNESS_FRACTION = 0.55;

/**
 * Bomb: ring reach multiplier over SHOCKWAVE_REACH.
 *
 * A bomb clears a 3x3 area, so its ring should visibly outrun the standard one
 * or the two read the same.
 */
export const BOMB_REACH_MULTIPLIER = 1.35;

/** Rainbow: how long each sparkle lasts. */
export const SPARKLE_LIFE_MS = 380;
/**
 * Rainbow: delay between successive sparkles.
 *
 * Small on purpose. A rainbow can clear a dozen tiles; at 40ms the sweep reads
 * as one travelling wave, while a larger gap would stretch the effect past the
 * point where the tiles have already fallen.
 */
export const SPARKLE_STAGGER_MS = 40;

/** The six rainbow colours, matching the badge drawn in PetSprite. */
export const RAINBOW_COLORS = [
  '#FF5252',
  '#FFB300',
  '#FFEB3B',
  '#4CAF50',
  '#2196F3',
  '#9C27B0',
] as const;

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
export function burstsAllowed(
  activeCount: number,
  requested: number,
  perBurst: number = PER_BURST,
): number {
  const room = Math.max(0, MAX_PARTICLES - activeCount);
  // `perBurst` is a parameter because a booster spends BOOSTER_BURST_COUNT (8)
  // per burst, not PER_BURST (5). Dividing by the smaller constant regardless —
  // as this did — over-counted what the budget could afford, so a booster cascade
  // could sail past MAX_PARTICLES on exactly the frames already busiest.
  const affordable = Math.floor(room / Math.max(1, perBurst));
  return Math.min(requested, affordable);
}

/** Geometry for a rocket's sweeping beam, in canvas coordinates. */
export interface BeamGeometry {
  /** Centre of the beam rectangle. */
  cx: number;
  cy: number;
  /** Full length along the sweep axis. */
  length: number;
  /** Thickness across the sweep axis. */
  thickness: number;
  horizontal: boolean;
}

/**
 * Builds the beam a rocket sweeps along its row or column.
 *
 * Takes the extreme cleared tile centres rather than the board dimensions, so a
 * rocket fired near an edge produces a beam that stops where the clear actually
 * stopped instead of running off the board.
 *
 * Pure, so the arithmetic can be tested without Skia.
 */
export function beamGeometry(
  from: { x: number; y: number },
  to: { x: number; y: number },
  tileSize: number,
  horizontal: boolean,
): BeamGeometry {
  const thickness = tileSize * BEAM_THICKNESS_FRACTION;
  // A full tile is added so the beam covers the outer half of the end tiles
  // rather than stopping at their centres.
  const span = horizontal ? Math.abs(to.x - from.x) : Math.abs(to.y - from.y);
  return {
    cx: (from.x + to.x) / 2,
    cy: (from.y + to.y) / 2,
    length: span + tileSize,
    thickness,
    horizontal,
  };
}

/**
 * Orders cleared tiles by distance from the detonation point.
 *
 * A rainbow clears every tile of one pet type, scattered across the board. Firing
 * all the sparkles at once reads as a flat flash; ordering them outward makes it
 * read as something spreading from where the player tapped.
 *
 * Squared distance is enough for ordering and avoids a sqrt per tile. Ties are
 * broken by row then column so the result is deterministic — the same rule the
 * rest of the engine follows.
 */
export function sparkleOrder<T extends { row: number; col: number }>(
  cleared: readonly T[],
  origin: { row: number; col: number },
): T[] {
  return [...cleared].sort((a, b) => {
    const da = (a.row - origin.row) ** 2 + (a.col - origin.col) ** 2;
    const db = (b.row - origin.row) ** 2 + (b.col - origin.col) ** 2;
    if (da !== db) return da - db;
    if (a.row !== b.row) return a.row - b.row;
    return a.col - b.col;
  });
}

/** True once a particle spawned at `bornAt` has outlived its life. */
export function isExpired(bornAt: number, now: number, life: number = PARTICLE_LIFE_MS): boolean {
  return now - bornAt >= life;
}
