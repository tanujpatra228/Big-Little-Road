/**
 * The ghost of a lap: the car's pose recorded at a steady rate, the time at every gate, and the final time.
 * Built to be stored as text (in this browser now, on a server later for ghosts of other players).
 */

/** Frames a second. Enough for a smooth replay with interpolation, small enough to keep (a minute is about 60 KB). */
export const GHOST_HZ = 20;
/** Floats in a frame: x, y, z, qx, qy, qz, qw, signed speed (m/s), front wheel steer (rad), nitro (0 or 1). */
const STRIDE = 10;
/** Ten minutes at most: a lap longer than this is not worth replaying. */
const MAX_FRAMES = GHOST_HZ * 600;

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  v: number;
  steer: number;
  boost: boolean;
}

export interface GhostRun {
  /** The car it was driven in. */
  role: string;
  /** The finished time, ms. */
  ms: number;
  /** The clock at each gate taken, ms from the start, the finish last. */
  splits: number[];
  /** STRIDE floats per frame, a frame every 1000 / GHOST_HZ ms from the start. */
  frames: Float32Array;
}

/** Records one run. Feed it every rendered frame; it keeps a frame at each tick of GHOST_HZ. */
export class GhostRecorder {
  private data: number[] = [];
  private splits: number[] = [];
  private full = false;
  private prev: { t: number; p: GhostPose } | null = null;

  get frameCount(): number {
    return this.data.length / STRIDE;
  }

  reset(): void {
    this.data = [];
    this.splits = [];
    this.full = false;
    this.prev = null;
  }

  /**
   * `t` is ms since the start of the run. Each tick of GHOST_HZ between the last pose fed and this one gets the pose
   * at exactly its time, blended between the two, so the replay keeps time whatever the frame rate.
   */
  add(t: number, p: GhostPose): void {
    if (this.full) return;
    const step = 1000 / GHOST_HZ;
    const want = Math.floor(t / step + 1e-6) + 1;
    const prev = this.prev;
    while (this.frameCount < want) {
      if (this.frameCount >= MAX_FRAMES) {
        this.full = true;
        return;
      }
      const tick = this.frameCount * step;
      const k = prev && t > prev.t ? Math.min(1, Math.max(0, (tick - prev.t) / (t - prev.t))) : 1;
      const a = prev?.p ?? p;
      const m = (x: number, y: number): number => x + (y - x) * k;
      const s = a.qx * p.qx + a.qy * p.qy + a.qz * p.qz + a.qw * p.qw < 0 ? -1 : 1;
      let qx = m(a.qx, s * p.qx);
      let qy = m(a.qy, s * p.qy);
      let qz = m(a.qz, s * p.qz);
      let qw = m(a.qw, s * p.qw);
      const len = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= len;
      qy /= len;
      qz /= len;
      qw /= len;
      this.data.push(m(a.x, p.x), m(a.y, p.y), m(a.z, p.z), qx, qy, qz, qw, m(a.v, p.v), m(a.steer, p.steer), (k < 0.5 ? a.boost : p.boost) ? 1 : 0);
    }
    this.prev = { t, p };
  }

  gate(t: number): void {
    this.splits.push(Math.round(t));
  }

  /** The finished run, or null when it ran past the ten-minute cap (there is no full replay of it). */
  finish(role: string, ms: number): GhostRun | null {
    if (this.full || this.frameCount === 0) return null;
    return { role, ms, splits: [...this.splits], frames: new Float32Array(this.data) };
  }
}

/** The ghost's pose `t` ms into its run, between the two frames either side; null before the first or after the last. */
export function sampleGhost(run: GhostRun, t: number): GhostPose | null {
  const n = run.frames.length / STRIDE;
  if (n === 0 || t < 0) return null;
  const f = t / (1000 / GHOST_HZ);
  if (f > n - 1) return null;
  const i = Math.min(n - 1, Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const a = i * STRIDE;
  const b = j * STRIDE;
  const k = f - i;
  const d = run.frames;
  const lerp = (o: number): number => d[a + o]! + (d[b + o]! - d[a + o]!) * k;
  // Quaternions: the short way round, then normalised (close frames make that as good as a slerp).
  const dot = d[a + 3]! * d[b + 3]! + d[a + 4]! * d[b + 4]! + d[a + 5]! * d[b + 5]! + d[a + 6]! * d[b + 6]!;
  const s = dot < 0 ? -1 : 1;
  let qx = d[a + 3]! + (s * d[b + 3]! - d[a + 3]!) * k;
  let qy = d[a + 4]! + (s * d[b + 4]! - d[a + 4]!) * k;
  let qz = d[a + 5]! + (s * d[b + 5]! - d[a + 5]!) * k;
  let qw = d[a + 6]! + (s * d[b + 6]! - d[a + 6]!) * k;
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  qx /= len;
  qy /= len;
  qz /= len;
  qw /= len;
  return { x: lerp(0), y: lerp(1), z: lerp(2), qx, qy, qz, qw, v: lerp(7), steer: lerp(8), boost: d[a + 9]! > 0.5 };
}

/** How far ahead (negative) or behind (positive) the ghost you are at a gate, ms; null when the ghost has no such gate. */
export function splitDelta(run: GhostRun, gateIndex: number, t: number): number | null {
  const g = run.splits[gateIndex];
  return g === undefined ? null : Math.round(t - g);
}

/** "-0.42" or "+1.30": a split as the driver reads it, seconds. */
export function fmtDelta(ms: number): string {
  return `${ms <= 0 ? '-' : '+'}${(Math.abs(ms) / 1000).toFixed(2)}`;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A run as text, to keep. The floats go little-endian whatever the machine. */
export function encodeGhost(run: GhostRun): string {
  const bytes = new Uint8Array(run.frames.length * 4);
  const view = new DataView(bytes.buffer);
  run.frames.forEach((v, i) => view.setFloat32(i * 4, v, true));
  return JSON.stringify({ v: 1, hz: GHOST_HZ, role: run.role, ms: run.ms, splits: run.splits, frames: toBase64(bytes) });
}

/** A run back from text, or null for anything that is not a whole, sane run. */
export function decodeGhost(text: string | null): GhostRun | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as { v?: unknown; hz?: unknown; role?: unknown; ms?: unknown; splits?: unknown; frames?: unknown };
    if (o.v !== 1 || o.hz !== GHOST_HZ || typeof o.role !== 'string' || typeof o.ms !== 'number' || !(o.ms > 0)) return null;
    if (!Array.isArray(o.splits) || !o.splits.every((s) => typeof s === 'number' && Number.isFinite(s))) return null;
    if (typeof o.frames !== 'string') return null;
    const bytes = fromBase64(o.frames);
    if (bytes.length === 0 || bytes.length % (STRIDE * 4) !== 0 || bytes.length / 4 / STRIDE > MAX_FRAMES) return null;
    const view = new DataView(bytes.buffer);
    const frames = new Float32Array(bytes.length / 4);
    for (let i = 0; i < frames.length; i++) {
      const v = view.getFloat32(i * 4, true);
      if (!Number.isFinite(v)) return null;
      frames[i] = v;
    }
    return { role: o.role, ms: o.ms, splits: o.splits as number[], frames };
  } catch {
    return null;
  }
}
