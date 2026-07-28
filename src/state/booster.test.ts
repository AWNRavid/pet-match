import { PowerUp } from '../game/types';
import {
  BOOSTER_KINDS,
  DAILY_PERIOD_MS,
  MAX_PER_KIND,
  consume,
  countOf,
  dailyDue,
  emptyInventory,
  grant,
  sanitiseInventory,
} from './boosterLogic';

/** Targets boosterLogic: pure, no MMKV, no clock. */

const T0 = 1_700_000_000_000;

describe('emptyInventory', () => {
  it('starts every kind at zero', () => {
    const inv = emptyInventory();
    for (const kind of BOOSTER_KINDS) expect(inv[kind]).toBe(0);
  });
});

describe('grant', () => {
  it('adds boosters', () => {
    const inv = grant(emptyInventory(), PowerUp.Bomb, 2);
    expect(countOf(inv, PowerUp.Bomb)).toBe(2);
  });

  it('ignores a non-positive amount', () => {
    const inv = grant(emptyInventory(), PowerUp.Bomb, 0);
    expect(countOf(inv, PowerUp.Bomb)).toBe(0);
  });

  it('clamps to the per-kind ceiling', () => {
    const inv = grant(emptyInventory(), PowerUp.Bomb, MAX_PER_KIND + 50);
    expect(countOf(inv, PowerUp.Bomb)).toBe(MAX_PER_KIND);
  });

  it('does not mutate the input', () => {
    const inv = emptyInventory();
    grant(inv, PowerUp.Bomb, 3);
    expect(countOf(inv, PowerUp.Bomb)).toBe(0);
  });
});

describe('consume', () => {
  it('removes one booster', () => {
    const inv = grant(emptyInventory(), PowerUp.Rainbow, 2);
    expect(countOf(consume(inv, PowerUp.Rainbow), PowerUp.Rainbow)).toBe(1);
  });

  it('never goes below zero', () => {
    const inv = emptyInventory();
    expect(countOf(consume(inv, PowerUp.Rainbow), PowerUp.Rainbow)).toBe(0);
  });

  it('does not mutate the input', () => {
    const inv = grant(emptyInventory(), PowerUp.Bomb, 1);
    consume(inv, PowerUp.Bomb);
    expect(countOf(inv, PowerUp.Bomb)).toBe(1);
  });
});

describe('debug full-stock pattern', () => {
  it('fills every kind to the cap', () => {
    // Mirrors setDebugStock: grant MAX to each kind from empty.
    let inv = emptyInventory();
    for (const kind of BOOSTER_KINDS) inv = grant(inv, kind, MAX_PER_KIND);
    for (const kind of BOOSTER_KINDS) expect(countOf(inv, kind)).toBe(MAX_PER_KIND);
  });
});

describe('dailyDue', () => {
  it('is due on a first-ever claim', () => {
    expect(dailyDue(null, T0)).toBe(true);
  });

  it('is not due immediately after a claim', () => {
    expect(dailyDue(T0, T0 + 1000)).toBe(false);
  });

  it('is due once the period has passed', () => {
    expect(dailyDue(T0, T0 + DAILY_PERIOD_MS)).toBe(true);
  });

  it('is not due when the clock is set backwards', () => {
    // A device clock moved into the past must not farm daily gifts.
    expect(dailyDue(T0, T0 - DAILY_PERIOD_MS * 5)).toBe(false);
  });
});

describe('sanitiseInventory', () => {
  it('repairs a missing inventory to empty', () => {
    const inv = sanitiseInventory(undefined);
    for (const kind of BOOSTER_KINDS) expect(inv[kind]).toBe(0);
  });

  it('keeps legal counts', () => {
    const inv = sanitiseInventory({ [PowerUp.Bomb]: 3 });
    expect(countOf(inv, PowerUp.Bomb)).toBe(3);
  });

  it('drops negative and non-numeric values', () => {
    const inv = sanitiseInventory({ [PowerUp.Bomb]: -5, [PowerUp.Rainbow]: 'lots' });
    expect(countOf(inv, PowerUp.Bomb)).toBe(0);
    expect(countOf(inv, PowerUp.Rainbow)).toBe(0);
  });

  it('clamps an over-max stored value', () => {
    const inv = sanitiseInventory({ [PowerUp.Bomb]: 9999 });
    expect(countOf(inv, PowerUp.Bomb)).toBe(MAX_PER_KIND);
  });

  it('floors a fractional count', () => {
    const inv = sanitiseInventory({ [PowerUp.Bomb]: 2.8 });
    expect(countOf(inv, PowerUp.Bomb)).toBe(2);
  });
});
