import { describe, expect, it } from 'vitest';
import {
  astDepth,
  astEquals,
  astSize,
  cloneAst,
  collectNodes,
  describeNode,
  findNodeById,
  hasLockedSubtree,
  isValidNode,
  replaceNodeById,
  toggleLock,
  type DspNode,
} from '../src/core/ast.ts';
import { createStarterArchetypes } from '../src/core/archetypes.ts';

describe('Symbolic DSP AST utilities', () => {
  it('deeply clones ASTs without shared object references', () => {
    const laser = createStarterArchetypes()[0];
    const copy = cloneAst(laser.root);
    expect(astEquals(laser.root, copy)).toBe(true);
    expect(copy).not.toBe(laser.root);

    if (copy.type === 'delay') {
      copy.wet = 0.99;
    }
    expect(astEquals(laser.root, copy)).toBe(false);
  });

  it('computes accurate depth, size, node collection, and lock ancestry', () => {
    const laser = createStarterArchetypes()[0];
    expect(astDepth(laser.root)).toBe(6);
    expect(astSize(laser.root)).toBe(7);

    const lockedTree = toggleLock(laser.root, 'las_fm');
    expect(hasLockedSubtree(lockedTree)).toBe(true);
    expect(findNodeById(lockedTree, 'las_fm')?.locked).toBe(true);
    // Original must remain untouched (immutability)
    expect(findNodeById(laser.root, 'las_fm')?.locked).toBeUndefined();

    const records = collectNodes(lockedTree);
    const carrierRec = records.find((r) => r.node.id === 'las_car');
    const delayRec = records.find((r) => r.node.id === 'las_delay');
    expect(carrierRec?.lockedInAncestry).toBe(true);
    expect(delayRec?.lockedInAncestry).toBe(false);

    // Toggling again unlocks cleanly
    const unlockedTree = toggleLock(lockedTree, 'las_fm');
    expect(hasLockedSubtree(unlockedTree)).toBe(false);
  });

  it('replaces nodes immutably by ID', () => {
    const coin = createStarterArchetypes()[1];
    const replacement: DspNode = {
      id: 'new_noise',
      type: 'noise',
      color: 'white',
      seed: 42,
    };
    const updated = replaceNodeById(coin.root, 'coin_osc2', replacement);
    expect(findNodeById(updated, 'new_noise')?.type).toBe('noise');
    expect(findNodeById(updated, 'coin_osc2')).toBeNull();
    expect(findNodeById(coin.root, 'coin_osc2')?.type).toBe('osc');
  });

  it('describes all 12 AST node types clearly', () => {
    const starters = createStarterArchetypes();
    const seenTypes = new Set<string>();
    for (const g of starters) {
      for (const rec of collectNodes(g.root)) {
        seenTypes.add(rec.node.type);
        const text = describeNode(rec.node);
        expect(text.length).toBeGreaterThan(3);
      }
    }
    expect(seenTypes.size).toBe(12);
  });

  it('validates well-formed ASTs and rejects invalid structures', () => {
    const valid = createStarterArchetypes()[0].root;
    expect(isValidNode(valid)).toBe(true);
    expect(isValidNode(null)).toBe(false);
    expect(isValidNode({ id: 'x', type: 'osc', wave: 'invalid', freq: 440, detune: 0 })).toBe(false);
    expect(isValidNode({ id: 'x', type: 'osc', wave: 'sine', freq: Number.NaN, detune: 0 })).toBe(false);
    expect(isValidNode({ id: 'x', type: 'unknown' })).toBe(false);
  });
});
