/**
 * The lap simulator: a scripted driver on the real car physics. It follows a path with pure pursuit
 * and a speed profile (brake for corners, full throttle on straights), with a policy that decides
 * whether it uses boost on the straights and the handbrake drift in the marked corners.
 *
 * It exists to answer questions with numbers instead of by eye: how long a lap takes per car, what boost
 * and drift buy, whether a drifted corner is faster or slower than a gripped one, and so the par times
 * the race scoring needs. See docs/features/lap-simulator.md.
 */
import { CARS, type CarRole, type CarSpec } from '../src/shared/cars';
import { steerAngle } from '../src/shared/driving';
import type { Terrain } from '../src/shared/terrain';
import { createPhysicsWorld, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { slipAngle } from '../src/shared/drift';

export interface PathPt {
  x: number;
  z: number;
  /** Distance along the path from point 0, metres. */
  s: number;
  /** Curvature, 1/metres (unsigned). */
  k: number;
}

export interface Path {
  pts: PathPt[];
  length: number;
  spacing: number;
  closed: boolean;
}

const wrap = (a: number): number => {
  let v = a;
  while (v > Math.PI) v -= 2 * Math.PI;
  while (v < -Math.PI) v += 2 * Math.PI;
  return v;
};

/** Curvature at each point from the change of heading over a window of points either side. */
function withCurvature(raw: Array<{ x: number; z: number }>, spacing: number, closed: boolean): Path {
  const n = raw.length;
  const at = (i: number): { x: number; z: number } => raw[closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i))]!;
  // Heading of the segment starting at point i. On an open path the ends have no segment beyond them, so the
  // nearest real one stands in (otherwise the end of the path reads as a sharp turn).
  const head = (i: number): number => {
    const j = closed ? i : Math.min(n - 2, Math.max(0, i));
    const a = at(j);
    const b = at(j + 1);
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const W = 3;
  const pts: PathPt[] = raw.map((p, i) => ({ x: p.x, z: p.z, s: i * spacing, k: Math.abs(wrap(head(i + W) - head(i - W))) / (2 * W * spacing) }));
  return { pts, length: n * spacing, spacing, closed };
}

/** A smooth closed loop through the waypoints (Catmull-Rom), resampled every `spacing` metres. */
export function closedPath(waypoints: ReadonlyArray<{ x: number; z: number }>, spacing = 2): Path {
  const n = waypoints.length;
  const dense: Array<{ x: number; z: number }> = [];
  const P = (i: number) => waypoints[((i % n) + n) % n]!;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 40; j++) {
      const t = j / 40;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(P(i - 1).x, P(i).x, P(i + 1).x, P(i + 2).x), z: f(P(i - 1).z, P(i).z, P(i + 1).z, P(i + 2).z) });
    }
  }
  return resample(dense, spacing, true);
}

function resample(dense: Array<{ x: number; z: number }>, spacing: number, closed: boolean): Path {
  const src = closed ? [...dense, dense[0]!] : dense;
  const out: Array<{ x: number; z: number }> = [];
  let carry = 0;
  let last = src[0]!;
  out.push(last);
  for (let i = 1; i < src.length; i++) {
    const p = src[i]!;
    let seg = Math.hypot(p.x - last.x, p.z - last.z);
    while (carry + seg >= spacing) {
      const f = (spacing - carry) / seg;
      last = { x: last.x + (p.x - last.x) * f, z: last.z + (p.z - last.z) * f };
      out.push(last);
      seg = Math.hypot(p.x - last.x, p.z - last.z);
      carry = 0;
    }
    carry += seg;
    last = p;
  }
  if (closed && out.length > 1 && Math.hypot(out[out.length - 1]!.x - out[0]!.x, out[out.length - 1]!.z - out[0]!.z) < spacing * 0.5) out.pop();
  return withCurvature(out, spacing, closed);
}

/** An open path: a straight, an arc and another straight. A positive angle turns toward +x (the driver's left when facing +z). For corner experiments. */
export function lineArcLine(x0: number, z0: number, lead: number, radius: number, angle: number, tail: number, spacing = 1): Path {
  const raw: Array<{ x: number; z: number }> = [];
  let x = x0;
  let z = z0;
  let h = 0; // heading, 0 faces +z
  const dir = Math.sign(angle) || 1;
  for (let d = 0; d < lead; d += spacing) {
    raw.push({ x, z });
    x += Math.sin(h) * spacing;
    z += Math.cos(h) * spacing;
  }
  const arcLen = Math.abs(angle) * radius;
  for (let d = 0; d < arcLen; d += spacing) {
    raw.push({ x, z });
    const dh = (spacing / radius) * dir;
    h += dh / 2;
    x += Math.sin(h) * spacing;
    z += Math.cos(h) * spacing;
    h += dh / 2;
  }
  for (let d = 0; d < tail; d += spacing) {
    raw.push({ x, z });
    x += Math.sin(h) * spacing;
    z += Math.cos(h) * spacing;
  }
  return withCurvature(raw, spacing, false);
}

/** Stretches of the path straight enough (curvature under `maxK`) and long enough, inset from each end. */
export function straightZones(path: Path, minLength: number, maxK = 0.004, inset = 8): Array<[number, number]> {
  const zones: Array<[number, number]> = [];
  let start = -1;
  const n = path.pts.length;
  for (let i = 0; i <= n; i++) {
    const straight = i < n && path.pts[i]!.k < maxK;
    if (straight && start < 0) start = i;
    if (!straight && start >= 0) {
      const a = path.pts[start]!.s + inset;
      const b = (i < n ? path.pts[i]!.s : path.length) - inset;
      if (b - a >= minLength) zones.push([a, b]);
      start = -1;
    }
  }
  return zones;
}

export type Policy = 'plain' | 'boost' | 'drift' | 'skilled';

export interface SimTrack {
  name: string;
  terrain: Terrain;
  path: Path;
  /** How far off the path counts as off the track, metres. */
  halfWidth: number;
  /** Path distances (m) where the boost policy holds nitro. */
  boostZones: Array<[number, number]>;
  /** Path distances (m) where the drift policy kicks the tail out. */
  driftZones: Array<[number, number]>;
  /** The cars this track is driven with, if not the Earth cars (the Moon's rovers). */
  fleet?: Readonly<Record<CarRole, CarSpec>>;
}

export interface LapOptions {
  policy?: Policy;
  /** The cornering acceleration the driver plans for (m/s squared). Higher is braver. */
  aLat: number;
  /** Planned braking (m/s squared). */
  aBrake?: number;
  /** Laps to drive from the standing start (the time is for all of them). */
  laps?: number;
  /** Starting speed (m/s) for an experiment that begins at speed. */
  startSpeed?: number;
  maxSeconds?: number;
  spec?: CarSpec;
  /** How the scripted driver holds the handbrake in a drift zone. */
  driftStyle?: 'slip' | 'full' | 'tap';
  /** Steering gain used while drifting (1 follows the path as in the grip lap). */
  driftSteer?: number;
  /** Begin this far along the path (m) instead of at its start, and stop at `endS` (m). For experiments on one stretch. */
  startS?: number;
  endS?: number;
  /** Hold this speed (m/s) with the throttle instead of following the speed profile. */
  holdSpeed?: number;
  /** Called every physics step with what the car is doing. */
  onStep?: (info: StepInfo) => void;
}

export interface StepInfo {
  /** Path distance, metres. */
  s: number;
  x: number;
  y: number;
  z: number;
  speed: number;
  /** How far the car's up is from the world's up, degrees (0 upright, 180 upside down). */
  tilt: number;
  /** Wheels touching the ground. */
  wheels: number;
  time: number;
}

export interface LapResult {
  role: CarRole;
  policy: Policy;
  aLat: number;
  /** Seconds for the distance, or null if it was not completed. */
  time: number | null;
  /** Worst distance from the path, metres. */
  maxOff: number;
  flipped: boolean;
  /** Speed at the end, m/s. */
  exitSpeed: number;
  /** Seconds spent in a drift. */
  driftSeconds: number;
  /** Seconds of boost used. */
  boostSeconds: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The speed to hold at each path point: corners at what the grip allows, braked for in advance. */
export function speedProfile(path: Path, vTop: number, aLat: number, aBrake: number): number[] {
  const n = path.pts.length;
  const v = path.pts.map((p) => Math.min(vTop, Math.sqrt(aLat / Math.max(p.k, 1e-4))));
  const passes = path.closed ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = path.closed ? v[(i + 1) % n]! : i + 1 < n ? v[i + 1]! : v[i]!;
      v[i] = Math.min(v[i]!, Math.sqrt(next * next + 2 * aBrake * path.spacing));
    }
  }
  return v;
}

/** Drives the path from its first point, standing still (or at `startSpeed`), and reports the lap. */
export function runLap(track: SimTrack, role: CarRole, o: LapOptions): LapResult {
  const spec = o.spec ?? track.fleet?.[role] ?? CARS[role];
  const policy = o.policy ?? 'plain';
  const { path } = track;
  const laps = o.laps ?? 1;
  const boosting = policy === 'boost' || policy === 'skilled';
  const drifting = policy === 'drift' || policy === 'skilled';
  const pw = createPhysicsWorld(track.terrain);
  const p0 = path.pts[0]!;
  const p1 = path.pts[1]!;
  const yaw0 = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  const startIdx = Math.max(0, Math.min(path.pts.length - 2, Math.round((o.startS ?? 0) / path.spacing)));
  const ps = path.pts[startIdx]!;
  const ps1 = path.pts[(startIdx + 1) % path.pts.length]!;
  const yawS = Math.atan2(ps1.x - ps.x, ps1.z - ps.z);
  const car = new Vehicle(pw, spec, ps.x, ps.z, yawS);
  const profile = speedProfile(path, spec.topSpeed * 1.5, o.aLat, o.aBrake ?? 9);
  const n = path.pts.length;
  const total = o.endS !== undefined ? o.endS - (o.startS ?? 0) : path.length * laps - (path.closed ? 0 : path.spacing * 2);
  const maxT = o.maxSeconds ?? 400;
  const Wb = 2 * spec.wheelBaseHalf;

  if (o.startSpeed) {
    car.body.setLinvel({ x: Math.sin(yawS) * o.startSpeed, y: 0, z: Math.cos(yawS) * o.startSpeed }, true);
  }
  void yaw0;
  let idx = startIdx;
  let travelled = 0;
  let maxOff = 0;
  let driftT = 0;
  let boostT = 0;
  let time = 0;
  let finished = false;
  let flipped = false;
  const settle = o.startSpeed ? 0 : 30;
  for (let step = 0; step < maxT / FIXED_DT && !finished; step++) {
    const t = car.body.translation();
    const q = car.body.rotation();
    const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    const v = car.forwardSpeed();
    // Nearest point, searching a window ahead of where we were.
    let best = Infinity;
    let bestI = idx;
    for (let j = 0; j < 40; j++) {
      const i = path.closed ? (idx + j) % n : Math.min(n - 1, idx + j);
      const p = path.pts[i]!;
      const d = Math.hypot(p.x - t.x, p.z - t.z);
      if (d < best) {
        best = d;
        bestI = i;
      }
    }
    let adv = bestI - idx;
    if (path.closed && adv < 0) adv += n;
    travelled += adv * path.spacing;
    idx = bestI;
    maxOff = Math.max(maxOff, best);
    const s = path.pts[idx]!.s;
    const sTotal = travelled;

    if (sTotal >= total || (!path.closed && idx >= n - 2)) {
      finished = true;
      break;
    }
    if (best > track.halfWidth * 4 || car.flippedFor > 1.5) {
      flipped = car.flippedFor > 1.5;
      break;
    }

    // Pure pursuit.
    const L = Math.max(5, 0.5 * Math.abs(v) + 3);
    const ti = path.closed ? (idx + Math.round(L / path.spacing)) % n : Math.min(n - 1, idx + Math.round(L / path.spacing));
    const tp = path.pts[ti]!;
    const dx = tp.x - t.x;
    const dz = tp.z - t.z;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const along = dx * fx + dz * fz;
    const side = dx * -fz + dz * fx; // toward the driver's right
    const alpha = Math.atan2(side, along);
    const delta = Math.atan2(2 * Wb * Math.sin(alpha), Math.max(1, Math.hypot(dx, dz)));
    let steer = clamp(delta / Math.max(0.05, steerAngle(1, v, spec.maxSteer, spec.steerFalloffSpeed)), -1, 1);

    // Speed: the planned profile a little ahead.
    const ahead = path.closed ? (idx + Math.round((0.4 * Math.abs(v)) / path.spacing)) % n : Math.min(n - 1, idx + Math.round((0.4 * Math.abs(v)) / path.spacing));
    let want = profile[ahead]!;
    if (o.holdSpeed !== undefined) want = o.holdSpeed;
    let throttle = clamp((want - v) * 0.7, -1, 1);
    if (step < settle) throttle = 0;

    let nitro = false;
    if (boosting) {
      const sLap = s;
      if (track.boostZones.some(([a, b]) => sLap >= a && sLap <= b) && Math.abs(alpha) < 0.15 && throttle > 0.4) nitro = true;
    }
    let handbrake = false;
    if (drifting) {
      const zone = track.driftZones.find(([a, b]) => s >= a - 6 && s <= b);
      if (zone) {
        // Kick the tail out on the way in, then let the assist hold the slide; keep the speed through the corner.
        const slip = Math.abs(slipAngle(car.body.linvel().x, car.body.linvel().z, yaw));
        const style = o.driftStyle ?? 'slip';
        if (style === 'full') handbrake = true;
        else if (style === 'tap') handbrake = s < zone[0] + 4;
        else handbrake = s < zone[0] + 6 || slip < 0.3;
        if (v > 5) {
          want = Math.max(want, v * 0.98);
          throttle = clamp((want - v) * 0.7, -0.2, 1);
        }
        steer = clamp(steer * (o.driftSteer ?? 1), -1, 1);
      }
    }

    car.step({ throttle, steer, handbrake, nitro }, FIXED_DT);
    pw.world.step();
    car.afterPhysics();
    if (car.driftOut.intensity > 0.05) driftT += FIXED_DT;
    if (car.nitro.active) boostT += FIXED_DT;
    time += FIXED_DT;
    if (o.onStep) {
      const t2 = car.body.translation();
      const q2 = car.body.rotation();
      const uy = 1 - 2 * (q2.x * q2.x + q2.z * q2.z);
      o.onStep({ s: path.pts[idx]!.s, x: t2.x, y: t2.y, z: t2.z, speed: car.forwardSpeed(), tilt: (Math.acos(Math.min(1, Math.max(-1, uy))) * 180) / Math.PI, wheels: car.grounded, time });
    }
  }
  const lv = car.body.linvel();
  const result: LapResult = {
    role,
    policy,
    aLat: o.aLat,
    time: finished ? time : null,
    maxOff,
    flipped,
    exitSpeed: Math.hypot(lv.x, lv.z),
    driftSeconds: driftT,
    boostSeconds: boostT,
  };
  car.dispose();
  return result;
}

/** The braver the driver, the faster the lap until the car runs wide: finds the best planned cornering grip that stays on the track. */
export function bestLap(track: SimTrack, role: CarRole, o: Omit<LapOptions, 'aLat'>, lo = 2, hi = 34): LapResult {
  let best: LapResult | null = null;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 7; i++) {
    const mid = (a + b) / 2;
    const r = runLap(track, role, { ...o, aLat: mid });
    const ok = r.time !== null && !r.flipped && r.maxOff <= track.halfWidth;
    if (ok) {
      if (!best || r.time! < best.time!) best = r;
      a = mid;
    } else b = mid;
  }
  return best ?? runLap(track, role, { ...o, aLat: lo });
}
