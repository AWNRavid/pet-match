import { isCorrect, makeChallenge } from './parentalGateLogic';

describe('makeChallenge', () => {
  it('produces a product that matches its factors', () => {
    for (let seed = 0; seed < 100; seed++) {
      const c = makeChallenge(seed);
      expect(c.a * c.b).toBe(c.answer);
    }
  });

  it('uses factors hard enough that a child cannot guess trivially', () => {
    for (let seed = 0; seed < 50; seed++) {
      const c = makeChallenge(seed);
      expect(c.a).toBeGreaterThanOrEqual(3);
      expect(c.b).toBeGreaterThanOrEqual(3);
    }
  });

  it('always includes the correct answer among the options', () => {
    for (let seed = 0; seed < 100; seed++) {
      const c = makeChallenge(seed);
      expect(c.options).toContain(c.answer);
    }
  });

  it('offers four distinct positive options', () => {
    for (let seed = 0; seed < 100; seed++) {
      const c = makeChallenge(seed);
      expect(c.options).toHaveLength(4);
      expect(new Set(c.options).size).toBe(4);
      for (const o of c.options) expect(o).toBeGreaterThan(0);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(makeChallenge(42)).toEqual(makeChallenge(42));
  });

  it('does not always place the answer in the same slot', () => {
    const slots = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const c = makeChallenge(seed);
      slots.add(c.options.indexOf(c.answer));
    }
    // The answer should land in more than one position across seeds.
    expect(slots.size).toBeGreaterThan(1);
  });
});

describe('isCorrect', () => {
  it('accepts the right answer', () => {
    const c = makeChallenge(7);
    expect(isCorrect(c, c.answer)).toBe(true);
  });

  it('rejects a wrong answer', () => {
    const c = makeChallenge(7);
    expect(isCorrect(c, c.answer + 1)).toBe(false);
  });
});
