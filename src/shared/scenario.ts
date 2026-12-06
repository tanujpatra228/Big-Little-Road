import { mulberry32 } from './rng';
import { Surface } from './surfaces';
import { BACKYARD } from './maps';
import { MUD_FLOOR, SPAWN, WATER_LEVEL, ZONES, type Terrain } from './terrain';
import { FOOT, sceneryFor, shapesOf, yardKeepOut, type Keep, type SceneryItem, type Shape } from './scenery';
import { generateBoulders, type Boulder } from './boulders';
import { BASE } from './signal';
import { HOSE, YARD_PADS } from './yard-layout';
import { DEAD_CAR, MUD_SHORE } from './goals';
import type { Clearing } from './vegetation';

/**
 * A mission run's own yard. The room picks a seed when a mission starts; every browser turns that seed into the
 * same scenario: where the lost car went quiet, where the bot is stuck, and new things in the yard (ponds with
 * bridges, mud pits, hay bales). Pure and deterministic, so the room, the tests and every player agree.
 * `stampScenario` then digs the ponds and pits into the terrain in place.
 */

export interface Pond {
  x: number;
  z: number;
  r: number;
  /** Radius of an island in the middle, or 0. */
  island: number;
  /** The island's top, and the banks the bridge lands on. */
  level: number;
}

/** A footbridge for cars. `yaw` points along it (local z), `y` is the top of the deck. */
export interface Bridge {
  x: number;
  z: number;
  yaw: number;
  len: number;
  y: number;
}

/** A mud pit. Cars sink in the deep middle (`deep` metres across from the centre). */
export interface Pit {
  x: number;
  z: number;
  r: number;
  deep: number;
  /** A new pit dug into the lawn (false: a spot in the old bog, which is already mud). */
  stamp: boolean;
}

/** Flat ground under each end of a bridge. */
interface Pad {
  x: number;
  z: number;
  level: number;
}

export type Situation = 'island' | 'pen' | 'bog' | 'hill' | 'rocks';

export interface Scenario {
  mission: string;
  seed: number;
  ponds: Pond[];
  bridges: Bridge[];
  pits: Pit[];
  pads: Pad[];
  /** Hay bales and the like, drawn and collided like the rest of the scenery. */
  items: SceneryItem[];
  /** Dead Signal: where the lost car is, and how it got stuck there. */
  deadCar?: { x: number; z: number; yaw: number; situation: Situation; hint: string };
  /** Mud Bog Rescue: the bot stuck in the mud, and the firm ground it is towed to. */
  bot?: { x: number; z: number; yaw: number; hint: string };
  shore?: { x: number; z: number };
}

export const BRIDGE = { width: 3.8, deck: 0.12, rail: 0.45 } as const;
/** Where the deep part of a pit stops, as a share of its radius. */
export const PIT_DEEP = 0.45;
/** How a pond's bank slopes: metres inside and outside its radius over which the ground rises. Gentle enough for a winch to drag a car up. */
export const POND_BANK = { in: 9, out: 3 } as const;
/** How far below the water a pond's floor is: deep enough that a car sits fully under (shared/drown.ts). */
export const POND_FLOOR_DEPTH = 2.2;
/** How far from the base the lost car may be: past the base radio, within reach of two beacons and a Relay. */
export const LOST_BAND = { min: 58, max: 90 } as const;
/**
 * The far part of that band. Two beacons only just reach it (they have to be laid in a near-perfect line), so a
 * Relay parked as a link is the way to get there: this is what makes Dead Signal a two-player job.
 */
export const FAR_BAND = { min: 76, max: 90 } as const;
/** The share of runs that put the lost car in the far band. */
export const FAR_SHARE = 0.55;
/** The missions that get a scenario. (Mud Bog Rescue joins when its bot does.) */
export const SCENARIO_MISSIONS: readonly string[] = ['deadsignal'];

const YARD_HALF = 66;
const hashOf = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/** What is already in the backyard, as circles to keep clear of. Zones are kept apart so a situation can use one. */
export interface YardObstacles {
  things: Keep[];
  zones: Record<'rock' | 'pond' | 'mud' | 'sand' | 'woodpile', Keep>;
  boulders: Boulder[];
}

export function yardObstacles(terrain: Terrain): YardObstacles {
  const sc = sceneryFor(BACKYARD, terrain);
  const replaced = [ZONES.rock, ZONES.pond, ZONES.mud, DEAD_CAR, MUD_SHORE];
  const things: Keep[] = [
    // The fixed keep-outs, minus the zone circles (kept below) and the old mission spots, which a scenario replaces.
    ...yardKeepOut().filter((k) => !replaced.some((z) => z.x === k.x && z.z === k.z)),
    { x: SPAWN.x, z: SPAWN.z, r: 16 },
    ...sc.items.map((i) => ({ x: i.x, z: i.z, r: FOOT[i.kind] * i.s + 1.2 })),
    ...HOSE.map((h) => ({ x: h.x, z: h.z, r: 1.6 })),
    ...YARD_PADS.map((p) => ({ x: p.x, z: p.z, r: p.r + 1 })),
  ];
  const z = (k: keyof typeof ZONES, extra: number): Keep => ({ x: ZONES[k].x, z: ZONES[k].z, r: ZONES[k].r + extra });
  return {
    things,
    zones: { rock: z('rock', 3), pond: z('pond', 3), mud: z('mud', 2), sand: z('sand', -4), woodpile: z('woodpile', 0) },
    boulders: generateBoulders(terrain),
  };
}

class Builder {
  readonly sc: Scenario;
  /** How far from the base the lost car goes, this run. */
  band: { min: number; max: number } = LOST_BAND;
  /** What this scenario has put down so far, to keep the next thing clear of it. */
  private readonly taken: Keep[] = [];
  constructor(
    readonly terrain: Terrain,
    readonly obs: YardObstacles,
    readonly rand: () => number,
    mission: string,
    seed: number,
  ) {
    this.sc = { mission, seed, ponds: [], bridges: [], pits: [], pads: [], items: [] };
  }

  inYard(x: number, z: number, r: number): boolean {
    return Math.abs(x) <= YARD_HALF - r && Math.abs(z) <= YARD_HALF - r;
  }

  /** Clear of the yard's things, the zones (except those named), and what this scenario already put down. */
  free(x: number, z: number, r: number, allowZones: readonly (keyof YardObstacles['zones'])[] = []): boolean {
    if (!this.inYard(x, z, r)) return false;
    const hit = (k: Keep): boolean => Math.hypot(x - k.x, z - k.z) < k.r + r;
    if (this.obs.things.some(hit) || this.taken.some(hit)) return false;
    for (const [id, k] of Object.entries(this.obs.zones)) if (!allowZones.includes(id as keyof YardObstacles['zones']) && hit(k)) return false;
    const g = this.terrain.surfaceAt(x, z);
    return g !== Surface.Water && g !== Surface.Mud && g !== Surface.Patio;
  }

  take(x: number, z: number, r: number): void {
    this.taken.push({ x, z, r });
  }

  /** A random spot whose distance from the base is in [min, max]. */
  ring(min: number, max: number, ok: (x: number, z: number) => boolean, tries = 300): { x: number; z: number } | null {
    for (let i = 0; i < tries; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = min + this.rand() * (max - min);
      const x = BASE.x + Math.cos(a) * d;
      const z = BASE.z + Math.sin(a) * d;
      if (ok(x, z)) return { x, z };
    }
    return null;
  }

  /** A random spot in a circle. */
  inside(c: Keep, ok: (x: number, z: number) => boolean, tries = 300): { x: number; z: number } | null {
    for (let i = 0; i < tries; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = Math.sqrt(this.rand()) * c.r;
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (ok(x, z)) return { x, z };
    }
    return null;
  }

  /** A bridge from a to b at deck level `level`, with flat ground under both ends. */
  bridge(a: { x: number; z: number }, b: { x: number; z: number }, level: number, padA = true, padB = true): void {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    this.sc.bridges.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(dx, dz), len: Math.hypot(dx, dz), y: level + BRIDGE.deck });
    if (padA) this.sc.pads.push({ x: a.x, z: a.z, level });
    if (padB) this.sc.pads.push({ x: b.x, z: b.z, level });
  }

  hay(x: number, z: number, yaw: number, s = 0.85): void {
    this.sc.items.push({ kind: 'haybale', x, z, yaw, s, y: this.terrain.heightAt(x, z), tone: this.rand() });
  }

  /** A pond with a bridge straight across it, somewhere on the open lawn. Decoration, and a short cut. */
  decorPond(avoid: readonly Keep[]): boolean {
    const r = 6.5 + this.rand() * 3;
    const p = this.inside({ x: 0, z: 0, r: YARD_HALF }, (x, z) => this.free(x, z, r + 3) && avoid.every((k) => Math.hypot(x - k.x, z - k.z) > k.r + r) && dist({ x, z }, SPAWN) > 24);
    if (!p) return false;
    const yaw = this.rand() * Math.PI;
    const reach = r + 2.2;
    const a = { x: p.x - Math.sin(yaw) * reach, z: p.z - Math.cos(yaw) * reach };
    const b = { x: p.x + Math.sin(yaw) * reach, z: p.z + Math.cos(yaw) * reach };
    if (!this.free(a.x, a.z, 2, ['sand']) || !this.free(b.x, b.z, 2, ['sand'])) return false;
    const level = Math.max(WATER_LEVEL + 1.1, (this.terrain.heightAt(a.x, a.z) + this.terrain.heightAt(b.x, b.z)) / 2);
    this.sc.ponds.push({ x: p.x, z: p.z, r, island: 0, level });
    this.bridge(a, b, level);
    this.take(p.x, p.z, r + 3);
    return true;
  }

  /** A few hay bales in a loose row: something new to steer round. */
  decorHay(avoid: readonly Keep[]): void {
    const p = this.inside({ x: 0, z: 0, r: YARD_HALF }, (x, z) => this.free(x, z, 5) && avoid.every((k) => Math.hypot(x - k.x, z - k.z) > k.r + 5) && dist({ x, z }, SPAWN) > 20);
    if (!p) return;
    const yaw = this.rand() * Math.PI;
    const n = 2 + Math.floor(this.rand() * 3);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 2.3;
      this.hay(p.x + Math.cos(yaw) * o, p.z - Math.sin(yaw) * o, yaw + (this.rand() - 0.5) * 0.3);
    }
    this.take(p.x, p.z, 5);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Dead Signal: the lost car, somewhere past the radio, in one of a few kinds of trouble.

type Place = (b: Builder) => Scenario['deadCar'] | null;

const SITUATIONS: Record<Situation, Place> = {
  island(b) {
    const r = 12 + b.rand() * 2;
    const island = 3.8;
    const c = b.ring(b.band.min, b.band.max - 2, (x, z) => b.free(x, z, r + 2, ['sand']));
    if (!c) return null;
    // The bridge comes in from a random side, so the crew has to find it.
    for (let i = 0; i < 8; i++) {
      const a = b.rand() * Math.PI * 2;
      const outer = { x: c.x + Math.cos(a) * (r + 2.2), z: c.z + Math.sin(a) * (r + 2.2) };
      if (!b.free(outer.x, outer.z, 2, ['sand'])) continue;
      const inner = { x: c.x + Math.cos(a) * (island - 0.8), z: c.z + Math.sin(a) * (island - 0.8) };
      const level = Math.max(WATER_LEVEL + 1.1, b.terrain.heightAt(outer.x, outer.z));
      b.sc.ponds.push({ x: c.x, z: c.z, r, island, level });
      b.bridge(outer, inner, level, true, false);
      b.take(c.x, c.z, r + 3);
      const away = a + Math.PI;
      return { x: c.x + Math.cos(away) * 0.9, z: c.z + Math.sin(away) * 0.9, yaw: b.rand() * 6.28, situation: 'island', hint: 'It went quiet on an island in a pond. Find the bridge.' };
    }
    return null;
  },
  pen(b) {
    const R = 6.5;
    const c = b.ring(b.band.min, b.band.max, (x, z) => b.free(x, z, R + 2, ['sand']));
    if (!c) return null;
    // A ring of hay bales with one way in, on the far side from the base.
    const gap = Math.atan2(c.z - BASE.z, c.x - BASE.x) + (b.rand() - 0.5) * 2;
    const slots = 16;
    for (let k = 1; k < slots - 1; k++) {
      const th = gap + (k + 0.5 - 1) * ((Math.PI * 2) / slots) + Math.PI / slots;
      b.hay(c.x + Math.cos(th) * R, c.z + Math.sin(th) * R, -th);
    }
    b.take(c.x, c.z, R + 3);
    return { x: c.x, z: c.z, yaw: b.rand() * 6.28, situation: 'pen', hint: 'It is boxed in by hay bales. There is one way in, round the back.' };
  },
  bog(b) {
    const r = 8 + b.rand() * 1.5;
    const c = b.ring(b.band.min, b.band.max, (x, z) => b.free(x, z, r + 2, ['sand']));
    if (!c) return null;
    b.sc.pits.push({ x: c.x, z: c.z, r, deep: r * PIT_DEEP, stamp: true });
    b.take(c.x, c.z, r + 3);
    return { x: c.x, z: c.z, yaw: b.rand() * 6.28, situation: 'bog', hint: 'It drove into a mud pit and sank. Charge it from the edge, or you sink too.' };
  },
  hill(b) {
    const c = b.inside(b.obs.zones.woodpile, (x, z) => {
      const d = dist({ x, z }, BASE);
      return d >= b.band.min && d <= b.band.max && b.free(x, z, 4, ['woodpile']);
    });
    if (!c) return null;
    b.take(c.x, c.z, 6);
    return { x: c.x, z: c.z, yaw: b.rand() * 6.28, situation: 'hill', hint: 'It is stuck up on the woodpile hill, at the back of the yard.' };
  },
  rocks(b) {
    const c = b.inside(b.obs.zones.rock, (x, z) => {
      const d = dist({ x, z }, BASE);
      if (d < b.band.min || d > b.band.max || !b.free(x, z, 3, ['rock'])) return false;
      return b.obs.boulders.every((o) => Math.hypot(o.x - x, o.z - z) > o.radius + 2.6);
    });
    if (!c) return null;
    b.take(c.x, c.z, 6);
    return { x: c.x, z: c.z, yaw: b.rand() * 6.28, situation: 'rocks', hint: 'It is wedged in among the boulders. Mind the rocks on the way.' };
  },
};
export const SITUATION_ORDER: readonly Situation[] = ['island', 'pen', 'bog', 'hill', 'rocks'];

// ---------------------------------------------------------------------------------------------------------------

/**
 * The scenario of one run of a mission. Missions without one (the Tutorial) get null: the yard as it always is.
 * `obstacles` can be passed in when it is already known (it costs a scenery pass to work out).
 */
export function scenarioFor(mission: string, seed: number, terrain: Terrain, obstacles?: YardObstacles): Scenario | null {
  if (!SCENARIO_MISSIONS.includes(mission)) return null;
  const obs = obstacles ?? yardObstacles(terrain);
  const rand = mulberry32((seed ^ hashOf(mission)) >>> 0);
  const b = new Builder(terrain, obs, rand, mission, seed);
  const keys: Keep[] = [];
  if (mission === 'deadsignal') {
    const first = Math.floor(rand() * SITUATION_ORDER.length);
    // The far band when the dice say so, then the whole band, so a lost car is always found.
    const far = rand() < FAR_SHARE;
    for (const band of far ? [FAR_BAND, LOST_BAND] : [{ min: LOST_BAND.min, max: FAR_BAND.min }, LOST_BAND]) {
      b.band = band;
      for (let i = 0; i < SITUATION_ORDER.length && !b.sc.deadCar; i++) {
        const s = SITUATION_ORDER[(first + i) % SITUATION_ORDER.length]!;
        b.sc.deadCar = SITUATIONS[s](b) ?? undefined;
      }
      if (b.sc.deadCar) break;
    }
    if (b.sc.deadCar) keys.push({ x: b.sc.deadCar.x, z: b.sc.deadCar.z, r: 14 });
  } else if (mission === 'mudbog') {
    let pit: Pit | null = null;
    if (rand() < 0.65) {
      const r = 7.5 + rand() * 2;
      const c = b.ring(24, 64, (x, z) => b.free(x, z, r + 2, ['sand']));
      if (c) pit = { x: c.x, z: c.z, r, deep: r * PIT_DEEP, stamp: true };
    }
    if (!pit) {
      // The old bog west of the house, at a random spot in it.
      const bog = { x: ZONES.mud.x, z: ZONES.mud.z, r: ZONES.mud.r - 10 };
      const c = b.inside(bog, () => true) ?? bog;
      pit = { x: c.x, z: c.z, r: 9, deep: 4, stamp: false };
    }
    b.sc.pits.push(pit);
    b.take(pit.x, pit.z, pit.r + 3);
    const off = rand() * pit.deep * 0.4;
    const oa = rand() * Math.PI * 2;
    b.sc.bot = {
      x: pit.x + Math.cos(oa) * off,
      z: pit.z + Math.sin(oa) * off,
      yaw: rand() * 6.28,
      hint: pit.stamp ? 'A bot is stuck in a fresh mud pit somewhere in the yard. Find it.' : 'A bot is stuck in the big bog west of the house.',
    };
    // Firm ground to tow it to, a short haul from the pit.
    for (let i = 0; i < 60 && !b.sc.shore; i++) {
      const a = rand() * Math.PI * 2;
      const d = pit.r + 9 + rand() * 6;
      const x = pit.x + Math.cos(a) * d;
      const z = pit.z + Math.sin(a) * d;
      if (b.free(x, z, 4, ['sand'])) b.sc.shore = { x, z };
    }
    b.sc.shore ??= { x: SPAWN.x, z: SPAWN.z + 14 };
    b.take(b.sc.shore.x, b.sc.shore.z, 6);
    keys.push({ x: pit.x, z: pit.z, r: pit.r + 6 }, { x: b.sc.shore.x, z: b.sc.shore.z, r: 8 });
  }
  // Something new in the yard every time.
  const ponds = 1 + (rand() < 0.5 ? 1 : 0);
  for (let i = 0; i < ponds; i++) b.decorPond(keys);
  if (rand() < 0.7) b.decorHay(keys);
  return b.sc;
}

/** Where cars sink, from a scenario's pits. */
export function deepPits(sc: Scenario | null): Keep[] {
  return sc ? sc.pits.map((p) => ({ x: p.x, z: p.z, r: p.deep })) : [];
}

/** The colliders of a scenario: bridge decks and rails, and its scenery. */
export function scenarioShapes(sc: Scenario): Shape[] {
  const out: Shape[] = sc.items.flatMap(shapesOf);
  for (const b of sc.bridges) {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const box = (lx: number, y: number, hx: number, hy: number, hz: number): Shape => ({ t: 'box', x: b.x + lx * c, y, z: b.z - lx * s, yaw: b.yaw, pitch: 0, hx, hy, hz, r: 0, hh: 0, friction: 0.9, restitution: 0 });
    out.push(box(0, b.y - BRIDGE.deck / 2, BRIDGE.width / 2, BRIDGE.deck / 2, b.len / 2 + 0.6));
    for (const side of [-1, 1]) out.push(box(side * (BRIDGE.width / 2 + 0.06), b.y + BRIDGE.rail / 2, 0.06, BRIDGE.rail / 2, b.len / 2 - 0.4));
  }
  return out;
}

/** On a bridge deck: the bridge, else null. */
export function bridgeAt(sc: Scenario | null, x: number, z: number): Bridge | null {
  if (!sc) return null;
  for (const b of sc.bridges) {
    const dx = x - b.x;
    const dz = z - b.z;
    const along = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
    const across = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
    if (Math.abs(along) <= b.len / 2 + 0.6 && Math.abs(across) <= BRIDGE.width / 2 + 0.1) return b;
  }
  return null;
}

/** Where grass must not grow: ponds and pits. */
export function scenarioClearings(sc: Scenario): Clearing[] {
  return [...sc.ponds.map((p) => ({ x: p.x, z: p.z, r: p.r + 1.5 })), ...sc.pits.filter((p) => p.stamp).map((p) => ({ x: p.x, z: p.z, r: p.r }))];
}

/**
 * Digs a scenario into the terrain, in place: ponds (with islands), mud pits, and level ground under the bridge
 * ends. Call on a fresh copy of the yard's heights and ground types (it does not undo itself).
 */
export function stampScenario(t: Terrain, sc: Scenario): void {
  const n = t.points;
  const half = t.size / 2;
  const cell = t.size / (n - 1);
  const each = (x: number, z: number, reach: number, fn: (i: number, d: number, cx: number, cz: number) => void): void => {
    const c0 = Math.max(0, Math.floor((x - reach + half) / cell));
    const c1 = Math.min(n - 1, Math.ceil((x + reach + half) / cell));
    const r0 = Math.max(0, Math.floor((z - reach + half) / cell));
    const r1 = Math.min(n - 1, Math.ceil((z + reach + half) / cell));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cx = -half + col * cell;
        const cz = -half + row * cell;
        const d = Math.hypot(cx - x, cz - z);
        if (d <= reach) fn(row * n + col, d, cx, cz);
      }
    }
  };
  const H = t.heights;
  const S = t.surfaces;
  for (const p of sc.ponds) {
    const floor = WATER_LEVEL - POND_FLOOR_DEPTH;
    each(p.x, p.z, p.r + POND_BANK.out + 0.5, (i, d, cx, cz) => {
      const m = 1 - smooth(p.r - POND_BANK.in, p.r + POND_BANK.out, d);
      let h = H[i]! * (1 - m) + (floor + Math.sin(cx * 0.7) * Math.cos(cz * 0.6) * 0.2) * m;
      if (p.island > 0) {
        const k = 1 - smooth(p.island - 0.3, p.island + 2.6, d);
        h = h * (1 - k) + p.level * k;
      }
      H[i] = h;
      if (h < WATER_LEVEL + 0.05) S[i] = Surface.Water;
      else if (p.island > 0 && d < p.island + 0.5) S[i] = Surface.Grass;
      else if (m > 0.12) S[i] = Surface.Dirt;
    });
  }
  for (const p of sc.pits) {
    if (!p.stamp) continue;
    const centre = H[Math.round((p.z + half) / cell) * n + Math.round((p.x + half) / cell)] ?? 0;
    const floor = Math.max(WATER_LEVEL + 0.6, Math.min(centre - 0.9, MUD_FLOOR + 1.5));
    each(p.x, p.z, p.r + 2, (i, d, cx, cz) => {
      const m = 1 - smooth(p.r - 3, p.r + 1.5, d);
      H[i] = H[i]! * (1 - m) + (floor + Math.sin(cx * 1.3 + cz) * 0.08) * m;
      if (m > 0.45) S[i] = Surface.Mud;
      else if (m > 0.1) S[i] = Surface.Dirt;
    });
  }
  for (const p of sc.pads) {
    each(p.x, p.z, 5, (i, d) => {
      const k = 1 - smooth(2.4, 5, d);
      H[i] = H[i]! * (1 - k) + p.level * k;
      if (k > 0.5 && S[i] === Surface.Water) S[i] = Surface.Dirt;
    });
  }
}
