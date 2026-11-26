/**
 * Compact URL-safe Base64 genome serialization supporting `#genome=...` share links.
 * Works identically in Browser and Node.js without Node-only Buffer dependencies.
 */

import { cloneAst, isValidNode, type DspNode, type Genome } from './ast.ts';
import { clamp } from './synth.ts';

interface SharePayloadV1 {
  v: 1;
  id: string;
  n: string;
  g: number;
  p: string[];
  d: number;
  s: number;
  a?: string;
  r: DspNode;
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < B64_ALPHABET.length; i++) {
  B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      B64_ALPHABET[(n >>> 18) & 63] +
      B64_ALPHABET[(n >>> 12) & 63] +
      B64_ALPHABET[(n >>> 6) & 63] +
      B64_ALPHABET[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += B64_ALPHABET[(n >>> 18) & 63] + B64_ALPHABET[(n >>> 12) & 63];
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out +=
      B64_ALPHABET[(n >>> 18) & 63] +
      B64_ALPHABET[(n >>> 12) & 63] +
      B64_ALPHABET[(n >>> 6) & 63];
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.replace(/=+$/g, '').trim();
  if (clean.length === 0 || clean.length % 4 === 1) return null;

  const outLen = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let byteIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = i + 2 < clean.length ? clean.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < clean.length ? clean.charCodeAt(i + 3) : -1;

    if (c0 >= 128 || c1 >= 128) return null;
    const v0 = B64_LOOKUP[c0];
    const v1 = B64_LOOKUP[c1];
    if (v0 === 255 || v1 === 255) return null;

    if (c2 === -1) {
      bytes[byteIdx++] = (v0 << 2) | (v1 >>> 4);
    } else if (c3 === -1) {
      if (c2 >= 128) return null;
      const v2 = B64_LOOKUP[c2];
      if (v2 === 255) return null;
      bytes[byteIdx++] = (v0 << 2) | (v1 >>> 4);
      bytes[byteIdx++] = ((v1 & 15) << 4) | (v2 >>> 2);
    } else {
      if (c2 >= 128 || c3 >= 128) return null;
      const v2 = B64_LOOKUP[c2];
      const v3 = B64_LOOKUP[c3];
      if (v2 === 255 || v3 === 255) return null;
      bytes[byteIdx++] = (v0 << 2) | (v1 >>> 4);
      bytes[byteIdx++] = ((v1 & 15) << 4) | (v2 >>> 2);
      bytes[byteIdx++] = ((v2 & 3) << 6) | v3;
    }
  }

  return bytes;
}

/**
 * Serializes a Genome into a `#genome=<base64url>` hash string (or full URL if `baseUrl` provided).
 */
export function encodeGenomeUrl(genome: Genome, baseUrl?: string): string {
  const payload: SharePayloadV1 = {
    v: 1,
    id: genome.id,
    n: genome.name,
    g: genome.generation,
    p: genome.parentIds,
    d: Number(genome.duration.toFixed(3)),
    s: genome.seed,
    ...(genome.archetype ? { a: genome.archetype } : {}),
    r: cloneAst(genome.root),
  };

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  const token = bytesToBase64Url(bytes);
  const hash = `#genome=${token}`;

  if (!baseUrl) return hash;
  const cleanBase = baseUrl.split('#')[0];
  return `${cleanBase}${hash}`;
}

/**
 * Decodes a `#genome=...` hash, full URL, or raw base64url token back into a validated Genome.
 * Returns `null` if input is empty, malformed, or fails AST schema validation.
 */
export function decodeGenomeUrl(input: string): Genome | null {
  if (typeof input !== 'string' || input.trim().length === 0) return null;

  let token = input.trim();
  const marker = 'genome=';
  const idx = token.indexOf(marker);
  if (idx !== -1) {
    token = token.slice(idx + marker.length);
    const amp = token.indexOf('&');
    if (amp !== -1) token = token.slice(0, amp);
  } else if (token.startsWith('#')) {
    token = token.slice(1);
  }

  const bytes = base64UrlToBytes(token);
  if (!bytes) return null;

  try {
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SharePayloadV1>;
    if (!parsed || parsed.v !== 1) return null;
    if (typeof parsed.id !== 'string' || typeof parsed.n !== 'string') return null;
    if (typeof parsed.g !== 'number' || !Number.isFinite(parsed.g)) return null;
    if (typeof parsed.d !== 'number' || !Number.isFinite(parsed.d)) return null;
    if (typeof parsed.s !== 'number' || !Number.isFinite(parsed.s)) return null;
    if (!Array.isArray(parsed.p) || !parsed.p.every((x) => typeof x === 'string')) return null;
    if (!isValidNode(parsed.r)) return null;

    const safeName = parsed.n.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48) || 'Specimen-0A';
    const safeArchetype =
      typeof parsed.a === 'string'
        ? parsed.a.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48)
        : undefined;

    return {
      id: parsed.id.slice(0, 64),
      name: safeName,
      generation: Math.max(0, Math.floor(parsed.g)),
      parentIds: parsed.p.slice(0, 8).map((x) => x.slice(0, 64)),
      duration: clamp(parsed.d, 0.05, 6.0),
      seed: Math.floor(parsed.s),
      ...(safeArchetype ? { archetype: safeArchetype } : {}),
      root: cloneAst(parsed.r),
    };
  } catch {
    return null;
  }
}
