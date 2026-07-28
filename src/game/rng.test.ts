import { createRng, shuffleInPlace } from './rng';

describe('rng', () => {
  it('produces an identical sequence for the same seed', () => {
    const a = createRng(12345);
    const b = createRng(12345);
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = Array.from({ length: 20 }, (_, i) => createRng(1).next() + i * 0);
    const b = Array.from({ length: 20 }, (_, i) => createRng(2).next() + i * 0);
    expect(a[0]).not.toEqual(b[0]);
  });

  it('keeps next() within [0, 1)', () => {
    const rng = createRng(999);
    for (let i = 0; i < 2000; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('keeps nextInt within bounds', () => {
    const rng = createRng(42);
    for (let i = 0; i < 2000; i++) {
      const value = rng.nextInt(6);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it('rejects a non-positive bound', () => {
    const rng = createRng(1);
    expect(() => rng.nextInt(0)).toThrow();
    expect(() => rng.nextInt(-3)).toThrow();
  });

  it('throws when picking from an empty array', () => {
    expect(() => createRng(1).pick([])).toThrow();
  });

  it('shuffles deterministically and preserves every element', () => {
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = shuffleInPlace([...source], createRng(7));
    const b = shuffleInPlace([...source], createRng(7));
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(source);
  });
});
