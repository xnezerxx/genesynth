import { describe, expect, it } from 'vitest';
import { createStarterArchetypes } from '../src/core/archetypes.ts';
import { astEquals, toggleLock, type Genome } from '../src/core/ast.ts';
import { decodeGenomeUrl, encodeGenomeUrl } from '../src/core/share.ts';

describe('Shareable #genome=... URL serialization', () => {
  it('round-trips all 6 archetypes losslessly across hash and full URLs', () => {
    for (const original of createStarterArchetypes()) {
      const hash = encodeGenomeUrl(original);
      expect(hash.startsWith('#genome=')).toBe(true);
      // Must be strictly URL-safe
      expect(hash.slice('#genome='.length)).toMatch(/^[A-Za-z0-9\-_]+$/);

      const fromHash = decodeGenomeUrl(hash);
      expect(fromHash).not.toBeNull();
      expect(fromHash!.id).toBe(original.id);
      expect(fromHash!.name).toBe(original.name);
      expect(fromHash!.generation).toBe(original.generation);
      expect(fromHash!.duration).toBeCloseTo(original.duration, 3);
      expect(astEquals(fromHash!.root, original.root)).toBe(true);

      const fullUrl = encodeGenomeUrl(original, 'https://xnezerxx.github.io/genesynth/');
      expect(fullUrl.startsWith('https://xnezerxx.github.io/genesynth/#genome=')).toBe(true);
      const fromFull = decodeGenomeUrl(fullUrl);
      expect(fromFull).not.toBeNull();
      expect(astEquals(fromFull!.root, original.root)).toBe(true);
    }
  });

  it('preserves locked genes and multi-parent lineage metadata through round-trip', () => {
    const base = createStarterArchetypes()[2];
    const modified: Genome = {
      ...base,
      generation: 4,
      parentIds: ['gen_aaa111', 'gen_bbb222'],
      root: toggleLock(base.root, 'imp_fold'),
    };
    const encoded = encodeGenomeUrl(modified);
    const decoded = decodeGenomeUrl(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.generation).toBe(4);
    expect(decoded!.parentIds).toEqual(['gen_aaa111', 'gen_bbb222']);
    expect(astEquals(decoded!.root, modified.root)).toBe(true);
  });

  it('returns null safely for empty, malformed, or tampered payloads', () => {
    expect(decodeGenomeUrl('')).toBeNull();
    expect(decodeGenomeUrl('#genome=!!!not-base64!!!')).toBeNull();
    expect(decodeGenomeUrl('#genome=e30')).toBeNull(); // `{}` missing fields
    expect(decodeGenomeUrl('https://example.com/#other=123')).toBeNull();
  });
});
