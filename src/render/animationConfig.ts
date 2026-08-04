/**
 * Central tuning for every board animation.
 *
 * Kept in one place because these numbers are first guesses that need to be
 * adjusted against real play — primary-school children are impatient, but an
 * animation too fast to follow defeats the purpose.
 */
export const ANIM = {
  /** Two tiles trading places on a legal swap. */
  swap: 180,
  /** The return leg of an illegal swap, slightly faster so it reads as a rejection. */
  swapBack: 160,
  /** Matched tiles shrinking and fading out. */
  clear: 200,
  /** A tile falling into the gap below it. */
  fall: 250,
  /** A freshly spawned tile dropping in from above the canvas. */
  spawn: 200,
  /** Pause between cascade steps so each chain reaction reads separately. */
  stepGap: 60,
  /**
   * Per-column delay on falls. Without it the whole board moves as one rigid
   * slab; with it, tiles feel like independent falling objects.
   */
  fallStaggerPerCol: 15,
  /**
   * How long a booster's blast holds the board before the tiles fall.
   *
   * A trigger used not to advance the clock at all, so the `fall` that follows
   * was scheduled at the same instant as the clear: the tiles started dropping
   * while the explosion was still expanding, and the effect was never seen. The
   * complaint was exactly that — "the animals just vanish, no animation".
   *
   * Kept short. This is dead time for the player, and a child waiting is the
   * thing this whole config file is tuned against.
   *
   * Cut from 220 to 80 once the blast effects were verified on device: a
   * shockwave lives 600ms and a rainbow's sparkles up to 900ms, and they keep
   * drawing while the tiles fall. Holding the board still added nothing the
   * player could see and delayed every single booster use.
   */
  boosterDwell: 80,
  /**
   * How far a refill overlaps the fall it follows, as a fraction of the fall.
   *
   * Refills used to wait for the fall to finish completely, which left the board
   * motionless between the two. Real match-3 boards start the new tiles dropping
   * while the surviving ones are still moving; that overlap is most of what makes
   * a cascade read as continuous rather than as a sequence of separate steps.
   *
   * 0.6 means the refill begins once the fall is 60% done.
   */
  fallSpawnOverlap: 0.6,
  /**
   * How far a cascade step overlaps the one before it.
   *
   * Cascade steps used to run strictly one after another: step N+1's clear was
   * scheduled after step N's fall AND refill had finished. Measured, that made a
   * 4-step cascade block input for ~2.5 seconds — the "delay of several seconds"
   * a player feels after a rocket, a bomb, or a rainbow, all of which clear
   * enough tiles to trigger 3-4 follow-up steps.
   *
   * Nothing in the data required that ordering. The engine resolves the entire
   * board before a single pixel moves, and fall moves reference tiles by id, so
   * step N+1 is fully known while step N is still animating. Overlapping is what
   * makes a cascade read as one continuous flow rather than separate jerks — the
   * behaviour a polished match-3 has.
   *
   * A tile caught by two consecutive steps is handled gracefully: the new
   * withTiming interpolates from wherever the tile currently is, so it curves
   * mid-air instead of landing and dropping again. That IS continuous gravity.
   *
   * 0.45, not 0.6, and the reason is a clamp rather than a measurement.
   *
   * At 0.6 the pullback saturates: 355ms of a 355ms fall, so the next step's
   * clear lands on the very frame the previous fall begins, stacking two clears
   * and two particle bursts. 0.45 gives 303ms of 355 and keeps the waves
   * staggered, while a 4-step cascade still drops from 2508ms to ~1659ms.
   *
   * Do NOT tune this against a single gfxinfo run. Five samples at one identical
   * setting gave 48.8 / 23.4 / 21.7 / 17.5 / 12.8 percent — the first run after a
   * restart is always worst (JIT, caches, asset decode), and the spread between
   * repeats is larger than the difference between any two settings tried here.
   * An earlier "0.6 doubled jank" conclusion was drawn from single runs and did
   * not survive repetition.
   */
  cascadeOverlap: 0.45,
  /**
   * Floor on a fall's duration, in ms.
   *
   * Fall time now scales with distance, so a tile shifting one row does not take
   * the same 250ms as one dropping the full board height. Without a floor a
   * one-row nudge would be almost instant and read as a glitch.
   */
  fallMinDuration: 120,
  /**
   * Slack after the last animation before the board is committed.
   *
   * pruneToBoard hard-assigns positions, so committing early snaps a tile
   * mid-flight. This margin absorbs setTimeout arriving late. It was 140ms,
   * chosen defensively; measured frame intervals on device sit at a steady ~14ms
   * (~70fps), so that much slack is dead time the player just waits through.
   */
  commitMargin: 80,
} as const;

/** Scale a matched tile shrinks to before disappearing. */
export const CLEAR_SCALE = 0.2;

/** Scale a freshly spawned tile grows from. */
export const SPAWN_SCALE = 0.7;

/**
 * How much of a tile the pet artwork fills.
 *
 * Under 1 on purpose. The booster badges are drawn on a ring at 1.28–1.3 × the
 * pet's nominal radius — out on tile margin that the vector shapes left empty —
 * and the rainbow arcs and bomb circle have no dark backing of their own, so they
 * rely on that margin for contrast.
 *
 * The arithmetic matters and the first guess got it wrong. The badge ring sits at
 * 1.3 × 0.3 = 0.39 × tile from centre, so the artwork's HALF-width must stay under
 * 0.39 — i.e. the fraction must be under 0.78. Setting it to exactly 0.78 put the
 * image edge precisely on the ring with no margin at all; a test caught it.
 *
 * 0.70 leaves about 4% of the tile clear around the ring, and is still wider than
 * the 0.60 vector head it replaces, so the board does not look emptier.
 */
export const PET_IMAGE_FRACTION = 0.7;

/**
 * Long cascades block input for their whole duration, so later steps run a
 * little faster. Without this a 5-step chain leaves a child waiting.
 *
 * The floor is deliberately high (0.7, not 0.55) and the slope gentle: an
 * earlier, more aggressive curve made deep-cascade falls so short they read as
 * a snap rather than a fall. Smoothness matters more than shaving milliseconds.
 */
export function stepSpeedFactor(step: number): number {
  return Math.max(0.7, 1 - step * 0.08);
}

/** How long a fall takes, including the stagger on its rightmost column. */
export function fallDuration(step: number, maxCol: number): number {
  return Math.round(ANIM.fall * stepSpeedFactor(step)) + maxCol * ANIM.fallStaggerPerCol;
}

/** Board height the full fall duration is calibrated against. */
const FULL_FALL_ROWS = 8;

/**
 * How long ONE tile takes to fall, scaled by how far it drops.
 *
 * Every fall used to take the same flat ANIM.fall regardless of distance, so a
 * tile nudging down one row hung in the air as long as one crossing the whole
 * board. Scaling by distance is what makes short drops feel snappy while long
 * drops keep their weight.
 *
 * Floored at ANIM.fallMinDuration so a one-row move still reads as a move.
 */
export function fallDurationForDistance(step: number, rows: number): number {
  const full = Math.round(ANIM.fall * stepSpeedFactor(step));
  const fraction = Math.min(1, Math.max(0, rows) / FULL_FALL_ROWS);
  return Math.max(ANIM.fallMinDuration, Math.round(full * fraction));
}

/**
 * How far back a cascade step starts relative to the end of the step before it.
 *
 * Clamped to the previous step's FALL duration, never its whole budget. That
 * bound is the safety property: pull back further and step N+1's clear would
 * fire while step N's tiles were still in the air, destroying tiles that had not
 * landed yet. Guarded by a test.
 */
export function cascadePullback(previousStepBudget: number, previousFall: number): number {
  const wanted = Math.round(previousStepBudget * ANIM.cascadeOverlap);
  return Math.max(0, Math.min(wanted, previousFall));
}

/**
 * How far back a refill starts relative to the end of the fall before it.
 *
 * Positive: the refill begins that many ms BEFORE the fall would have ended.
 * Never exceeds the fall's own duration, so a refill can never be scheduled
 * before the fall it overlaps has started.
 */
export function spawnPullback(step: number, maxCol: number): number {
  const fall = fallDuration(step, maxCol);
  return Math.min(fall, Math.round(fall * (1 - ANIM.fallSpawnOverlap)));
}

/**
 * Total scheduled time for one cascade step, in ms.
 *
 * Exported so timing.test.ts can assert on the real arithmetic instead of
 * re-implementing it. The existing fall tests mirror the formula by hand, which
 * means they cannot catch a change to the code they are supposed to guard — this
 * function exists so the new rules do not repeat that mistake.
 *
 * Mirrors the event order the engine emits: match → fall → spawn, then one
 * stepGap to separate this step from the next.
 */
export function cascadeStepBudget(step: number, maxCol: number): number {
  const clear = Math.round(ANIM.clear * stepSpeedFactor(step));
  const fall = fallDuration(step, maxCol);
  const spawn = Math.round(ANIM.spawn * stepSpeedFactor(step));
  // The refill overlaps the fall, so it costs only the part that sticks out.
  const spawnCost = Math.max(0, spawn - spawnPullback(step, maxCol));
  return clear + fall + spawnCost + ANIM.stepGap;
}

/**
 * Total scheduled time for a cascade of `steps` steps, in ms.
 *
 * This is the number the player actually waits through, and the one the
 * complaint was about: at 4 steps it used to be ~2.5 seconds. Each step after
 * the first starts early by cascadePullback, so the total is the sum of budgets
 * minus the overlaps, plus the commit margin at the end.
 */
export function cascadeTotalBudget(steps: number, maxCol: number): number {
  let total = 0;
  for (let step = 0; step < steps; step++) {
    const budget = cascadeStepBudget(step, maxCol);
    if (step > 0) {
      const previous = cascadeStepBudget(step - 1, maxCol);
      total -= cascadePullback(previous, fallDuration(step - 1, maxCol));
    }
    total += budget;
  }
  return total + ANIM.commitMargin;
}
