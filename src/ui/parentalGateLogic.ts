/**
 * Pure parental-gate maths — no React, no device.
 *
 * The gate stands in front of every purchase in child mode. Its job is to be
 * trivial for an adult and effectively impossible for a young child to pass by
 * accident — a two-digit multiplication clears that bar without needing to read
 * instructions.
 */

export interface ParentalChallenge {
  a: number;
  b: number;
  answer: number;
  /** Four options including the answer, for a tap-to-pick UI. */
  options: number[];
}

/**
 * Builds a challenge from a seed.
 *
 * Seeded rather than random so it is deterministic and testable; the caller
 * passes a changing seed (e.g. a timestamp) so a child cannot memorise one
 * answer. Math.random is avoided, matching the engine's rule.
 */
export function makeChallenge(seed: number): ParentalChallenge {
  const s = Math.abs(Math.floor(seed));
  // Two single-digit factors, both at least 3 so the product is not trivial.
  const a = 3 + (s % 7); // 3..9
  const b = 3 + (Math.floor(s / 7) % 7); // 3..9
  const answer = a * b;

  // Three distractors near the answer, all distinct and positive.
  const distractors = new Set<number>();
  const spread = [answer + 1, answer - 1, answer + a, answer - b, answer + b, answer + 10];
  let i = 0;
  while (distractors.size < 3 && i < spread.length) {
    const value = spread[i++];
    if (value !== undefined && value > 0 && value !== answer) distractors.add(value);
  }
  // Pad if we somehow ran short (very small products).
  let pad = answer + 2;
  while (distractors.size < 3) {
    if (pad !== answer) distractors.add(pad);
    pad += 3;
  }

  // Order options by the seed so the answer is not always in the same slot.
  const options = [answer, ...distractors];
  const rotate = s % options.length;
  const rotated = [...options.slice(rotate), ...options.slice(0, rotate)];

  return { a, b, answer, options: rotated };
}

/** True when the chosen value solves the challenge. */
export function isCorrect(challenge: ParentalChallenge, chosen: number): boolean {
  return chosen === challenge.answer;
}
