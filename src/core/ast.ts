/**
 * Symbolic DSP Abstract Syntax Tree (AST) types and pure immutable tree utilities.
 */

export type OscWave = 'sine' | 'saw' | 'square' | 'tri';
export type NoiseColor = 'white' | 'pink';
export type FilterMode = 'lowpass' | 'highpass' | 'bandpass';

export interface BaseDspNode {
  id: string;
  locked?: boolean;
}

export interface OscNode extends BaseDspNode {
  type: 'osc';
  wave: OscWave;
  freq: number;
  detune: number;
}

export interface NoiseNode extends BaseDspNode {
  type: 'noise';
  color: NoiseColor;
  seed: number;
}

export interface PitchSweepNode extends BaseDspNode {
  type: 'pitchSweep';
  child: DspNode;
  startMult: number;
  endMult: number;
  curve: number;
}

export interface FmNode extends BaseDspNode {
  type: 'fm';
  carrier: DspNode;
  modulator: DspNode;
  index: number;
}

export interface EnvNode extends BaseDspNode {
  type: 'env';
  child: DspNode;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface FilterNode extends BaseDspNode {
  type: 'filter';
  child: DspNode;
  mode: FilterMode;
  cutoff: number;
  q: number;
  sweepTo?: number;
}

export interface MixNode extends BaseDspNode {
  type: 'mix';
  left: DspNode;
  right: DspNode;
  balance: number;
}

export interface RingModNode extends BaseDspNode {
  type: 'ringMod';
  left: DspNode;
  right: DspNode;
}

export interface WavefoldNode extends BaseDspNode {
  type: 'wavefold';
  child: DspNode;
  drive: number;
}

export interface BitcrushNode extends BaseDspNode {
  type: 'bitcrush';
  child: DspNode;
  bits: number;
  downsample: number;
}

export interface DelayNode extends BaseDspNode {
  type: 'delay';
  child: DspNode;
  timeSec: number;
  feedback: number;
  wet: number;
}

export interface LfoAmpNode extends BaseDspNode {
  type: 'lfoAmp';
  child: DspNode;
  rateHz: number;
  depth: number;
}

export type DspNode =
  | OscNode
  | NoiseNode
  | PitchSweepNode
  | FmNode
  | EnvNode
  | FilterNode
  | MixNode
  | RingModNode
  | WavefoldNode
  | BitcrushNode
  | DelayNode
  | LfoAmpNode;

export type DspNodeType = DspNode['type'];

export type ChildSlot = 'child' | 'left' | 'right' | 'carrier' | 'modulator';

export interface Genome {
  id: string;
  name: string;
  generation: number;
  parentIds: string[];
  duration: number;
  seed: number;
  archetype?: string;
  root: DspNode;
}

export interface NodeRecord {
  node: DspNode;
  parentId: string | null;
  slot: ChildSlot | null;
  depth: number;
  /** True if this node OR any of its ancestors has `locked: true`. */
  lockedInAncestry: boolean;
}

/**
 * Returns direct child slots and nodes for any AST node.
 */
export function getChildSlots(node: DspNode): Array<{ slot: ChildSlot; child: DspNode }> {
  switch (node.type) {
    case 'osc':
    case 'noise':
      return [];
    case 'pitchSweep':
    case 'env':
    case 'filter':
    case 'wavefold':
    case 'bitcrush':
    case 'delay':
    case 'lfoAmp':
      return [{ slot: 'child', child: node.child }];
    case 'mix':
    case 'ringMod':
      return [
        { slot: 'left', child: node.left },
        { slot: 'right', child: node.right },
      ];
    case 'fm':
      return [
        { slot: 'carrier', child: node.carrier },
        { slot: 'modulator', child: node.modulator },
      ];
  }
}

/**
 * Deep immutable clone of a DSP AST node and all its descendants.
 */
export function cloneAst<T extends DspNode>(node: T): T {
  const lockedProp = node.locked ? { locked: true } : {};
  switch (node.type) {
    case 'osc':
      return {
        id: node.id,
        type: 'osc',
        wave: node.wave,
        freq: node.freq,
        detune: node.detune,
        ...lockedProp,
      } as T;
    case 'noise':
      return {
        id: node.id,
        type: 'noise',
        color: node.color,
        seed: node.seed,
        ...lockedProp,
      } as T;
    case 'pitchSweep':
      return {
        id: node.id,
        type: 'pitchSweep',
        child: cloneAst(node.child),
        startMult: node.startMult,
        endMult: node.endMult,
        curve: node.curve,
        ...lockedProp,
      } as T;
    case 'fm':
      return {
        id: node.id,
        type: 'fm',
        carrier: cloneAst(node.carrier),
        modulator: cloneAst(node.modulator),
        index: node.index,
        ...lockedProp,
      } as T;
    case 'env':
      return {
        id: node.id,
        type: 'env',
        child: cloneAst(node.child),
        attack: node.attack,
        decay: node.decay,
        sustain: node.sustain,
        release: node.release,
        ...lockedProp,
      } as T;
    case 'filter': {
      const cloned: FilterNode = {
        id: node.id,
        type: 'filter',
        child: cloneAst(node.child),
        mode: node.mode,
        cutoff: node.cutoff,
        q: node.q,
        ...lockedProp,
      };
      if (node.sweepTo !== undefined) {
        cloned.sweepTo = node.sweepTo;
      }
      return cloned as T;
    }
    case 'mix':
      return {
        id: node.id,
        type: 'mix',
        left: cloneAst(node.left),
        right: cloneAst(node.right),
        balance: node.balance,
        ...lockedProp,
      } as T;
    case 'ringMod':
      return {
        id: node.id,
        type: 'ringMod',
        left: cloneAst(node.left),
        right: cloneAst(node.right),
        ...lockedProp,
      } as T;
    case 'wavefold':
      return {
        id: node.id,
        type: 'wavefold',
        child: cloneAst(node.child),
        drive: node.drive,
        ...lockedProp,
      } as T;
    case 'bitcrush':
      return {
        id: node.id,
        type: 'bitcrush',
        child: cloneAst(node.child),
        bits: node.bits,
        downsample: node.downsample,
        ...lockedProp,
      } as T;
    case 'delay':
      return {
        id: node.id,
        type: 'delay',
        child: cloneAst(node.child),
        timeSec: node.timeSec,
        feedback: node.feedback,
        wet: node.wet,
        ...lockedProp,
      } as T;
    case 'lfoAmp':
      return {
        id: node.id,
        type: 'lfoAmp',
        child: cloneAst(node.child),
        rateHz: node.rateHz,
        depth: node.depth,
        ...lockedProp,
      } as T;
  }
}

/**
 * Deep clone of a complete Genome.
 */
export function cloneGenome(genome: Genome): Genome {
  return {
    id: genome.id,
    name: genome.name,
    generation: genome.generation,
    parentIds: [...genome.parentIds],
    duration: genome.duration,
    seed: genome.seed,
    ...(genome.archetype !== undefined ? { archetype: genome.archetype } : {}),
    root: cloneAst(genome.root),
  };
}

/**
 * Traverses the AST in pre-order and returns structured records for every node.
 */
export function collectNodes(root: DspNode): NodeRecord[] {
  const result: NodeRecord[] = [];
  const walk = (
    node: DspNode,
    parentId: string | null,
    slot: ChildSlot | null,
    depth: number,
    ancestorLocked: boolean,
  ): void => {
    const lockedInAncestry = ancestorLocked || Boolean(node.locked);
    result.push({ node, parentId, slot, depth, lockedInAncestry });
    for (const entry of getChildSlots(node)) {
      walk(entry.child, node.id, entry.slot, depth + 1, lockedInAncestry);
    }
  };
  walk(root, null, null, 0, false);
  return result;
}

/**
 * Finds a node by its unique ID or returns null.
 */
export function findNodeById(root: DspNode, targetId: string): DspNode | null {
  if (root.id === targetId) return root;
  for (const { child } of getChildSlots(root)) {
    const found = findNodeById(child, targetId);
    if (found) return found;
  }
  return null;
}

/**
 * Immutably maps a child replacement helper over a node's children.
 */
function mapChildren(node: DspNode, fn: (child: DspNode) => DspNode): DspNode {
  switch (node.type) {
    case 'osc':
    case 'noise':
      return cloneAst(node);
    case 'pitchSweep':
      return { ...node, child: fn(node.child) };
    case 'env':
      return { ...node, child: fn(node.child) };
    case 'filter':
      return { ...node, child: fn(node.child) };
    case 'wavefold':
      return { ...node, child: fn(node.child) };
    case 'bitcrush':
      return { ...node, child: fn(node.child) };
    case 'delay':
      return { ...node, child: fn(node.child) };
    case 'lfoAmp':
      return { ...node, child: fn(node.child) };
    case 'mix':
      return { ...node, left: fn(node.left), right: fn(node.right) };
    case 'ringMod':
      return { ...node, left: fn(node.left), right: fn(node.right) };
    case 'fm':
      return { ...node, carrier: fn(node.carrier), modulator: fn(node.modulator) };
  }
}

/**
 * Immutably replaces the node matching `targetId` with `replacement`.
 */
export function replaceNodeById(root: DspNode, targetId: string, replacement: DspNode): DspNode {
  if (root.id === targetId) {
    return cloneAst(replacement);
  }
  return mapChildren(root, (child) => replaceNodeById(child, targetId, replacement));
}

/**
 * Immutably transforms the node matching `targetId` using `updater`.
 */
export function updateNodeById(
  root: DspNode,
  targetId: string,
  updater: (node: DspNode) => DspNode,
): DspNode {
  if (root.id === targetId) {
    return cloneAst(updater(cloneAst(root)));
  }
  return mapChildren(root, (child) => updateNodeById(child, targetId, updater));
}

/**
 * Immutably toggles the `locked` flag on the node with `targetId`.
 */
export function toggleLock(root: DspNode, targetId: string): DspNode {
  return updateNodeById(root, targetId, (node) => {
    const next = cloneAst(node);
    if (next.locked) {
      delete next.locked;
    } else {
      next.locked = true;
    }
    return next;
  });
}

/**
 * Computes the maximum depth (1 for a leaf node).
 */
export function astDepth(node: DspNode): number {
  const children = getChildSlots(node);
  if (children.length === 0) return 1;
  let maxChild = 0;
  for (const { child } of children) {
    const d = astDepth(child);
    if (d > maxChild) maxChild = d;
  }
  return 1 + maxChild;
}

/**
 * Computes total number of AST nodes in the subtree.
 */
export function astSize(node: DspNode): number {
  let count = 1;
  for (const { child } of getChildSlots(node)) {
    count += astSize(child);
  }
  return count;
}

/**
 * Returns true if `node` or ANY descendant has `locked === true`.
 */
export function hasLockedSubtree(node: DspNode): boolean {
  if (node.locked) return true;
  for (const { child } of getChildSlots(node)) {
    if (hasLockedSubtree(child)) return true;
  }
  return false;
}

/**
 * Returns true if the subtree contains at least one `osc` node.
 */
export function containsOsc(node: DspNode): boolean {
  if (node.type === 'osc') return true;
  for (const { child } of getChildSlots(node)) {
    if (containsOsc(child)) return true;
  }
  return false;
}

/**
 * Collects top-level locked subtrees (does not double-count locks nested inside another lock).
 */
export function collectLockedRoots(node: DspNode): DspNode[] {
  if (node.locked) {
    return [cloneAst(node)];
  }
  const locks: DspNode[] = [];
  for (const { child } of getChildSlots(node)) {
    locks.push(...collectLockedRoots(child));
  }
  return locks;
}

/**
 * Assigns fresh unique IDs to nodes while optionally keeping locked subtrees' IDs intact.
 */
export function reassignIds(
  node: DspNode,
  idGen: () => string,
  preserveLocked = true,
): DspNode {
  if (preserveLocked && node.locked) {
    return cloneAst(node);
  }
  const remapped = mapChildren(node, (child) => reassignIds(child, idGen, preserveLocked));
  remapped.id = idGen();
  return remapped;
}

/**
 * Structural deep equality comparison of two AST nodes, ignoring node IDs if desired.
 */
export function astEquals(a: DspNode, b: DspNode, ignoreIds = false): boolean {
  if (a.type !== b.type) return false;
  if (!ignoreIds && a.id !== b.id) return false;
  if (Boolean(a.locked) !== Boolean(b.locked)) return false;

  switch (a.type) {
    case 'osc': {
      const o = b as OscNode;
      return a.wave === o.wave && a.freq === o.freq && a.detune === o.detune;
    }
    case 'noise': {
      const n = b as NoiseNode;
      return a.color === n.color && a.seed === n.seed;
    }
    case 'pitchSweep': {
      const p = b as PitchSweepNode;
      return (
        a.startMult === p.startMult &&
        a.endMult === p.endMult &&
        a.curve === p.curve &&
        astEquals(a.child, p.child, ignoreIds)
      );
    }
    case 'fm': {
      const f = b as FmNode;
      return (
        a.index === f.index &&
        astEquals(a.carrier, f.carrier, ignoreIds) &&
        astEquals(a.modulator, f.modulator, ignoreIds)
      );
    }
    case 'env': {
      const e = b as EnvNode;
      return (
        a.attack === e.attack &&
        a.decay === e.decay &&
        a.sustain === e.sustain &&
        a.release === e.release &&
        astEquals(a.child, e.child, ignoreIds)
      );
    }
    case 'filter': {
      const fl = b as FilterNode;
      return (
        a.mode === fl.mode &&
        a.cutoff === fl.cutoff &&
        a.q === fl.q &&
        a.sweepTo === fl.sweepTo &&
        astEquals(a.child, fl.child, ignoreIds)
      );
    }
    case 'mix': {
      const m = b as MixNode;
      return (
        a.balance === m.balance &&
        astEquals(a.left, m.left, ignoreIds) &&
        astEquals(a.right, m.right, ignoreIds)
      );
    }
    case 'ringMod': {
      const r = b as RingModNode;
      return astEquals(a.left, r.left, ignoreIds) && astEquals(a.right, r.right, ignoreIds);
    }
    case 'wavefold': {
      const w = b as WavefoldNode;
      return a.drive === w.drive && astEquals(a.child, w.child, ignoreIds);
    }
    case 'bitcrush': {
      const bc = b as BitcrushNode;
      return (
        a.bits === bc.bits &&
        a.downsample === bc.downsample &&
        astEquals(a.child, bc.child, ignoreIds)
      );
    }
    case 'delay': {
      const d = b as DelayNode;
      return (
        a.timeSec === d.timeSec &&
        a.feedback === d.feedback &&
        a.wet === d.wet &&
        astEquals(a.child, d.child, ignoreIds)
      );
    }
    case 'lfoAmp': {
      const l = b as LfoAmpNode;
      return (
        a.rateHz === l.rateHz &&
        a.depth === l.depth &&
        astEquals(a.child, l.child, ignoreIds)
      );
    }
  }
}

/**
 * Checks whether `target` subtree exists verbatim somewhere inside `root`.
 */
export function containsExactSubtree(root: DspNode, target: DspNode, ignoreIds = false): boolean {
  if (astEquals(root, target, ignoreIds)) return true;
  for (const { child } of getChildSlots(root)) {
    if (containsExactSubtree(child, target, ignoreIds)) return true;
  }
  return false;
}

function fmtHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(2)}kHz` : `${Math.round(hz)}Hz`;
}

function fmtMs(sec: number): string {
  return sec < 1 ? `${Math.round(sec * 1000)}ms` : `${sec.toFixed(2)}s`;
}

/**
 * Returns a concise telemetry label describing an AST node and its key parameters.
 */
export function describeNode(node: DspNode): string {
  switch (node.type) {
    case 'osc': {
      const det = Math.round(node.detune);
      const detStr = det === 0 ? '' : ` (${det > 0 ? '+' : ''}${det}¢)`;
      return `OSC ${node.wave} ${fmtHz(node.freq)}${detStr}`;
    }
    case 'noise':
      return `NOISE ${node.color} #${node.seed % 10000}`;
    case 'pitchSweep':
      return `SWEEP ${node.startMult.toFixed(2)}×→${node.endMult.toFixed(2)}× c=${node.curve.toFixed(2)}`;
    case 'fm':
      return `FM idx=${node.index.toFixed(2)}`;
    case 'env':
      return `ENV A:${fmtMs(node.attack)} D:${fmtMs(node.decay)} S:${Math.round(node.sustain * 100)}% R:${fmtMs(node.release)}`;
    case 'filter': {
      const sweep = node.sweepTo !== undefined ? `→${fmtHz(node.sweepTo)}` : '';
      return `FILTER ${node.mode} ${fmtHz(node.cutoff)}${sweep} Q=${node.q.toFixed(1)}`;
    }
    case 'mix':
      return `MIX ${Math.round((1 - node.balance) * 100)}/${Math.round(node.balance * 100)}`;
    case 'ringMod':
      return 'RING MOD (L × R)';
    case 'wavefold':
      return `WAVEFOLD drive=${node.drive.toFixed(2)}×`;
    case 'bitcrush':
      return `BITCRUSH ${node.bits.toFixed(1)}b ÷${Math.round(node.downsample)}`;
    case 'delay':
      return `DELAY ${fmtMs(node.timeSec)} fb=${Math.round(node.feedback * 100)}% wet=${Math.round(node.wet * 100)}%`;
    case 'lfoAmp':
      return `LFO AMP ${node.rateHz.toFixed(1)}Hz depth=${Math.round(node.depth * 100)}%`;
  }
}

const VALID_WAVES = new Set<string>(['sine', 'saw', 'square', 'tri']);
const VALID_NOISE = new Set<string>(['white', 'pink']);
const VALID_FILTERS = new Set<string>(['lowpass', 'highpass', 'bandpass']);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Runtime structural validator for deserialized DSP AST nodes.
 */
export function isValidNode(value: unknown, depth = 0): value is DspNode {
  if (depth > 24 || !value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.length === 0) return false;
  if (obj.locked !== undefined && typeof obj.locked !== 'boolean') return false;

  switch (obj.type) {
    case 'osc':
      return (
        typeof obj.wave === 'string' &&
        VALID_WAVES.has(obj.wave) &&
        isFiniteNum(obj.freq) &&
        isFiniteNum(obj.detune)
      );
    case 'noise':
      return (
        typeof obj.color === 'string' &&
        VALID_NOISE.has(obj.color) &&
        isFiniteNum(obj.seed)
      );
    case 'pitchSweep':
      return (
        isFiniteNum(obj.startMult) &&
        isFiniteNum(obj.endMult) &&
        isFiniteNum(obj.curve) &&
        isValidNode(obj.child, depth + 1)
      );
    case 'fm':
      return (
        isFiniteNum(obj.index) &&
        isValidNode(obj.carrier, depth + 1) &&
        isValidNode(obj.modulator, depth + 1)
      );
    case 'env':
      return (
        isFiniteNum(obj.attack) &&
        isFiniteNum(obj.decay) &&
        isFiniteNum(obj.sustain) &&
        isFiniteNum(obj.release) &&
        isValidNode(obj.child, depth + 1)
      );
    case 'filter':
      return (
        typeof obj.mode === 'string' &&
        VALID_FILTERS.has(obj.mode) &&
        isFiniteNum(obj.cutoff) &&
        isFiniteNum(obj.q) &&
        (obj.sweepTo === undefined || isFiniteNum(obj.sweepTo)) &&
        isValidNode(obj.child, depth + 1)
      );
    case 'mix':
      return (
        isFiniteNum(obj.balance) &&
        isValidNode(obj.left, depth + 1) &&
        isValidNode(obj.right, depth + 1)
      );
    case 'ringMod':
      return isValidNode(obj.left, depth + 1) && isValidNode(obj.right, depth + 1);
    case 'wavefold':
      return isFiniteNum(obj.drive) && isValidNode(obj.child, depth + 1);
    case 'bitcrush':
      return (
        isFiniteNum(obj.bits) &&
        isFiniteNum(obj.downsample) &&
        isValidNode(obj.child, depth + 1)
      );
    case 'delay':
      return (
        isFiniteNum(obj.timeSec) &&
        isFiniteNum(obj.feedback) &&
        isFiniteNum(obj.wet) &&
        isValidNode(obj.child, depth + 1)
      );
    case 'lfoAmp':
      return (
        isFiniteNum(obj.rateHz) &&
        isFiniteNum(obj.depth) &&
        isValidNode(obj.child, depth + 1)
      );
    default:
      return false;
  }
}
