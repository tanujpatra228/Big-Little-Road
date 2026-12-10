import { describe, resample } from './track-draw';

/**
 * Race tracks as data. A track is a closed loop of straights joined by circular corners: a list of
 * vertices, each with the radius of the corner rounded into it. Everything else (the centreline, its
 * curvature, where the straights and corners are, the ground painted along it, the kerbs, the gates a
 * race uses) is worked out from that, the same way in every browser, so nothing about a track is stored
 * twice and no two players can disagree about where the road is.
 */

export interface TrackVertex {
  x: number;
  z: number;
  /** Radius of the corner rounded into this vertex, metres. */
  r: number;
}

/** Something built into the road, placed `at` metres after the start line. All of them are shaped in the ground itself. */
export type RoadSurface = 'tarmac' | 'dirt' | 'sand' | 'regolith';

export type TrackFeature =
  /** A table jump: a ramp up, a flat top, a slope down. Across the road and a little beyond it. */
  | { kind: 'jump'; at: number; up: number; top: number; down: number; height: number }
  /** A dip full of mud: it slows everything, the Hauler least. Wide enough that going round on the grass costs as much. */
  | { kind: 'mud'; at: number; length: number }
  /** A ford: a dip below the waterline, so water on the road, and the slowest ground there is. */
  | { kind: 'water'; at: number; length: number }
  /**
   * A gap jump across a ford. In the middle lane (`lane` metres wide) a ramp rises `height` over `up` metres
   * and ends at a lip, then `pit` metres of water, then a bank back up to the road over `bank` metres. A car
   * fast enough flies across; a slower one drops into the water. The rest of the road is the ford itself,
   * the slow way round.
   */
  | { kind: 'gap'; at: number; up: number; height: number; pit: number; bank: number; lane: number }
  /** A crater the road runs through: a smooth bowl in the road, `depth` metres down in the middle, with no water and no mud in it. */
  | { kind: 'dip'; at: number; length: number; depth: number }
  /** Whoops: `count` rollers `pitch` metres apart, `height` high. Taken slow they rock the car; taken fast it skims their tops. */
  | { kind: 'whoops'; at: number; count: number; pitch: number; height: number }
  /**
   * A double: a take-off ramp rises `height` over `up` metres to a lip and drops back to the road, then `gap` metres of
   * flat road, then a landing ramp: a short face up over `face` metres, back to `height`, and a long slope down over
   * `down`. A car fast enough lands on the slope; a slow one lands in the gap and climbs the face.
   */
  | { kind: 'double'; at: number; up: number; height: number; gap: number; face: number; down: number };

export interface TrackDef {
  id: string;
  name: string;
  /** Road width, metres. */
  width: number;
  /** In driving order. The loop closes from the last vertex back to the first. */
  vertices: readonly TrackVertex[];
  /** Where the start and finish line is (the nearest point of the road to this). */
  start: { x: number; z: number };
  /** A pit box beside the road this far after the line, on the inside of the loop. */
  pit?: { ahead: number };
  /** What the road is made of. Tarmac if left out. */
  surface?: RoadSurface;
  /** Stretches (metres from the start line) made of something else, for a track that is part paved and part dirt. */
  surfaces?: ReadonlyArray<{ from: number; to: number; surface: RoadSurface }>;
  /** Jumps, mud pits and fords. */
  features?: readonly TrackFeature[];
  /**
   * A road drawn with the pen (track-draw.ts), in driving order: the points are the road, the distance counts from the
   * first of them, and `vertices` and `start` are ignored. An open one has a start line and a separate finish.
   */
  drawn?: { points: ReadonlyArray<{ x: number; z: number }>; closed: boolean; /** Metres of lead-in before the start line of an open road (see DrawnTrack). */ runup?: number };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far each feature reaches either side of the road's edge. A pit is wide so the grass beside it is no way round. */
export const FEATURE_REACH = { jump: 5, mud: 13, water: 13, gap: 13, dip: 14, whoops: 5, double: 5 } as const;
/** How long the back of a take-off lip is, metres: the drop from the lip of a double back to the road. */
export const LIP_DROP = 1.6;

/** A ramp (jump, whoops, double) is shaped into the road only, with a short shoulder; the pits and craters reach out over the verge. */
export function isRamp(f: TrackFeature): boolean {
  return f.kind === 'jump' || f.kind === 'whoops' || f.kind === 'double';
}
/** The lowest the floor of a ford goes, as a drop from the road: 0.4 m under the waterline (the road is at 0.2, the water at -1.2). */
export const FORD_DROP = 1.8;
export const MUD_DROP = 0.65;

/** What the road is made of `s` metres after the start line. */
export function roadSurfaceAt(def: TrackDef, s: number): RoadSurface {
  for (const z of def.surfaces ?? []) if (s >= z.from && s < z.to) return z.surface;
  return def.surface ?? 'tarmac';
}

export function featureLength(f: TrackFeature): number {
  if (f.kind === 'jump') return f.up + f.top + f.down;
  if (f.kind === 'gap') return f.up + f.pit + f.bank;
  if (f.kind === 'whoops') return f.count * f.pitch;
  if (f.kind === 'double') return f.up + LIP_DROP + f.gap + f.face + f.down;
  return f.length;
}

/**
 * The change a feature makes to the ground, `u` metres into it, as a height added to the road. Zero outside it.
 * A jump's ramp is a straight slope with only its very foot softened, so it launches a car off its lip.
 */
export function featureHeight(f: TrackFeature, u: number, lateral = 0): number {
  const len = featureLength(f);
  if (u < 0 || u > len) return 0;
  if (f.kind === 'gap') {
    // Outside the lane the whole length is a ford; in the lane it is the ramp, the gap and the bank.
    const ford = -FORD_DROP * smoothstep(0, 7, u) * (1 - smoothstep(len - 7, len, u));
    const inLane = Math.abs(lateral) < f.lane / 2 + 1.5 ? 1 - smoothstep(f.lane / 2, f.lane / 2 + 1.5, Math.abs(lateral)) : 0;
    let lane: number;
    if (u < f.up) lane = f.height * (u / f.up) * smoothstep(0, 1.5, u);
    else if (u < f.up + f.pit) lane = f.height + (-FORD_DROP - f.height) * smoothstep(f.up, f.up + 1.2, u);
    else lane = -FORD_DROP * (1 - (u - f.up - f.pit) / f.bank);
    return ford + (lane - ford) * inLane;
  }
  if (f.kind === 'jump') {
    if (u < f.up) return f.height * (u / f.up) * smoothstep(0, 1.5, u);
    if (u < f.up + f.top) return f.height;
    return f.height * (1 - (u - f.up - f.top) / f.down);
  }
  if (f.kind === 'whoops') return f.height * (0.5 - 0.5 * Math.cos((u / f.pitch) * Math.PI * 2));
  if (f.kind === 'double') {
    if (u < f.up) return f.height * (u / f.up) * smoothstep(0, 1.5, u);
    let v = u - f.up;
    if (v < LIP_DROP) return f.height * (1 - smoothstep(0, LIP_DROP, v));
    v -= LIP_DROP + f.gap;
    if (v < 0) return 0;
    if (v < f.face) return f.height * smoothstep(0, f.face, v);
    return f.height * (1 - (v - f.face) / f.down);
  }
  if (f.kind === 'dip') {
    const edge = f.length * 0.45;
    return -f.depth * smoothstep(0, edge, u) * (1 - smoothstep(f.length - edge, f.length, u));
  }
  const edge = 7;
  const depth = f.kind === 'mud' ? MUD_DROP : FORD_DROP;
  return -depth * smoothstep(0, edge, u) * (1 - smoothstep(f.length - edge, f.length, u));
}

export interface PathPoint {
  x: number;
  z: number;
  /** Distance along the loop from the first point, metres. */
  s: number;
  /** Curvature, 1 over the radius, unsigned. */
  k: number;
  /** Heading as a unit vector (the direction of travel). */
  hx: number;
  hz: number;
}

export interface TrackPath {
  pts: PathPoint[];
  length: number;
  spacing: number;
  /** A loop (the last point joins the first) or an open run from a start to a finish. */
  closed: boolean;
}

const unit = (x: number, z: number): { x: number; z: number } => {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
};

/** The loop as a dense polyline: each straight, then the arc that rounds the next vertex. */
function denseLoop(def: TrackDef, step: number): Array<{ x: number; z: number }> {
  const n = def.vertices.length;
  const out: Array<{ x: number; z: number }> = [];
  // For each vertex: where the arc starts and ends, and its centre.
  const arcs = def.vertices.map((v, i) => {
    const p = def.vertices[(i + n - 1) % n]!;
    const q = def.vertices[(i + 1) % n]!;
    const u1 = unit(p.x - v.x, p.z - v.z);
    const u2 = unit(q.x - v.x, q.z - v.z);
    const cos = Math.min(1, Math.max(-1, u1.x * u2.x + u1.z * u2.z));
    const theta = Math.acos(cos); // the angle between the two sides
    const t = v.r / Math.tan(theta / 2); // how far from the vertex the arc touches each side
    const bis = unit(u1.x + u2.x, u1.z + u2.z);
    const cd = v.r / Math.sin(theta / 2);
    return {
      a: { x: v.x + u1.x * t, z: v.z + u1.z * t },
      b: { x: v.x + u2.x * t, z: v.z + u2.z * t },
      c: { x: v.x + bis.x * cd, z: v.z + bis.z * cd },
      r: v.r,
      turn: Math.PI - theta,
    };
  });
  for (let i = 0; i < n; i++) {
    const prev = arcs[(i + n - 1) % n]!;
    const cur = arcs[i]!;
    // The straight from the previous arc's end to this arc's start.
    const len = Math.hypot(cur.a.x - prev.b.x, cur.a.z - prev.b.z);
    const steps = Math.max(1, Math.round(len / step));
    for (let j = 0; j < steps; j++) out.push({ x: prev.b.x + ((cur.a.x - prev.b.x) * j) / steps, z: prev.b.z + ((cur.a.z - prev.b.z) * j) / steps });
    // The arc, about the centre, the short way round.
    const a0 = Math.atan2(cur.a.z - cur.c.z, cur.a.x - cur.c.x);
    const a1 = Math.atan2(cur.b.z - cur.c.z, cur.b.x - cur.c.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const asteps = Math.max(2, Math.ceil((Math.abs(da) * cur.r) / step));
    for (let j = 0; j < asteps; j++) {
      const a = a0 + (da * j) / asteps;
      out.push({ x: cur.c.x + Math.cos(a) * cur.r, z: cur.c.z + Math.sin(a) * cur.r });
    }
  }
  return out;
}

/** A road from points in driving order, sampled every `spacing` metres, with heading and curvature at each point. */
export function pathFromPoints(points: ReadonlyArray<{ x: number; z: number }>, closed: boolean, spacing = 2): TrackPath {
  const d = describe(resample(points, spacing, closed), spacing, closed);
  return { pts: d.points, length: d.length, spacing, closed };
}

/** The loop sampled every `spacing` metres, with heading and curvature at each point. */
export function trackPath(def: TrackDef, spacing = 2): TrackPath {
  if (def.drawn) return pathFromPoints(def.drawn.points, def.drawn.closed, spacing);
  const dense = denseLoop(def, spacing / 2);
  // Resample by arc length.
  const closedDense = [...dense, dense[0]!];
  const raw: Array<{ x: number; z: number }> = [closedDense[0]!];
  let carry = 0;
  let last = closedDense[0]!;
  for (let i = 1; i < closedDense.length; i++) {
    const p = closedDense[i]!;
    let seg = Math.hypot(p.x - last.x, p.z - last.z);
    while (carry + seg >= spacing) {
      const f = (spacing - carry) / seg;
      last = { x: last.x + (p.x - last.x) * f, z: last.z + (p.z - last.z) * f };
      raw.push(last);
      seg = Math.hypot(p.x - last.x, p.z - last.z);
      carry = 0;
    }
    carry += seg;
    last = p;
  }
  if (raw.length > 1 && Math.hypot(raw[raw.length - 1]!.x - raw[0]!.x, raw[raw.length - 1]!.z - raw[0]!.z) < spacing * 0.5) raw.pop();
  const n = raw.length;
  const at = (i: number) => raw[((i % n) + n) % n]!;
  const head = (i: number): number => Math.atan2(at(i + 1).x - at(i).x, at(i + 1).z - at(i).z);
  const wrap = (a: number): number => {
    let v = a;
    while (v > Math.PI) v -= 2 * Math.PI;
    while (v < -Math.PI) v += 2 * Math.PI;
    return v;
  };
  const W = 3;
  const pts: PathPoint[] = raw.map((p, i) => {
    const h = head(i);
    return { x: p.x, z: p.z, s: i * spacing, k: Math.abs(wrap(head(i + W) - head(i - W))) / (2 * W * spacing), hx: Math.sin(h), hz: Math.cos(h) };
  });
  return { pts, length: n * spacing, spacing, closed: true };
}

/** The same loop, started from the point nearest (x, z): distances count from there. Races and laps start at the line. */
export function startAt(path: TrackPath, x: number, z: number): TrackPath {
  let best = 0;
  let bd = Infinity;
  path.pts.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  const n = path.pts.length;
  const pts = path.pts.map((_, i) => {
    const p = path.pts[(best + i) % n]!;
    return { ...p, s: i * path.spacing };
  });
  return { ...path, pts };
}

/** The track's loop counted from its start line: distance 0 is the line. */
export function startPath(def: TrackDef, spacing = 2): TrackPath {
  // A drawn road already begins where the pen went down.
  if (def.drawn) return trackPath(def, spacing);
  return startAt(trackPath(def, spacing), def.start.x, def.start.z);
}

export interface PitBox {
  x: number;
  z: number;
  /** Direction of the road at the box (radians, 0 faces +z). */
  yaw: number;
  /** Metres along the road and across it. */
  length: number;
  width: number;
}

/** The pit box: a painted square on the verge on the inside of the loop, just after the line. Stop in it for a moment and the nitro tank is full. */
export function pitBox(def: TrackDef): PitBox | null {
  if (!def.pit) return null;
  const path = startPath(def, 2);
  const p = path.pts[Math.min(path.pts.length - 1, Math.round(def.pit.ahead / path.spacing))]!;
  // The inside of the loop is the right of the way of travel (the loop turns right): the left normal is (hz, -hx).
  const off = def.width / 2 + 5;
  return { x: p.x - p.hz * off, z: p.z + p.hx * off, yaw: Math.atan2(p.hx, p.hz), length: 9, width: 5 };
}

/** Stretches of the loop (distance ranges) whose curvature stays under `maxK`, at least `minLength` long, kept `inset` m clear of each end. */
export function straights(path: TrackPath, minLength: number, maxK = 0.004, inset = 8): Array<[number, number]> {
  const zones: Array<[number, number]> = [];
  const n = path.pts.length;
  // Start at a point that is in a corner, so a straight never straddles the seam. (An open road has no seam.)
  let first = path.closed ? path.pts.findIndex((p) => p.k >= maxK) : 0;
  if (first < 0) first = 0;
  let start = -1;
  for (let c = 0; c <= n; c++) {
    const i = (first + c) % n;
    const straight = c < n && path.pts[i]!.k < maxK;
    if (straight && start < 0) start = c;
    if (!straight && start >= 0) {
      const a = start * path.spacing + inset;
      const b = c * path.spacing - inset;
      if (b - a >= minLength) zones.push([(path.pts[first]!.s + a) % path.length, (path.pts[first]!.s + b) % path.length]);
      start = -1;
    }
  }
  return zones.sort((p, q) => p[0] - q[0]);
}

/** Stretches of the loop that are corners: curvature over `minK`, at least `minLength` long. */
export function corners(path: TrackPath, minK = 0.012, minLength = 20): Array<[number, number]> {
  const zones: Array<[number, number]> = [];
  const n = path.pts.length;
  let first = path.closed ? path.pts.findIndex((p) => p.k < minK) : 0;
  if (first < 0) first = 0;
  let start = -1;
  for (let c = 0; c <= n; c++) {
    const i = (first + c) % n;
    const hot = c < n && path.pts[i]!.k > minK;
    if (hot && start < 0) start = c;
    if (!hot && start >= 0) {
      const a = start * path.spacing;
      const b = c * path.spacing;
      if (b - a >= minLength) zones.push([(path.pts[first]!.s + a) % path.length, (path.pts[first]!.s + b) % path.length]);
      start = -1;
    }
  }
  return zones.sort((p, q) => p[0] - q[0]);
}

export interface Nearest {
  /** Distance to the centreline, metres. */
  dist: number;
  /** Distance along the loop of the nearest point. */
  s: number;
  /** Which side of the road: positive on the left of the direction of travel. */
  side: number;
  /** Index of the nearest path point. */
  index: number;
}

/** Fast "how far from the road, and where along it" for any point, using a grid of the path's points. */
export class TrackField {
  private readonly cell = 20;
  private readonly cells = new Map<number, number[]>();
  private readonly key = (cx: number, cz: number): number => (cx + 1000) * 4096 + (cz + 1000);

  constructor(readonly path: TrackPath) {
    path.pts.forEach((p, i) => {
      const k = this.key(Math.floor(p.x / this.cell), Math.floor(p.z / this.cell));
      const list = this.cells.get(k);
      if (list) list.push(i);
      else this.cells.set(k, [i]);
    });
  }

  /** The nearest path point within `reach` metres, or null if the road is further than that. */
  nearest(x: number, z: number, reach = 60): Nearest | null {
    const r = Math.ceil(reach / this.cell);
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    let best = Infinity;
    let bi = -1;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const list = this.cells.get(this.key(cx + dx, cz + dz));
        if (!list) continue;
        for (const i of list) {
          const p = this.path.pts[i]!;
          const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
          if (d < best) {
            best = d;
            bi = i;
          }
        }
      }
    }
    if (bi < 0 || best > reach * reach) return null;
    const p = this.path.pts[bi]!;
    // The driver's left of heading (hx, hz) is (hz, -hx): facing +z the left is +x.
    const side = (x - p.x) * p.hz - (z - p.z) * p.hx;
    return { dist: Math.sqrt(best), s: p.s, side, index: bi };
  }
}

/**
 * The Speedway: a paved circuit of about 1.5 km with five straights of 150 m or more (each long enough for
 * a full boost), a hairpin-ish corner in the top right, a long sweeper at the start and a dogleg on the
 * way back. Driven anticlockwise as seen from above (turning left). It is on the `speedway` map.
 */
export const SPEEDWAY: TrackDef = {
  id: 'speedway',
  name: 'Speedway',
  width: 14,
  start: { x: -90, z: -205 },
  pit: { ahead: 70 },
  vertices: [
    { x: -225, z: -205, r: 60 },
    { x: 225, z: -205, r: 60 },
    { x: 225, z: 200, r: 30 },
    { x: -30, z: 200, r: 35 },
    { x: -225, z: 85, r: 45 },
  ],
};


/**
 * The Dirt Circuit: a rougher loop of about 1.56 km on packed dirt, 12 m wide, with a mud pit and a jump on
 * the start straight, a ford, a gap jump that only a boosted car clears, and a bigger table jump. See docs/features/dirt-circuit.md.
 */
export const DIRT_CIRCUIT: TrackDef = {
  id: 'dirt',
  name: 'Dirt Circuit',
  width: 12,
  start: { x: -100, z: -205 },
  surface: 'dirt',
  vertices: [
    { x: -225, z: -205, r: 50 },
    { x: 225, z: -205, r: 55 },
    { x: 225, z: 60, r: 40 },
    { x: 110, z: 130, r: 30 },
    { x: 120, z: 215, r: 30 },
    { x: -140, z: 215, r: 40 },
    { x: -225, z: 20, r: 45 },
  ],
  features: [
    { kind: 'mud', at: 60, length: 26 },
    { kind: 'jump', at: 150, up: 8, top: 4, down: 10, height: 1.1 },
    { kind: 'water', at: 400, length: 22 },
    // The boost-only shortcut: a Scout at boost speed flies the 38 m gap; a plain Scout, a Relay (even boosted) and a Hauler drop
    // into the water. The F1 is fast enough to clear it without a boost.
    { kind: 'gap', at: 915, up: 12, height: 1.6, pit: 38, bank: 10, lane: 5 },
    { kind: 'jump', at: 1290, up: 12, top: 8, down: 14, height: 1.7 },
  ],
};

/**
 * Rally Cross: a 1.67 km loop that starts and finishes on tarmac and goes off-road in the middle: tarmac for the
 * start straight and the first corner, then dirt with a mud pit, a jump, a ford and a kicker, then tarmac again for
 * the run home. The grip changes at the two seams, so each car is best in a different place.
 */
export const RALLY_CROSS: TrackDef = {
  id: 'rally',
  name: 'Rally Cross',
  width: 13,
  start: { x: -110, z: -205 },
  pit: { ahead: 70 },
  surface: 'tarmac',
  surfaces: [{ from: 380, to: 1130, surface: 'dirt' }],
  vertices: [
    { x: -230, z: -205, r: 55 },
    { x: 230, z: -205, r: 60 },
    { x: 230, z: 215, r: 40 },
    { x: 20, z: 215, r: 30 },
    { x: 40, z: 40, r: 35 },
    { x: -230, z: 60, r: 50 },
  ],
  features: [
    { kind: 'mud', at: 420, length: 26 },
    { kind: 'jump', at: 520, up: 10, top: 6, down: 12, height: 1.4 },
    { kind: 'water', at: 620, length: 22 },
    { kind: 'jump', at: 790, up: 8, top: 4, down: 10, height: 1.1 },
  ],
};

/**
 * Crater Run: a 1.55 km course on the Moon, on packed regolith. Long sweeping bends (the rovers turn wide and stop slowly),
 * two table jumps that hang a rover in the air for several seconds, and two craters the road runs straight through.
 * See docs/features/crater-run.md.
 */
export const CRATER_RUN: TrackDef = {
  id: 'crater-run',
  name: 'Crater Run',
  width: 16,
  start: { x: -110, z: -215 },
  pit: { ahead: 70 },
  surface: 'regolith',
  vertices: [
    { x: -215, z: -225, r: 70 },
    { x: 170, z: -230, r: 80 },
    { x: 255, z: -40, r: 70 },
    { x: 110, z: 50, r: 55 },
    { x: 235, z: 175, r: 60 },
    { x: 20, z: 235, r: 70 },
    { x: -125, z: 110, r: 55 },
    { x: -245, z: -45, r: 70 },
  ],
  features: [
    { kind: 'jump', at: 100, up: 12, top: 6, down: 14, height: 0.55 },
    { kind: 'dip', at: 955, length: 100, depth: 1.3 },
    { kind: 'jump', at: 1130, up: 14, top: 6, down: 16, height: 0.55 },
  ],
};

/**
 * Forest Trails: a narrow, winding loop of about 1.5 km on packed dirt, 9 m wide, between dense woods. Two creek fords,
 * a mud clearing and a log jump, with bends that come one after another. See docs/features/forest-trails.md.
 */
export const FOREST_TRAILS: TrackDef = {
  id: 'forest',
  name: 'Forest Trails',
  width: 9,
  start: { x: -110, z: -205 },
  surface: 'dirt',
  vertices: [
    { x: -215, z: -210, r: 35 },
    { x: 150, z: -215, r: 40 },
    { x: 225, z: -110, r: 30 },
    { x: 130, z: -20, r: 30 },
    { x: 225, z: 70, r: 30 },
    { x: 195, z: 205, r: 40 },
    { x: 40, z: 215, r: 30 },
    { x: -20, z: 110, r: 30 },
    { x: -105, z: 215, r: 35 },
    { x: -220, z: 150, r: 35 },
    { x: -165, z: 20, r: 30 },
    { x: -235, z: -90, r: 35 },
  ],
  features: [
    { kind: 'water', at: 190, length: 20 },
    { kind: 'mud', at: 430, length: 24 },
    { kind: 'jump', at: 640, up: 9, top: 4, down: 11, height: 1.1 },
    { kind: 'water', at: 930, length: 20 },
  ],
};

export const TRACKS: readonly TrackDef[] = [SPEEDWAY, DIRT_CIRCUIT, RALLY_CROSS, CRATER_RUN, FOREST_TRAILS];

/** Tracks added while the game runs (a track someone drew), by id. They never replace a built-in one. */
const custom = new Map<string, TrackDef>();

export function registerTrack(def: TrackDef): void {
  if (TRACKS.some((t) => t.id === def.id)) throw new Error(`${def.id} is a built-in track`);
  custom.set(def.id, def);
}

export function unregisterTrack(id: string): void {
  custom.delete(id);
}

export function trackById(id: string): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id) ?? custom.get(id);
}
