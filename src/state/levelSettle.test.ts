jest.mock('react-native');
jest.mock('react-native-mmkv');

import { getLevel } from '../game/levels';
import { useGameStore } from './gameStore';

/**
 * Regression suite for the "Lanjut needs two taps" bug.
 *
 * GameScreen settles a finished level from an effect. It used to trust `status`
 * from its render snapshot, which broke on level advance: App swaps activeLevel,
 * React mounts a fresh GameScreen (it is keyed by level id), and that instance's
 * first render still sees the PREVIOUS level's status 'won' because startLevel()
 * runs in an effect and has not landed yet. Its settledRef being a brand-new
 * `false` meant nothing stopped it, so onFinished() fired again and the result
 * overlay reappeared — the player's first tap looked ignored.
 *
 * The fix reads the store and matches the level id. These tests target that
 * decision as a pure predicate rather than rendering the screen: jest.config.js
 * matches only *.test.ts, so a .test.tsx here would be silently skipped.
 */

/**
 * Mirrors the settle guard in GameScreen.
 *
 * Kept in step with the effect by asserting the same store fields it reads. If
 * this diverges from the component the tests below stop being meaningful, so the
 * component holds a pointer to this file.
 */
function shouldSettle(
  live: { status: string; level: { id: number } | null },
  componentLevelId: number,
  alreadySettled: number | null,
): boolean {
  if (live.status !== 'won' && live.status !== 'lost') return false;
  if (live.level?.id !== componentLevelId) return false;
  if (alreadySettled === componentLevelId) return false;
  return true;
}

const LEVEL_1 = getLevel(1)!;
const LEVEL_2 = getLevel(2)!;

beforeEach(() => {
  useGameStore.getState().reset();
});

describe('the stale-snapshot guard', () => {
  it('does NOT settle when the store still reports the previous level', () => {
    // The exact bug: a fresh GameScreen for level 2 mounted while the store is
    // still holding level 1's win.
    useGameStore.getState().startLevel(LEVEL_1);
    useGameStore.setState({ status: 'won', stars: 3, score: 999 });

    const live = useGameStore.getState();
    expect(live.status).toBe('won');
    expect(shouldSettle(live, LEVEL_2.id, null)).toBe(false);
  });

  it('settles once startLevel has landed and the level really is finished', () => {
    useGameStore.getState().startLevel(LEVEL_2);
    useGameStore.setState({ status: 'won', stars: 2, score: 500 });
    expect(shouldSettle(useGameStore.getState(), LEVEL_2.id, null)).toBe(true);
  });

  it('does not settle the same level twice, so a defeat costs one life', () => {
    useGameStore.getState().startLevel(LEVEL_1);
    useGameStore.setState({ status: 'lost' });

    const live = useGameStore.getState();
    expect(shouldSettle(live, LEVEL_1.id, null)).toBe(true);
    // Second pass — a re-render after the same status change.
    expect(shouldSettle(live, LEVEL_1.id, LEVEL_1.id)).toBe(false);
  });

  it('settles again after moving on, so level 2 is not skipped', () => {
    // The ref is cleared while playing, so having settled level 1 must not
    // prevent settling level 2 later.
    useGameStore.getState().startLevel(LEVEL_2);
    useGameStore.setState({ status: 'won' });
    expect(shouldSettle(useGameStore.getState(), LEVEL_2.id, LEVEL_1.id)).toBe(true);
  });

  it('does not settle a level still in progress', () => {
    useGameStore.getState().startLevel(LEVEL_1);
    expect(useGameStore.getState().status).toBe('playing');
    expect(shouldSettle(useGameStore.getState(), LEVEL_1.id, null)).toBe(false);
  });

  it('does not settle after reset, when no level is loaded', () => {
    useGameStore.getState().reset();
    expect(shouldSettle(useGameStore.getState(), LEVEL_1.id, null)).toBe(false);
  });
});

describe('startLevel clears the previous result', () => {
  it('always lands on a playable, unfinished state', () => {
    // This is what makes the guard eventually release: the status change from
    // 'won' to 'playing' re-runs the effect, so no settle is lost.
    useGameStore.getState().startLevel(LEVEL_1);
    useGameStore.setState({ status: 'won', stars: 3, score: 999 });

    useGameStore.getState().startLevel(LEVEL_2);
    const live = useGameStore.getState();
    expect(live.status).toBe('playing');
    expect(live.score).toBe(0);
    expect(live.stars).toBe(0);
    expect(live.level?.id).toBe(LEVEL_2.id);
  });

  it('carries the level id, which is what the guard matches on', () => {
    useGameStore.getState().startLevel(LEVEL_2);
    expect(useGameStore.getState().level?.id).toBe(LEVEL_2.id);
  });
});
