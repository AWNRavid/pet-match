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
   */
  boosterDwell: 220,
} as const;

/** Scale a matched tile shrinks to before disappearing. */
export const CLEAR_SCALE = 0.2;

/** Scale a freshly spawned tile grows from. */
export const SPAWN_SCALE = 0.7;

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
