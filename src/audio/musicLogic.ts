import { VOLUMES } from './soundLogic';

/**
 * Pure background-music rules — no expo-audio, no React, no device.
 *
 * Split from music.ts for the same reason soundLogic is split from sounds.ts:
 * the decisions (which track belongs to which screen, how a crossfade ramps) are
 * the part worth testing, and they can be tested without an audio device.
 */

export type MusicTrack = 'menu' | 'level-easy' | 'level-mid' | 'level-hard';

export const MUSIC_TRACKS: readonly MusicTrack[] = [
  'menu',
  'level-easy',
  'level-mid',
  'level-hard',
];

/**
 * How loud the music bed sits.
 *
 * Below VOLUMES.fall (0.35), the quietest cue in the game, because music is more
 * ambient still. soundLogic states the principle: "Ambient cues sit well below
 * the ones that reward" — music must never compete with `star` or `win`, which
 * are the moments the player is meant to notice.
 */
export const MUSIC_VOLUME = 0.18;

/** Crossfade length when switching tracks. Long enough not to sound abrupt. */
export const CROSSFADE_MS = 700;

/**
 * Volume steps are coarse on purpose.
 *
 * `player.volume` is a SharedObject property, so every write crosses the
 * JS↔native bridge. Ramping per animation frame would mean ~42 crossings for a
 * 700 ms fade; 50 ms steps give 14, which is inaudibly smooth for a fade this
 * slow and far cheaper.
 */
export const FADE_STEP_MS = 50;

/**
 * Highest level id in each difficulty tier.
 *
 * Derived from the pet-pool boundaries in src/game/levels/index.ts — levels 1-5
 * use 4 pets, 6-12 use 5, 13-20 use 6 — rather than invented ranges. Levels carry
 * no theme or world data, so the pet pool is the only real structure to follow.
 */
const TIER_MAX_EASY = 5;
const TIER_MAX_MID = 12;

/**
 * Which track a level should play.
 *
 * Later tiers are calmer, not busier. That is the opposite of the usual
 * escalation and it is deliberate: levels/index.ts records that a full
 * playthrough of level 1 scores ~19,800 while level 20 scores only ~1,700,
 * because a six-pet board produces far fewer accidental cascades. Later play is
 * sparser and more deliberate, so rising intensity would fight the game.
 */
export function trackForLevel(levelId: number): MusicTrack {
  if (levelId <= TIER_MAX_EASY) return 'level-easy';
  if (levelId <= TIER_MAX_MID) return 'level-mid';
  return 'level-hard';
}

export interface MusicContext {
  /** True while the neutral age screen is up. */
  needAgeGate: boolean;
  /** Level being played, or null when on the menu. */
  activeLevelId: number | null;
}

/**
 * Which track belongs to the current screen, or null for silence.
 *
 * The age gate is silent: it is a neutral screen asking for a birth year, and
 * music there would be the app trying to charm a child before consent.
 *
 * `storeOpen` is deliberately NOT a parameter. The shop counts as menu — it
 * replaces the whole screen rather than overlaying it, so giving it its own track
 * would cut the music mid-phrase on a button press and read as a bug. Leaving the
 * flag out of the signature makes that a property of the type rather than a
 * comment someone can drift away from.
 */
export function trackForContext(context: MusicContext): MusicTrack | null {
  if (context.needAgeGate) return null;
  if (context.activeLevelId === null) return 'menu';
  return trackForLevel(context.activeLevelId);
}

/**
 * Volume ramp from `from` to `to`, as discrete steps.
 *
 * Excludes the starting value and always ends exactly on `to` — a fade that stops
 * near its target leaves the music slightly wrong forever, which is worse than a
 * marginally uneven ramp.
 */
export function fadeSteps(
  from: number,
  to: number,
  durationMs: number = CROSSFADE_MS,
  stepMs: number = FADE_STEP_MS,
): number[] {
  if (durationMs <= 0 || stepMs <= 0) return [to];
  const count = Math.max(1, Math.round(durationMs / stepMs));
  const steps: number[] = [];
  for (let i = 1; i <= count; i++) {
    steps.push(from + ((to - from) * i) / count);
  }
  // Guard against floating-point drift leaving the last step just short.
  steps[steps.length - 1] = to;
  return steps;
}

/** Sanity check used by tests: music must stay under the quietest cue. */
export function isQuieterThanEveryCue(volume: number = MUSIC_VOLUME): boolean {
  return Object.values(VOLUMES).every((cue) => volume < cue);
}
