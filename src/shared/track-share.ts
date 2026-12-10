/**
 * Step E4: a drawing as a short piece of text, so a room can hold it and a link can carry it.
 *
 * The pen stroke is thinned (Douglas-Peucker) and written as whole half-metres, as differences from the point before,
 * in a compact binary form turned into URL-safe base64. A typical track is 300 to 900 characters. Everyone who gets the
 * text decodes the same drawing and builds the same road from it, which is why the room holds the text and not the
 * author's raw stroke: what the author drives is exactly what their friends drive.
 *
 * Pure numbers and strings: tested in node, and the same on every client and in the room.
 */
import { buildTrack, parseDrawing, type BuildResult, type Drawing, type FeatureSticker, type Sticker, type Theme } from './track-build';
import type { RoadSurface } from './tracks';

/** The longest code the room or a link will carry. */
export const MAX_CODE = 2800;
const VERSION = 1;
const SURFACES: readonly RoadSurface[] = ['regolith', 'tarmac', 'dirt', 'sand'];
/** Append only: a feature's number in the code is its place here, so old links keep working. */
const FEATURES = ['jump', 'mud', 'water', 'dip', 'table', 'mega', 'kicker', 'launch', 'stepup', 'whoops', 'double', 'gap'] as const satisfies readonly FeatureSticker[];
/** Stroke points are kept to this grid (metres): fine enough that a bend keeps its radius. */
const UNIT = 0.5;
/** How coarse the thinning may get, tried in turn until the code fits and the road still builds. */
const TOLERANCES = [0.8, 1.2, 2, 3.2];
/** A shared road may differ this much in length from the drawn one before it counts as a different track. */
const LENGTH_SLACK = 0.03;

// ---- bytes ----

function putVarint(out: number[], n: number): void {
  let v = Math.max(0, Math.floor(n));
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);
}

const zig = (n: number): number => (n < 0 ? -2 * n - 1 : 2 * n);
const unzig = (n: number): number => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);

class Reader {
  private i = 0;
  constructor(private readonly b: Uint8Array) {}
  get done(): boolean {
    return this.i >= this.b.length;
  }
  byte(): number {
    if (this.i >= this.b.length) throw new Error('short');
    return this.b[this.i++]!;
  }
  varint(): number {
    let v = 0;
    let scale = 1;
    for (let k = 0; k < 5; k++) {
      const c = this.byte();
      v += (c & 0x7f) * scale;
      if (c < 0x80) return v;
      scale *= 0x80;
    }
    throw new Error('long varint');
  }
  bytes(n: number): Uint8Array {
    if (n < 0 || this.i + n > this.b.length) throw new Error('short');
    const s = this.b.subarray(this.i, this.i + n);
    this.i += n;
    return s;
  }
}

function toBase64Url(bytes: number[]): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

// ---- thinning ----

/** Douglas-Peucker: the fewest points that keep the line within `tol` metres of the original. */
export function thin(points: ReadonlyArray<[number, number]>, tol: number): Array<[number, number]> {
  const n = points.length;
  if (n <= 2) return points.map(([x, z]) => [x, z]);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = points[a]!;
    const [bx, bz] = points[b]!;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    let far = -1;
    let worst = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, pz] = points[i]!;
      const d = len < 1e-9 ? Math.hypot(px - ax, pz - az) : Math.abs((px - ax) * dz - (pz - az) * dx) / len;
      if (d > worst) {
        worst = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push([points[i]![0], points[i]![1]]);
  return out;
}

// ---- the code ----

/** The drawing as text. Its stroke is snapped to the half-metre grid, so thin it first if it should be short. */
export function encodeDrawing(d: Drawing): string {
  const out: number[] = [VERSION, d.theme === 'moon' ? 1 : 0];
  const name = [...new TextEncoder().encode(d.name)].slice(0, 120);
  putVarint(out, name.length);
  out.push(...name);
  putVarint(out, d.stroke.length);
  let px = 0;
  let pz = 0;
  for (const [x, z] of d.stroke) {
    const ux = Math.round(x / UNIT);
    const uz = Math.round(z / UNIT);
    putVarint(out, zig(ux - px));
    putVarint(out, zig(uz - pz));
    px = ux;
    pz = uz;
  }
  putVarint(out, d.stickers.length);
  for (const s of d.stickers) {
    if (s.kind === 'surface') {
      out.push(Math.max(0, SURFACES.indexOf(s.surface)));
      putVarint(out, Math.round(s.at / UNIT));
      putVarint(out, Math.round(s.length));
    } else {
      out.push(4 + Math.max(0, FEATURES.indexOf(s.feature)));
      putVarint(out, Math.round(s.at / UNIT));
    }
  }
  return toBase64Url(out);
}

/** A drawing from its text, or null if the text is not one. Data from outside: everything is checked. */
export function decodeDrawing(code: unknown): Drawing | null {
  if (typeof code !== 'string' || code.length < 4 || code.length > MAX_CODE) return null;
  const bytes = fromBase64Url(code);
  if (!bytes) return null;
  try {
    const r = new Reader(bytes);
    if (r.byte() !== VERSION) return null;
    const theme: Theme = r.byte() === 1 ? 'moon' : 'field';
    const nameBytes = r.varint();
    if (nameBytes > 120) return null;
    const name = new TextDecoder().decode(r.bytes(nameBytes));
    const n = r.varint();
    if (n < 2 || n > 2000) return null;
    const stroke: Array<[number, number]> = [];
    let ux = 0;
    let uz = 0;
    for (let i = 0; i < n; i++) {
      ux += unzig(r.varint());
      uz += unzig(r.varint());
      stroke.push([ux * UNIT, uz * UNIT]);
    }
    const count = r.varint();
    if (count > 60) return null;
    const stickers: Sticker[] = [];
    for (let i = 0; i < count; i++) {
      const kind = r.byte();
      const at = r.varint() * UNIT;
      if (kind < 4) stickers.push({ kind: 'surface', surface: SURFACES[kind]!, at, length: r.varint() });
      else if (kind < 4 + FEATURES.length) stickers.push({ kind: 'feature', feature: FEATURES[kind - 4]!, at });
      else return null;
    }
    if (!r.done) return null;
    // The same checks and clamps as a drawing from storage: names cleaned, stickers kept to what the theme holds.
    return parseDrawing({ v: 1, name, theme, stroke, stickers });
  } catch {
    return null;
  }
}

export type ShareResult =
  | { ok: true; code: string; drawing: Drawing; built: Extract<BuildResult, { ok: true }> }
  | { ok: false; message: string };

/**
 * The drawing ready to share: thinned, written as text, read back and built. What comes back is the drawing as
 * everyone else will get it, so the author drives the same road their friends do. Fails, with a reason for the author,
 * if the drawing is not a road or no thinning keeps it a road of about the same length within the size limit.
 */
export function prepareShare(d: Drawing): ShareResult {
  const raw = buildTrack(d);
  if (!raw.ok) return { ok: false, message: raw.message };
  for (const tol of TOLERANCES) {
    const code = encodeDrawing({ ...d, stroke: thin(d.stroke, tol) });
    if (code.length > MAX_CODE) continue;
    const drawing = decodeDrawing(code);
    if (!drawing) continue;
    const built = buildTrack(drawing);
    if (!built.ok) continue;
    if (Math.abs(built.drawn.length - raw.drawn.length) > raw.drawn.length * LENGTH_SLACK) continue;
    if (built.drawn.closed !== raw.drawn.closed) continue;
    return { ok: true, code, drawing, built };
  }
  return { ok: false, message: 'This track is too detailed or too tight to share. Draw it with smoother, wider bends.' };
}
