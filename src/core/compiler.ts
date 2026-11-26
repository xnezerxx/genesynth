/**
 * AST-to-Standalone-JS Compiler.
 * Compiles any GeneSynth Genome into a clean, readable, zero-dependency
 * ES module with `export function renderSamples(sampleRate)` and
 * `export function playSound(ctx)` ready to paste into any web game.
 */

import {
  astDepth,
  astSize,
  collectNodes,
  containsOsc,
  describeNode,
  type DspNode,
  type DspNodeType,
  type Genome,
} from './ast.ts';

function num(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return '0';
  const rounded = Number(v.toFixed(digits));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function renderAstOutline(node: DspNode, prefix = '', isLast = true): string[] {
  const branch = prefix === '' ? '' : isLast ? '└─ ' : '├─ ';
  const lockTag = node.locked ? ' [LOCKED]' : '';
  const lines = [` * ${prefix}${branch}${describeNode(node)}${lockTag}`];
  const nextPrefix = prefix + (prefix === '' ? '  ' : isLast ? '   ' : '│  ');

  const children: DspNode[] = [];
  if ('child' in node) children.push(node.child);
  if ('left' in node) children.push(node.left, node.right);
  if ('carrier' in node) children.push(node.carrier, node.modulator);

  children.forEach((child, idx) => {
    lines.push(...renderAstOutline(child, nextPrefix, idx === children.length - 1));
  });
  return lines;
}

const HELPER_SNIPPETS: Record<DspNodeType, string> = {
  osc: `const _wrap = (x) => ((x % 1) + 1) % 1;
const _blep = (t, dt) => {
  if (dt <= 0) return 0;
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
};
const _osc = (wave, freq, detune, c) => {
  const out = new Float32Array(c.len);
  const base = _clamp(freq * Math.pow(2, detune / 1200), 15, c.sr * 0.45);
  let phase = 0;
  for (let i = 0; i < c.len; i++) {
    const f = c.pm ? _clamp(base * c.pm[i], 10, c.sr * 0.45) : base;
    const dt = f / c.sr;
    const p = c.fm ? _wrap(phase + c.fm[i] / (Math.PI * 2)) : phase;
    out[i] = wave === 'sine'
      ? Math.sin(p * Math.PI * 2)
      : wave === 'saw'
        ? 2 * p - 1 - _blep(p, dt)
        : wave === 'square'
          ? (p < 0.5 ? 1 : -1) + _blep(p, dt) - _blep(_wrap(p + 0.5), dt)
          : 4 * Math.abs(p - 0.5) - 1;
    phase = _wrap(phase + dt);
  }
  return out;
};`,

  noise: `const _noise = (color, seed, c) => {
  const out = new Float32Array(c.len);
  let s = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (color === 'white') {
    for (let i = 0; i < c.len; i++) out[i] = next() * 2 - 1;
    return out;
  }
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < c.len; i++) {
    const w = next() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
    b6 = w * 0.115926;
  }
  return out;
};`,

  pitchSweep: `const _sweep = (childFn, startM, endM, curve, hasOsc, c) => {
  const sm = _clamp(startM, 0.08, 12), em = _clamp(endM, 0.05, 12), cv = _clamp(curve, 0.1, 6);
  const ratio = em / sm, pm = new Float32Array(c.len), d = Math.max(1, c.len - 1);
  for (let i = 0; i < c.len; i++) {
    const m = sm * Math.pow(ratio, Math.pow(i / d, cv));
    pm[i] = c.pm ? _clamp(c.pm[i] * m, 0.05, 16) : m;
  }
  if (hasOsc) return childFn({ ...c, pm });
  const src = childFn(c), out = new Float32Array(c.len);
  let pos = 0;
  for (let i = 0; i < c.len; i++) {
    const i0 = Math.floor(pos) % c.len, i1 = (i0 + 1) % c.len, f = pos - Math.floor(pos);
    out[i] = src[i0] * (1 - f) + src[i1] * f;
    pos += _clamp(pm[i], 0.15, 4);
  }
  return out;
};`,

  fm: `const _fm = (carFn, modFn, index, hasOsc, c) => {
  const idx = _clamp(index, 0, 18);
  const mod = modFn({ ...c, fm: null });
  const fm = new Float32Array(c.len);
  for (let i = 0; i < c.len; i++) fm[i] = (c.fm ? c.fm[i] : 0) + mod[i] * idx;
  if (hasOsc) return carFn({ ...c, fm });
  const car = carFn(c), out = new Float32Array(c.len);
  const maxS = Math.min(256, Math.max(8, Math.floor(idx * 18)));
  for (let i = 0; i < c.len; i++) {
    const pos = _clamp(i + mod[i] * maxS, 0, c.len - 1);
    const i0 = Math.floor(pos), i1 = Math.min(c.len - 1, i0 + 1), f = pos - i0;
    out[i] = car[i0] * (1 - f) + car[i1] * f;
  }
  return out;
};`,

  env: `const _env = (src, attack, decay, sustain, release, c) => {
  const out = new Float32Array(c.len);
  const a = _clamp(attack, 0.001, c.dur * 0.85), d = _clamp(decay, 0.004, c.dur * 0.9);
  const s = _clamp(sustain, 0, 1), r = _clamp(release, 0.008, c.dur * 0.85);
  const gate = Math.max(0.004, c.dur - Math.min(r, c.dur * 0.72));
  const rDur = Math.max(0.004, c.dur - gate);
  const lvl = (t) => t < a ? t / a : (t - a < d ? s + (1 - s) * Math.pow(1 - (t - a) / d, 1.8) : s);
  const rStart = lvl(gate);
  for (let i = 0; i < c.len; i++) {
    const t = i / c.sr;
    const g = t < gate ? lvl(t) : rStart * Math.pow(1 - _clamp((t - gate) / rDur, 0, 1), 1.7);
    out[i] = src[i] * g;
  }
  return out;
};`,

  filter: `const _biquad = (mode, cut, q, sr) => {
  const w0 = (Math.PI * 2 * _clamp(cut, 20, sr * 0.44)) / sr;
  const cw = Math.cos(w0), sw = Math.sin(w0), al = sw / (2 * _clamp(q, 0.35, 15));
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
  if (mode === 'lowpass') { b0 = (1 - cw) * 0.5; b1 = 1 - cw; b2 = b0; }
  else if (mode === 'highpass') { b0 = (1 + cw) * 0.5; b1 = -(1 + cw); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
};
const _filter = (src, mode, cutoff, q, sweepTo, c) => {
  const out = new Float32Array(c.len);
  const sCut = _clamp(cutoff, 30, c.sr * 0.44);
  const eCut = sweepTo == null ? sCut : _clamp(sweepTo, 30, c.sr * 0.44);
  const ratio = eCut / sCut, denom = Math.max(1, c.len - 1);
  let z1 = 0, z2 = 0, cf = _biquad(mode, sCut, q, c.sr);
  for (let i = 0; i < c.len; i++) {
    if (eCut !== sCut && (i & 31) === 0) cf = _biquad(mode, sCut * Math.pow(ratio, i / denom), q, c.sr);
    const x = src[i];
    let y = cf.b0 * x + z1;
    z1 = cf.b1 * x - cf.a1 * y + z2;
    z2 = cf.b2 * x - cf.a2 * y;
    if (!Number.isFinite(y) || Math.abs(y) > 32) { y = _clamp(y, -32, 32); z1 = 0; z2 = 0; }
    out[i] = y;
  }
  return out;
};`,

  mix: `const _mix = (l, r, bal) => {
  const out = new Float32Array(l.length), b = _clamp(bal, 0, 1);
  const gl = Math.cos(b * Math.PI * 0.5), gr = Math.sin(b * Math.PI * 0.5);
  for (let i = 0; i < l.length; i++) out[i] = l[i] * gl + r[i] * gr;
  return out;
};`,

  ringMod: `const _ring = (l, r) => {
  const out = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) out[i] = l[i] * r[i];
  return out;
};`,

  wavefold: `const _fold = (src, drive) => {
  const out = new Float32Array(src.length), k = _clamp(drive, 1, 14) * Math.PI * 0.5;
  for (let i = 0; i < src.length; i++) out[i] = Math.sin(src[i] * k);
  return out;
};`,

  bitcrush: `const _crush = (src, bits, ds) => {
  const out = new Float32Array(src.length), lv = Math.pow(2, _clamp(bits, 1.5, 16) - 1);
  const step = Math.max(1, Math.round(_clamp(ds, 1, 48)));
  let held = 0;
  for (let i = 0; i < src.length; i++) {
    if (i % step === 0) held = Math.round(_clamp(src[i], -1.5, 1.5) * lv) / lv;
    out[i] = held;
  }
  return out;
};`,

  delay: `const _delay = (src, timeSec, feedback, wet, c) => {
  const out = new Float32Array(c.len);
  const ds = _clamp(_clamp(timeSec, 0.003, 0.65) * c.sr, 1, c.sr * 0.65);
  const fb = _clamp(feedback, 0, 0.85), w = _clamp(wet, 0, 1);
  const len = Math.ceil(ds) + 4, ring = new Float32Array(len);
  let wi = 0;
  for (let i = 0; i < c.len; i++) {
    const rp = (((wi - ds) % len) + len) % len, i0 = Math.floor(rp), i1 = (i0 + 1) % len, f = rp - i0;
    const del = ring[i0] * (1 - f) + ring[i1] * f;
    ring[wi] = Math.tanh(src[i] + del * fb);
    wi = (wi + 1) % len;
    out[i] = src[i] * (1 - w * 0.5) + del * w;
  }
  return out;
};`,

  lfoAmp: `const _lfo = (src, rateHz, depth, c) => {
  const out = new Float32Array(c.len), r = _clamp(rateHz, 0.1, 60), d = _clamp(depth, 0, 1);
  for (let i = 0; i < c.len; i++) {
    out[i] = src[i] * (1 - d * 0.5 * (1 - Math.sin(Math.PI * 2 * r * (i / c.sr))));
  }
  return out;
};`,
};

function compileExpr(node: DspNode, ctxVar: string, depth = 0): string {
  const pad = '  '.repeat(depth + 2);
  const nextPad = '  '.repeat(depth + 3);
  switch (node.type) {
    case 'osc':
      return `_osc('${node.wave}', ${num(node.freq, 2)}, ${num(node.detune, 1)}, ${ctxVar})`;
    case 'noise':
      return `_noise('${node.color}', ${Math.floor(node.seed)}, ${ctxVar})`;
    case 'pitchSweep': {
      const innerCtx = `c${depth + 1}`;
      const hasOsc = containsOsc(node.child);
      return `_sweep(\n${nextPad}(${innerCtx}) => ${compileExpr(node.child, innerCtx, depth + 1)},\n${nextPad}${num(node.startMult, 3)}, ${num(node.endMult, 3)}, ${num(node.curve, 3)}, ${hasOsc}, ${ctxVar}\n${pad})`;
    }
    case 'fm': {
      const cVar = `c${depth + 1}`;
      const mVar = `m${depth + 1}`;
      const hasOsc = containsOsc(node.carrier);
      return `_fm(\n${nextPad}(${cVar}) => ${compileExpr(node.carrier, cVar, depth + 1)},\n${nextPad}(${mVar}) => ${compileExpr(node.modulator, mVar, depth + 1)},\n${nextPad}${num(node.index, 3)}, ${hasOsc}, ${ctxVar}\n${pad})`;
    }
    case 'env':
      return `_env(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}${num(node.attack, 4)}, ${num(node.decay, 4)}, ${num(node.sustain, 3)}, ${num(node.release, 4)}, ${ctxVar}\n${pad})`;
    case 'filter': {
      const sweepArg = node.sweepTo !== undefined ? num(node.sweepTo, 1) : 'null';
      return `_filter(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}'${node.mode}', ${num(node.cutoff, 1)}, ${num(node.q, 2)}, ${sweepArg}, ${ctxVar}\n${pad})`;
    }
    case 'mix':
      return `_mix(\n${nextPad}${compileExpr(node.left, ctxVar, depth + 1)},\n${nextPad}${compileExpr(node.right, ctxVar, depth + 1)},\n${nextPad}${num(node.balance, 3)}\n${pad})`;
    case 'ringMod':
      return `_ring(\n${nextPad}${compileExpr(node.left, ctxVar, depth + 1)},\n${nextPad}${compileExpr(node.right, ctxVar, depth + 1)}\n${pad})`;
    case 'wavefold':
      return `_fold(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}${num(node.drive, 3)}\n${pad})`;
    case 'bitcrush':
      return `_crush(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}${num(node.bits, 2)}, ${Math.round(node.downsample)}\n${pad})`;
    case 'delay':
      return `_delay(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}${num(node.timeSec, 4)}, ${num(node.feedback, 3)}, ${num(node.wet, 3)}, ${ctxVar}\n${pad})`;
    case 'lfoAmp':
      return `_lfo(\n${nextPad}${compileExpr(node.child, ctxVar, depth + 1)},\n${nextPad}${num(node.rateHz, 2)}, ${num(node.depth, 3)}, ${ctxVar}\n${pad})`;
  }
}

/**
 * Compiles a Genome into a standalone, zero-dependency JavaScript ES module
 * exposing `renderSamples(sampleRate)` and `playSound(ctx)`.
 */
export function compileToStandaloneJS(genome: Genome): string {
  const usedTypes = new Set<DspNodeType>();
  for (const rec of collectNodes(genome.root)) {
    usedTypes.add(rec.node.type);
  }

  const helperOrder: DspNodeType[] = [
    'osc',
    'noise',
    'pitchSweep',
    'fm',
    'env',
    'filter',
    'mix',
    'ringMod',
    'wavefold',
    'bitcrush',
    'delay',
    'lfoAmp',
  ];

  const helpers = helperOrder
    .filter((t) => usedTypes.has(t))
    .map((t) => HELPER_SNIPPETS[t])
    .join('\n\n');

  const outline = renderAstOutline(genome.root).join('\n');
  const expr = compileExpr(genome.root, 'ctx', 0);
  const safeName = genome.name.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ').slice(0, 64);

  return `/**
 * GeneSynth Standalone Procedural Sound Module
 * Specimen: ${safeName} | Gen ${Math.floor(genome.generation)} | Duration: ${num(genome.duration, 2)}s
 * AST Stats: ${astSize(genome.root)} nodes, depth ${astDepth(genome.root)}
 *
 * DSP Expression Tree:
${outline}
 *
 * Zero dependencies — drop directly into any browser or game engine.
 */

const _clamp = (v, lo, hi) => (!Number.isFinite(v) ? lo : v < lo ? lo : v > hi ? hi : v);

${helpers}

export function renderSamples(sampleRate = 44100) {
  const sr = Math.max(8000, Math.round(sampleRate));
  const dur = ${num(genome.duration, 3)};
  const len = Math.max(64, Math.round(dur * sr));
  const ctx = { sr, len, dur, pm: null, fm: null };

  const raw = ${expr};

  // DC blocker + click-free edge fades + soft-clip normalization
  let px = 0, py = 0;
  for (let i = 0; i < len; i++) {
    const x = Number.isFinite(raw[i]) ? raw[i] : 0;
    const y = x - px + 0.995 * py;
    px = x;
    py = Math.abs(y) < 1e-20 ? 0 : y;
    raw[i] = py;
  }
  const fi = Math.min(Math.floor(sr * 0.002), Math.floor(len * 0.1));
  const fo = Math.min(Math.floor(sr * 0.005), Math.floor(len * 0.15));
  for (let i = 0; i < fi; i++) raw[i] *= i / fi;
  for (let i = 0; i < fo; i++) raw[len - 1 - i] *= i / fo;

  let peak = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(raw[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-7) { raw.fill(0); return raw; }
  if (peak > 1.05) {
    const drive = 1.35, norm = Math.tanh(drive), inv = 1 / peak;
    for (let i = 0; i < len; i++) raw[i] = (Math.tanh(raw[i] * inv * drive) / norm) * 0.92;
  } else {
    const gain = Math.min(40, 0.92 / peak);
    for (let i = 0; i < len; i++) raw[i] = _clamp(raw[i] * gain, -0.98, 0.98);
  }
  return raw;
}

export function playSound(ctx) {
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  const audioCtx = ctx || new AudioCtx();
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
    audioCtx.resume();
  }
  const samples = renderSamples(audioCtx.sampleRate);
  const buffer = audioCtx.createBuffer(1, samples.length, audioCtx.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  source.start();
  return { source, buffer, ctx: audioCtx };
}
`;
}
