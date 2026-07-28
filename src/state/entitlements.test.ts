import { NONE, hasAny, merge, parseStored, serialise } from './entitlementsLogic';

/**
 * Targets entitlementsLogic: pure, no MMKV, no React — the same convention
 * lives.test.ts and booster.test.ts follow.
 *
 * These rules decide what a player owns, so a bug here costs real money in one
 * of two directions. The bias under uncertainty must be one-directional: never
 * grant what was not bought. Wrongly withholding is recoverable via "Pulihkan
 * Pembelian"; wrongly granting is a silent revenue leak that also rewards
 * anyone who edits their save file.
 */

describe('parseStored', () => {
  it('grants nothing for a first-run player with no save', () => {
    expect(parseStored(undefined)).toEqual(NONE);
    expect(parseStored(null)).toEqual(NONE);
    expect(parseStored('')).toEqual(NONE);
  });

  it('reads back what serialise wrote', () => {
    const value = { unlimitedLives: true, removedAds: false, dailyBoosters: 3 };
    expect(parseStored(serialise(value))).toEqual(value);
  });

  it('grants nothing when the save is corrupt', () => {
    // Truncated writes and partial flushes both look like this.
    expect(parseStored('{"unlimitedLives":tr')).toEqual(NONE);
    expect(parseStored('not json at all')).toEqual(NONE);
    expect(parseStored('{')).toEqual(NONE);
  });

  it('grants nothing when the JSON is valid but the wrong shape', () => {
    // JSON.parse succeeds on all of these, so a naive reader would proceed.
    expect(parseStored('null')).toEqual(NONE);
    expect(parseStored('42')).toEqual(NONE);
    expect(parseStored('"unlimitedLives"')).toEqual(NONE);
    expect(parseStored('[]')).toEqual(NONE);
  });

  it('defaults missing fields to not-owned rather than undefined', () => {
    expect(parseStored('{"unlimitedLives":true}')).toEqual({
      unlimitedLives: true,
      removedAds: false,
      dailyBoosters: 0,
    });
  });

  it('refuses a truthy non-boolean as ownership', () => {
    // A hand-edited save is the realistic source: "true" is not true.
    expect(parseStored('{"unlimitedLives":"true"}').unlimitedLives).toBe(false);
    expect(parseStored('{"unlimitedLives":1}').unlimitedLives).toBe(false);
    expect(parseStored('{"removedAds":{}}').removedAds).toBe(false);
  });

  it('refuses a non-numeric or nonsensical booster count', () => {
    expect(parseStored('{"dailyBoosters":"99"}').dailyBoosters).toBe(0);
    expect(parseStored('{"dailyBoosters":-5}').dailyBoosters).toBe(0);
    expect(parseStored('{"dailyBoosters":null}').dailyBoosters).toBe(0);
    // NaN and Infinity survive JSON only as strings, but guard anyway.
    expect(parseStored('{"dailyBoosters":1e999}').dailyBoosters).toBe(0);
  });

  it('floors a fractional booster count instead of granting a fraction', () => {
    expect(parseStored('{"dailyBoosters":3.7}').dailyBoosters).toBe(3);
  });

  it('never returns the shared NONE object, so callers cannot mutate the default', () => {
    const parsed = parseStored('');
    parsed.unlimitedLives = true;
    expect(NONE.unlimitedLives).toBe(false);
  });
});

describe('merge', () => {
  it('adds an entitlement without disturbing the others', () => {
    const current = { unlimitedLives: true, removedAds: false, dailyBoosters: 0 };
    expect(merge(current, { removedAds: true })).toEqual({
      unlimitedLives: true,
      removedAds: true,
      dailyBoosters: 0,
    });
  });

  it('CANNOT revoke — an omitted field keeps the current value', () => {
    // This is the defining property, and the reason a live store must use
    // replaceEntitlements instead: a refund has to be able to take something
    // away, and merge structurally cannot.
    const owned = { unlimitedLives: true, removedAds: true, dailyBoosters: 3 };
    expect(merge(owned, {})).toEqual(owned);
  });

  it('does not revoke when buying a second, smaller product', () => {
    // Buying "Hapus Iklan" after "Paket Sahabat" must not cost the player
    // unlimited lives.
    const friendPack = { unlimitedLives: true, removedAds: true, dailyBoosters: 3 };
    expect(merge(friendPack, { removedAds: true })).toEqual(friendPack);
  });

  it('accepts an explicit false, so a deliberate revoke is still possible', () => {
    const owned = { unlimitedLives: true, removedAds: true, dailyBoosters: 3 };
    expect(merge(owned, { unlimitedLives: false }).unlimitedLives).toBe(false);
  });
});

describe('hasAny', () => {
  it('is false for a player who owns nothing', () => {
    expect(hasAny(NONE)).toBe(false);
  });

  it('is true for any single entitlement', () => {
    expect(hasAny({ ...NONE, unlimitedLives: true })).toBe(true);
    expect(hasAny({ ...NONE, removedAds: true })).toBe(true);
    expect(hasAny({ ...NONE, dailyBoosters: 1 })).toBe(true);
  });

  it('is false for zero boosters, not merely falsy-checked', () => {
    expect(hasAny({ ...NONE, dailyBoosters: 0 })).toBe(false);
  });
});
