/**
 * The race rivals' driver: it reads the road and the cars around it, and gives the same four inputs a player gives
 * (throttle, steer, handbrake, nitro). The car it drives is a real car on the real physics, so a rival brakes, slides,
 * lands jumps, bumps and gets bumped exactly as the player does. Nothing here moves a car directly.
 *
 * What makes it race rather than run on rails:
 * - A racing line: it swings to the inside of each bend, not along the middle of the road.
 * - A speed plan from the bends ahead (pure pursuit and a braking profile, as the lap simulator that set the pars).
 * - Traffic: it pulls out to pass a slower car on the side with more room, backs off rather than ramming one it
 *   cannot pass, and an aggressive driver covers the inside when someone is right behind.
 * - Mistakes: now and then it brakes too late and runs wide, or lifts for no reason, more often for a scrappy driver.
 * - It learns: a bend it ran wide at is taken a little slower on the next lap.
 * - Nitro on the straights, saved by some drivers for a pass or the last lap.
 * - Getting unstuck: reverse out of a wall; the room's reset to the last gate when flipped or lost.
 *
 * Pure (no physics, no DOM): the caller reads the car, calls `drive`, and steps the car with the answer.
 */
import type { CarSpec } from './cars';
import { steerAngle, type DriveInput } from './driving';
import type { RaceDef } from './races';
import { pathFromPoints, startPath, trackById, type TrackDef } from './tracks';

export interface LinePoint {
  x: number;
  z: number;
  /** Distance from the start of the path, metres. */
  s: number;
  /** Heading, a unit vector. */
  hx: number;
  hz: number;
}

export interface RivalPath {
  pts: readonly LinePoint[];
  length: number;
  spacing: number;
  closed: boolean;
}

/** Who a rival is: how fast, how tidy, how pushy, how quick off the line. */
export interface Persona {
  name: string;
  /** How hard it dares to corner, against the bravest lap that stays on the road (0.8 to 1). */
  skill: number;
  /** 0 to 1: a low number makes more mistakes and a wobblier line. */
  consistency: number;
  /** 0 to 1: how close it dares to pass and whether it defends. */
  aggression: number;
  /** Seconds from green to the throttle. */
  reaction: number;
  /** `straights`: boosts on every long straight. `saver`: keeps it for a pass and the last lap. */
  nitro: 'straights' | 'saver';
}

/** The car as the driver reads it. */
export interface CarSense {
  x: number;
  z: number;
  yaw: number;
  /** Forward speed, m/s (negative backing up). */
  speed: number;
  /** Nitro left, 0 to 1. */
  tank: number;
  /** Wheels on the ground. */
  grounded: number;
}

/** Another car on the road. */
export interface OtherCar {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface DriveContext {
  /** Held on the grid: lights not green. */
  hold: boolean;
  /** Seconds since green (0 before). */
  sinceGreen: number;
  /** Multiplies the pace: a little over 1 when well behind the player, a little under when well ahead. */
  pace: number;
  /** On the last lap: savers spend their nitro. */
  lastLap: boolean;
}

export interface DriveOut extends DriveInput {
  /** How far from the centreline, metres (for "lost" detection). */
  off: number;
}

/** The bravest planned cornering (m/s squared) each class could hold on the Proving Loop (lap simulator). The F1 is tuned on the Speedway, where its downforce lets it corner far harder than on grass; it backs off by itself on a mistake. */
export const BRAVE_A_LAT: Readonly<Record<'scout' | 'relay' | 'hauler' | 'f1', number>> = { scout: 33.8, relay: 30, hauler: 18, f1: 18 };

const wrap = (a: number): number => {
  let v = a;
  while (v > Math.PI) v -= 2 * Math.PI;
  while (v < -Math.PI) v += 2 * Math.PI;
  return v;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A small seeded random source, so a rival is the same driver every race and tests repeat. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a ^= a << 13;
    a ^= a >>> 17;
    a ^= a << 5;
    return ((a >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** Signed curvature at each point (positive turns left), from the change in heading over a few points. */
export function signedCurvature(path: RivalPath): number[] {
  const n = path.pts.length;
  const at = (i: number): LinePoint => path.pts[path.closed ? ((i % n) + n) % n : clamp(i, 0, n - 1)]!;
  const W = 3;
  return path.pts.map((_, i) => {
    const a = at(i - W);
    const b = at(i + W);
    return wrap(Math.atan2(b.hx, b.hz) - Math.atan2(a.hx, a.hz)) / (2 * W * path.spacing);
  });
}

/**
 * The racing line as a sideways offset from the centre at each point (positive is the driver's left): toward the
 * inside of each bend, more for a tighter one, eased in before it and out after it.
 */
export function racingLine(path: RivalPath, k: readonly number[], halfWidth: number, width = 0.55): number[] {
  const n = path.pts.length;
  const raw = k.map((c) => clamp(c * 60, -1, 1) * halfWidth * width);
  const R = Math.max(1, Math.round(18 / path.spacing));
  const out: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let w = 0;
    for (let j = -R; j <= R; j++) {
      const ii = path.closed ? (((i + j) % n) + n) % n : clamp(i + j, 0, n - 1);
      const f = 1 - Math.abs(j) / (R + 1);
      sum += raw[ii]! * f;
      w += f;
    }
    out[i] = sum / w;
  }
  return out;
}

/** The speed to hold at each point: what the bend allows, braked for in time. */
export function speedPlan(path: RivalPath, k: readonly number[], vTop: number, aLat: readonly number[], aBrake: number): number[] {
  const n = path.pts.length;
  const v = k.map((c, i) => Math.min(vTop, Math.sqrt(aLat[i]! / Math.max(Math.abs(c), 1e-4))));
  for (let pass = 0; pass < (path.closed ? 2 : 1); pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = path.closed ? v[(i + 1) % n]! : i + 1 < n ? v[i + 1]! : v[i]!;
      v[i] = Math.min(v[i]!, Math.sqrt(next * next + 2 * aBrake * path.spacing));
    }
  }
  return v;
}

type Mistake = { kind: 'late' | 'lift'; until: number } | null;

export class RivalDriver {
  readonly k: number[];
  private readonly line: number[];
  /** Cornering each point is driven at, m/s squared. Lowered where the car ran wide: it learns the track. */
  private readonly aLat: number[];
  private plan: number[];
  private planDirty = false;
  private idx = 0;
  private offset = 0;
  private t = 0;
  private wobble = 0;
  private wobbleTarget = 0;
  private nextWobble = 0;
  private mistake: Mistake = null;
  /** The bend (index) a mistake was last rolled for, so each bend gets one roll a lap. */
  private rolledFor = -1;
  private stuckFor = 0;
  private reverseUntil = 0;
  private readonly rand: () => number;

  constructor(
    readonly path: RivalPath,
    readonly spec: CarSpec,
    readonly persona: Persona,
    readonly halfWidth: number,
    braveALat: number,
    seed: number,
  ) {
    this.rand = rng(seed);
    this.k = signedCurvature(path);
    this.line = racingLine(path, this.k, halfWidth, 0.35 + 0.3 * persona.aggression);
    this.aLat = this.k.map(() => braveALat * persona.skill);
    this.plan = speedPlan(path, this.k, spec.topSpeed * 1.5, this.aLat, 9);
  }

  /** The path point index the driver is at. */
  get index(): number {
    return this.idx;
  }

  /** Find the car on the path from scratch (after a reset or on the grid). */
  locate(x: number, z: number): void {
    let best = Infinity;
    this.path.pts.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) {
        best = d;
        this.idx = i;
      }
    });
    this.stuckFor = 0;
    this.reverseUntil = 0;
    this.mistake = null;
  }

  private at(i: number): number {
    const n = this.path.pts.length;
    return this.path.closed ? ((i % n) + n) % n : clamp(i, 0, n - 1);
  }

  /** Ran wide here: take this stretch a bit slower from now on. */
  private learn(i: number): void {
    const back = Math.round(30 / this.path.spacing);
    for (let j = -back; j <= 4; j++) {
      const ii = this.at(i + j);
      this.aLat[ii] = Math.max(this.aLat[ii]! * 0.93, 3);
    }
    this.planDirty = true;
  }

  drive(car: CarSense, others: readonly OtherCar[], dt: number, ctx: DriveContext): DriveOut {
    this.t += dt;
    const { path, spec, persona } = this;
    if (this.planDirty) {
      this.plan = speedPlan(path, this.k, spec.topSpeed * 1.5, this.aLat, 9);
      this.planDirty = false;
    }

    // Where we are on the path: search a little behind and ahead of last time.
    let best = Infinity;
    let bi = this.idx;
    for (let j = -6; j < 40; j++) {
      const i = this.at(this.idx + j);
      const p = path.pts[i]!;
      const d = (p.x - car.x) ** 2 + (p.z - car.z) ** 2;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    this.idx = bi;
    const here = path.pts[bi]!;
    const off = Math.sqrt(best);
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    const v = car.speed;

    if (ctx.hold || ctx.sinceGreen < persona.reaction) {
      return { throttle: 0, steer: 0, handbrake: true, nitro: false, off };
    }

    // A wide line: remember it, so next lap this bend is taken slower.
    if (off > this.halfWidth * 0.95 && this.mistake?.kind !== 'late') this.learn(bi);

    // Traffic: the nearest car ahead in our lane, and anyone right behind.
    const leftX = here.hz;
    const leftZ = -here.hx;
    const myLat = (car.x - here.x) * leftX + (car.z - here.z) * leftZ;
    let blocker: { along: number; lat: number; closing: number } | null = null;
    let chaser = false;
    for (const o of others) {
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const along = dx * here.hx + dz * here.hz;
      const lat = myLat + dx * leftX + dz * leftZ;
      const closing = v - (o.vx * here.hx + o.vz * here.hz);
      if (along > 0 && along < 16 + v * 0.6 && Math.abs(lat - myLat) < 3.2 && closing > 0.5) {
        if (!blocker || along < blocker.along) blocker = { along, lat, closing };
      }
      if (along < 0 && along > -9 && closing < -0.5) chaser = true;
    }

    // The offset to aim for: the racing line, or a gap beside a slower car.
    const look = this.at(bi + Math.round(Math.max(6, v * 0.8) / path.spacing));
    let target = this.line[look]!;
    let passing = false;
    if (blocker) {
      const room = this.halfWidth * 0.78;
      const gap = 2.4 + (1 - persona.aggression) * 0.8;
      const leftSide = blocker.lat + gap;
      const rightSide = blocker.lat - gap;
      const lOk = leftSide < room;
      const rOk = rightSide > -room;
      if (lOk || rOk) {
        // The side nearer the racing line if both are open.
        target = lOk && rOk ? (Math.abs(leftSide - target) < Math.abs(rightSide - target) ? leftSide : rightSide) : lOk ? leftSide : rightSide;
        passing = true;
      }
    } else if (chaser && persona.aggression > 0.6) {
      // Cover the inside of the next bend.
      const ki = this.k[this.at(bi + Math.round(30 / path.spacing))]!;
      if (Math.abs(ki) > 0.01) target = Math.sign(ki) * this.halfWidth * 0.6;
    }
    // A wobble on the line: no two laps the same, more for a scrappy driver.
    if (this.t > this.nextWobble) {
      this.wobbleTarget = (this.rand() * 2 - 1) * this.halfWidth * 0.25 * (1.2 - persona.consistency);
      this.nextWobble = this.t + 1.5 + this.rand() * 3;
    }
    this.wobble += (this.wobbleTarget - this.wobble) * Math.min(1, dt * 0.8);
    target = clamp(target + this.wobble, -this.halfWidth * 0.8, this.halfWidth * 0.8);
    // Swing across the road at a believable rate, not in one step.
    const swing = (passing ? 3.5 : 2) * dt;
    this.offset += clamp(target - this.offset, -swing, swing);

    // Pure pursuit to a point on that line ahead.
    const L = Math.max(5, 0.5 * Math.abs(v) + 3);
    const ti = this.at(bi + Math.round(L / path.spacing));
    const tp = path.pts[ti]!;
    const ax = tp.x + tp.hz * this.offset - car.x;
    const az = tp.z - tp.hx * this.offset - car.z;
    const ahead = ax * fx + az * fz;
    const side = ax * -fz + az * fx;
    const alpha = Math.atan2(side, ahead);
    const wb = 2 * spec.wheelBaseHalf;
    const delta = Math.atan2(2 * wb * Math.sin(alpha), Math.max(1, Math.hypot(ax, az)));
    let steer = clamp(delta / Math.max(0.05, steerAngle(1, v, spec.maxSteer, spec.steerFalloffSpeed)), -1, 1);

    // Speed: the plan a little ahead, scaled by the pace.
    const si = this.at(bi + Math.round((0.4 * Math.abs(v)) / path.spacing));
    let want = this.plan[si]! * Math.sqrt(ctx.pace);
    // One roll per bend for a mistake, as it comes into view.
    const bend = this.at(bi + Math.round(25 / path.spacing));
    if (Math.abs(this.k[bend]!) > 0.02 && Math.abs(this.k[this.at(bend - 3)]!) <= 0.02 && this.rolledFor !== bend) {
      this.rolledFor = bend;
      const chance = (1 - persona.consistency) * 0.35;
      if (this.rand() < chance) this.mistake = { kind: this.rand() < 0.7 ? 'late' : 'lift', until: this.t + 1.6 + this.rand() * 1.2 };
    }
    if (this.mistake && this.t > this.mistake.until) this.mistake = null;
    if (this.mistake?.kind === 'late') want *= 1.16;
    let throttle = clamp((want - v) * 0.7, -1, 1);
    if (this.mistake?.kind === 'lift') throttle = Math.min(throttle, 0.35);
    // Stuck behind a car with no way past: ease off rather than ram it (an aggressive one leans on the bumper).
    if (blocker && !passing && blocker.along < 6 + v * 0.25) throttle = Math.min(throttle, persona.aggression > 0.7 ? 0.5 : 0.1);
    // Way off the road: slow down and come back.
    if (off > this.halfWidth * 1.4) throttle = Math.min(throttle, 0.6);

    // Nitro on a straight: nothing tight for the next stretch, pointing the right way, on the ground.
    let nitro = false;
    const clear = (m: number): boolean => {
      for (let d = 0; d < m; d += path.spacing * 2) if (Math.abs(this.k[this.at(bi + Math.round(d / path.spacing))]!) > 0.006) return false;
      return true;
    };
    if (car.tank > 0.15 && car.grounded >= 3 && Math.abs(alpha) < 0.12 && throttle > 0.5 && v > 6 && clear(70)) {
      nitro = persona.nitro === 'straights' || ctx.lastLap || (blocker !== null && passing);
    }

    // Stuck against something: back out with the wheel the other way, then go again.
    if (Math.abs(v) < 0.6 && ctx.sinceGreen > persona.reaction + 1.5) this.stuckFor += dt;
    else this.stuckFor = Math.max(0, this.stuckFor - dt * 2);
    if (this.stuckFor > 1.2 && this.t > this.reverseUntil + 1) {
      this.reverseUntil = this.t + 1.1;
      this.stuckFor = 0;
    }
    if (this.t < this.reverseUntil) return { throttle: -1, steer: -Math.sign(steer || 1), handbrake: false, nitro: false, off };

    return { throttle, steer, handbrake: false, nitro, off };
  }
}

/** The road a race is driven on, for the rivals: the built track's centreline, a drawn track's, or a smooth loop through the gates. */
export function rivalRoute(def: RaceDef, drawn?: TrackDef | null, obstacles: readonly Obstacle[] = []): { path: RivalPath; halfWidth: number } {
  const track = drawn ?? trackById(def.map);
  if (track) return { path: startPath(track, 2), halfWidth: track.width / 2 };
  // No road (the Proving Loop on the open field): a smooth loop through the gate centres.
  const g = def.gates;
  const n = g.length;
  const dense: Array<{ x: number; z: number }> = [];
  const P = (i: number) => g[((i % n) + n) % n]!;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 12; j++) {
      const t = j / 12;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(P(i - 1).x, P(i).x, P(i + 1).x, P(i + 2).x), z: f(P(i - 1).z, P(i).z, P(i + 1).z, P(i + 2).z) });
    }
  }
  return { path: pathFromPoints(steerClear(pathFromPoints(dense, true, 2).pts, obstacles), true, 2), halfWidth: 14 };
}

/** Something solid standing in the open (a bush, a tree, a hay bale): its centre and footprint radius. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

/** How far past an obstacle's edge the line keeps: room for a car's half width and a little more. */
const CLEARANCE = 4.5;

/**
 * Bend a closed line round the obstacles on it: push each point out of every obstacle's keep-out, then smooth, a few
 * times over, so the line swings wide in a curve rather than kinking. Off-road loops (the Proving Loop) run past the
 * field's bushes and trees, and a rival aimed through one rams it and sits there.
 */
export function steerClear(pts: ReadonlyArray<{ x: number; z: number }>, obstacles: readonly Obstacle[]): Array<{ x: number; z: number }> {
  const out = pts.map((p) => ({ x: p.x, z: p.z }));
  const n = out.length;
  const near = obstacles.filter((o) => out.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + CLEARANCE + 2));
  if (!near.length || n < 3) return out;
  const push = (): void => {
    for (const p of out) {
      for (const o of near) {
        const dx = p.x - o.x;
        const dz = p.z - o.z;
        const d = Math.hypot(dx, dz);
        const want = o.r + CLEARANCE;
        if (d >= want) continue;
        const k = d > 1e-3 ? want / d : 1;
        p.x = o.x + (d > 1e-3 ? dx * k : want);
        p.z = o.z + (d > 1e-3 ? dz * k : 0);
      }
    }
  };
  // Only the stretch near an obstacle moves: smoothing the whole loop would shrink it off the gates.
  const local = out.map((p) => near.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + CLEARANCE + 14));
  for (let it = 0; it < 12; it++) {
    push();
    const prev = out.map((p) => ({ x: p.x, z: p.z }));
    for (let i = 0; i < n; i++) {
      if (!local[i]) continue;
      const a = prev[(i - 1 + n) % n]!;
      const b = prev[(i + 1) % n]!;
      out[i]!.x = prev[i]!.x * 0.5 + (a.x + b.x) * 0.25;
      out[i]!.z = prev[i]!.z * 0.5 + (a.z + b.z) * 0.25;
    }
  }
  push();
  return out;
}

/** The solid scenery a rival should steer round: anything standing in the open with a footprint of its own. */
export function obstaclesOf(shapes: ReadonlyArray<{ t: string; x: number; z: number; r: number; hx: number; hz: number }>): Obstacle[] {
  return shapes.map((s) => ({ x: s.x, z: s.z, r: s.t === 'box' ? Math.hypot(s.hx, s.hz) : s.r }));
}

/** A rival that has not gained this many path points ... */
export const IDLE_GAIN = 4;
/** ... in this many seconds of racing is caught on something (a tree, a rock, a wall it keeps nosing) and is reset. */
export const IDLE_SECONDS = 4;

/** Path points from `from` forward to `to` on a closed path of `n` points (negative when it went backwards). */
export function advance(from: number, to: number, n: number): number {
  let d = to - from;
  if (d < -n / 2) d += n;
  if (d > n / 2) d -= n;
  return d;
}
