/**
 * Pure sound-selection rules — no expo-audio, no React, no device.
 *
 * Split out for the same reason livesLogic is split from livesStore: the
 * decisions (which cue, how loud, may it play yet) are the part worth testing,
 * and they can be tested without an audio device.
 */

export type SoundKey =
  | 'match'
  | 'cascade'
  | 'booster'
  | 'fall'
  | 'win'
  | 'lose'
  | 'tap'
  | 'star';

export const SOUND_KEYS: readonly SoundKey[] = [
  'match',
  'cascade',
  'booster',
  'fall',
  'win',
  'lose',
  'tap',
  'star',
];

/**
 * Minimum gap between two plays of the same cue, in ms.
 *
 * A long cascade fires many events in quick succession; without this the same
 * clip retriggers on top of itself and turns to noise.
 */
export const MIN_REPEAT_MS = 60;

/** Base volume per cue. Ambient cues sit well below the ones that reward. */
export const VOLUMES: Record<SoundKey, number> = {
  match: 0.7,
  cascade: 0.75,
  booster: 0.85,
  fall: 0.35,
  win: 0.9,
  lose: 0.6,
  tap: 0.4,
  star: 0.9,
};

/**
 * Which cue a clear should play.
 *
 * The first clear is the player's own move; everything after is a chain
 * reaction and gets the cascade cue so the run feels like it is building.
 */
export function cueForClear(step: number): SoundKey {
  return step <= 0 ? 'match' : 'cascade';
}

/**
 * Pitch multiplier for a cascade step.
 *
 * Rising pitch is what makes a long chain feel like an escalating reward
 * rather than the same sound eight times. Capped so it never turns shrill.
 */
export function pitchForStep(step: number): number {
  return Math.min(1.6, 1 + Math.max(0, step) * 0.12);
}

/** Volume for a clear, growing slightly with cascade depth. */
export function volumeForStep(key: SoundKey, step: number): number {
  const base = VOLUMES[key];
  return Math.min(1, base + Math.min(0.2, Math.max(0, step) * 0.05));
}

/**
 * Rate limiter shared by every cue.
 *
 * `lastPlayed` maps a cue to the timestamp it last started. Returns true when
 * enough time has passed for the cue to play again.
 */
export function mayPlay(
  lastPlayed: Map<SoundKey, number>,
  key: SoundKey,
  now: number,
  minGapMs: number = MIN_REPEAT_MS,
): boolean {
  const previous = lastPlayed.get(key);
  if (previous === undefined) return true;
  return now - previous >= minGapMs;
}

/**
 * Stars crossed by a score change, so each new star can be celebrated once.
 *
 * Returns the star numbers newly reached (1, 2 and/or 3) — a single big
 * cascade can cross more than one threshold at once.
 */
export function starsCrossed(
  previousScore: number,
  newScore: number,
  thresholds: readonly [number, number, number],
): number[] {
  const crossed: number[] = [];
  thresholds.forEach((threshold, index) => {
    if (previousScore < threshold && newScore >= threshold) crossed.push(index + 1);
  });
  return crossed;
}
