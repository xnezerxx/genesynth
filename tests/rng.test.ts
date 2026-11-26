import { describe, expect, it } from 'vitest';
import { createId, generateCreatureName, hashSeed, SeededRNG } from '../src/core/rng.ts';

describe('SeededRNG & procedural nomenclature', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = new SeededRNG(424242);
    const b = new SeededRNG(424242);
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('produces distinct sequences for different seeds', () => {
    const a = new SeededRNG(101);
    const b = new SeededRNG(102);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('supports int, range, gaussian, pick, fork, and hashSeed', () => {
    const rng = new SeededRNG(hashSeed('genesynth-seed'));
    for (let i = 0; i < 100; i++) {
      const iv = rng.int(3, 7);
      expect(Number.isInteger(iv)).toBe(true);
      expect(iv).toBeGreaterThanOrEqual(3);
      expect(iv).toBeLessThanOrEqual(7);

      const rv = rng.range(-5, 5);
      expect(rv).toBeGreaterThanOrEqual(-5);
      expect(rv).toBeLessThan(5);

      const g = rng.gaussian();
      expect(Number.isFinite(g)).toBe(true);
      expect(Math.abs(g)).toBeLessThanOrEqual(3.5);
    }

    const items = ['alpha', 'beta', 'gamma'] as const;
    expect(items).toContain(rng.pick(items));

    const f1 = rng.fork();
    const f2 = rng.fork();
    expect(f1.next()).not.toEqual(f2.next());
  });

  it('generates bio-cybernetic creature names matching Pattern-DigitLetter', () => {
    const rng = new SeededRNG(777);
    const names = Array.from({ length: 40 }, () => generateCreatureName(rng));
    for (const name of names) {
      expect(name).toMatch(/^[A-Z][a-z]+-\d[A-Z]$/);
    }
    const id = createId('node', rng);
    expect(id).toMatch(/^node_[a-z0-9]{6}$/);
  });
});
