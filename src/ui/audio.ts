/**
 * Web Audio playback engine, live compiled-JS test runner, and binary/text download helpers.
 */

import { encodeWav, type Genome } from '../core/index.ts';

interface ActivePlayback {
  id: string;
  source: AudioBufferSourceNode;
  rafId: number;
  onEnded?: () => void;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private active = new Map<string, ActivePlayback>();

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 44100;
  }

  stop(id: string): void {
    const existing = this.active.get(id);
    if (!existing) return;
    cancelAnimationFrame(existing.rafId);
    try {
      existing.source.onended = null;
      existing.source.stop();
      existing.source.disconnect();
    } catch {
      // Ignore already-stopped source errors
    }
    this.active.delete(id);
    existing.onEnded?.();
  }

  stopAll(): void {
    for (const id of [...this.active.keys()]) {
      this.stop(id);
    }
  }

  playSamples(
    samples: Float32Array,
    sampleRate: number,
    id: string,
    onProgress?: (progress: number) => void,
    onEnded?: () => void,
  ): void {
    this.stop(id);

    const ctx = this.ensureContext();
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.88;

    source.buffer = buffer;
    source.connect(masterGain);
    masterGain.connect(ctx.destination);

    const startTime = ctx.currentTime;
    const duration = buffer.duration;
    const entry: ActivePlayback = { id, source, rafId: 0, onEnded };
    this.active.set(id, entry);

    const tick = (): void => {
      const elapsed = ctx.currentTime - startTime;
      const progress = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 1;
      onProgress?.(progress);
      if (progress < 1 && this.active.get(id) === entry) {
        entry.rafId = requestAnimationFrame(tick);
      }
    };

    source.onended = () => {
      cancelAnimationFrame(entry.rafId);
      if (this.active.get(id) === entry) {
        this.active.delete(id);
      }
      onEnded?.();
    };

    source.start();
    entry.rafId = requestAnimationFrame(tick);
  }

  /**
   * Executes a compiled standalone ES module string directly in Web Audio API
   * so users can verify the exported code live before pasting it into their game.
   */
  playCompiledJS(code: string): void {
    const ctx = this.ensureContext();
    const executable = code.replace(/\bexport\s+function\b/g, 'function');
    const runner = new Function('ctx', `${executable}\nreturn playSound(ctx);`) as (
      audioCtx: AudioContext,
    ) => unknown;
    runner(ctx);
  }
}

function sanitizeFilename(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'genesynth';
}

export function downloadWavFile(genome: Genome, samples: Float32Array, sampleRate = 44100): void {
  const bytes = encodeWav(samples, sampleRate);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(genome.name)}-gen${genome.generation}.wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadJsFile(genome: Genome, code: string): void {
  const blob = new Blob([code], { type: 'text/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(genome.name)}-gen${genome.generation}.js`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
