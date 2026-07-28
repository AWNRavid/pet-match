/**
 * Pure audience-mode rules — no storage, no React, no device.
 *
 * Whether a player is treated as a child is a legal determination (COPPA /
 * GDPR-K), not a UX preference, so the rule lives in one tested place rather
 * than scattered through the UI.
 */

export type AudienceMode = 'unknown' | 'child' | 'adult';

/** Under-13 is a child under COPPA. */
export const CHILD_MAX_AGE = 12;

/** Earliest birth year we accept, to reject obviously bad input. */
export const MIN_BIRTH_YEAR = 1900;

/**
 * Determines the mode from a birth year.
 *
 * Uses year only — the age screen collects month and year, but the child
 * boundary only needs the year, and using the coarser value avoids ever being
 * one day too permissive. A player who has not yet turned 13 this year is
 * treated as a child.
 */
export function modeForBirthYear(birthYear: number, currentYear: number): AudienceMode {
  if (!isValidBirthYear(birthYear, currentYear)) return 'unknown';
  const ageThisYear = currentYear - birthYear;
  return ageThisYear <= CHILD_MAX_AGE ? 'child' : 'adult';
}

/** True when a birth year is plausible for the given current year. */
export function isValidBirthYear(birthYear: number, currentYear: number): boolean {
  return (
    Number.isInteger(birthYear) &&
    birthYear >= MIN_BIRTH_YEAR &&
    birthYear <= currentYear
  );
}

/** Repairs a stored mode, tolerating corrupt saves. */
export function sanitiseMode(value: unknown): AudienceMode {
  return value === 'child' || value === 'adult' ? value : 'unknown';
}
