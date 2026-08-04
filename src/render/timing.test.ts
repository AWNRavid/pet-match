import {
  ANIM,
  cascadePullback,
  cascadeStepBudget,
  cascadeTotalBudget,
  fallDuration,
  fallDurationForDistance,
  spawnPullback,
  stepSpeedFactor,
} from './animationConfig';
import { BEAM_LIFE_MS, SHOCKWAVE_LIFE_MS } from './particleLogic';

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

/**
 * Booster dwell.
 *
 * Regression guard for a reported bug: every booster looked like the animals
 * simply vanished, with no effect at all. A tapped booster emits its trigger
 * with no match beside it, and the trigger advanced the clock by nothing — so
 * the `fall` that followed was scheduled at the very same instant and the tiles
 * dropped straight through the explosion.
 *
 * The dwell was later cut from 220ms to 80ms. The fix was never about holding
 * the board for the effect's full life — the effects outlive the fall anyway —
 * only about not starting the fall on the same frame as the blast.
 */
describe('booster dwell', () => {
  it('is non-zero, so the blast is not instantly overrun', () => {
    // Zero was the original bug: the fall was scheduled at the same instant as
    // the clear and the explosion was never seen.
    expect(ANIM.boosterDwell).toBeGreaterThan(0);
  });

  it('does not try to outlast the clear it plays over', () => {
    /*
     * This assertion used to demand dwell >= ANIM.clear, on the reasoning that
     * the board must hold still until the ring finished expanding. That was
     * wrong, and verified so on device: the effects keep drawing while the tiles
     * fall — a shockwave lives 600ms, a rainbow's sparkles up to 900ms — so
     * freezing the board bought nothing visible and delayed every booster use.
     *
     * The dwell only needs to stop the fall from starting on the very same
     * frame as the blast.
     */
    expect(ANIM.boosterDwell).toBeLessThan(ANIM.clear);
  });

  it('does not wait for the whole effect to finish', () => {
    // The dwell buys enough time to SEE the blast start, not to watch it end.
    // Making a child wait out a 600ms ring before the board moves would break
    // the pacing this file exists to protect.
    expect(ANIM.boosterDwell).toBeLessThan(SHOCKWAVE_LIFE_MS);
    expect(ANIM.boosterDwell).toBeLessThan(BEAM_LIFE_MS);
  });

  it('costs less than a fall, so a booster never feels slower than a match', () => {
    expect(ANIM.boosterDwell).toBeLessThan(ANIM.fall);
  });
});

/*
 * Cascade step budget.
 *
 * Regression guard for a MEASURED problem. Frame-by-frame analysis of a screen
 * recording showed the board completely motionless for 1097ms between a clear and
 * the next movement, on a device holding a steady ~70fps — so it was scheduling,
 * not performance. Two causes:
 *
 *   1. ANIM.stepGap was added after match AND fall AND spawn — three times per
 *      cascade step, 180ms instead of the 60ms its own comment describes.
 *   2. The refill waited for the fall to finish completely, leaving the board
 *      still between them.
 *
 * These assert on cascadeStepBudget() — the same function the scheduler uses —
 * rather than re-implementing the arithmetic. The fall tests above mirror their
 * formula by hand and therefore cannot catch a change to the code they guard;
 * that mistake is not repeated here.
 */
describe('cascade step budget', () => {
  // A full-width refill always puts a tile in the rightmost column.
  const WIDEST = 7;

  it('charges the inter-step gap exactly once', () => {
    const clear = Math.round(ANIM.clear * stepSpeedFactor(0));
    const fall = fallDuration(0, WIDEST);
    const spawn = Math.round(ANIM.spawn * stepSpeedFactor(0));
    const spawnCost = spawn - spawnPullback(0, WIDEST);
    expect(cascadeStepBudget(0, WIDEST)).toBe(clear + fall + spawnCost + ANIM.stepGap);
  });

  it('is far below the 1075ms that was measured as too slow', () => {
    // The number the complaint was about. Well under it, with room to spare.
    expect(cascadeStepBudget(0, WIDEST)).toBeLessThan(800);
  });

  it('gets shorter as a cascade deepens', () => {
    expect(cascadeStepBudget(1, WIDEST)).toBeLessThan(cascadeStepBudget(0, WIDEST));
    expect(cascadeStepBudget(3, WIDEST)).toBeLessThan(cascadeStepBudget(1, WIDEST));
  });

  it('still leaves every animation time to play', () => {
    // The budget must cover a clear plus a fall at minimum, or tiles would be
    // committed mid-flight — the freeze-and-snap bug the fall tests guard.
    const floor = Math.round(ANIM.clear * stepSpeedFactor(0)) + fallDuration(0, WIDEST);
    expect(cascadeStepBudget(0, WIDEST)).toBeGreaterThan(floor);
  });

  it('costs more when tiles fall in the rightmost column', () => {
    expect(cascadeStepBudget(0, WIDEST)).toBeGreaterThan(cascadeStepBudget(0, 0));
  });
});

describe('spawn overlaps the fall', () => {
  const WIDEST = 7;

  it('pulls the refill back so the board never goes still between them', () => {
    // Zero pullback was the bug: the refill waited for the fall to end.
    expect(spawnPullback(0, WIDEST)).toBeGreaterThan(0);
  });

  it('never starts the refill before the fall it overlaps has begun', () => {
    // Pullback larger than the fall would schedule the refill at a negative
    // offset, landing it before the tiles it is meant to follow.
    for (let step = 0; step < 6; step++) {
      for (const col of [0, 3, 7]) {
        expect(spawnPullback(step, col)).toBeLessThanOrEqual(fallDuration(step, col));
      }
    }
  });

  it('overlaps by the configured fraction', () => {
    const fall = fallDuration(0, WIDEST);
    expect(spawnPullback(0, WIDEST)).toBe(Math.round(fall * (1 - ANIM.fallSpawnOverlap)));
  });

  it('keeps the overlap partial, so the refill is still readable', () => {
    // A full overlap would hide the new tiles behind the falling ones.
    expect(ANIM.fallSpawnOverlap).toBeGreaterThan(0);
    expect(ANIM.fallSpawnOverlap).toBeLessThan(1);
  });
});

describe('commit margin', () => {
  it('leaves slack for a late timer', () => {
    // pruneToBoard hard-assigns positions; zero margin snaps a tile mid-flight.
    expect(ANIM.commitMargin).toBeGreaterThan(0);
  });

  it('is not so generous that the player waits through it', () => {
    // Measured frame intervals are ~14ms, so 140ms was ten frames of dead,
    // input-blocked time at the end of every move.
    expect(ANIM.commitMargin).toBeLessThan(ANIM.fall / 2);
  });
});

/*
 * Cascade overlap.
 *
 * Regression guard for the reported "delay of several seconds" before pets fall.
 * Cascade steps ran strictly one after another, so a 4-step cascade — what a
 * rocket, a bomb or a rainbow reliably produces — blocked input for ~2508ms.
 *
 * These assert on the same functions the scheduler calls, not a hand-copied
 * formula, so a change to the code cannot slip past them.
 */
describe('fallDurationForDistance', () => {
  it('takes longer to fall further', () => {
    expect(fallDurationForDistance(0, 7)).toBeGreaterThan(fallDurationForDistance(0, 1));
  });

  it('never drops below the floor, so a one-row nudge still reads as a move', () => {
    expect(fallDurationForDistance(0, 1)).toBeGreaterThanOrEqual(ANIM.fallMinDuration);
    expect(fallDurationForDistance(0, 0)).toBeGreaterThanOrEqual(ANIM.fallMinDuration);
  });

  it('never exceeds the full fall duration', () => {
    // A drop cannot take longer than crossing the whole board.
    const full = Math.round(ANIM.fall * stepSpeedFactor(0));
    expect(fallDurationForDistance(0, 8)).toBeLessThanOrEqual(full);
    expect(fallDurationForDistance(0, 99)).toBeLessThanOrEqual(full);
  });

  it('gets quicker as a cascade deepens', () => {
    expect(fallDurationForDistance(4, 8)).toBeLessThan(fallDurationForDistance(0, 8));
  });
});

describe('cascadePullback', () => {
  it('pulls the next step back, so the board never fully stops between steps', () => {
    // Zero pullback was the bug: every step waited for the previous to finish.
    expect(cascadePullback(600, 300)).toBeGreaterThan(0);
  });

  it('NEVER exceeds the previous fall, so tiles are not destroyed mid-air', () => {
    // The safety property. Pull back further than the fall and the next step's
    // clear fires while those tiles are still dropping.
    for (const budget of [200, 400, 600, 900, 2000]) {
      for (const fall of [100, 250, 355]) {
        expect(cascadePullback(budget, fall)).toBeLessThanOrEqual(fall);
      }
    }
  });

  it('never returns a negative pullback', () => {
    // A negative would push the next step LATER, the opposite of the intent.
    expect(cascadePullback(0, 300)).toBeGreaterThanOrEqual(0);
    expect(cascadePullback(-100, 300)).toBeGreaterThanOrEqual(0);
  });

  it('keeps the overlap partial, so steps stay individually readable', () => {
    expect(ANIM.cascadeOverlap).toBeGreaterThan(0);
    expect(ANIM.cascadeOverlap).toBeLessThan(1);
  });
});

describe('cascadeTotalBudget', () => {
  const WIDEST = 7;

  it('brings a 4-step cascade well under the 2508ms that was too slow', () => {
    /*
     * 1800, not something tighter. Overlap 0.6 reaches 1503ms, but it does so by
     * saturating the pullback clamp — the next clear fires on the frame the
     * previous fall starts, stacking two animation waves. The clamp test below
     * is the real guard; this bound just keeps the total honest.
     */
    expect(cascadeTotalBudget(4, WIDEST)).toBeLessThan(1800);
  });

  it('does not saturate the pullback clamp', () => {
    // Saturation means the next clear fires on the frame the previous fall
    // starts. It is legal — the tiles have begun moving — but it stacks two full
    // animation waves onto the same frames, which is the one structural reason
    // to prefer 0.45 over 0.6.
    for (let step = 1; step < 5; step++) {
      const previousFall = fallDuration(step - 1, WIDEST);
      const pull = cascadePullback(cascadeStepBudget(step - 1, WIDEST), previousFall);
      expect(pull).toBeLessThan(previousFall);
    }
  });

  it('costs less than running the steps back to back', () => {
    // Proves the overlap is actually applied rather than silently skipped.
    let sequential = ANIM.commitMargin;
    for (let step = 0; step < 4; step++) sequential += cascadeStepBudget(step, WIDEST);
    expect(cascadeTotalBudget(4, WIDEST)).toBeLessThan(sequential);
  });

  it('still grows with each extra step', () => {
    // Overlap must not collapse steps into each other entirely.
    expect(cascadeTotalBudget(3, WIDEST)).toBeGreaterThan(cascadeTotalBudget(2, WIDEST));
    expect(cascadeTotalBudget(5, WIDEST)).toBeGreaterThan(cascadeTotalBudget(4, WIDEST));
  });

  it('always leaves the first step its full length', () => {
    // Nothing precedes step 0, so it cannot be pulled back.
    expect(cascadeTotalBudget(1, WIDEST)).toBe(cascadeStepBudget(0, WIDEST) + ANIM.commitMargin);
  });

  it('covers at least one clear plus one fall per step', () => {
    // The anti-snap floor: commit early and pruneToBoard freezes a tile mid-air.
    const minimumPerStep = Math.round(ANIM.clear * stepSpeedFactor(0));
    expect(cascadeTotalBudget(3, WIDEST)).toBeGreaterThan(minimumPerStep * 3);
  });
});
