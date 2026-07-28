import { MAX_LIVES, REGEN_MS, regenerate, sanitise, spend } from './livesLogic';

/**
 * Tests target livesLogic rather than livesStore, so they need no MMKV, no
 * React and no real waiting — time is passed in as an argument.
 */

const T0 = 1_700_000_000_000; // arbitrary fixed epoch

describe('spend', () => {
  it('removes exactly one life', () => {
    const next = spend({ lives: 5, nextLifeAt: null }, T0);
    expect(next.lives).toBe(4);
  });

  it('starts the regen clock when the first life is lost', () => {
    const next = spend({ lives: 5, nextLifeAt: null }, T0);
    expect(next.nextLifeAt).toBe(T0 + REGEN_MS);
  });

  it('does not restart the clock when a life is already regenerating', () => {
    const pending = T0 + 5000;
    const next = spend({ lives: 3, nextLifeAt: pending }, T0);
    expect(next.lives).toBe(2);
    expect(next.nextLifeAt).toBe(pending);
  });

  it('never goes below zero', () => {
    const next = spend({ lives: 0, nextLifeAt: T0 + 1000 }, T0);
    expect(next.lives).toBe(0);
  });
});

describe('regenerate', () => {
  it('does nothing before the window elapses', () => {
    const state = { lives: 3, nextLifeAt: T0 + REGEN_MS };
    expect(regenerate(state, T0 + REGEN_MS - 1)).toEqual(state);
  });

  it('awards one life exactly at the deadline', () => {
    const next = regenerate({ lives: 3, nextLifeAt: T0 }, T0);
    expect(next.lives).toBe(4);
  });

  it('awards several lives after a long absence', () => {
    // The app was closed for three full windows.
    const next = regenerate({ lives: 1, nextLifeAt: T0 }, T0 + REGEN_MS * 2);
    expect(next.lives).toBe(4);
  });

  it('carries the remainder into the next window so time is not lost', () => {
    const halfWindow = REGEN_MS / 2;
    const now = T0 + halfWindow;
    const next = regenerate({ lives: 2, nextLifeAt: T0 }, now);
    expect(next.lives).toBe(3);
    // Half a window is already served, so the next life is due half early.
    expect(next.nextLifeAt).toBe(now - halfWindow + REGEN_MS);
  });

  it('never exceeds the maximum, even after a very long absence', () => {
    const next = regenerate({ lives: 0, nextLifeAt: T0 }, T0 + REGEN_MS * 500);
    expect(next.lives).toBe(MAX_LIVES);
  });

  it('stops the timer once full rather than banking credit', () => {
    const next = regenerate({ lives: 0, nextLifeAt: T0 }, T0 + REGEN_MS * 500);
    expect(next.nextLifeAt).toBeNull();
  });

  it('clears a stale timer on an already-full bar', () => {
    const next = regenerate({ lives: MAX_LIVES, nextLifeAt: T0 + 1000 }, T0);
    expect(next).toEqual({ lives: MAX_LIVES, nextLifeAt: null });
  });

  it('starts a timer when lives are missing but none is running', () => {
    const next = regenerate({ lives: 2, nextLifeAt: null }, T0);
    expect(next.nextLifeAt).toBe(T0 + REGEN_MS);
    expect(next.lives).toBe(2);
  });

  it('is stable when called repeatedly with no time passing', () => {
    const once = regenerate({ lives: 2, nextLifeAt: T0 + REGEN_MS }, T0);
    const twice = regenerate(once, T0);
    expect(twice).toEqual(once);
  });

  it('does not award lives when the clock is moved backwards', () => {
    // A device clock set into the past must not grant free lives.
    const next = regenerate({ lives: 2, nextLifeAt: T0 + REGEN_MS }, T0 - REGEN_MS * 10);
    expect(next.lives).toBe(2);
  });
});

describe('sanitise', () => {
  it('accepts a legal stored value unchanged', () => {
    expect(sanitise(3, T0)).toEqual({ lives: 3, nextLifeAt: T0 });
  });

  it('clamps a value above the maximum', () => {
    // A tampered save must not grant more lives than the game allows.
    expect(sanitise(999, null).lives).toBe(MAX_LIVES);
  });

  it('clamps a negative value to zero', () => {
    expect(sanitise(-5, null).lives).toBe(0);
  });

  it('falls back to full when the value is missing or not a number', () => {
    expect(sanitise(undefined, undefined).lives).toBe(MAX_LIVES);
    expect(sanitise('three', null).lives).toBe(MAX_LIVES);
    expect(sanitise(NaN, null).lives).toBe(MAX_LIVES);
  });

  it('discards a non-numeric timestamp', () => {
    expect(sanitise(2, 'soon').nextLifeAt).toBeNull();
    expect(sanitise(2, Infinity).nextLifeAt).toBeNull();
  });

  it('floors a fractional life count', () => {
    expect(sanitise(2.9, null).lives).toBe(2);
  });
});

describe('a full play session', () => {
  it('drains and refills correctly across losses and waiting', () => {
    let state = { lives: MAX_LIVES, nextLifeAt: null as number | null };

    // Lose three levels back to back.
    state = spend(state, T0);
    state = spend(state, T0 + 1000);
    state = spend(state, T0 + 2000);
    expect(state.lives).toBe(2);

    // Wait one window.
    state = regenerate(state, T0 + REGEN_MS);
    expect(state.lives).toBe(3);

    // Wait long enough to top right back up.
    state = regenerate(state, T0 + REGEN_MS * 10);
    expect(state.lives).toBe(MAX_LIVES);
    expect(state.nextLifeAt).toBeNull();
  });

  it('blocks play only when lives reach zero', () => {
    let state = { lives: 1, nextLifeAt: null as number | null };
    expect(state.lives > 0).toBe(true);
    state = spend(state, T0);
    expect(state.lives > 0).toBe(false);
  });
});
