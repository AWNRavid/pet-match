/**
 * Pure lives arithmetic — no storage, no React, no React Native.
 *
 * Kept separate from livesStore for the same reason src/game/ is separate from
 * the render layer: the rules are the part most likely to hide a bug, and this
 * way they are unit-testable without MMKV, a device, or waiting twenty real
 * minutes for a timer.
 *
 * The numbers are deliberately generous. A lives system exists to give
 * "Unlimited Lives" something to sell, but the players are primary-school
 * children: too much friction and they simply stop playing, and a child who
 * stops playing is worth nothing no matter how the game is monetised.
 */
export const MAX_LIVES = 5;
export const REGEN_MINUTES = 20;
export const REGEN_MS = REGEN_MINUTES * 60 * 1000;

export interface LivesSnapshot {
  lives: number;
  /**
   * When the currently-regenerating life completes. Null when lives are full.
   *
   * An absolute timestamp rather than a running countdown is what makes
   * regeneration survive the app being closed for hours.
   */
  nextLifeAt: number | null;
}

export const FULL_LIVES: LivesSnapshot = { lives: MAX_LIVES, nextLifeAt: null };

/** Applies any regeneration owed since `nextLifeAt`. */
export function regenerate(state: LivesSnapshot, now: number): LivesSnapshot {
  if (state.lives >= MAX_LIVES) {
    // Full: the timer stops rather than banking credit for later.
    return state.nextLifeAt === null ? state : { ...FULL_LIVES };
  }
  if (state.nextLifeAt === null) {
    // Not full but no timer running — start one.
    return { lives: state.lives, nextLifeAt: now + REGEN_MS };
  }
  if (now < state.nextLifeAt) return state;

  // Award every life whose window has elapsed.
  const elapsed = now - state.nextLifeAt;
  const earned = 1 + Math.floor(elapsed / REGEN_MS);
  const lives = Math.min(MAX_LIVES, state.lives + earned);

  if (lives >= MAX_LIVES) return { ...FULL_LIVES };

  // Carry the remainder into the next window so time is never lost.
  const remainder = elapsed % REGEN_MS;
  return { lives, nextLifeAt: now - remainder + REGEN_MS };
}

/** Spends one life. Never drops below zero. */
export function spend(state: LivesSnapshot, now: number): LivesSnapshot {
  if (state.lives <= 0) return state;
  const lives = state.lives - 1;
  // Losing a life from a full bar is what starts the regeneration clock.
  const nextLifeAt = state.nextLifeAt ?? now + REGEN_MS;
  return { lives, nextLifeAt };
}

/** Clamps a loaded value into a legal range, tolerating corrupt saves. */
export function sanitise(lives: unknown, nextLifeAt: unknown): LivesSnapshot {
  const safeLives = typeof lives === 'number' && Number.isFinite(lives) ? lives : MAX_LIVES;
  return {
    lives: Math.max(0, Math.min(MAX_LIVES, Math.floor(safeLives))),
    nextLifeAt:
      typeof nextLifeAt === 'number' && Number.isFinite(nextLifeAt) ? nextLifeAt : null,
  };
}
