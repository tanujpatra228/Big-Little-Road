import { mulberry32 } from './rng';
import { Surface } from './surfaces';
import type { MapDef } from './maps';
import { PLATFORM, SPAWN, WATER_LEVEL, ZONES, type Terrain } from './terrain';
import { DEAD_CAR, GOALS, MUD_SHORE } from './goals';
import { PROPS } from './net/props';
import { TrackField, startPath, type TrackDef } from './tracks';
import { HOSE, POOL_R, SANDPIT_HALF, YARD, type Spot } from './yard-layout';
import { BOWL_REACH, FLOOR_Y, TABLETOP, WALL, floorRing } from './arena';
import type { Clearing } from './vegetation';

/**
 * The things standing on each map: trees, toys, sheds, grandstands, a lunar lander. Every kind is a small
 * procedural model (client/render/scenery.ts) and a few collider shapes, both built from the numbers here, so what
 * you see is what you hit. Placement is deterministic per map, so every player's yard looks the same.
 */
export type SceneryKind =
  // trees and plants
  | 'oak' | 'apple' | 'pine' | 'birch' | 'bush'
  // the backyard
  | 'lamp' | 'pathlight' | 'stone' | 'slide' | 'swings' | 'tiretree' | 'sandpit' | 'bucket' | 'castle' | 'pool'
  | 'washline' | 'picnic' | 'goal' | 'shed' | 'kennel' | 'bed' | 'gnome' | 'birdbath' | 'reel' | 'sprinkler'
  | 'wheelbarrow' | 'trike' | 'can' | 'seesawbase'
  // fields and race tracks
  | 'haybale' | 'tyres' | 'grandstand' | 'floodlight' | 'tent' | 'windsock' | 'barn'
  // the Moon
  | 'lander' | 'flag' | 'dish' | 'solar' | 'habitat' | 'moonrock';

export interface SceneryItem {
  kind: SceneryKind;
  x: number;
  /** The ground under it. */
  y: number;
  z: number;
  yaw: number;
  /** Uniform scale. */
  s: number;
  /** 0..1, a per-item variation the renderer may use for colour. */
  tone: number;
}

/** A static collider. Rotation is yaw about Y, then pitch about the item's own X. Cylinders and capsules stand along Y before that. */
export interface Shape {
  t: 'box' | 'cyl' | 'ball' | 'capsule';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Box half extents. */
  hx: number;
  hy: number;
  hz: number;
  /** Cylinder, ball and capsule radius, and half height. */
  r: number;
  hh: number;
  friction: number;
  restitution: number;
}

export interface Scenery {
  items: SceneryItem[];
  shapes: Shape[];
  /** No grass here, so it does not poke through floors, sand and water. */
  clearings: Clearing[];
  /** The garden hose, when there is one: points on the ground. */
  hose: Array<{ x: number; y: number; z: number }>;
}

/** Sizes shared by the models and the colliders. Metres at scale 1. */
export const DIM = {
  slide: { run: 9, height: 3.2, half: 1.3, deck: 2.6, rail: 0.55 },
  swings: { half: 6, height: 7.5, spread: 3, seatY: 1.5, seatX: 2.4 },
  sandpit: { half: SANDPIT_HALF, beam: 0.5, beamH: 0.35 },
  pool: { r: POOL_R, tube: 0.45 },
  seesaw: { half: 6, width: 2.2, thick: 0.24, pivotY: 1.3, tilt: 0.2 },
  washline: { pole: 6.9, arm: 5.8 },
  picnic: { half: 3, topY: 2.6, topW: 1.4, benchY: 1.55, benchZ: 2.45, benchW: 0.5, legX: 2.3 },
  goal: { half: 3.5, height: 3.2, depth: 2.8 },
  shed: { hx: 5, hz: 3.8, wall: 5, ridge: 7.8 },
  kennel: { hx: 1.6, hz: 2, wall: 2.2, ridge: 3.4 },
  bed: { hx: 4.5, hz: 1.5, h: 0.7 },
  grandstand: { half: 15, tiers: 5, step: 0.9, tread: 1.6, roof: 9.5 },
  barn: { hx: 9, hz: 6.5, wall: 7, ridge: 12 },
} as const;

/** Footprint radius at scale 1: used for spacing, clearings and the keep-clear tests. */
export const FOOT: Readonly<Record<SceneryKind, number>> = {
  oak: 1.2, apple: 0.8, pine: 0.9, birch: 0.6, bush: 1.6,
  lamp: 0.4, pathlight: 0.3, stone: 0.9, slide: 7, swings: 6.6, tiretree: 1.2, sandpit: 7.8, bucket: 0.6, castle: 1.4,
  pool: 4.8, washline: 1, picnic: 3.8, goal: 4.4, shed: 6.6, kennel: 2.7, bed: 4.8, gnome: 0.6, birdbath: 1.3,
  reel: 1.1, sprinkler: 0.5, wheelbarrow: 1.6, trike: 1.2, can: 0.5, seesawbase: 6.2,
  haybale: 1.8, tyres: 1.2, grandstand: 16, floodlight: 1.2, tent: 4.5, windsock: 0.6, barn: 11.5,
  lander: 5.5, flag: 0.4, dish: 4, solar: 4.5, habitat: 6.5, moonrock: 1,
};

/**
 * How much bigger than its model a kind is made, so the yard reads at RC-car scale: the cars are a metre and a half
 * long, so a real tree (12 m) is about 27 car lengths, a real shed wall about 5. Applied to every item of the kind,
 * everywhere, so the drawing, the collider, the footprint and the keep-clear tests all agree.
 */
export const KIND_SCALE: Readonly<Partial<Record<SceneryKind, number>>> = {
  oak: 2.6, apple: 2.4, pine: 2.6, birch: 2.6,
  bush: 1.6, lamp: 1.3, pathlight: 1.6, slide: 1.3, shed: 1.25, kennel: 1.5,
  gnome: 1.8, birdbath: 1.6, wheelbarrow: 1.5, trike: 2, can: 1.6, reel: 1.5, bucket: 1.6, castle: 1.5,
};
export const scaleOf = (kind: SceneryKind): number => KIND_SCALE[kind] ?? 1;

/** Which kinds are only looked at (no collider): flat on the ground, or soft. */
const NO_COLLIDER = new Set<SceneryKind>(['stone', 'sprinkler', 'seesawbase', 'sandpit']);

/** Converts an item's local point (scaled) to world space. */
function frame(it: SceneryItem): (lx: number, ly: number, lz: number) => [number, number, number] {
  const c = Math.cos(it.yaw);
  const sn = Math.sin(it.yaw);
  return (lx, ly, lz) => [it.x + (lx * c + lz * sn) * it.s, it.y + ly * it.s, it.z + (-lx * sn + lz * c) * it.s];
}

/** The collider shapes of one item. */
export function shapesOf(it: SceneryItem): Shape[] {
  const out: Shape[] = [];
  if (NO_COLLIDER.has(it.kind)) {
    if (it.kind === 'sandpit') sandpitFrame(it, out);
    return out;
  }
  const w = frame(it);
  const S = it.s;
  const base = (t: Shape['t'], lx: number, ly: number, lz: number, pitch: number, yawOff: number, friction: number, restitution: number): Shape => {
    const [x, y, z] = w(lx, ly, lz);
    return { t, x, y, z, yaw: it.yaw + yawOff, pitch, hx: 0, hy: 0, hz: 0, r: 0, hh: 0, friction, restitution };
  };
  const box = (lx: number, ly: number, lz: number, hx: number, hy: number, hz: number, pitch = 0, yawOff = 0, friction = 0.6): void => {
    out.push({ ...base('box', lx, ly, lz, pitch, yawOff, friction, 0.1), hx: hx * S, hy: hy * S, hz: hz * S });
  };
  const cyl = (lx: number, ly: number, lz: number, r: number, hh: number, pitch = 0, yawOff = 0, friction = 0.5, restitution = 0.15): void => {
    out.push({ ...base('cyl', lx, ly, lz, pitch, yawOff, friction, restitution), r: r * S, hh: hh * S });
  };
  const ball = (lx: number, ly: number, lz: number, r: number, friction = 0.4, restitution = 0.2): void => {
    out.push({ ...base('ball', lx, ly, lz, 0, 0, friction, restitution), r: r * S });
  };
  switch (it.kind) {
    case 'oak':
    case 'tiretree':
      cyl(0, 6, 0, 0.9, 6);
      break;
    case 'apple':
      cyl(0, 4, 0, 0.55, 4);
      break;
    case 'pine':
      cyl(0, 6, 0, 0.55, 6);
      break;
    case 'birch':
      cyl(0, 6, 0, 0.4, 6);
      break;
    case 'bush':
      // A soft give: low friction and no bounce, so a car glances off rather than stopping dead.
      cyl(0, 1, 0, 1.3, 1, 0, 0, 0.2, 0);
      break;
    case 'lamp':
      cyl(0, 3.2, 0, 0.2, 3.2);
      break;
    case 'pathlight':
      cyl(0, 0.55, 0, 0.14, 0.55);
      break;
    case 'slide': {
      const d = DIM.slide;
      const a = Math.atan2(d.height, d.run);
      const len = Math.hypot(d.height, d.run) / 2;
      const nY = Math.cos(a);
      const nZ = -Math.sin(a);
      // The chute: its top face runs from the ground at the foot to the deck. A box pitched up the slope.
      const t = 0.12;
      box(0, d.height / 2 - nY * t, -nZ * t, d.half, t, len, -a);
      // Its side rails, standing up off the chute.
      for (const sx of [-1, 1]) box(sx * (d.half + 0.12), d.height / 2 + nY * 0.25, nZ * 0.25, 0.12, 0.3, len, -a);
      // The deck at the top, its rails, and the legs under it.
      const dz = d.run / 2 + d.deck / 2;
      box(0, d.height - 0.15, dz, d.half + 0.2, 0.15, d.deck / 2);
      for (const sx of [-1, 1]) box(sx * (d.half + 0.12), d.height + 0.45, dz, 0.1, 0.45, d.deck / 2);
      for (const sx of [-1, 1]) for (const z of [d.run / 2 + 0.15, d.run / 2 + d.deck - 0.15]) cyl(sx * (d.half + 0.05), (d.height - 0.3) / 2, z, 0.14, (d.height - 0.3) / 2);
      // The ladder down the back: two rails leaning out.
      const lean = Math.atan2(1.4, d.height);
      for (const sx of [-1, 1]) box(sx * (d.half - 0.1), d.height / 2, d.run / 2 + d.deck + 0.7, 0.08, d.height / 2 / Math.cos(lean), 0.08, -lean);
      break;
    }
    case 'swings': {
      const d = DIM.swings;
      const len = Math.hypot(d.height, d.spread);
      const b = Math.atan2(d.spread, d.height);
      for (const sx of [-1, 1]) {
        box(sx * d.half, d.height / 2, d.spread / 2, 0.18, len / 2, 0.18, -b);
        box(sx * d.half, d.height / 2, -d.spread / 2, 0.18, len / 2, 0.18, b);
      }
      box(0, d.height, 0, d.half + 0.3, 0.18, 0.18);
      break;
    }
    case 'bucket':
      cyl(0, 0.32, 0, 0.45, 0.32);
      break;
    case 'castle':
      cyl(0, 0.7, 0, 1.25, 0.7, 0, 0, 0.7, 0);
      break;
    case 'pool': {
      const d = DIM.pool;
      const n = 28;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ball(Math.cos(a) * d.r, d.tube, Math.sin(a) * d.r, d.tube, 0.3, 0.5); // an inflatable ring: bouncy
      }
      break;
    }
    case 'washline':
      cyl(0, DIM.washline.pole / 2, 0, 0.2, DIM.washline.pole / 2);
      break;
    case 'picnic': {
      const d = DIM.picnic;
      box(0, d.topY, 0, d.half, 0.12, d.topW);
      for (const sz of [-1, 1]) box(0, d.benchY, sz * d.benchZ, d.half, 0.1, d.benchW);
      // The A-frame legs at each end, splayed out under the benches.
      const lean = Math.atan2(d.benchZ + 0.4 - 0.5, d.topY);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) box(sx * d.legX, d.topY / 2, sz * (0.5 + (d.benchZ + 0.4 - 0.5) / 2), 0.12, d.topY / 2 / Math.cos(lean), 0.14, sz * -lean);
      }
      break;
    }
    case 'goal': {
      const d = DIM.goal;
      for (const sx of [-1, 1]) cyl(sx * d.half, d.height / 2, 0, 0.14, d.height / 2);
      box(0, d.height, 0, d.half + 0.1, 0.12, 0.12);
      // The net: back and sides, solid enough that a ball stays in.
      box(0, 0.9, -d.depth, d.half, 0.9, 0.08, 0, 0, 0.3);
      for (const sx of [-1, 1]) box(sx * d.half, 1.1, -d.depth / 2, 0.08, 1.1, d.depth / 2, 0, 0, 0.3);
      const roof = Math.atan2(d.height - 1.8, d.depth);
      box(0, (d.height + 1.8) / 2, -d.depth / 2, d.half, 0.06, Math.hypot(d.depth, d.height - 1.8) / 2, -roof, 0, 0.3);
      break;
    }
    case 'shed':
    case 'barn':
    case 'kennel': {
      const d = DIM[it.kind];
      box(0, d.wall / 2, 0, d.hx, d.wall / 2, d.hz);
      // A roof you can land a jump on.
      const over = it.kind === 'kennel' ? 0.3 : 0.6;
      const run = d.hz + over;
      const rise = d.ridge - d.wall;
      const a = Math.atan2(rise, run);
      const half = Math.hypot(run, rise) / 2;
      for (const sz of [-1, 1]) box(0, d.wall + rise / 2 + 0.1, (sz * run) / 2, d.hx + over, 0.14, half, sz * a);
      break;
    }
    case 'bed':
      box(0, DIM.bed.h / 2, 0, DIM.bed.hx, DIM.bed.h / 2, DIM.bed.hz);
      break;
    case 'gnome':
      cyl(0, 0.75, 0, 0.45, 0.75);
      break;
    case 'birdbath':
      cyl(0, 1.1, 0, 0.42, 1.1);
      cyl(0, 2.15, 0, 1.3, 0.18);
      break;
    case 'reel':
      box(0, 0.75, 0, 0.9, 0.75, 0.6);
      break;
    case 'wheelbarrow':
      box(0, 0.7, 0.2, 0.8, 0.45, 1.3);
      break;
    case 'trike':
      box(0, 0.6, 0, 0.6, 0.6, 1.0);
      break;
    case 'can':
      cyl(0, 0.38, 0, 0.42, 0.38);
      break;
    case 'haybale':
      cyl(0, 1.5, 0, 1.5, 1.2, Math.PI / 2, 0, 0.8, 0);
      break;
    case 'tyres':
      cyl(0, 0.75, 0, 1.1, 0.75, 0, 0, 0.9, 0.35);
      break;
    case 'grandstand': {
      const d = DIM.grandstand;
      // Tiers step up away from the road (the stand's front is +z).
      for (let i = 0; i < d.tiers; i++) {
        const h = (i + 1) * d.step;
        box(0, h / 2, -i * d.tread - d.tread / 2, d.half, h / 2, d.tread / 2);
      }
      for (const sx of [-1, 1]) for (const z of [0.3, -d.tiers * d.tread + 0.3]) cyl(sx * d.half, d.roof / 2, z, 0.25, d.roof / 2);
      break;
    }
    case 'floodlight':
      cyl(0, 11, 0, 0.55, 11);
      break;
    case 'tent':
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(sx * 3.1, 1.7, sz * 3.1, 0.12, 1.7);
      break;
    case 'windsock':
      cyl(0, 3.5, 0, 0.15, 3.5);
      break;
    case 'lander':
      box(0, 2.6, 0, 2.1, 1.2, 2.1);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        cyl(Math.cos(a) * 3.6, 0.15, Math.sin(a) * 3.6, 0.7, 0.15);
      }
      break;
    case 'flag':
      cyl(0, 3, 0, 0.08, 3);
      break;
    case 'dish':
      cyl(0, 2, 0, 0.5, 2);
      break;
    case 'solar':
      for (const sx of [-1, 1]) cyl(sx * 3, 0.8, 0, 0.15, 0.8);
      box(0, 1.9, 0, 4, 0.08, 1.4, -0.45);
      break;
    case 'habitat':
      cyl(0, 3, 0, 2.6, 5, Math.PI / 2);
      break;
    case 'moonrock':
      ball(0, 0.35, 0, 0.95, 0.3, 0.2);
      break;
    default:
      break;
  }
  return out;
}

/** The sandpit's wooden frame: four logs low enough to bump over. */
function sandpitFrame(it: SceneryItem, out: Shape[]): void {
  const w = frame(it);
  const h = DIM.sandpit.half;
  const r = 0.24;
  for (let i = 0; i < 4; i++) {
    const along = i < 2; // two run along x, two along z
    const sgn = i % 2 ? 1 : -1;
    const [x, y, z] = along ? w(0, 0.12, sgn * h) : w(sgn * h, 0.12, 0);
    out.push({ t: 'capsule', x, y, z, yaw: it.yaw + (along ? Math.PI / 2 : 0), pitch: Math.PI / 2, hx: 0, hy: 0, hz: 0, r, hh: h, friction: 0.7, restitution: 0.05 });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Placement

export interface Keep {
  x: number;
  z: number;
  r: number;
}

class Placer {
  readonly items: SceneryItem[] = [];
  constructor(
    readonly terrain: Terrain,
    readonly rand: () => number,
    /** Never place anything in these circles. */
    readonly keep: Keep[] = [],
    /** Extra test, e.g. distance from the road. */
    readonly allowed: (x: number, z: number, r: number) => boolean = () => true,
  ) {}

  /** The ground under an item: the lowest of a few footprint points, so nothing floats. */
  groundAt(kind: SceneryKind, x: number, z: number, s: number): number {
    const t = this.terrain;
    const r = FOOT[kind] * s * scaleOf(kind) * 0.6;
    if (r < 1.5) return t.heightAt(x, z);
    let h = t.heightAt(x, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      h = Math.min(h, t.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return h;
  }

  fits(kind: SceneryKind, x: number, z: number, s: number, gap = 1.5): boolean {
    const r = FOOT[kind] * s * scaleOf(kind);
    const half = this.terrain.size / 2 - 8;
    if (Math.abs(x) > half - r || Math.abs(z) > half - r) return false;
    for (const k of this.keep) if (Math.hypot(x - k.x, z - k.z) < k.r + r) return false;
    for (const o of this.items) if (Math.hypot(x - o.x, z - o.z) < FOOT[o.kind] * o.s + r + gap) return false;
    // Not standing in a lake (the Moon has none).
    if (!this.terrain.lunar && this.groundAt(kind, x, z, s) < WATER_LEVEL + 0.3) return false;
    return this.allowed(x, z, r);
  }

  /** Not too steep across the footprint. */
  level(kind: SceneryKind, x: number, z: number, s: number, maxDrop: number): boolean {
    const t = this.terrain;
    const r = Math.max(1, FOOT[kind] * s * scaleOf(kind) * 0.8);
    const c = t.heightAt(x, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      if (Math.abs(t.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) - c) > maxDrop) return false;
    }
    return true;
  }

  add(kind: SceneryKind, x: number, z: number, yaw = 0, s = 1, y?: number): SceneryItem {
    const it: SceneryItem = { kind, x, z, yaw, s: s * scaleOf(kind), y: y ?? this.groundAt(kind, x, z, s), tone: this.rand() };
    this.items.push(it);
    return it;
  }

  /** Try a few random spots for one item. */
  scatter(kind: SceneryKind, tries: number, spot: () => { x: number; z: number }, ok: (x: number, z: number) => boolean, s: () => number = () => 1): SceneryItem | null {
    for (let i = 0; i < tries; i++) {
      const p = spot();
      const sc = s();
      if (!ok(p.x, p.z) || !this.fits(kind, p.x, p.z, sc)) continue;
      return this.add(kind, p.x, p.z, this.rand() * Math.PI * 2, sc);
    }
    return null;
  }

  /** A grove: a few trees round a centre. */
  grove(center: { x: number; z: number }, count: number, spread: number, kinds: readonly SceneryKind[], ok: (x: number, z: number) => boolean): void {
    for (let i = 0; i < count; i++) {
      const kind = kinds[Math.floor(this.rand() * kinds.length)]!;
      this.scatter(
        kind,
        6,
        () => {
          const a = this.rand() * Math.PI * 2;
          const d = Math.sqrt(this.rand()) * spread;
          return { x: center.x + Math.cos(a) * d, z: center.z + Math.sin(a) * d };
        },
        ok,
        () => 0.8 + this.rand() * 0.55,
      );
    }
  }
}

/** A point in an item's frame, in world space (for things that sit in or on another). */
function at(spot: Spot, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(spot.yaw);
  const sn = Math.sin(spot.yaw);
  return { x: spot.x + lx * c + lz * sn, z: spot.z - lx * sn + lz * c };
}

/** Circles in the backyard where nothing may stand: the spawn, the terrace, the plank, and every mission spot. */
export function yardKeepOut(): Keep[] {
  const out: Keep[] = [
    { x: SPAWN.x, z: SPAWN.z, r: 9 },
    { x: PLATFORM.x, z: PLATFORM.z, r: 18 },
    { x: DEAD_CAR.x, z: DEAD_CAR.z, r: 10 },
    { x: MUD_SHORE.x, z: MUD_SHORE.z, r: 8 },
    ...PROPS.map((p) => ({ x: p.start.x, z: p.start.z, r: 5 })),
    ...GOALS.map((g) => ({ x: g.x, z: g.z, r: g.r + 3 })),
    { x: ZONES.rock.x, z: ZONES.rock.z, r: ZONES.rock.r + 3 },
    { x: ZONES.pond.x, z: ZONES.pond.z, r: ZONES.pond.r + 2 },
    { x: ZONES.mud.x, z: ZONES.mud.z, r: ZONES.mud.r + 2 },
  ];
  return out;
}

function backyard(terrain: Terrain): Placer {
  const P = new Placer(terrain, mulberry32(terrain.seed ^ 0x9a4d), yardKeepOut());
  const Y = YARD;
  // The play things, placed by hand.
  P.add('slide', Y.slide.x, Y.slide.z, Y.slide.yaw);
  P.add('swings', Y.swings.x, Y.swings.z, Y.swings.yaw);
  P.add('tiretree', Y.tireTree.x, Y.tireTree.z, 0.15);
  P.add('sandpit', Y.sandpit.x, Y.sandpit.z, Y.sandpit.yaw, 1, terrain.heightAt(Y.sandpit.x + SANDPIT_HALF, Y.sandpit.z));
  const b = at(Y.sandpit, 2.6, -2.2);
  P.add('bucket', b.x, b.z, 0.4, 1, terrain.heightAt(b.x, b.z) - 0.05);
  const c = at(Y.sandpit, -1.9, 1.6);
  P.add('castle', c.x, c.z, 0.3, 1, terrain.heightAt(c.x, c.z) - 0.05);
  P.add('pool', Y.pool.x, Y.pool.z, 0, 1, terrain.heightAt(Y.pool.x + POOL_R, Y.pool.z));
  P.add('seesawbase', Y.seesaw.x, Y.seesaw.z, Y.seesaw.yaw);
  P.add('washline', Y.washLine.x, Y.washLine.z, 0.3);
  P.add('picnic', Y.picnic.x, Y.picnic.z, Y.picnic.yaw);
  P.add('goal', Y.goal.x, Y.goal.z, Y.goal.yaw);
  P.add('shed', Y.shed.x, Y.shed.z, Y.shed.yaw);
  P.add('kennel', Y.kennel.x, Y.kennel.z, Y.kennel.yaw);
  P.add('reel', Y.hoseReel.x, Y.hoseReel.z, Y.hoseReel.yaw);
  P.add('sprinkler', Y.sprinkler.x, Y.sprinkler.z, 0);
  P.add('birdbath', Y.birdBath.x, Y.birdBath.z, 0.8);
  P.add('wheelbarrow', -53.5, 59, 0.5);
  P.add('bed', 57, 66, 0);
  P.add('bed', 67.5, 55, Math.PI / 2);
  P.add('can', 61.5, 60.5, 2.2);
  P.add('trike', 13, 10, 2.1);
  P.add('gnome', -25, 47, 2.3);
  P.add('gnome', -2.5, -63, 0.4);
  P.add('gnome', 47, -13, -1.2);
  // Lamps at the corners of the patio, strung with fairy lights (client/render/scenery.ts).
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    P.add('lamp', Math.cos(a) * 12.6, Math.sin(a) * 12.6, -a);
  }
  // A stepping-stone path from the patio to the sandpit and the pool, lit both sides.
  const path = [
    { x: -1.5, z: 12 },
    { x: -3.2, z: 14.4 },
    { x: -5.4, z: 16.6 },
    { x: -7.6, z: 18.6 },
  ];
  for (const p of path) P.add('stone', p.x, p.z, p.x * 0.7, 1, terrain.heightAt(p.x, p.z));
  for (const [x, z] of [[-0.6, 15.2], [-5.0, 12.9], [-4.4, 19.4], [-9.4, 15.6], [3.4, 13.6], [6.6, 16.0]] as const) P.add('pathlight', x, z);
  // Trees: big shade trees in the corners, a fruit tree and birches.
  P.add('oak', 60, -27, 1.1, 1.1);
  P.add('oak', -46, 57, 2.4, 0.95);
  P.add('apple', 22, -40, 0.7);
  P.add('apple', -14, 42, 1.9, 0.9);
  P.add('birch', 36, -60, 0.2);
  P.add('birch', 26, -62, 1.4, 0.85);
  P.add('pine', 61, 38, 0.4);
  P.add('pine', -66, 36, 1.2, 1.1);
  P.add('pine', -66, 49, 0.6, 0.9);
  // Bushes along the fence where there is room.
  const rand = P.rand;
  const ok = (x: number, z: number): boolean => terrain.surfaceAt(x, z) === Surface.Grass;
  for (let along = -66; along <= 66; along += 7.5) {
    for (const [x, z] of [[along, -69], [along, 69], [-69, along], [69, along]] as const) {
      const jx = x + (rand() - 0.5) * 3;
      const jz = z + (rand() - 0.5) * 3;
      if (rand() < 0.35) continue;
      const s = 0.75 + rand() * 0.6;
      if (ok(jx, jz) && P.fits('bush', jx, jz, s, 0.4)) P.add('bush', jx, jz, rand() * 6, s);
    }
  }
  return P;
}

/** Big open maps: groves of trees, a few working buildings. */
function field(terrain: Terrain, map: MapDef, road: TrackField | null, roadHalf: number): Placer {
  const sp = map.spawn;
  const forest = !!map.forest;
  const keep: Keep[] = [{ x: sp.x, z: sp.z, r: road ? (forest ? 20 : 30) : 32 }];
  // The woods close in: trees stand a few metres off the trail, where a field's stay 7 m back.
  const roadGap = forest ? 3 : 7;
  const clearOfRoad = (x: number, z: number, r: number): boolean => {
    if (!road) return true;
    const n = road.nearest(x, z, roadHalf + r + 30);
    return !n || n.dist > roadHalf + r + roadGap;
  };
  const P = new Placer(terrain, mulberry32(terrain.seed ^ 0x5ce4e), keep, clearOfRoad);
  const rand = P.rand;
  const half = terrain.size / 2 - 12;
  const grassy = (x: number, z: number): boolean => terrain.surfaceAt(x, z) === Surface.Grass && P.level('oak', x, z, 1, 1.6);

  if (road && !forest) trackside(P, road, roadHalf, map);
  else if (!road) {
    // Round the paved apron: a barn with hay, floodlights, a windsock, a marquee and tyres. The field has lakes, so
    // each one looks round from where it would like to be for the nearest dry spot.
    const face = (x: number, z: number): number => Math.atan2(sp.x - x, sp.z - z);
    const around = (kind: SceneryKind, a0: number, d0: number, gap = 1.5): { x: number; z: number } | null => {
      for (let i = 0; i < 60; i++) {
        const a = a0 + (i % 2 ? 1 : -1) * Math.floor((i + 1) / 2) * 0.12;
        for (const d of [d0, d0 + 12, d0 + 24, d0 + 36]) {
          const x = sp.x + Math.cos(a) * d;
          const z = sp.z + Math.sin(a) * d;
          if (P.fits(kind, x, z, 1, gap) && P.level(kind, x, z, 1, 1.4)) return { x, z };
        }
      }
      return null;
    };
    const barn = around('barn', 2.3, 52);
    if (barn) {
      const yaw = face(barn.x, barn.z);
      P.add('barn', barn.x, barn.z, yaw);
      // Hay stacked by the barn's door.
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1;
        const lx = side * (DIM.barn.hx + 5.2);
        const lz = DIM.barn.hz - 1 - (i % 3) * 4.0;
        const x = barn.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
        const z = barn.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
        if (P.fits('haybale', x, z, 1, 0.3)) P.add('haybale', x, z, yaw);
      }
    }
    for (let i = 0; i < 4; i++) {
      const p = around('floodlight', Math.PI / 4 + (i * Math.PI) / 2, 34);
      if (p) P.add('floodlight', p.x, p.z, face(p.x, p.z));
    }
    const w = around('windsock', -0.8, 40);
    if (w) P.add('windsock', w.x, w.z, 0.6);
    const t = around('tent', -2.2, 42);
    if (t) P.add('tent', t.x, t.z, face(t.x, t.z));
    const ty = around('tyres', 0.6, 40, 0.2);
    if (ty) for (let i = 0; i < 5; i++) {
      const a = Math.atan2(ty.z - sp.z, ty.x - sp.x) + i * 0.075;
      const d = Math.hypot(ty.x - sp.x, ty.z - sp.z);
      const x = sp.x + Math.cos(a) * d;
      const z = sp.z + Math.sin(a) * d;
      if (P.fits('tyres', x, z, 1, 0.1)) P.add('tyres', x, z, rand() * 6);
    }
  }
  // Groves all over, thicker toward the fence so the middle stays open to drive.
  const groves = forest ? 110 : road ? 34 : 26;
  for (let g = 0; g < groves; g++) {
    for (let tries = 0; tries < 12; tries++) {
      const x = (rand() * 2 - 1) * half;
      const z = (rand() * 2 - 1) * half;
      const fromSpawn = Math.hypot(x - sp.x, z - sp.z);
      if (fromSpawn < (forest ? 22 : 60)) continue;
      if (!forest && Math.max(Math.abs(x), Math.abs(z)) < half * 0.45 && rand() < 0.6) continue;
      if (!grassy(x, z)) continue;
      const kinds: SceneryKind[] = forest ? ['pine', 'pine', 'pine', 'oak', 'birch'] : rand() < 0.45 ? ['pine', 'pine', 'birch'] : ['oak', 'oak', 'birch', 'apple'];
      P.grove({ x, z }, forest ? 7 + Math.floor(rand() * 8) : 5 + Math.floor(rand() * 9), forest ? 14 + rand() * 10 : 16 + rand() * 12, kinds, grassy);
      break;
    }
  }
  for (let i = 0; i < (forest ? 160 : 80); i++) {
    P.scatter(
      'bush',
      5,
      () => ({ x: (rand() * 2 - 1) * half, z: (rand() * 2 - 1) * half }),
      (x, z) => grassy(x, z) && Math.hypot(x - sp.x, z - sp.z) > 40,
      () => 0.8 + rand() * 0.8,
    );
  }
  return P;
}

/** What stands beside a race track: a grandstand at the line, marquees by the pit, floodlights, tyre walls in the bends. */
function trackside(P: Placer, road: TrackField, roadHalf: number, map: MapDef): void {
  const pts = road.path.pts;
  const rand = P.rand;
  const outside = (i: number, off: number): { x: number; z: number; yaw: number } => {
    const p = pts[i]!;
    // The left of the way of travel, which is the outside of a loop that turns right.
    const x = p.x + p.hz * off;
    const z = p.z - p.hx * off;
    return { x, z, yaw: Math.atan2(p.x - x, p.z - z) };
  };
  const inside = (i: number, off: number): { x: number; z: number; yaw: number } => outside(i, -off);
  const tryAdd = (kind: SceneryKind, p: { x: number; z: number; yaw: number }, gap = 1.5): boolean => {
    if (!P.fits(kind, p.x, p.z, 1, gap)) return false;
    P.add(kind, p.x, p.z, p.yaw);
    return true;
  };
  const step = road.path.spacing;
  const idx = (metres: number): number => Math.max(0, Math.min(pts.length - 1, Math.round(metres / step)));
  // The grandstand faces the start line, 40 m on.
  const g = idx(Math.min(40, road.path.length * 0.1));
  for (const off of [roadHalf + 20, roadHalf + 26]) {
    if (tryAdd('grandstand', outside(g, off)) || tryAdd('grandstand', inside(g, off))) break;
  }
  for (let k = 0; k < 3; k++) tryAdd('tent', inside(idx(70 + k * 11), roadHalf + 16), 0.8);
  // Floodlights every 110 m, alternating sides.
  for (let m = 60, side = 0; m < road.path.length - 20; m += 110, side++) {
    const p = side % 2 ? inside(idx(m), roadHalf + 12) : outside(idx(m), roadHalf + 12);
    tryAdd('floodlight', p);
  }
  // Tyre stacks on the outside of tight bends; hay on the loose-surface tracks.
  const loose = map.track === 'dirt' || map.track === 'rally';
  let last = -999;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (p.k < 1 / 70 || p.s - last < 45) continue;
    last = p.s;
    for (let j = -2; j <= 2; j++) {
      const q = outside(Math.max(0, Math.min(pts.length - 1, i + j * 2)), roadHalf + 10 + rand() * 1.5);
      tryAdd(loose ? 'haybale' : 'tyres', { ...q, yaw: q.yaw + Math.PI / 2 }, 0.3);
    }
  }
}

/** The Moon: a landing site near the spawn, a small base further out, and boulders on the crater rims. */
function moon(terrain: Terrain, map: MapDef, road: TrackField | null, roadHalf: number): Placer {
  const sp = map.spawn;
  const clearOfRoad = (x: number, z: number, r: number): boolean => {
    if (!road) return true;
    const n = road.nearest(x, z, roadHalf + r + 30);
    return !n || n.dist > roadHalf + r + 6;
  };
  const P = new Placer(terrain, mulberry32(terrain.seed ^ 0x3a11), [{ x: sp.x, z: sp.z, r: 24 }], clearOfRoad);
  const rand = P.rand;
  const flat = (k: SceneryKind, x: number, z: number): boolean => P.level(k, x, z, 1, 1.2);
  const placeNear = (kind: SceneryKind, cx: number, cz: number, spread: number, facing?: { x: number; z: number }): SceneryItem | null => {
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * spread;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      if (!flat(kind, x, z) || !P.fits(kind, x, z, 1)) continue;
      const yaw = facing ? Math.atan2(facing.x - x, facing.z - z) : rand() * Math.PI * 2;
      return P.add(kind, x, z, yaw);
    }
    return null;
  };
  const near = (a: number, d: number): { x: number; z: number } => ({ x: sp.x + Math.cos(a) * d, z: sp.z + Math.sin(a) * d });
  const site = near(0.7, 40);
  const lander = placeNear('lander', site.x, site.z, 14, sp);
  if (lander) placeNear('flag', lander.x, lander.z, 9, sp);
  const base = near(2.6, 85);
  placeNear('habitat', base.x, base.z, 12);
  placeNear('dish', base.x, base.z, 22);
  for (let i = 0; i < 3; i++) placeNear('solar', base.x, base.z, 24);
  // Boulders, mostly on the crater rims.
  const half = terrain.size / 2 - 12;
  let placed = 0;
  for (let i = 0; i < 2000 && placed < 130; i++) {
    const x = (rand() * 2 - 1) * half;
    const z = (rand() * 2 - 1) * half;
    const rocky = terrain.surfaceAt(x, z) === Surface.Rock;
    if (!rocky && rand() < 0.8) continue;
    const s = 0.9 + Math.pow(rand(), 2) * 3.2;
    if (!P.fits('moonrock', x, z, s, 1.2)) continue;
    P.add('moonrock', x, z, rand() * Math.PI * 2, s, terrain.heightAt(x, z));
    placed++;
  }
  return P;
}

/** The Monster Arena: light towers round the top of the bowl, and tyre stacks marking the tabletop's corners. */
function arena(terrain: Terrain): Placer {
  const P = new Placer(terrain, mulberry32(terrain.seed ^ 0xa4e4a));
  const rim = floorRing(4, BOWL_REACH + 2);
  for (let i = 0; i < 10; i++) {
    const p = rim[Math.floor(((i + 0.5) / 10) * rim.length)]!;
    P.add('floodlight', p.x, p.z, Math.atan2(-p.nx, -p.nz));
  }
  const t = TABLETOP;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = t.x + sx * (t.up + t.top / 2 + 1.6);
    const z = t.z + sz * (t.halfWidth + 2.4);
    P.add('tyres', x, z, P.rand() * 6);
  }
  return P;
}

/**
 * The padded wall round the arena floor, as boxes every few metres along its curve. The collider stands well above the
 * wall's top, so a truck in the air meets it instead of landing in the crowd.
 */
export function arenaWallShapes(): Shape[] {
  const step = 3;
  const ring = floorRing(step, WALL.thick / 2);
  return ring.map((p) => ({
    t: 'box' as const,
    x: p.x,
    y: FLOOR_Y + WALL.collider / 2 - 0.5,
    z: p.z,
    yaw: Math.atan2(p.nx, p.nz),
    pitch: 0,
    hx: step * 0.62,
    hy: WALL.collider / 2 + 0.5,
    hz: WALL.thick / 2,
    r: 0,
    hh: 0,
    friction: 0.3,
    restitution: 0.25,
  }));
}

/** The hose's points with their ground height. */
function hosePoints(terrain: Terrain): Array<{ x: number; y: number; z: number }> {
  return HOSE.map((p) => ({ x: p.x, y: terrain.heightAt(p.x, p.z), z: p.z }));
}

/** Short capsules along the hose: a little bump to drive over. */
function hoseShapes(pts: ReadonlyArray<{ x: number; y: number; z: number }>): Shape[] {
  const out: Shape[] = [];
  const r = 0.16;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const flat = Math.hypot(dx, dz);
    const rise = Math.atan2(b.y - a.y, flat);
    out.push({ t: 'capsule', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + r * 0.6, z: (a.z + b.z) / 2, yaw: Math.atan2(dx, dz), pitch: Math.PI / 2 - rise, hx: 0, hy: 0, hz: 0, r, hh: Math.hypot(flat, b.y - a.y) / 2, friction: 0.6, restitution: 0 });
  }
  return out;
}

/**
 * Everything standing on a map. `track` is the race track laid on the map, if there is one.
 */
export function sceneryFor(map: MapDef, terrain: Terrain, track?: TrackDef): Scenery {
  const road = track ? new TrackField(startPath(track, 2)) : null;
  const roadHalf = track ? track.width / 2 : 0;
  let P: Placer;
  let hose: Scenery['hose'] = [];
  if (map.id === 'backyard') {
    P = backyard(terrain);
    hose = hosePoints(terrain);
  } else if (terrain.lunar) P = moon(terrain, map, road, roadHalf);
  else if (terrain.arena) P = arena(terrain);
  else P = field(terrain, map, road, roadHalf);
  const items = P.items;
  const shapes = items.flatMap(shapesOf).concat(hoseShapes(hose), terrain.arena ? arenaWallShapes() : []);
  const clearings: Clearing[] = items.filter((i) => i.kind !== 'bush' && !isTree(i.kind)).map((i) => ({ x: i.x, z: i.z, r: FOOT[i.kind] * i.s }));
  return { items, shapes, clearings, hose };
}

export function isTree(k: SceneryKind): boolean {
  return k === 'oak' || k === 'apple' || k === 'pine' || k === 'birch' || k === 'tiretree';
}
