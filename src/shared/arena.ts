import { createNoise } from './noise';
import { Surface } from './surfaces';

/**
 * The Monster Arena: a stadium bowl with a dirt floor, two mud bogs, a tabletop jump, a row of junk cars to crush, a
 * whoop section and a dirt hill, ringed by a padded wall and a seating bowl full of people. Driven in monster trucks.
 *
 * Everything here is pure numbers: the shape of the ground, what it is made of, where the wall and the junk cars stand.
 * The terrain generator, the scenery, the colliders, the drawing and the tests all read the same layout.
 *
 * The floor is a rounded rectangle, 160 by 100 m. Traffic runs anticlockwise seen from above: east along the south
 * straight (the tabletop), north up the east end (the whoops), west along the north straight (the car crush), south
 * down the west end (the deep bog). The middle holds the mud bowl and the hill.
 */

/** Half the floor's length (x) and width (z), and the radius of its rounded corners, metres. */
export const FLOOR = { hx: 80, hz: 50, corner: 28 } as const;
/** The floor's level. */
export const FLOOR_Y = 0.2;
/** The padded wall round the floor: its height above the floor, and the height its collider reaches (higher, so a truck in the air cannot clear it). */
export const WALL = { height: 2.4, collider: 6, thick: 1.5 } as const;
/** The ground stays at floor level this far past the floor's edge, so the step up to the walkway is inside the wall, never in front of it. */
const WALL_FOOT = 0.9;
/** The seating bowl behind the wall: the walkway, then tiers rising outward. */
export const STANDS = { walk: 4, tiers: 18, tread: 1.7, rise: 0.95, back: 4 } as const;
/** Height of the walkway behind the wall, above the floor. */
export const WALKWAY_Y = WALL.height + 0.2;
/** How far the bowl reaches from the floor's edge, and the height of its top. */
export const BOWL_REACH = STANDS.walk + STANDS.tiers * STANDS.tread;
export const BOWL_TOP = FLOOR_Y + WALKWAY_Y + STANDS.tiers * STANDS.rise;

export interface Ramp {
  /** Centre of the feature. */
  x: number;
  z: number;
  /** Along the way of travel: +1 east, -1 west (the ramps are symmetric, so this only names the direction). */
  dir: 1 | -1;
}

/** The tabletop on the south straight: up 8 m, flat 12 m, down 8 m, 1.9 m tall, 12 m wide. */
export const TABLETOP = { x: 0, z: -34, up: 8, top: 12, height: 1.9, halfWidth: 6 } as const;

/** The car crush on the north straight: a ramp up to the roofs of a row of junk cars, and a ramp down. */
export const CRUSH = { x: 0, z: 34, ramp: 7, halfWidth: 5, count: 6, gap: 0.12 } as const;
/** One junk car: long across the way of travel, so a truck rolls over the row of roofs. */
export const JUNK_CAR = { length: 2.6, width: 1.25, height: 0.8, crushed: 0.38 } as const;

/** The whoops at the east end: rollers across the way north. */
export const WHOOPS = { x: 61, z0: -13, z1: 13, period: 6.5, height: 0.7, halfWidth: 9 } as const;

/** The mud bowl in the middle, and the deep bog at the west end. Ellipses: centre, radii, depth below the floor. */
export const MUD_BOWL = { x: 14, z: 0, rx: 26, rz: 12, depth: 0.55 } as const;
export const BOG = { x: -61, z: 0, rx: 10, rz: 16, depth: 0.8 } as const;

/** The dirt hill: a round mound with a flattened top, to jump off or climb. */
export const HILL = { x: -32, z: 0, r: 11, height: 2.8 } as const;

/** Where trucks start: the south straight, facing east toward the tabletop. */
export const ARENA_SPAWN = { x: -52, z: -34, yaw: Math.PI / 2 } as const;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Signed distance from the floor's edge: negative inside the floor, positive outside. */
export function floorEdge(x: number, z: number): number {
  const r = FLOOR.corner;
  const qx = Math.abs(x) - (FLOOR.hx - r);
  const qz = Math.abs(z) - (FLOOR.hz - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/** Inside an ellipse: 0 at the centre, 1 on its edge. */
function ellipse(e: { x: number; z: number; rx: number; rz: number }, x: number, z: number): number {
  return Math.hypot((x - e.x) / e.rx, (z - e.z) / e.rz);
}

/** The junk cars of the crush, in a row across the north straight: centre x of each, all at z = CRUSH.z. */
export function junkCars(): Array<{ x: number; z: number; yaw: number }> {
  const step = JUNK_CAR.width + CRUSH.gap;
  const first = CRUSH.x - ((CRUSH.count - 1) * step) / 2;
  return Array.from({ length: CRUSH.count }, (_, i) => ({ x: first + i * step, z: CRUSH.z, yaw: 0 }));
}

/** Half the length of the junk car row along x. */
export const CRUSH_ROW_HALF = (CRUSH.count * JUNK_CAR.width + (CRUSH.count - 1) * CRUSH.gap) / 2;

/** Height of a ramp profile: up over `up`, flat over `top`, down over `up`; `u` runs from 0 at the foot of the first ramp. */
function rampProfile(u: number, up: number, top: number, height: number): number {
  if (u <= 0 || u >= up * 2 + top) return 0;
  if (u < up) return height * smooth(0, 1, u / up) * 0.35 + height * (u / up) * 0.65;
  if (u <= up + top) return height;
  const d = up * 2 + top - u;
  return height * smooth(0, 1, d / up) * 0.35 + height * (d / up) * 0.65;
}

/** The sides of a feature fall away over this many metres. */
const SHOULDER = 1.6;

/** How high the floor's features lift the ground at (x, z), above the floor. Negative in the mud. */
export function featureHeight(x: number, z: number): number {
  let h = 0;
  // The tabletop, along x.
  {
    const t = TABLETOP;
    const lat = Math.abs(z - t.z);
    if (lat < t.halfWidth + SHOULDER) {
      const u = x - (t.x - t.up - t.top / 2);
      h += rampProfile(u, t.up, t.top, t.height) * (1 - smooth(t.halfWidth, t.halfWidth + SHOULDER, lat));
    }
  }
  // The crush ramps: up to the roofs, a gap the cars fill, and down again.
  {
    const c = CRUSH;
    const lat = Math.abs(z - c.z);
    if (lat < c.halfWidth + SHOULDER) {
      const side = 1 - smooth(c.halfWidth, c.halfWidth + SHOULDER, lat);
      const d = Math.abs(x - c.x) - CRUSH_ROW_HALF; // metres out from the end of the row
      if (d > -0.05 && d < c.ramp) h += JUNK_CAR.height * (1 - d / c.ramp) * side;
    }
  }
  // The whoops: rollers across the way north.
  {
    const w = WHOOPS;
    const lat = Math.abs(x - w.x);
    if (lat < w.halfWidth + SHOULDER && z > w.z0 && z < w.z1) {
      const u = (z - w.z0) / w.period;
      const roller = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
      h += w.height * roller * (1 - smooth(w.halfWidth, w.halfWidth + SHOULDER, lat));
    }
  }
  // The hill: a smooth mound with a flat-ish top.
  {
    const d = Math.hypot(x - HILL.x, z - HILL.z) / HILL.r;
    if (d < 1) h += HILL.height * (1 - smooth(0.25, 1, d));
  }
  // The two mud bogs.
  for (const m of [MUD_BOWL, BOG]) {
    const e = ellipse(m, x, z);
    if (e < 1.25) h -= m.depth * (1 - smooth(0.7, 1.25, e));
  }
  return h;
}

/** Whether (x, z) is in one of the mud bogs. */
export function inMud(x: number, z: number): boolean {
  return ellipse(MUD_BOWL, x, z) < 1.05 || ellipse(BOG, x, z) < 1.05;
}

/** The arena's ground, everywhere on the map: floor, features, wall foot, walkway, tiers and the rim beyond. */
export function arenaGround(seed: number): { height: (x: number, z: number) => number; surface: (x: number, z: number) => Surface } {
  const noise = createNoise(seed);
  const height = (x: number, z: number): number => {
    const e = floorEdge(x, z);
    if (e > 0 && e <= WALL_FOOT) return FLOOR_Y;
    if (e <= 0) {
      // Churned dirt: small ruts, never enough to bounce a truck, deeper and rougher in the mud.
      const rough = noise(x * 0.35, z * 0.35, 2) * 0.05 + (inMud(x, z) ? noise(x * 0.9, z * 0.25, 2) * 0.07 : 0);
      return FLOOR_Y + featureHeight(x, z) + rough;
    }
    // Behind the wall: the walkway, then a tier for every tread, then the back wall and a flat rim out to the map edge.
    const base = FLOOR_Y + WALKWAY_Y;
    const out = e - STANDS.walk;
    if (out <= 0) return base;
    if (out >= STANDS.tiers * STANDS.tread) return BOWL_TOP + (out < STANDS.tiers * STANDS.tread + STANDS.back ? 0 : 3.5);
    const tier = Math.floor(out / STANDS.tread) + 1;
    // Each tread is flat and each riser steep (over the last fifth of the tread).
    const into = out / STANDS.tread - (tier - 1);
    return base + (tier - 1) * STANDS.rise + STANDS.rise * smooth(0.8, 1, into);
  };
  const surface = (x: number, z: number): Surface => {
    const e = floorEdge(x, z);
    if (e > WALL_FOOT) return e < STANDS.walk ? Surface.Patio : Surface.Rock;
    if (e > 0) return Surface.Dirt;
    if (inMud(x, z)) return Surface.Mud;
    return Surface.Dirt;
  };
  return { height, surface };
}

/** Points round the floor's edge, every `step` metres or so, anticlockwise: for the wall and the things along it. */
export function floorRing(step: number, offset = 0): Array<{ x: number; z: number; nx: number; nz: number }> {
  const r = FLOOR.corner + offset;
  const ax = FLOOR.hx - FLOOR.corner;
  const az = FLOOR.hz - FLOOR.corner;
  const out: Array<{ x: number; z: number; nx: number; nz: number }> = [];
  // Four straights and four quarter circles, walked in order.
  const legs: Array<{ len: number; at: (t: number) => { x: number; z: number; nx: number; nz: number } }> = [
    { len: 2 * ax, at: (t) => ({ x: -ax + t, z: -az - r, nx: 0, nz: -1 }) },
    { len: (Math.PI / 2) * r, at: (t) => { const a = -Math.PI / 2 + t / r; return { x: ax + Math.cos(a) * r, z: -az + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) }; } },
    { len: 2 * az, at: (t) => ({ x: ax + r, z: -az + t, nx: 1, nz: 0 }) },
    { len: (Math.PI / 2) * r, at: (t) => { const a = t / r; return { x: ax + Math.cos(a) * r, z: az + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) }; } },
    { len: 2 * ax, at: (t) => ({ x: ax - t, z: az + r, nx: 0, nz: 1 }) },
    { len: (Math.PI / 2) * r, at: (t) => { const a = Math.PI / 2 + t / r; return { x: -ax + Math.cos(a) * r, z: az + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) }; } },
    { len: 2 * az, at: (t) => ({ x: -ax - r, z: az - t, nx: -1, nz: 0 }) },
    { len: (Math.PI / 2) * r, at: (t) => { const a = Math.PI + t / r; return { x: -ax + Math.cos(a) * r, z: -az + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) }; } },
  ];
  for (const leg of legs) {
    const n = Math.max(1, Math.round(leg.len / step));
    for (let i = 0; i < n; i++) out.push(leg.at((i / n) * leg.len));
  }
  return out;
}
