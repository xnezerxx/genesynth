import { describe, expect, it } from 'vitest';
import { createStarterArchetypes } from '../src/core/archetypes.ts';
import {
  astEquals,
  astSize,
  cloneAst,
  containsExactSubtree,
  findNodeById,
  isValidNode,
  toggleLock,
  type Genome,
} from '../src/core/ast.ts';
import { breedGeneration, crossover, mutate } from '../src/core/genetics.ts';
import { SeededRNG } from '../src/core/rng.ts';
import { renderGenome } from '../src/core/synth.ts';

describe('Evolutionary genetics engine (mutation, crossover, lock invariants)', () => {
  it('STRICTLY preserves a locked inner subtree across 100 consecutive mutations', () => {
    const rng = new SeededRNG(202601);
    const starter = createStarterArchetypes()[0]; // Sci-Fi Laser
    const lockedRoot = toggleLock(starter.root, 'las_fm');
    const lockedSubtreeSnapshot = cloneAst(findNodeById(lockedRoot, 'las_fm')!);

    let current: Genome = { ...starter, root: lockedRoot };

    for (let i = 0; i < 100; i++) {
      current = mutate(current, { rate: 0.9, complexity: 0.65 }, rng);
      expect(isValidNode(current.root)).toBe(true);
      // Verify the exact locked subtree (including ID, lock flag, and all child params) survives verbatim
      expect(containsExactSubtree(current.root, lockedSubtreeSnapshot, false)).toBe(true);
    }
  });

  it('STRICTLY preserves a locked subtree across 100 sexual crossovers', () => {
    const rng = new SeededRNG(202602);
    const starters = createStarterArchetypes();
    const parentA: Genome = {
      ...starters[3], // Alien Pad
      root: toggleLock(starters[3].root, 'pad_fm'),
    };
    const lockedSnapshot = cloneAst(findNodeById(parentA.root, 'pad_fm')!);

    for (let i = 0; i < 100; i++) {
      const donor = starters[i % starters.length];
      const child = crossover(parentA, donor, rng);
      expect(isValidNode(child.root)).toBe(true);
      expect(containsExactSubtree(child.root, lockedSnapshot, false)).toBe(true);
      expect(child.parentIds).toEqual([parentA.id, donor.id]);
    }
  });

  it('freezes the entire AST verbatim when the root node is locked', () => {
    const rng = new SeededRNG(202603);
    const starters = createStarterArchetypes();
    const frozenParent: Genome = {
      ...starters[5], // Crystal Chime
      root: toggleLock(starters[5].root, starters[5].root.id),
    };
    const snapshot = cloneAst(frozenParent.root);

    let current = frozenParent;
    for (let i = 0; i < 50; i++) {
      current = mutate(current, { rate: 1.0, complexity: 1.0 }, rng);
      expect(astEquals(current.root, snapshot, false)).toBe(true);
      const crossed = crossover(current, starters[i % starters.length], rng);
      expect(astEquals(crossed.root, snapshot, false)).toBe(true);
    }
  });

  it('controls AST bloat under parsimony pressure and renders valid finite audio', () => {
    const rng = new SeededRNG(8881);
    let creature = createStarterArchetypes()[4]; // Cyber Glitch

    for (let gen = 0; gen < 30; gen++) {
      creature = mutate(creature, { rate: 0.75, complexity: 0.4 }, rng);
      expect(isValidNode(creature.root)).toBe(true);
      expect(astSize(creature.root)).toBeLessThanOrEqual(24);
    }

    const samples = renderGenome(creature, 22050);
    expect(samples.every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
  });

  it('breeds diverse 6-specimen generations across wild, asexual, and sexual modes', () => {
    const rng = new SeededRNG(9911);
    const starters = createStarterArchetypes();

    // 1. Wild pool (0 parents)
    const wilds = breedGeneration([], 6, 0, { rate: 0.5, complexity: 0.5 }, rng);
    expect(wilds).toHaveLength(6);
    expect(new Set(wilds.map((g) => g.name)).size).toBe(6);
    wilds.forEach((g) => {
      expect(g.parentIds).toEqual([]);
      expect(g.generation).toBe(0);
    });

    // 2. Asexual mutation (1 parent)
    const asexual = breedGeneration([starters[1]], 6, 1, { rate: 0.5, complexity: 0.5 }, rng);
    expect(asexual).toHaveLength(6);
    asexual.forEach((g) => {
      expect(g.parentIds).toEqual([starters[1].id]);
      expect(g.generation).toBe(1);
    });

    // 3. Sexual crossover (2 parents)
    const sexual = breedGeneration(
      [starters[0], starters[5]],
      6,
      2,
      { rate: 0.5, complexity: 0.6 },
      rng,
    );
    expect(sexual).toHaveLength(6);
    sexual.forEach((g) => {
      expect(g.parentIds).toHaveLength(2);
      expect(g.generation).toBe(2);
      const samples = renderGenome(g, 16000);
      expect(samples.every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
    });
  });
});
