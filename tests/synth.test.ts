import { describe, expect, it } from 'vitest';
import { createStarterArchetypes } from '../src/core/archetypes.ts';
import { type Genome } from '../src/core/ast.ts';
import { computeSpectrum, renderGenome } from '../src/core/synth.ts';

function computeRms(samples: Float32Array): number {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / Math.max(1, samples.length));
}

describe('Offline deterministic DSP synthesizer', () => {
  it('renders identical samples across repeated runs (bit-exact determinism)', () => {
    const laser = createStarterArchetypes()[0];
    const run1 = renderGenome(laser, 22050);
    const run2 = renderGenome(laser, 22050);
    expect(run1.length).toBe(run2.length);
    expect(Array.from(run1)).toEqual(Array.from(run2));
  });

  it('produces finite, bounded [-1, 1], non-silent audio for all 6 starter archetypes', () => {
    const starters = createStarterArchetypes();
    expect(starters).toHaveLength(6);

    for (const genome of starters) {
      const samples = renderGenome(genome, 22050);
      expect(samples.length).toBeGreaterThan(1000);

      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(1.0);
        if (Math.abs(s) > peak) peak = Math.abs(s);
      }

      const rms = computeRms(samples);
      expect(peak).toBeGreaterThan(0.5);
      expect(rms).toBeGreaterThan(0.02);

      const spectrum = computeSpectrum(samples, 48);
      expect(spectrum.length).toBe(48);
      let maxBin = 0;
      for (let b = 0; b < spectrum.length; b++) {
        expect(Number.isFinite(spectrum[b])).toBe(true);
        expect(spectrum[b]).toBeGreaterThanOrEqual(0);
        expect(spectrum[b]).toBeLessThanOrEqual(1);
        if (spectrum[b] > maxBin) maxBin = spectrum[b];
      }
      expect(maxBin).toBeGreaterThan(0.5);
    }
  });

  it('safely handles edge-case AST compositions (FM & pitchSweep over noise, extreme Q)', () => {
    const edgeGenome: Genome = {
      id: 'edge_1',
      name: 'Edge-0E',
      generation: 0,
      parentIds: [],
      duration: 0.3,
      seed: 9,
      root: {
        id: 'e_filt',
        type: 'filter',
        mode: 'bandpass',
        cutoff: 1200,
        sweepTo: 300,
        q: 14.5,
        child: {
          id: 'e_fm',
          type: 'fm',
          index: 8.5,
          carrier: {
            id: 'e_sweep',
            type: 'pitchSweep',
            startMult: 3.0,
            endMult: 0.4,
            curve: 0.7,
            child: {
              id: 'e_noise',
              type: 'noise',
              color: 'white',
              seed: 1234,
            },
          },
          modulator: {
            id: 'e_mod',
            type: 'osc',
            wave: 'sine',
            freq: 95,
            detune: 0,
          },
        },
      },
    };

    const samples = renderGenome(edgeGenome, 22050);
    for (let i = 0; i < samples.length; i++) {
      expect(Number.isFinite(samples[i])).toBe(true);
      expect(Math.abs(samples[i])).toBeLessThanOrEqual(1.0);
    }
    expect(computeRms(samples)).toBeGreaterThan(0.01);
  });
});
