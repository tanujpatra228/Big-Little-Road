/**
 * Step E1 of the track editor (PLAN.md section 0f): a pen stroke becomes an ordered road.
 *
 * The stroke is the pen's path from pen down to pen up, in world metres, in the order it was drawn. That order is what
 * makes a figure-eight possible: every point knows its place along the lap, so the two passes through a crossing are
 * two different places on the road, not one.
 *
 * What this does, in order:
 * 1. Trims an overshoot: a circle drawn past its own start is cut where the end crosses the beginning.
 * 2. Resamples the stroke every `spacing` metres and smooths the hand's jitter (a Gaussian along the path, wider
 *    until no bend is tighter than a car can turn).
 * 3. Closes it into a circuit if the pen was lifted within `closeWithin` metres of where it went down, else it is an
 *    open run from the start to a finish.
 * 4. Checks it can be a road: long enough, not too long, inside the map, no bend tighter than `minRadius`, crossings
 *    only at a steep angle and no more than `maxCrossings`, no road running over or beside itself.
 *
 * Pure numbers, no DOM, no physics: the same answer in every browser, so it can be tested in node and checked by the
 * room as well as drawn by the editor.
 */

export interface StrokePoint {
  x: number;
  z: number;
}

/** A point of the road: the same fields as a `PathPoint` of tracks.ts, so the track code can take it as it is. */
export interface DrawnPoint {
  x: number;
  z: number;
  /** Distance along the road from the pen-down point, metres. */
  s: number;
  /** Curvature, 1 over the radius, unsigned. */
  k: number;
  /** Heading as a unit vector (the direction of travel). */
  hx: number;
  hz: number;
}

/** Where the road crosses itself: the two places along it (`s1` < `s2`), the point and the angle between the two passes. */
export interface Crossing {
  s1: number;
  s2: number;
  x: number;
  z: number;
  /** Degrees, 0 to 90: the smaller angle between the two roads. */
  angle: number;
}

export interface DrawnTrack {
  /** A circuit (the pen came back to the start) or an open run (a start line and a separate finish). */
  closed: boolean;
  points: DrawnPoint[];
  /** Metres between points. */
  spacing: number;
  /** Length of the road in metres. For a circuit it includes the closing stretch from the last point back to the first. */
  length: number;
  /** The way the first point faces, radians, 0 faces +z (like `startYaw` of a race). */
  startYaw: number;
  /**
   * Metres of straight road laid behind the pen-down point of an open road, so the cars have road to stand on. The start
   * line is that far along: distances still count from the first point, which is now the beginning of the lead-in. 0 or
   * missing for a circuit, which has the closing stretch behind its line. Added by track-build.ts, not by the compiler.
   */
  runup?: number;
  crossings: Crossing[];
  /** The tightest bend, as a radius in metres (Infinity for a dead straight road). */
  minRadius: number;
  /** How wide the smoothing had to be (metres of the Gaussian's spread): the wobblier the hand, the more. */
  smoothing: number;
}

export type DrawFailure =
  | 'invalid'
  | 'too-short-stroke'
  | 'too-short'
  | 'too-long'
  | 'out-of-bounds'
  | 'too-tight'
  | 'overlap'
  | 'shallow-crossing'
  | 'too-many-crossings';

export type DrawResult = { ok: true; track: DrawnTrack } | { ok: false; reason: DrawFailure; message: string };

export interface DrawOptions {
  /** Road width, metres: it decides how close two parts of the road may come. */
  width?: number;
  /** The tightest bend a car can be asked to turn, metres. */
  minRadius?: number;
  /** Metres between the points of the road. */
  spacing?: number;
  /** Half the size of the map the road must stay inside, metres (0 for no limit). The wall is kept clear as well. */
  bounds?: number;
  /** Lifting the pen this close to where it went down closes the circuit, metres. */
  closeWithin?: number;
  minLength?: number;
  maxLength?: number;
  /** The smallest angle two parts of the road may cross at, degrees. */
  minCrossingDeg?: number;
  maxCrossings?: number;
}

export const DRAW_DEFAULTS = {
  width: 14,
  /**
   * Hairpins are allowed, even very tight ones: a car drifts round a 10 to 16 m radius (shared/drift.ts) and a slow
   * one turns tighter still. The road is the set of points near its centre line, so a bend tighter than half the
   * width just fills in its inside edge. The floor only keeps out scribbles.
   */
  minRadius: 4,
  spacing: 2,
  bounds: 280,
  closeWithin: 25,
  minLength: 400,
  maxLength: 4000,
  minCrossingDeg: 35,
  maxCrossings: 3,
} as const;

/** How many metres of the stroke are the smallest to bother with before the pen has not really drawn anything. */
const MIN_STROKE_LENGTH = 40;
/** The widths of the smoothing tried, narrowest first: the first that leaves no bend too tight is used. */
const SMOOTHING_STEPS = [5, 8, 12, 17, 24, 32];
/** Room kept between the road's edge and the wall, metres. */
const WALL_MARGIN = 12;

const fail = (reason: DrawFailure, message: string): DrawResult => ({ ok: false, reason, message });

const wrapAngle = (a: number): number => {
  let v = a;
  while (v > Math.PI) v -= 2 * Math.PI;
  while (v < -Math.PI) v += 2 * Math.PI;
  return v;
};

function polylineLength(pts: readonly StrokePoint[], closed: boolean): number {
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z);
  if (closed && pts.length > 1) len += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.z - pts[pts.length - 1]!.z);
  return len;
}

/** Points every `spacing` metres along the polyline. An open one keeps both ends exactly; a closed one has `n` points and no repeat. */
export function resample(pts: readonly StrokePoint[], spacing: number, closed: boolean): StrokePoint[] {
  const loop = closed ? [...pts, pts[0]!] : [...pts];
  const total = polylineLength(loop, false);
  const n = Math.max(closed ? 8 : 2, Math.round(total / spacing));
  const step = total / n;
  const count = closed ? n : n + 1;
  const out: StrokePoint[] = [];
  let seg = 0;
  let segStart = 0; // distance along the polyline where segment `seg` begins
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (seg < loop.length - 2) {
      const l = Math.hypot(loop[seg + 1]!.x - loop[seg]!.x, loop[seg + 1]!.z - loop[seg]!.z);
      if (segStart + l >= target) break;
      segStart += l;
      seg++;
    }
    const a = loop[seg]!;
    const b = loop[seg + 1]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const t = l > 1e-9 ? Math.min(1, Math.max(0, (target - segStart) / l)) : 0;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  if (!closed) out[out.length - 1] = { x: pts[pts.length - 1]!.x, z: pts[pts.length - 1]!.z };
  return out;
}

/** A Gaussian along the path. A circuit wraps round; an open road is mirrored through its ends so they stay where they are. */
function smooth(pts: readonly StrokePoint[], sigmaMetres: number, spacing: number, closed: boolean): StrokePoint[] {
  const n = pts.length;
  const sigma = sigmaMetres / spacing;
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const weights: number[] = [];
  let sum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    weights.push(w);
    sum += w;
  }
  const at = (i: number): StrokePoint => {
    if (closed) return pts[((i % n) + n) % n]!;
    if (i >= 0 && i < n) return pts[i]!;
    // Point reflection through the end point, so a straight end stays straight and the end itself does not move.
    const edge = i < 0 ? 0 : n - 1;
    const j = Math.min(n - 1, Math.max(0, 2 * edge - i));
    return { x: 2 * pts[edge]!.x - pts[j]!.x, z: 2 * pts[edge]!.z - pts[j]!.z };
  };
  const out: StrokePoint[] = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push({ x: pts[i]!.x, z: pts[i]!.z });
      continue;
    }
    let x = 0;
    let z = 0;
    for (let k = -radius; k <= radius; k++) {
      const p = at(i + k);
      const w = weights[k + radius]!;
      x += p.x * w;
      z += p.z * w;
    }
    out.push({ x: x / sum, z: z / sum });
  }
  return out;
}

/** The road as points with arc length, heading and curvature, from evenly spaced positions. */
export function describe(pts: readonly StrokePoint[], spacing: number, closed: boolean): { points: DrawnPoint[]; length: number } {
  const n = pts.length;
  const idx = (i: number): number => (closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)));
  // The heading of the segment starting at point i. On an open road the last point has no segment: the one before stands in.
  const head = (i: number): number => {
    const j = closed ? idx(i) : Math.min(n - 2, Math.max(0, i));
    const a = pts[j]!;
    const b = pts[idx(j + 1)]!;
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const W = 3;
  const points: DrawnPoint[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const h = head(i);
    const next = pts[idx(i + 1)]!;
    points.push({
      x: p.x,
      z: p.z,
      s,
      k: Math.abs(wrapAngle(head(i + W) - head(i - W))) / (2 * W * spacing),
      hx: Math.sin(h),
      hz: Math.cos(h),
    });
    if (closed || i < n - 1) s += Math.hypot(next.x - p.x, next.z - p.z);
  }
  return { points, length: s };
}

/** Where segment a1-a2 crosses segment b1-b2, if they do: the point and the angle between the lines (degrees, 0 to 90). */
function intersect(a1: StrokePoint, a2: StrokePoint, b1: StrokePoint, b2: StrokePoint): { x: number; z: number; angle: number } | null {
  const rx = a2.x - a1.x;
  const rz = a2.z - a1.z;
  const sx = b2.x - b1.x;
  const sz = b2.z - b1.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = b1.x - a1.x;
  const qz = b1.z - a1.z;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const cos = Math.abs(rx * sx + rz * sz) / (Math.hypot(rx, rz) * Math.hypot(sx, sz));
  return { x: a1.x + rx * t, z: a1.z + rz * t, angle: (Math.acos(Math.min(1, cos)) * 180) / Math.PI };
}

/**
 * A stroke that went on past its own start (a circle drawn round and a bit more) is cut where its end crosses its
 * beginning at a shallow angle, and so becomes a clean circuit. A steep crossing is left alone: that is a real crossing.
 */
function trimOvershoot(pts: StrokePoint[], spacing: number, minCrossingDeg: number): StrokePoint[] | null {
  const n = pts.length;
  const span = Math.min(n - 2, Math.max(8, Math.round(Math.min(polylineLength(pts, false) * 0.3, 200) / spacing)));
  for (let j = n - 2; j >= n - span; j--) {
    for (let i = 0; i < span; i++) {
      if (i + 1 >= j) continue;
      const hit = intersect(pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!);
      if (hit && hit.angle < minCrossingDeg) return [{ x: hit.x, z: hit.z }, ...pts.slice(i + 1, j + 1)];
    }
  }
  return null;
}

/** Whether a pen stroke has the numbers it needs to be looked at. */
function validStroke(stroke: readonly StrokePoint[]): boolean {
  return Array.isArray(stroke) && stroke.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z));
}

/** Turns the pen's path into a road, or says why it cannot be one. */
export function compileStroke(stroke: readonly StrokePoint[], options: DrawOptions = {}): DrawResult {
  const o = { ...DRAW_DEFAULTS, ...options };
  if (!validStroke(stroke)) return fail('invalid', 'The stroke has points that are not numbers.');
  if (stroke.length < 2 || polylineLength(stroke, false) < MIN_STROKE_LENGTH) return fail('too-short-stroke', 'Draw a longer line.');

  // 1. Resample the raw stroke, so the tests below are about distance and not about how fast the hand moved.
  let pts = resample(stroke, o.spacing, false);

  // 2. A circle that overshoots its start is trimmed to a circuit.
  const trimmed = trimOvershoot(pts, o.spacing, o.minCrossingDeg);
  let closed = false;
  if (trimmed) {
    pts = trimmed;
    closed = true;
  } else {
    const gap = Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.z - pts[pts.length - 1]!.z);
    closed = gap <= o.closeWithin && polylineLength(pts, false) > o.minLength * 0.6;
  }
  pts = resample(pts, o.spacing, closed);

  // 3. Smooth the jitter, as little as will do: widen the smoothing until no bend is tighter than a car can turn.
  const limit = 1 / o.minRadius;
  let best: { points: DrawnPoint[]; length: number } | null = null;
  let sigma = 0;
  let worstK = 0;
  let worstS = 0;
  for (const step of SMOOTHING_STEPS) {
    const sm = resample(smooth(pts, step, o.spacing, closed), o.spacing, closed);
    const d = describe(sm, o.spacing, closed);
    // A tolerance of 8% on the limit: the curvature is measured over a few points, so it is a little noisy.
    let k = 0;
    let at = 0;
    for (const p of d.points) {
      if (p.k > k) {
        k = p.k;
        at = p.s;
      }
    }
    best = d;
    sigma = step;
    worstK = k;
    worstS = at;
    if (k <= limit * 1.08) break;
  }
  if (!best) return fail('invalid', 'The stroke could not be read.');
  if (worstK > limit * 1.08) {
    return fail('too-tight', `A bend at ${Math.round(worstS)} m is too tight (a radius of ${(1 / worstK).toFixed(0)} m; the tightest allowed is ${o.minRadius} m).`);
  }

  // 4. Length and bounds.
  if (best.length < o.minLength) return fail('too-short', `The road is ${Math.round(best.length)} m long; it needs at least ${o.minLength} m.`);
  if (best.length > o.maxLength) return fail('too-long', `The road is ${Math.round(best.length)} m long; the most is ${o.maxLength} m.`);
  if (o.bounds > 0) {
    const room = o.bounds - o.width / 2 - WALL_MARGIN;
    for (const p of best.points) if (Math.abs(p.x) > room || Math.abs(p.z) > room) return fail('out-of-bounds', 'The road runs too close to the edge of the map.');
  }

  // 5. The road against itself.
  const crossings = findCrossings(best.points, best.length, closed, o);
  if (!Array.isArray(crossings)) return crossings;

  const first = best.points[0]!;
  return {
    ok: true,
    track: {
      closed,
      points: best.points,
      spacing: o.spacing,
      length: best.length,
      startYaw: Math.atan2(first.hx, first.hz),
      crossings,
      minRadius: worstK > 1e-6 ? 1 / worstK : Infinity,
      smoothing: sigma,
    },
  };
}

/**
 * Every crossing of the road with itself, or a failure. Two parts of the road are "far apart along it" when more than a
 * few widths of road lie between them: only those are compared, so a bend does not count as touching itself.
 */
function findCrossings(points: readonly DrawnPoint[], length: number, closed: boolean, o: Required<DrawOptions>): Crossing[] | DrawResult {
  const n = points.length;
  const spacing = o.spacing;
  const apart = Math.max(40, o.width * 4); // arc distance beyond which two parts are different parts of the road
  const arc = (i: number, j: number): number => {
    const d = Math.abs(i - j) * spacing;
    return closed ? Math.min(d, length - d) : d;
  };
  const found: Crossing[] = [];
  const segs = closed ? n : n - 1;
  const next = (i: number): StrokePoint => points[(i + 1) % n]!;
  for (let i = 0; i < segs; i++) {
    for (let j = i + 1; j < segs; j++) {
      if (arc(i, j) <= apart) continue;
      const hit = intersect(points[i]!, next(i), points[j]!, next(j));
      if (!hit) continue;
      const s1 = points[i]!.s;
      const s2 = points[j]!.s;
      // Several neighbouring segments report the same crossing: it is one.
      if (found.some((c) => Math.hypot(c.x - hit.x, c.z - hit.z) < o.width)) continue;
      found.push({ s1, s2, x: hit.x, z: hit.z, angle: hit.angle });
    }
  }
  for (const c of found) {
    if (c.angle < o.minCrossingDeg) return fail('shallow-crossing', `The road crosses itself at ${Math.round(c.angle)} degrees; it has to cross at ${o.minCrossingDeg} degrees or more.`);
  }
  if (found.length > o.maxCrossings) return fail('too-many-crossings', `The road crosses itself ${found.length} times; the most is ${o.maxCrossings}.`);

  // Any two far-apart parts closer than a road's width must be at a crossing: otherwise one road lies over or beside another.
  const w = o.width * 0.9;
  const w2 = w * w;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (arc(i, j) <= apart) continue;
      const a = points[i]!;
      const b = points[j]!;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      if (dx * dx + dz * dz >= w2) continue;
      const atCrossing = found.some((c) => Math.hypot(c.x - a.x, c.z - a.z) < o.width * 2 && Math.hypot(c.x - b.x, c.z - b.z) < o.width * 2);
      if (!atCrossing) return fail('overlap', `The road runs into itself at ${Math.round(a.s)} m and ${Math.round(b.s)} m.`);
    }
  }
  return found.sort((p, q) => p.s1 - q.s1);
}
