import {
  CHILD_MAX_AGE,
  MIN_BIRTH_YEAR,
  isValidBirthYear,
  modeForBirthYear,
  sanitiseMode,
} from './audienceLogic';

/** Targets audienceLogic: pure, no MMKV. */

const NOW = 2026;

describe('modeForBirthYear', () => {
  it('treats a young child as a child', () => {
    expect(modeForBirthYear(2020, NOW)).toBe('child');
  });

  it('treats a clear adult as an adult', () => {
    expect(modeForBirthYear(1990, NOW)).toBe('adult');
  });

  it('treats someone turning 13 this year as an adult', () => {
    // 2026 - 2013 = 13, which is above the child ceiling of 12.
    expect(modeForBirthYear(NOW - 13, NOW)).toBe('adult');
  });

  it('treats someone turning 12 this year as a child', () => {
    expect(modeForBirthYear(NOW - CHILD_MAX_AGE, NOW)).toBe('child');
  });

  it('never defaults to adult on invalid input', () => {
    // The FTC forbids defaulting to an adult age — invalid means unknown.
    expect(modeForBirthYear(NaN, NOW)).toBe('unknown');
    expect(modeForBirthYear(3000, NOW)).toBe('unknown');
    expect(modeForBirthYear(1800, NOW)).toBe('unknown');
  });
});

describe('isValidBirthYear', () => {
  it('accepts a plausible year', () => {
    expect(isValidBirthYear(2010, NOW)).toBe(true);
  });

  it('rejects a future year', () => {
    expect(isValidBirthYear(NOW + 1, NOW)).toBe(false);
  });

  it('rejects a year before the floor', () => {
    expect(isValidBirthYear(MIN_BIRTH_YEAR - 1, NOW)).toBe(false);
  });

  it('rejects a non-integer', () => {
    expect(isValidBirthYear(2010.5, NOW)).toBe(false);
    expect(isValidBirthYear(NaN, NOW)).toBe(false);
  });

  it('accepts the current year (a baby)', () => {
    expect(isValidBirthYear(NOW, NOW)).toBe(true);
  });
});

describe('sanitiseMode', () => {
  it('keeps a valid mode', () => {
    expect(sanitiseMode('child')).toBe('child');
    expect(sanitiseMode('adult')).toBe('adult');
  });

  it('falls back to unknown for anything else', () => {
    // A corrupt save must never silently become adult mode.
    expect(sanitiseMode('grown-up')).toBe('unknown');
    expect(sanitiseMode(undefined)).toBe('unknown');
    expect(sanitiseMode(13)).toBe('unknown');
    expect(sanitiseMode(null)).toBe('unknown');
  });
});
