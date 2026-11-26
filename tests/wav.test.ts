import { describe, expect, it } from 'vitest';
import { createStarterArchetypes } from '../src/core/archetypes.ts';
import { renderGenome } from '../src/core/synth.ts';
import { encodeWav } from '../src/core/wav.ts';

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

describe('16-bit PCM WAV binary encoder', () => {
  it('emits a compliant RIFF/WAVE header and exact byte length', () => {
    const sampleRate = 44100;
    const genome = createStarterArchetypes()[1]; // Retro Coin
    const samples = renderGenome(genome, sampleRate);
    const wav = encodeWav(samples, sampleRate);

    expect(wav.byteLength).toBe(44 + samples.length * 2);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(readAscii(wav, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(readAscii(wav, 8, 4)).toBe('WAVE');
    expect(readAscii(wav, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // PCM chunk size
    expect(view.getUint16(20, true)).toBe(1); // PCM format
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint32(28, true)).toBe(sampleRate * 2); // ByteRate
    expect(view.getUint16(32, true)).toBe(2); // BlockAlign
    expect(view.getUint16(34, true)).toBe(16); // BitsPerSample
    expect(readAscii(wav, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
  });

  it('accurately encodes signed 16-bit PCM bounds and clamps out-of-range values', () => {
    const samples = new Float32Array([-2.5, -1.0, 0.0, 0.5, 1.0, 3.0]);
    const wav = encodeWav(samples, 22050);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    expect(wav.byteLength).toBe(44 + 12);
    expect(view.getInt16(44, true)).toBe(-32768);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(0);
    expect(view.getInt16(50, true)).toBe(16384);
    expect(view.getInt16(52, true)).toBe(32767);
    expect(view.getInt16(54, true)).toBe(32767);
  });
});
