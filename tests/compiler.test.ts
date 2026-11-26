import { describe, expect, it } from 'vitest';
import { createStarterArchetypes } from '../src/core/archetypes.ts';
import { type Genome } from '../src/core/ast.ts';
import { compileToStandaloneJS } from '../src/core/compiler.ts';
import { renderGenome } from '../src/core/synth.ts';

function loadCompiledModule(code: string): {
  renderSamples: (sr?: number) => Float32Array;
  playSound: (ctx: unknown) => { source: unknown; buffer: unknown; ctx: unknown };
} {
  const runnable = code.replace(/\bexport\s+function\b/g, 'function');
  const factory = new Function(
    `${runnable}\nreturn { renderSamples, playSound };`,
  ) as () => {
    renderSamples: (sr?: number) => Float32Array;
    playSound: (ctx: unknown) => { source: unknown; buffer: unknown; ctx: unknown };
  };
  return factory();
}

describe('AST-to-Standalone-JS Compiler', () => {
  it('compiles all 6 archetypes into valid executable JS matching renderGenome output', () => {
    const sampleRate = 16000;
    const starters = createStarterArchetypes();

    for (const genome of starters) {
      const js = compileToStandaloneJS(genome);
      expect(js).toContain('export function playSound(ctx)');
      expect(js).toContain('export function renderSamples(sampleRate = 44100)');

      const mod = loadCompiledModule(js);
      const compiledSamples = mod.renderSamples(sampleRate);
      const nativeSamples = renderGenome(genome, sampleRate);

      expect(compiledSamples).toBeInstanceOf(Float32Array);
      expect(compiledSamples.length).toBe(nativeSamples.length);

      let maxDiff = 0;
      let peak = 0;
      for (let i = 0; i < compiledSamples.length; i++) {
        const s = compiledSamples[i];
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(1.0);
        const diff = Math.abs(s - nativeSamples[i]);
        if (diff > maxDiff) maxDiff = diff;
        if (Math.abs(s) > peak) peak = Math.abs(s);
      }

      expect(peak).toBeGreaterThan(0.5);
      // Compiled standalone JS must match the TypeScript engine almost sample-for-sample
      expect(maxDiff).toBeLessThan(1e-3);
    }
  });

  it('executes playSound(ctx) cleanly against a Web Audio compatible AudioContext', () => {
    const js = compileToStandaloneJS(createStarterArchetypes()[0]);
    const mod = loadCompiledModule(js);

    let started = false;
    let connected = false;
    let copiedLength = 0;

    const mockCtx = {
      sampleRate: 22050,
      state: 'running',
      destination: { id: 'dest' },
      createBuffer(_channels: number, length: number) {
        const channel = new Float32Array(length);
        return {
          length,
          getChannelData() {
            return {
              set(src: Float32Array) {
                channel.set(src);
                copiedLength = src.length;
              },
            };
          },
        };
      },
      createBufferSource() {
        return {
          buffer: null as unknown,
          connect(dest: unknown) {
            if (dest === mockCtx.destination) connected = true;
          },
          start() {
            started = true;
          },
        };
      },
    };

    const result = mod.playSound(mockCtx);
    expect(result.ctx).toBe(mockCtx);
    expect(connected).toBe(true);
    expect(started).toBe(true);
    expect(copiedLength).toBeGreaterThan(1000);
  });

  it('tree-shakes unused DSP helper primitives for compact output', () => {
    const minimal: Genome = {
      id: 'min_osc',
      name: 'Sine-0S',
      generation: 0,
      parentIds: [],
      duration: 0.25,
      seed: 1,
      root: {
        id: 'o1',
        type: 'osc',
        wave: 'sine',
        freq: 440,
        detune: 0,
      },
    };

    const js = compileToStandaloneJS(minimal);
    expect(js).toContain('const _osc =');
    expect(js).not.toContain('const _delay =');
    expect(js).not.toContain('const _crush =');
    expect(js).not.toContain('const _fold =');
    expect(js).not.toContain('const _biquad =');
  });

  it('sanitizes untrusted specimen names against comment-breakout injection', () => {
    const hostile: Genome = {
      ...createStarterArchetypes()[0],
      name: "Evil */ throw new Error('injected'); /*",
    };
    const js = compileToStandaloneJS(hostile);
    const mod = loadCompiledModule(js);
    const out = mod.renderSamples(16000);
    expect(out.length).toBeGreaterThan(100);
  });
});
