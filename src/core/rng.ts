/**
 * Deterministic seeded PRNG (Mulberry32) and procedural bio-creature nomenclature.
 */

export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Returns a uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, maxInclusive]. */
  int(min: number, maxInclusive: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(maxInclusive);
    if (hi <= lo) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Returns true with probability `prob`. */
  chance(prob: number): boolean {
    return this.next() < prob;
  }

  /** Picks one element uniformly from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array');
    }
    return items[Math.floor(this.next() * items.length)];
  }

  /** Standard normal sample via Box-Muller transform (clamped to [-3.5, 3.5]). */
  gaussian(): number {
    const u1 = Math.max(1e-7, this.next());
    const u2 = this.next();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return Math.max(-3.5, Math.min(3.5, z));
  }

  /** Derives an independent deterministic child RNG. */
  fork(): SeededRNG {
    const derived = Math.floor(this.next() * 0xffffffff) >>> 0;
    return new SeededRNG(derived ^ 0xa5a5a5a5);
  }
}

const BIO_PREFIXES = [
  'Vex',
  'Nyx',
  'Kora',
  'Zyn',
  'Lyra',
  'Ceph',
  'Sora',
  'Trix',
  'Aeth',
  'Mire',
  'Orin',
  'Vael',
  'Quin',
  'Rhex',
  'Syra',
  'Kael',
  'Nexo',
  'Phyx',
  'Zeph',
  'Drax',
  'Halo',
  'Onyx',
  'Vira',
  'Eon',
  'Luma',
  'Kyt',
  'Sol',
  'Myx',
] as const;

const STRAIN_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Generates a bio-cybernetic specimen designation like `Vex-4A` or `Nyx-9K`.
 */
export function generateCreatureName(rng: SeededRNG): string {
  const prefix = rng.pick(BIO_PREFIXES);
  const digit = rng.int(0, 9);
  const letter = STRAIN_LETTERS[rng.int(0, STRAIN_LETTERS.length - 1)];
  return `${prefix}-${digit}${letter}`;
}

/**
 * Generates a deterministic short identifier using an RNG.
 */
export function createId(prefix: string, rng: SeededRNG): string {
  const n1 = Math.floor(rng.next() * 0x10000)
    .toString(36)
    .padStart(3, '0');
  const n2 = Math.floor(rng.next() * 0x10000)
    .toString(36)
    .padStart(3, '0');
  return `${prefix}_${n1}${n2}`;
}

/**
 * Mixes a string or seed into a deterministic 32-bit unsigned integer.
 */
export function hashSeed(input: string | number): number {
  if (typeof input === 'number') {
    return (Math.floor(input) ^ 0x9e3779b9) >>> 0;
  }
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}
