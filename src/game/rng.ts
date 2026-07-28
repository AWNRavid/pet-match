/**
 * Deterministic pseudo-random number generator (mulberry32).
 *
 * Every source of randomness in the engine goes through this. Math.random() is
 * never used, which buys us two things: levels are reproducible from a seed, and
 * unit tests are deterministic rather than flaky.
 */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
  /** Uniformly pick one element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** Current internal state — lets callers snapshot and resume a sequence. */
  getState(): number;
}

export function createRng(seed: number): Rng {
  // Coerce to a uint32 so callers can pass any integer (including negatives).
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (maxExclusive: number): number => {
    if (maxExclusive <= 0) {
      throw new Error(`nextInt requires a positive bound, got ${maxExclusive}`);
    }
    return Math.floor(next() * maxExclusive);
  };

  return {
    next,
    nextInt,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new Error('Cannot pick from an empty array');
      }
      return items[nextInt(items.length)] as T;
    },
    getState: () => state,
  };
}

/** Fisher-Yates shuffle in place, using the supplied deterministic Rng. */
export function shuffleInPlace<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const a = items[i] as T;
    const b = items[j] as T;
    items[i] = b;
    items[j] = a;
  }
  return items;
}
