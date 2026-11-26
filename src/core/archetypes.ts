/**
 * Six hand-crafted starter sound genomes covering all 12 symbolic DSP AST nodes.
 * Every archetype produces a distinct, musical, game-ready sound out of the box.
 */

import { cloneGenome, type Genome } from './ast.ts';

export interface ArchetypeSpec {
  key: string;
  label: string;
  tag: string;
  description: string;
  create: () => Genome;
}

export const ARCHETYPES: readonly ArchetypeSpec[] = [
  {
    key: 'sci-fi-laser',
    label: 'Sci-Fi Laser',
    tag: 'ZAP',
    description: 'Exponential FM pitch-drop blaster beam with swept resonant filter and slapback.',
    create: (): Genome => ({
      id: 'arch_laser',
      name: 'Vex-1L',
      generation: 0,
      parentIds: [],
      duration: 0.45,
      seed: 101,
      archetype: 'Sci-Fi Laser',
      root: {
        id: 'las_delay',
        type: 'delay',
        timeSec: 0.058,
        feedback: 0.34,
        wet: 0.26,
        child: {
          id: 'las_env',
          type: 'env',
          attack: 0.004,
          decay: 0.21,
          sustain: 0.14,
          release: 0.16,
          child: {
            id: 'las_filter',
            type: 'filter',
            mode: 'lowpass',
            cutoff: 6400,
            sweepTo: 380,
            q: 3.4,
            child: {
              id: 'las_sweep',
              type: 'pitchSweep',
              startMult: 4.4,
              endMult: 0.24,
              curve: 0.44,
              child: {
                id: 'las_fm',
                type: 'fm',
                index: 2.4,
                carrier: {
                  id: 'las_car',
                  type: 'osc',
                  wave: 'saw',
                  freq: 360,
                  detune: 0,
                },
                modulator: {
                  id: 'las_mod',
                  type: 'osc',
                  wave: 'sine',
                  freq: 180,
                  detune: 4,
                },
              },
            },
          },
        },
      },
    }),
  },
  {
    key: 'retro-coin',
    label: 'Retro Coin',
    tag: '8-BIT',
    description: 'Bright chiptune octave chirp with dual harmonic shimmer and 8-bit quantization.',
    create: (): Genome => ({
      id: 'arch_coin',
      name: 'Kora-8C',
      generation: 0,
      parentIds: [],
      duration: 0.55,
      seed: 202,
      archetype: 'Retro Coin',
      root: {
        id: 'coin_env',
        type: 'env',
        attack: 0.002,
        decay: 0.15,
        sustain: 0.25,
        release: 0.32,
        child: {
          id: 'coin_crush',
          type: 'bitcrush',
          bits: 8,
          downsample: 2,
          child: {
            id: 'coin_mix',
            type: 'mix',
            balance: 0.35,
            left: {
              id: 'coin_sweep',
              type: 'pitchSweep',
              startMult: 0.749,
              endMult: 1.5,
              curve: 0.16,
              child: {
                id: 'coin_osc1',
                type: 'osc',
                wave: 'square',
                freq: 987.77,
                detune: 0,
              },
            },
            right: {
              id: 'coin_osc2',
              type: 'osc',
              wave: 'tri',
              freq: 1975.53,
              detune: 5,
            },
          },
        },
      },
    }),
  },
  {
    key: 'sub-impact',
    label: 'Sub Impact',
    tag: 'BOOM',
    description: 'Wavefolded sub-bass shockwave layered with filtered pink noise transient.',
    create: (): Genome => ({
      id: 'arch_impact',
      name: 'Drax-0B',
      generation: 0,
      parentIds: [],
      duration: 0.95,
      seed: 303,
      archetype: 'Sub Impact',
      root: {
        id: 'imp_env',
        type: 'env',
        attack: 0.003,
        decay: 0.34,
        sustain: 0.12,
        release: 0.48,
        child: {
          id: 'imp_mix',
          type: 'mix',
          balance: 0.32,
          left: {
            id: 'imp_fold',
            type: 'wavefold',
            drive: 1.85,
            child: {
              id: 'imp_sweep',
              type: 'pitchSweep',
              startMult: 3.1,
              endMult: 0.34,
              curve: 0.36,
              child: {
                id: 'imp_sub',
                type: 'osc',
                wave: 'sine',
                freq: 98,
                detune: 0,
              },
            },
          },
          right: {
            id: 'imp_nfilt',
            type: 'filter',
            mode: 'lowpass',
            cutoff: 3600,
            sweepTo: 190,
            q: 2.3,
            child: {
              id: 'imp_noise',
              type: 'noise',
              color: 'pink',
              seed: 7331,
            },
          },
        },
      },
    }),
  },
  {
    key: 'alien-pad',
    label: 'Alien Pad',
    tag: 'ATMO',
    description: 'Slow-blooming xenobiological FM atmosphere with sweeping bandpass and echo tail.',
    create: (): Genome => ({
      id: 'arch_pad',
      name: 'Nyx-9P',
      generation: 0,
      parentIds: [],
      duration: 1.8,
      seed: 404,
      archetype: 'Alien Pad',
      root: {
        id: 'pad_env',
        type: 'env',
        attack: 0.32,
        decay: 0.42,
        sustain: 0.65,
        release: 0.68,
        child: {
          id: 'pad_delay',
          type: 'delay',
          timeSec: 0.185,
          feedback: 0.54,
          wet: 0.44,
          child: {
            id: 'pad_lfo',
            type: 'lfoAmp',
            rateHz: 4.2,
            depth: 0.38,
            child: {
              id: 'pad_filt',
              type: 'filter',
              mode: 'bandpass',
              cutoff: 460,
              sweepTo: 2450,
              q: 4.2,
              child: {
                id: 'pad_mix',
                type: 'mix',
                balance: 0.42,
                left: {
                  id: 'pad_fm',
                  type: 'fm',
                  index: 2.9,
                  carrier: {
                    id: 'pad_car',
                    type: 'osc',
                    wave: 'sine',
                    freq: 220,
                    detune: -6,
                  },
                  modulator: {
                    id: 'pad_mod',
                    type: 'osc',
                    wave: 'tri',
                    freq: 331.2,
                    detune: 9,
                  },
                },
                right: {
                  id: 'pad_drone',
                  type: 'osc',
                  wave: 'saw',
                  freq: 110.5,
                  detune: 7,
                },
              },
            },
          },
        },
      },
    }),
  },
  {
    key: 'cyber-glitch',
    label: 'Cyber Glitch',
    tag: 'DATA',
    description: 'Ring-modulated wavefolded stutter crushed through LFO gating and micro-delay.',
    create: (): Genome => ({
      id: 'arch_glitch',
      name: 'Zyn-7G',
      generation: 0,
      parentIds: [],
      duration: 0.65,
      seed: 505,
      archetype: 'Cyber Glitch',
      root: {
        id: 'gl_env',
        type: 'env',
        attack: 0.005,
        decay: 0.19,
        sustain: 0.46,
        release: 0.24,
        child: {
          id: 'gl_delay',
          type: 'delay',
          timeSec: 0.036,
          feedback: 0.62,
          wet: 0.38,
          child: {
            id: 'gl_lfo',
            type: 'lfoAmp',
            rateHz: 21.5,
            depth: 0.78,
            child: {
              id: 'gl_crush',
              type: 'bitcrush',
              bits: 4.5,
              downsample: 7,
              child: {
                id: 'gl_fold',
                type: 'wavefold',
                drive: 3.2,
                child: {
                  id: 'gl_ring',
                  type: 'ringMod',
                  left: {
                    id: 'gl_sweep',
                    type: 'pitchSweep',
                    startMult: 2.3,
                    endMult: 0.48,
                    curve: 0.62,
                    child: {
                      id: 'gl_osc1',
                      type: 'osc',
                      wave: 'square',
                      freq: 580,
                      detune: 0,
                    },
                  },
                  right: {
                    id: 'gl_osc2',
                    type: 'osc',
                    wave: 'saw',
                    freq: 142,
                    detune: -11,
                  },
                },
              },
            },
          },
        },
      },
    }),
  },
  {
    key: 'crystal-chime',
    label: 'Crystal Chime',
    tag: 'BELL',
    description: 'Inharmonic FM crystalline bell with highpass airiness and shimmering delay.',
    create: (): Genome => ({
      id: 'arch_chime',
      name: 'Lyra-5X',
      generation: 0,
      parentIds: [],
      duration: 1.4,
      seed: 606,
      archetype: 'Crystal Chime',
      root: {
        id: 'ch_env',
        type: 'env',
        attack: 0.003,
        decay: 0.54,
        sustain: 0.16,
        release: 0.74,
        child: {
          id: 'ch_delay',
          type: 'delay',
          timeSec: 0.135,
          feedback: 0.48,
          wet: 0.36,
          child: {
            id: 'ch_filt',
            type: 'filter',
            mode: 'highpass',
            cutoff: 340,
            q: 1.1,
            child: {
              id: 'ch_mix',
              type: 'mix',
              balance: 0.4,
              left: {
                id: 'ch_fm',
                type: 'fm',
                index: 3.1,
                carrier: {
                  id: 'ch_car',
                  type: 'osc',
                  wave: 'sine',
                  freq: 1046.5,
                  detune: 0,
                },
                modulator: {
                  id: 'ch_mod',
                  type: 'osc',
                  wave: 'sine',
                  freq: 2884.0,
                  detune: 3,
                },
              },
              right: {
                id: 'ch_harm',
                type: 'osc',
                wave: 'tri',
                freq: 1567.98,
                detune: 6,
              },
            },
          },
        },
      },
    }),
  },
];

/**
 * Returns fresh deep-cloned instances of all 6 starter archetypes.
 */
export function createStarterArchetypes(): Genome[] {
  return ARCHETYPES.map((spec) => cloneGenome(spec.create()));
}

/**
 * Creates a fresh deep clone of one archetype by key.
 */
export function createArchetypeByKey(key: string): Genome {
  const found = ARCHETYPES.find((a) => a.key === key);
  if (!found) {
    throw new Error(`Unknown archetype key: ${key}`);
  }
  return cloneGenome(found.create());
}
