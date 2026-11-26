/**
 * Deterministic offline sample-accurate DSP synthesizer and FFT spectrum analyzer.
 * Works identically in Browser and Node.js with zero runtime dependencies.
 */

import { containsOsc, type DspNode, type FilterMode, type Genome } from './ast.ts';
import { SeededRNG } from './rng.ts';

const TWO_PI = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

interface EvalContext {
  sampleRate: number;
  length: number;
  duration: number;
  pitchMult?: Float32Array;
  fmPhaseOffset?: Float32Array;
}

function wrap01(x: number): number {
  const r = x % 1;
  return r < 0 ? r + 1 : r;
}

/** PolyBLEP residual for clean band-limited saw & square oscillators. */
function polyBlep(t: number, dt: number): number {
  if (dt <= 0) return 0;
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function computeBiquad(
  mode: FilterMode,
  cutoffHz: number,
  q: number,
  sampleRate: number,
): BiquadCoeffs {
  const freq = clamp(cutoffHz, 20, sampleRate * 0.44);
  const safeQ = clamp(q, 0.35, 15.0);
  const w0 = (TWO_PI * freq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * safeQ);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (mode === 'lowpass') {
    b0 = (1 - cosW0) * 0.5;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (mode === 'highpass') {
    b0 = (1 + cosW0) * 0.5;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else {
    // Constant-0dB-peak bandpass
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  }

  const invA0 = 1 / a0;
  return {
    b0: b0 * invA0,
    b1: b1 * invA0,
    b2: b2 * invA0,
    a1: a1 * invA0,
    a2: a2 * invA0,
  };
}

function evalNode(node: DspNode, ctx: EvalContext): Float32Array {
  const { sampleRate, length, duration } = ctx;
  const out = new Float32Array(length);

  switch (node.type) {
    case 'osc': {
      const baseFreq = clamp(node.freq * Math.pow(2, clamp(node.detune, -2400, 2400) / 1200), 15, sampleRate * 0.45);
      const pitchMult = ctx.pitchMult;
      const fmPhase = ctx.fmPhaseOffset;
      let phase = 0;

      for (let i = 0; i < length; i++) {
        const instFreq = pitchMult
          ? clamp(baseFreq * pitchMult[i], 10, sampleRate * 0.45)
          : baseFreq;
        const dt = instFreq / sampleRate;
        const p = fmPhase ? wrap01(phase + fmPhase[i] / TWO_PI) : phase;

        let s: number;
        if (node.wave === 'sine') {
          s = Math.sin(p * TWO_PI);
        } else if (node.wave === 'saw') {
          s = 2 * p - 1 - polyBlep(p, dt);
        } else if (node.wave === 'square') {
          s = (p < 0.5 ? 1 : -1) + polyBlep(p, dt) - polyBlep(wrap01(p + 0.5), dt);
        } else {
          // triangle
          s = 4 * Math.abs(p - 0.5) - 1;
        }

        out[i] = s;
        phase = wrap01(phase + dt);
      }
      return out;
    }

    case 'noise': {
      const rng = new SeededRNG(Math.floor(node.seed) || 1);
      if (node.color === 'white') {
        for (let i = 0; i < length; i++) {
          out[i] = rng.next() * 2 - 1;
        }
      } else {
        // Paul Kellet's high-accuracy pink noise filter
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = rng.next() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          b6 = white * 0.115926;
          out[i] = pink * 0.14;
        }
      }
      return out;
    }

    case 'pitchSweep': {
      const startM = clamp(node.startMult, 0.08, 12.0);
      const endM = clamp(node.endMult, 0.05, 12.0);
      const curve = clamp(node.curve, 0.1, 6.0);
      const ratio = endM / startM;
      const multBuf = new Float32Array(length);
      const denom = Math.max(1, length - 1);

      for (let i = 0; i < length; i++) {
        const u = i / denom;
        const m = startM * Math.pow(ratio, Math.pow(u, curve));
        multBuf[i] = ctx.pitchMult ? clamp(ctx.pitchMult[i] * m, 0.05, 16) : m;
      }

      if (containsOsc(node.child)) {
        return evalNode(node.child, { ...ctx, pitchMult: multBuf });
      }
      // Fallback variable-rate tape read for non-osc subtrees (e.g. noise)
      const childBuf = evalNode(node.child, ctx);
      let readPos = 0;
      for (let i = 0; i < length; i++) {
        const idx0 = Math.floor(readPos) % length;
        const idx1 = (idx0 + 1) % length;
        const frac = readPos - Math.floor(readPos);
        out[i] = childBuf[idx0] * (1 - frac) + childBuf[idx1] * frac;
        readPos += clamp(multBuf[i], 0.15, 4.0);
      }
      return out;
    }

    case 'fm': {
      const index = clamp(node.index, 0, 18);
      const modBuf = evalNode(node.modulator, { ...ctx, fmPhaseOffset: undefined });
      const phaseOffset = new Float32Array(length);
      const outer = ctx.fmPhaseOffset;
      for (let i = 0; i < length; i++) {
        phaseOffset[i] = (outer ? outer[i] : 0) + modBuf[i] * index;
      }
      if (containsOsc(node.carrier)) {
        return evalNode(node.carrier, { ...ctx, fmPhaseOffset: phaseOffset });
      }
      // Phase-warped comb modulation for non-osc carrier subtrees
      const carBuf = evalNode(node.carrier, ctx);
      const maxShift = Math.min(256, Math.max(8, Math.floor(index * 18)));
      for (let i = 0; i < length; i++) {
        const offset = clamp(i + modBuf[i] * maxShift, 0, length - 1);
        const i0 = Math.floor(offset);
        const i1 = Math.min(length - 1, i0 + 1);
        const f = offset - i0;
        out[i] = carBuf[i0] * (1 - f) + carBuf[i1] * f;
      }
      return out;
    }

    case 'env': {
      const childBuf = evalNode(node.child, ctx);
      const attack = clamp(node.attack, 0.001, duration * 0.85);
      const decay = clamp(node.decay, 0.004, duration * 0.9);
      const sustain = clamp(node.sustain, 0, 1);
      const release = clamp(node.release, 0.008, duration * 0.85);
      const gateOff = Math.max(0.004, duration - Math.min(release, duration * 0.72));
      const releaseDur = Math.max(0.004, duration - gateOff);

      const levelAt = (t: number): number => {
        if (t < attack) {
          return t / attack;
        }
        const dt = t - attack;
        if (dt < decay) {
          const u = dt / decay;
          // Smooth exponential-feel decay curve
          const shaped = Math.pow(1 - u, 1.8);
          return sustain + (1 - sustain) * shaped;
        }
        return sustain;
      };

      const releaseStartLevel = levelAt(gateOff);

      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        let g: number;
        if (t < gateOff) {
          g = levelAt(t);
        } else {
          const u = clamp((t - gateOff) / releaseDur, 0, 1);
          g = releaseStartLevel * Math.pow(1 - u, 1.7);
        }
        out[i] = childBuf[i] * g;
      }
      return out;
    }

    case 'filter': {
      const childBuf = evalNode(node.child, ctx);
      const startCut = clamp(node.cutoff, 30, sampleRate * 0.44);
      const endCut =
        node.sweepTo !== undefined
          ? clamp(node.sweepTo, 30, sampleRate * 0.44)
          : startCut;
      const ratio = endCut / startCut;
      const q = clamp(node.q, 0.35, 15.0);

      let z1 = 0;
      let z2 = 0;
      let coeffs = computeBiquad(node.mode, startCut, q, sampleRate);
      const updateStride = 32;
      const denom = Math.max(1, length - 1);

      for (let i = 0; i < length; i++) {
        if (endCut !== startCut && i % updateStride === 0) {
          const u = i / denom;
          const cut = startCut * Math.pow(ratio, u);
          coeffs = computeBiquad(node.mode, cut, q, sampleRate);
        }
        const x = childBuf[i];
        // Direct Form II Transposed biquad
        let y = coeffs.b0 * x + z1;
        z1 = coeffs.b1 * x - coeffs.a1 * y + z2;
        z2 = coeffs.b2 * x - coeffs.a2 * y;

        if (!Number.isFinite(y) || Math.abs(y) > 32) {
          y = clamp(y, -32, 32);
          z1 = 0;
          z2 = 0;
        }
        if (Math.abs(z1) < 1e-20) z1 = 0;
        if (Math.abs(z2) < 1e-20) z2 = 0;
        out[i] = y;
      }
      return out;
    }

    case 'mix': {
      const left = evalNode(node.left, ctx);
      const right = evalNode(node.right, ctx);
      const b = clamp(node.balance, 0, 1);
      const gl = Math.cos(b * Math.PI * 0.5);
      const gr = Math.sin(b * Math.PI * 0.5);
      for (let i = 0; i < length; i++) {
        out[i] = left[i] * gl + right[i] * gr;
      }
      return out;
    }

    case 'ringMod': {
      const left = evalNode(node.left, ctx);
      const right = evalNode(node.right, ctx);
      for (let i = 0; i < length; i++) {
        out[i] = left[i] * right[i];
      }
      return out;
    }

    case 'wavefold': {
      const childBuf = evalNode(node.child, ctx);
      const drive = clamp(node.drive, 1.0, 14.0);
      const scale = drive * Math.PI * 0.5;
      for (let i = 0; i < length; i++) {
        out[i] = Math.sin(childBuf[i] * scale);
      }
      return out;
    }

    case 'bitcrush': {
      const childBuf = evalNode(node.child, ctx);
      const bits = clamp(node.bits, 1.5, 16);
      const levels = Math.pow(2, bits - 1);
      const step = Math.max(1, Math.round(clamp(node.downsample, 1, 48)));
      let held = 0;
      for (let i = 0; i < length; i++) {
        if (i % step === 0) {
          const s = clamp(childBuf[i], -1.5, 1.5);
          held = Math.round(s * levels) / levels;
        }
        out[i] = held;
      }
      return out;
    }

    case 'delay': {
      const childBuf = evalNode(node.child, ctx);
      const timeSec = clamp(node.timeSec, 0.003, 0.65);
      const fb = clamp(node.feedback, 0, 0.85);
      const wet = clamp(node.wet, 0, 1);
      const delaySamples = clamp(timeSec * sampleRate, 1, sampleRate * 0.65);
      const bufLen = Math.ceil(delaySamples) + 4;
      const ring = new Float32Array(bufLen);
      let writeIdx = 0;

      for (let i = 0; i < length; i++) {
        const readPos = writeIdx - delaySamples;
        const wrapped = ((readPos % bufLen) + bufLen) % bufLen;
        const i0 = Math.floor(wrapped);
        const i1 = (i0 + 1) % bufLen;
        const frac = wrapped - i0;
        const delayed = ring[i0] * (1 - frac) + ring[i1] * frac;

        const dry = childBuf[i];
        ring[writeIdx] = Math.tanh(dry + delayed * fb);
        writeIdx = (writeIdx + 1) % bufLen;

        out[i] = dry * (1 - wet * 0.5) + delayed * wet;
      }
      return out;
    }

    case 'lfoAmp': {
      const childBuf = evalNode(node.child, ctx);
      const rate = clamp(node.rateHz, 0.1, 60);
      const depth = clamp(node.depth, 0, 1);
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const lfo = 0.5 * (1 - Math.sin(TWO_PI * rate * t));
        const gain = 1 - depth * lfo;
        out[i] = childBuf[i] * gain;
      }
      return out;
    }
  }
}

/**
 * Renders a complete Genome deterministically into a mono Float32Array in [-1, 1].
 */
export function renderGenome(genome: Genome, sampleRate = 44100): Float32Array {
  const sr = Math.max(8000, Math.round(sampleRate));
  const duration = clamp(genome.duration, 0.05, 6.0);
  const length = Math.max(64, Math.round(duration * sr));

  const raw = evalNode(genome.root, {
    sampleRate: sr,
    length,
    duration,
  });

  // 1. One-pole DC blocker (R = 0.995) + NaN sanitization
  let prevX = 0;
  let prevY = 0;
  const dcR = 0.995;
  for (let i = 0; i < length; i++) {
    const x = Number.isFinite(raw[i]) ? raw[i] : 0;
    const y = x - prevX + dcR * prevY;
    prevX = x;
    prevY = Math.abs(y) < 1e-20 ? 0 : y;
    raw[i] = prevY;
  }

  // 2. Micro fade-in (2ms) and fade-out (5ms) to prevent click artifacts
  const fadeIn = Math.min(Math.floor(sr * 0.002), Math.floor(length * 0.1));
  const fadeOut = Math.min(Math.floor(sr * 0.005), Math.floor(length * 0.15));
  for (let i = 0; i < fadeIn; i++) {
    raw[i] *= i / fadeIn;
  }
  for (let i = 0; i < fadeOut; i++) {
    raw[length - 1 - i] *= i / fadeOut;
  }

  // 3. Soft-clipping peak normalizer -> guaranteed finite samples strictly inside [-1, 1]
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const a = Math.abs(raw[i]);
    if (a > peak) peak = a;
  }

  if (peak < 1e-7) {
    raw.fill(0);
    return raw;
  }

  const targetPeak = 0.92;
  if (peak > 1.05) {
    // Gentle warm soft-clipping when signal ran hot
    const drive = 1.35;
    const normTanh = Math.tanh(drive);
    const invPeak = 1 / peak;
    for (let i = 0; i < length; i++) {
      raw[i] = (Math.tanh(raw[i] * invPeak * drive) / normTanh) * targetPeak;
    }
  } else {
    const gain = Math.min(40, targetPeak / peak);
    for (let i = 0; i < length; i++) {
      raw[i] = clamp(raw[i] * gain, -0.98, 0.98);
    }
  }

  return raw;
}

/**
 * In-place radix-2 Cooley-Tukey FFT (length must be power of 2).
 */
function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = -TWO_PI / len;
    const wLenRe = Math.cos(angle);
    const wLenIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
}

/**
 * Computes a log-spaced perceptual magnitude spectrum in [0, 1] across `bins` bands.
 */
export function computeSpectrum(samples: Float32Array, bins = 48): Float32Array {
  const safeBins = Math.max(4, Math.round(bins));
  const out = new Float32Array(safeBins);
  if (samples.length === 0) return out;

  const fftSize = 512;
  const half = fftSize >> 1;
  const magAccum = new Float32Array(half);
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);

  // Precompute Hann window
  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((TWO_PI * i) / (fftSize - 1)));
  }

  const frameCount = Math.min(8, Math.max(1, Math.floor(samples.length / (fftSize / 2))));
  const maxStart = Math.max(0, samples.length - fftSize);

  for (let f = 0; f < frameCount; f++) {
    const start = frameCount === 1 ? 0 : Math.floor((f / (frameCount - 1)) * maxStart);
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      re[i] = (idx < samples.length ? samples[idx] : 0) * hann[i];
    }
    fftRadix2(re, im);
    for (let k = 1; k < half; k++) {
      const m = Math.hypot(re[k], im[k]) / (fftSize * 0.5);
      // Max-blend + mean for crisp transient & tonal readability
      magAccum[k] = Math.max(magAccum[k], m * 0.75 + (magAccum[k] * 0.25));
    }
  }

  // Logarithmic mapping across FFT bins [1 .. half-1]
  const minBin = 1;
  const maxBin = half - 1;
  const logRatio = maxBin / minBin;
  let maxVal = 0;

  for (let b = 0; b < safeBins; b++) {
    const f0 = minBin * Math.pow(logRatio, b / safeBins);
    const f1 = minBin * Math.pow(logRatio, (b + 1) / safeBins);
    const lo = Math.max(1, Math.floor(f0));
    const hi = Math.min(maxBin, Math.max(lo, Math.ceil(f1)));
    let peak = 0;
    for (let k = lo; k <= hi; k++) {
      if (magAccum[k] > peak) peak = magAccum[k];
    }
    // Perceptual dB compression (-56 dB floor)
    const db = peak > 1e-6 ? 20 * Math.log10(peak) : -60;
    const norm = clamp((db + 56) / 56, 0, 1);
    out[b] = norm;
    if (norm > maxVal) maxVal = norm;
  }

  // Slight contrast normalization so spectra always read vividly
  if (maxVal > 0.05) {
    const scale = 1 / maxVal;
    for (let b = 0; b < safeBins; b++) {
      out[b] = clamp(out[b] * scale, 0, 1);
    }
  }

  return out;
}
