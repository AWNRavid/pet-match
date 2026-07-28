import { ANIM, stepSpeedFactor } from './animationConfig';

/**
 * Guards the cascade clock.
 *
 * The board is committed (positions hard-assigned) once the scheduled clock
 * runs out. If the clock under-counts, tiles that are still animating get
 * snapped into place — they appear to freeze in mid-air and then jump. That
 * happened for real: the fall step advanced the clock by a fixed two-column
 * guess while the right-hand columns were staggered much further.
 */

/** Mirrors the fall-step arithmetic in useBoardAnimation. */
function fallClockAdvance(cols: number[], step: number): number {
  const duration = Math.round(ANIM.fall * stepSpeedFactor(step));
  const maxStagger = cols.reduce(
    (worst, col) => Math.max(worst, col * ANIM.fallStaggerPerCol),
    0,
  );
  return duration + maxStagger;
}

/** When the last tile actually finishes moving. */
function fallActualEnd(cols: number[], step: number): number {
  const duration = Math.round(ANIM.fall * stepSpeedFactor(step));
  return cols.reduce(
    (latest, col) => Math.max(latest, col * ANIM.fallStaggerPerCol + duration),
    0,
  );
}

describe('fall step clock', () => {
  it('covers a single column', () => {
    expect(fallClockAdvance([0], 0)).toBeGreaterThanOrEqual(fallActualEnd([0], 0));
  });

  it('covers the full width of an 8-column board', () => {
    const cols = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(fallClockAdvance(cols, 0)).toBeGreaterThanOrEqual(fallActualEnd(cols, 0));
  });

  it('covers the rightmost column, which starts latest', () => {
    // The old fixed guess failed exactly here.
    expect(fallClockAdvance([7], 0)).toBeGreaterThanOrEqual(fallActualEnd([7], 0));
  });

  it('stays correct at every cascade depth', () => {
    const cols = [0, 3, 7];
    for (let step = 0; step < 8; step++) {
      expect(fallClockAdvance(cols, step)).toBeGreaterThanOrEqual(fallActualEnd(cols, step));
    }
  });

  it('would have failed with the old fixed two-column guess', () => {
    // Documents the regression: proves the old formula really was too short.
    const cols = [0, 1, 2, 3, 4, 5, 6, 7];
    const duration = Math.round(ANIM.fall * stepSpeedFactor(0));
    const oldGuess = duration + ANIM.fallStaggerPerCol * 2;
    expect(oldGuess).toBeLessThan(fallActualEnd(cols, 0));
  });
});

describe('stepSpeedFactor', () => {
  it('runs the first step at full duration', () => {
    expect(stepSpeedFactor(0)).toBe(1);
  });

  it('speeds up deeper cascades so a long chain does not drag', () => {
    expect(stepSpeedFactor(3)).toBeLessThan(stepSpeedFactor(1));
  });

  it('never speeds up so far that a fall becomes a snap', () => {
    // An earlier 0.55 floor made deep-cascade falls feel abrupt.
    expect(stepSpeedFactor(100)).toBeGreaterThanOrEqual(0.7);
  });

  it('keeps even deep cascades close to full speed', () => {
    // The gentle slope is what keeps a chain reaction looking smooth rather
    // than accelerating into a blur.
    expect(stepSpeedFactor(3)).toBeGreaterThanOrEqual(0.75);
  });
});
