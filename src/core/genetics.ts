/**
 * Evolutionary DSP Genetic Programming Engine:
 * - Musical procedural subtree synthesis
 * - Structure-aware AST crossover + numeric gene interpolation
 * - Multi-operator mutation with parsimony pressure & strict locked-gene preservation
 * - Generation breeding with full phylogenetic lineage metadata
 */

import {
  astDepth,
  astSize,
  cloneAst,
  cloneGenome,
  collectLockedRoots,
  collectNodes,
  getChildSlots,
  hasLockedSubtree,
  reassignIds,
  replaceNodeById,
  updateNodeById,
  type DspNode,
  type FilterMode,
  type Genome,
  type NoiseColor,
  type OscWave,
} from './ast.ts';
import { createId, generateCreatureName, SeededRNG } from './rng.ts';
import { clamp } from './synth.ts';

export interface EvolutionOptions {
  /** Mutation intensity / probability [0.05 .. 1.0]. */
  rate: number;
  /** Structural complexity target [0.1 .. 1.0]. */
  complexity: number;
  /** Optional explicit duration override in seconds. */
  duration?: number;
}

const OSC_WAVES: readonly OscWave[] = ['sine', 'saw', 'square', 'tri'];
const NOISE_COLORS: readonly NoiseColor[] = ['white', 'pink'];
const FILTER_MODES: readonly FilterMode[] = ['lowpass', 'highpass', 'bandpass'];

// Musical pentatonic / sci-fi harmonic anchor pitches (Hz) for pleasing initial wild seeds
const MUSICAL_FREQS = [
  65.41, 82.41, 98.0, 110.0, 130.81, 146.83, 164.81, 196.0, 220.0, 261.63,
  293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5,
  1318.5, 1567.98,
] as const;

function round(val: number, decimals = 3): number {
  const m = Math.pow(10, decimals);
  return Math.round(val * m) / m;
}

function jitterLinear(val: number, min: number, max: number, strength: number, rng: SeededRNG): number {
  const span = max - min;
  const delta = rng.gaussian() * span * 0.22 * strength;
  return round(clamp(val + delta, min, max), 4);
}

function jitterLog(val: number, min: number, max: number, strength: number, rng: SeededRNG): number {
  const safeVal = clamp(val, min, max);
  const factor = Math.pow(2, rng.gaussian() * 0.65 * strength);
  return round(clamp(safeVal * factor, min, max), 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpLog(a: number, b: number, t: number, min: number, max: number): number {
  const sa = clamp(a, min, max);
  const sb = clamp(b, min, max);
  return round(clamp(sa * Math.pow(sb / sa, t), min, max), 3);
}

/**
 * Creates a random sound-producing leaf node (`osc` or `noise`).
 */
export function createRandomLeaf(rng: SeededRNG): DspNode {
  if (rng.chance(0.8)) {
    const base = rng.pick(MUSICAL_FREQS);
    const freq = round(clamp(base * Math.pow(2, rng.range(-0.15, 0.15)), 40, 2400), 2);
    return {
      id: createId('n', rng),
      type: 'osc',
      wave: rng.pick(OSC_WAVES),
      freq,
      detune: round(rng.range(-24, 24), 1),
    };
  }
  return {
    id: createId('n', rng),
    type: 'noise',
    color: rng.pick(NOISE_COLORS),
    seed: rng.int(1, 99999),
  };
}

/**
 * Wraps an existing child node in a newly synthesized DSP operator node.
 */
export function wrapWithRandomOperator(child: DspNode, rng: SeededRNG, allowBinary = true): DspNode {
  const unaryTypes = [
    'filter',
    'pitchSweep',
    'wavefold',
    'bitcrush',
    'delay',
    'lfoAmp',
    'env',
  ] as const;
  const binaryTypes = ['fm', 'mix', 'ringMod'] as const;

  const useBinary = allowBinary && rng.chance(0.32);
  if (useBinary) {
    const op = rng.pick(binaryTypes);
    const companion = createRandomLeaf(rng);
    if (op === 'fm') {
      return {
        id: createId('n', rng),
        type: 'fm',
        carrier: child,
        modulator: companion,
        index: round(rng.range(0.6, 5.5), 2),
      };
    }
    if (op === 'mix') {
      return {
        id: createId('n', rng),
        type: 'mix',
        left: child,
        right: companion,
        balance: round(rng.range(0.2, 0.8), 2),
      };
    }
    return {
      id: createId('n', rng),
      type: 'ringMod',
      left: child,
      right: companion,
    };
  }

  const op = rng.pick(unaryTypes);
  switch (op) {
    case 'filter': {
      const cutoff = round(rng.range(180, 6200), 1);
      const hasSweep = rng.chance(0.65);
      return {
        id: createId('n', rng),
        type: 'filter',
        child,
        mode: rng.pick(FILTER_MODES),
        cutoff,
        q: round(rng.range(0.8, 6.5), 2),
        ...(hasSweep ? { sweepTo: round(rng.range(140, 7200), 1) } : {}),
      };
    }
    case 'pitchSweep':
      return {
        id: createId('n', rng),
        type: 'pitchSweep',
        child,
        startMult: round(rng.range(0.45, 3.8), 2),
        endMult: round(rng.range(0.25, 2.2), 2),
        curve: round(rng.range(0.25, 2.2), 2),
      };
    case 'wavefold':
      return {
        id: createId('n', rng),
        type: 'wavefold',
        child,
        drive: round(rng.range(1.4, 5.5), 2),
      };
    case 'bitcrush':
      return {
        id: createId('n', rng),
        type: 'bitcrush',
        child,
        bits: round(rng.range(3.5, 11), 1),
        downsample: rng.int(1, 14),
      };
    case 'delay':
      return {
        id: createId('n', rng),
        type: 'delay',
        child,
        timeSec: round(rng.range(0.025, 0.24), 3),
        feedback: round(rng.range(0.18, 0.65), 2),
        wet: round(rng.range(0.2, 0.55), 2),
      };
    case 'lfoAmp':
      return {
        id: createId('n', rng),
        type: 'lfoAmp',
        child,
        rateHz: round(rng.range(2.0, 26.0), 1),
        depth: round(rng.range(0.2, 0.85), 2),
      };
    case 'env':
      return {
        id: createId('n', rng),
        type: 'env',
        child,
        attack: round(rng.range(0.003, 0.16), 3),
        decay: round(rng.range(0.06, 0.45), 3),
        sustain: round(rng.range(0.1, 0.7), 2),
        release: round(rng.range(0.08, 0.55), 3),
      };
  }
}

/**
 * Generates a musical random DSP subtree bounded by `maxDepth`.
 */
export function createRandomSubtree(rng: SeededRNG, maxDepth: number): DspNode {
  if (maxDepth <= 1 || rng.chance(0.28)) {
    return createRandomLeaf(rng);
  }
  const child = createRandomSubtree(rng, maxDepth - 1);
  return wrapWithRandomOperator(child, rng, maxDepth >= 2);
}

/**
 * Creates a complete wild procedural sound creature guaranteed to have a clean envelope.
 */
export function createWildGenome(
  rng: SeededRNG,
  generation = 0,
  complexity = 0.55,
  durationOverride?: number,
): Genome {
  const depth = Math.max(2, Math.round(2 + complexity * 3));
  const core = createRandomSubtree(rng, depth);
  const duration = round(durationOverride ?? rng.range(0.42, 1.45), 2);
  const root: DspNode =
    core.type === 'env'
      ? core
      : {
          id: createId('n', rng),
          type: 'env',
          child: core,
          attack: round(rng.range(0.003, Math.min(0.25, duration * 0.25)), 3),
          decay: round(rng.range(0.06, Math.min(0.45, duration * 0.45)), 3),
          sustain: round(rng.range(0.12, 0.68), 2),
          release: round(rng.range(0.08, Math.min(0.55, duration * 0.5)), 3),
        };

  return {
    id: createId('gen', rng),
    name: generateCreatureName(rng),
    generation,
    parentIds: [],
    duration,
    seed: rng.int(1, 0x7fffffff),
    root,
  };
}

/**
 * Mutates parameters of a single UNLOCKED node in place on a cloned node.
 */
function mutateNodeParameters(node: DspNode, strength: number, rng: SeededRNG): DspNode {
  const next = cloneAst(node);
  switch (next.type) {
    case 'osc':
      if (rng.chance(0.26 * strength + 0.08)) {
        next.wave = rng.pick(OSC_WAVES);
      }
      if (rng.chance(0.75)) {
        next.freq = jitterLog(next.freq, 35, 3600, strength, rng);
      }
      if (rng.chance(0.55)) {
        next.detune = round(jitterLinear(next.detune, -80, 80, strength, rng), 1);
      }
      return next;

    case 'noise':
      if (rng.chance(0.35 * strength + 0.1)) {
        next.color = rng.pick(NOISE_COLORS);
      }
      if (rng.chance(0.7)) {
        next.seed = rng.int(1, 99999);
      }
      return next;

    case 'pitchSweep':
      next.startMult = jitterLog(next.startMult, 0.18, 7.5, strength, rng);
      next.endMult = jitterLog(next.endMult, 0.12, 5.0, strength, rng);
      next.curve = jitterLog(next.curve, 0.15, 3.8, strength * 0.8, rng);
      return next;

    case 'fm':
      next.index = jitterLog(Math.max(0.2, next.index), 0.15, 11.0, strength, rng);
      return next;

    case 'env':
      next.attack = jitterLog(Math.max(0.002, next.attack), 0.001, 0.8, strength * 0.8, rng);
      next.decay = jitterLog(Math.max(0.01, next.decay), 0.01, 1.2, strength * 0.8, rng);
      next.sustain = round(jitterLinear(next.sustain, 0.04, 0.95, strength, rng), 3);
      next.release = jitterLog(Math.max(0.015, next.release), 0.015, 1.4, strength * 0.8, rng);
      return next;

    case 'filter':
      if (rng.chance(0.25 * strength + 0.05)) {
        next.mode = rng.pick(FILTER_MODES);
      }
      next.cutoff = jitterLog(next.cutoff, 80, 12000, strength, rng);
      next.q = jitterLog(next.q, 0.5, 11.0, strength * 0.75, rng);
      if (next.sweepTo !== undefined) {
        if (rng.chance(0.12 * strength)) {
          delete next.sweepTo;
        } else {
          next.sweepTo = jitterLog(next.sweepTo, 80, 12000, strength, rng);
        }
      } else if (rng.chance(0.25 * strength)) {
        next.sweepTo = round(rng.range(160, 7500), 1);
      }
      return next;

    case 'mix':
      next.balance = round(jitterLinear(next.balance, 0.08, 0.92, strength, rng), 3);
      return next;

    case 'ringMod':
      return next;

    case 'wavefold':
      next.drive = jitterLog(next.drive, 1.05, 9.5, strength, rng);
      return next;

    case 'bitcrush':
      next.bits = round(jitterLinear(next.bits, 2.0, 14.0, strength, rng), 1);
      next.downsample = Math.max(
        1,
        Math.round(jitterLog(Math.max(1, next.downsample), 1, 24, strength, rng)),
      );
      return next;

    case 'delay':
      next.timeSec = jitterLog(next.timeSec, 0.008, 0.42, strength * 0.85, rng);
      next.feedback = round(jitterLinear(next.feedback, 0.05, 0.78, strength, rng), 3);
      next.wet = round(jitterLinear(next.wet, 0.08, 0.85, strength, rng), 3);
      return next;

    case 'lfoAmp':
      next.rateHz = jitterLog(next.rateHz, 0.6, 36.0, strength, rng);
      next.depth = round(jitterLinear(next.depth, 0.08, 0.95, strength, rng), 3);
      return next;
  }
}

/**
 * Interpolates numeric genes of an unlocked node toward a same-typed donor node.
 */
function interpolateNodeParams(base: DspNode, donor: DspNode, t: number): DspNode {
  if (base.type !== donor.type || base.locked) return base;
  const next = cloneAst(base);
  switch (next.type) {
    case 'osc': {
      const d = donor as typeof next;
      next.freq = lerpLog(next.freq, d.freq, t, 35, 3600);
      next.detune = round(lerp(next.detune, d.detune, t), 1);
      return next;
    }
    case 'pitchSweep': {
      const d = donor as typeof next;
      next.startMult = lerpLog(next.startMult, d.startMult, t, 0.15, 8);
      next.endMult = lerpLog(next.endMult, d.endMult, t, 0.1, 6);
      next.curve = lerpLog(next.curve, d.curve, t, 0.15, 4);
      return next;
    }
    case 'fm': {
      const d = donor as typeof next;
      next.index = lerpLog(Math.max(0.15, next.index), Math.max(0.15, d.index), t, 0.15, 12);
      return next;
    }
    case 'env': {
      const d = donor as typeof next;
      next.attack = lerpLog(next.attack, d.attack, t, 0.001, 0.9);
      next.decay = lerpLog(next.decay, d.decay, t, 0.01, 1.3);
      next.sustain = round(lerp(next.sustain, d.sustain, t), 3);
      next.release = lerpLog(next.release, d.release, t, 0.015, 1.5);
      return next;
    }
    case 'filter': {
      const d = donor as typeof next;
      next.cutoff = lerpLog(next.cutoff, d.cutoff, t, 70, 12000);
      next.q = lerpLog(next.q, d.q, t, 0.5, 12);
      if (next.sweepTo !== undefined && d.sweepTo !== undefined) {
        next.sweepTo = lerpLog(next.sweepTo, d.sweepTo, t, 70, 12000);
      }
      return next;
    }
    case 'mix': {
      const d = donor as typeof next;
      next.balance = round(lerp(next.balance, d.balance, t), 3);
      return next;
    }
    case 'wavefold': {
      const d = donor as typeof next;
      next.drive = lerpLog(next.drive, d.drive, t, 1.05, 10);
      return next;
    }
    case 'bitcrush': {
      const d = donor as typeof next;
      next.bits = round(lerp(next.bits, d.bits, t), 1);
      next.downsample = Math.max(1, Math.round(lerp(next.downsample, d.downsample, t)));
      return next;
    }
    case 'delay': {
      const d = donor as typeof next;
      next.timeSec = lerpLog(next.timeSec, d.timeSec, t, 0.008, 0.45);
      next.feedback = round(lerp(next.feedback, d.feedback, t), 3);
      next.wet = round(lerp(next.wet, d.wet, t), 3);
      return next;
    }
    case 'lfoAmp': {
      const d = donor as typeof next;
      next.rateHz = lerpLog(next.rateHz, d.rateHz, t, 0.5, 40);
      next.depth = round(lerp(next.depth, d.depth, t), 3);
      return next;
    }
    default:
      return next;
  }
}

/**
 * Mutates a Genome using parametric jitter, categorical flips, subtree wrapping,
 * subtree pruning (parsimony pressure), and occasional subtree replacement.
 * STRICT INVARIANT: Every `locked: true` node and its entire subtree are preserved verbatim.
 */
export function mutate(
  genome: Genome,
  options: EvolutionOptions,
  rng: SeededRNG,
): Genome {
  const rate = clamp(options.rate, 0.01, 1.0);
  const complexity = clamp(options.complexity, 0.1, 1.0);
  const maxDepth = Math.round(3 + complexity * 4); // 3 .. 7
  const maxNodes = Math.round(6 + complexity * 14); // 6 .. 20

  let root = cloneAst(genome.root);
  let mutatedCount = 0;

  // 1. Parametric & categorical mutations on unlocked nodes
  const initialRecords = collectNodes(root);
  const unlockedRecords = initialRecords.filter((r) => !r.lockedInAncestry);

  for (const rec of unlockedRecords) {
    if (rng.chance(0.28 + rate * 0.55)) {
      root = updateNodeById(root, rec.node.id, (n) => mutateNodeParameters(n, rate, rng));
      mutatedCount++;
    }
  }

  // 2. Structural wrap (growth) — strictly skips locked nodes and descendants of locks
  const wrapProb = rate * (0.2 + complexity * 0.45);
  if (
    astDepth(root) < maxDepth &&
    astSize(root) < maxNodes &&
    rng.chance(wrapProb)
  ) {
    const candidates = collectNodes(root).filter((r) => !r.lockedInAncestry);
    if (candidates.length > 0) {
      const target = rng.pick(candidates);
      const wrapped = wrapWithRandomOperator(
        cloneAst(target.node),
        rng,
        astSize(root) + 2 <= maxNodes,
      );
      root = replaceNodeById(root, target.node.id, wrapped);
      mutatedCount++;
    }
  }

  // 3. Structural prune (parsimony pressure against bloat) — NEVER drops any locked subtree
  const bloatFactor = astSize(root) > maxNodes * 0.75 ? 0.55 : 0.18;
  const pruneProb = rate * bloatFactor * (1.15 - complexity * 0.5);
  if (astSize(root) > 3 && rng.chance(pruneProb)) {
    const prunable = collectNodes(root).filter((r) => {
      if (r.lockedInAncestry) return false;
      const slots = getChildSlots(r.node);
      if (slots.length === 0) return false;
      // Keep at least one child whose discarded siblings contain NO locked subtrees
      return slots.some((_, keepIdx) =>
        slots.every((other, idx) => idx === keepIdx || !hasLockedSubtree(other.child)),
      );
    });

    if (prunable.length > 0) {
      const target = rng.pick(prunable);
      const slots = getChildSlots(target.node);
      const safeChildren = slots.filter((_, keepIdx) =>
        slots.every((other, idx) => idx === keepIdx || !hasLockedSubtree(other.child)),
      );
      if (safeChildren.length > 0) {
        const promoted = rng.pick(safeChildren).child;
        root = replaceNodeById(root, target.node.id, promoted);
        mutatedCount++;
      }
    }
  }

  // 4. Subtree replacement — ONLY on nodes with NO lock in ancestry AND NO lock in descendants
  if (rng.chance(rate * 0.22)) {
    const replaceable = collectNodes(root).filter(
      (r) => !r.lockedInAncestry && !hasLockedSubtree(r.node) && r.depth > 0,
    );
    if (replaceable.length > 0) {
      const target = rng.pick(replaceable);
      const remainDepth = Math.max(1, maxDepth - target.depth);
      const fresh = createRandomSubtree(rng, Math.min(2, remainDepth));
      root = replaceNodeById(root, target.node.id, fresh);
      mutatedCount++;
    }
  }

  // 5. Guarantee at least one audible parameter change if any unlocked node exists
  if (mutatedCount === 0) {
    const fallback = collectNodes(root).filter((r) => !r.lockedInAncestry);
    if (fallback.length > 0) {
      const chosen = rng.pick(fallback);
      root = updateNodeById(root, chosen.node.id, (n) =>
        mutateNodeParameters(n, Math.max(0.35, rate), rng),
      );
    }
  }

  const nextDuration =
    options.duration !== undefined
      ? round(clamp(options.duration, 0.15, 4.0), 2)
      : root.locked
        ? genome.duration
        : round(
            clamp(genome.duration * Math.pow(2, rng.gaussian() * 0.12 * rate), 0.22, 2.8),
            2,
          );

  return {
    id: createId('gen', rng),
    name: generateCreatureName(rng),
    generation: genome.generation + 1,
    parentIds: [genome.id],
    duration: nextDuration,
    seed: rng.int(1, 0x7fffffff),
    root,
  };
}

/**
 * Sexual AST crossover + numeric gene interpolation between Parent A and Parent B.
 * STRICT INVARIANT: Every `locked: true` subtree in Parent A is preserved verbatim.
 * If Parent B also has locked subtrees, crossover prioritizes donating them into unlocked slots.
 */
export function crossover(parentA: Genome, parentB: Genome, rng: SeededRNG): Genome {
  let root = cloneAst(parentA.root);

  // If Parent A's root itself is locked, the entire AST is frozen
  if (!root.locked) {
    // 1. Subtree crossover into an unlocked, lock-free slot in Parent A
    const swapTargets = collectNodes(root).filter(
      (r) => !r.lockedInAncestry && !hasLockedSubtree(r.node) && r.depth > 0,
    );

    if (swapTargets.length > 0) {
      const target = rng.pick(swapTargets);
      const lockedDonorsB = collectLockedRoots(parentB.root);
      const allDonorsB = collectNodes(parentB.root).filter(
        (r) => astSize(r.node) <= 10,
      );

      let donor: DspNode | null = null;
      if (lockedDonorsB.length > 0 && rng.chance(0.85)) {
        donor = cloneAst(rng.pick(lockedDonorsB));
      } else if (allDonorsB.length > 0) {
        donor = cloneAst(rng.pick(allDonorsB).node);
      }

      if (donor) {
        // Assign fresh IDs to unlocked donated nodes to avoid ID collisions
        const cleanDonor = reassignIds(donor, () => createId('n', rng), true);
        root = replaceNodeById(root, target.node.id, cleanDonor);
      }
    } else if (astSize(root) <= 16) {
      // Every non-root node lies on the path to a lock; safely crossbreed via top-level mix
      const lockedDonorsB = collectLockedRoots(parentB.root);
      const donorSource =
        lockedDonorsB.length > 0
          ? cloneAst(rng.pick(lockedDonorsB))
          : cloneAst(parentB.root);
      const cleanDonor = reassignIds(donorSource, () => createId('n', rng), true);
      root = {
        id: createId('n', rng),
        type: 'mix',
        left: root,
        right: cleanDonor,
        balance: round(rng.range(0.3, 0.7), 2),
      };
    }

    // 2. Numeric gene interpolation on unlocked matching-type nodes
    const bNodesByType = new Map<string, DspNode[]>();
    for (const rec of collectNodes(parentB.root)) {
      const list = bNodesByType.get(rec.node.type) ?? [];
      list.push(rec.node);
      bNodesByType.set(rec.node.type, list);
    }

    for (const rec of collectNodes(root)) {
      if (rec.lockedInAncestry) continue;
      const matches = bNodesByType.get(rec.node.type);
      if (matches && matches.length > 0 && rng.chance(0.65)) {
        const donor = rng.pick(matches);
        const blend = rng.range(0.2, 0.8);
        root = updateNodeById(root, rec.node.id, (n) => interpolateNodeParams(n, donor, blend));
      }
    }
  }

  // Reassign unlocked node IDs so siblings never share colliding IDs (keep locked IDs intact)
  root = reassignIds(root, () => createId('n', rng), true);

  const duration = root.locked
    ? parentA.duration
    : round(lerp(parentA.duration, parentB.duration, rng.range(0.25, 0.75)), 2);

  return {
    id: createId('gen', rng),
    name: generateCreatureName(rng),
    generation: Math.max(parentA.generation, parentB.generation) + 1,
    parentIds: [parentA.id, parentB.id],
    duration,
    seed: rng.int(1, 0x7fffffff),
    root,
  };
}

/**
 * Breeds a full generation of `count` diverse offspring from 0, 1, or 2+ selected parents.
 */
export function breedGeneration(
  parents: readonly Genome[],
  count: number,
  generation: number,
  options: EvolutionOptions,
  rng: SeededRNG,
): Genome[] {
  const safeCount = Math.max(1, Math.round(count));
  const offspring: Genome[] = [];
  const usedNames = new Set<string>();

  const uniqueName = (): string => {
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = generateCreatureName(rng);
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
    const fallback = `${generateCreatureName(rng)}${offspring.length}`;
    usedNames.add(fallback);
    return fallback;
  };

  if (parents.length === 0) {
    for (let i = 0; i < safeCount; i++) {
      const wild = createWildGenome(rng, generation, options.complexity, options.duration);
      wild.name = uniqueName();
      offspring.push(wild);
    }
    return offspring;
  }

  for (let i = 0; i < safeCount; i++) {
    // Spread mutation intensities across the arena from subtle to adventurous
    const spread = safeCount === 1 ? 1.0 : 0.55 + (i / (safeCount - 1)) * 0.8;
    const slotOptions: EvolutionOptions = {
      rate: clamp(options.rate * spread, 0.05, 1.0),
      complexity: options.complexity,
      ...(options.duration !== undefined ? { duration: options.duration } : {}),
    };

    if (parents.length === 1) {
      const base = cloneGenome(parents[0]);
      const child = mutate(base, slotOptions, rng);
      child.generation = generation;
      child.parentIds = [parents[0].id];
      child.name = uniqueName();
      offspring.push(child);
    } else {
      // Alternate primary/secondary parent roles so both parents' skeletons get explored
      const pA = parents[i % parents.length];
      const pB = parents[(i + 1) % parents.length];
      const hybrid = crossover(pA, pB, rng);
      const child = mutate(hybrid, { ...slotOptions, rate: clamp(slotOptions.rate * 0.85, 0.05, 1.0) }, rng);
      child.generation = generation;
      child.parentIds = [pA.id, pB.id];
      child.name = uniqueName();
      offspring.push(child);
    }
  }

  return offspring;
}
