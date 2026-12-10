import { createNoise } from './noise';
import { mulberry32 } from './rng';
import { LUNAR_GRAVITY } from './lunar-cars';
import { Surface } from './surfaces';
import type { MapDef } from './maps';
import { FEATURE_REACH, TrackField, type RoadSurface, featureHeight, featureLength, roadSurfaceAt, startPath, trackById } from './tracks';
import { YARD_PADS, inPool, inSandpit } from './yard-layout';
import { arenaGround } from './arena';

export const TERRAIN_SIZE = 160; // world units, centred on the origin
export const TERRAIN_POINTS = 257; // heightfield vertices per side (0.625 m cells: crisp enough for a platform wall)
export const WATER_LEVEL = -1.2;
/** Mean height of the mud bog floor. Kept clear of the water plane. */
export const MUD_FLOOR = -0.45;
export const SPAWN: Readonly<{ x: number; z: number }> = { x: 0, z: -2 };

export interface Terrain {
  seed: number;
  size: number;
  points: number;
  /** Row-major: index = row * points + col, row along z, col along x. */
  heights: Float32Array;
  surfaces: Uint8Array;
  heightAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): Surface;
  /** Raised platforms that get a truly vertical wall collider. A sloped edge would launch a fast car like a ramp. */
  platforms?: ReadonlyArray<{ x: number; z: number; r: number; height: number }>;
  /** Where grass grows, when it is not the whole map: a circle. Big maps keep grass to where it is looked at. */
  grassRegion?: { x: number; z: number; r: number };
  /** True for the Moon: no grass, no hedge, a black sky. */
  lunar?: boolean;
  /** Forest Trails: a darker forest floor. */
  forest?: boolean;
  /** The Monster Arena: a stadium bowl, so no hedge round the edge. */
  arena?: boolean;
  /** Gravity on this map, m/s squared. Earth's 9.81 if left out; the Moon is 1.62. */
  gravity?: number;
  /** The edge rises into a fence the physics also holds with an invisible wall, so even a very fast car cannot launch over it. */
  fenced?: boolean;
}

const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

interface Zone {
  x: number;
  z: number;
  r: number;
}
const PATIO: Zone = { x: 0, z: 0, r: 11 };
const SAND: Zone = { x: 46, z: 34, r: 28 };
const MUD: Zone = { x: -42, z: 30, r: 20 };
export const ROCK: Readonly<Zone> = { x: -46, z: -44, r: 22 };
const POND: Zone = { x: 42, z: -42, r: 15 };
const WOODPILE: Zone = { x: 0, z: 56, r: 27 };

/** Centres of the yard's zones, for anything that needs to reason about distances (the signal web, tests). */
export const ZONES: Readonly<Record<'patio' | 'sand' | 'mud' | 'rock' | 'pond' | 'woodpile', Readonly<Zone>>> = { patio: PATIO, sand: SAND, mud: MUD, rock: ROCK, pond: POND, woodpile: WOODPILE };

/**
 * The terrace: a raised flat platform on a flat apron of lawn. Its wall is taller than anything a car
 * can hop (1.3 m, against tall boulders at 1.1 m), so the only way up is a ramp: the plank, carried
 * there by two cars. The apron keeps the ground level so the ramp angle is predictable.
 */
export const PLATFORM: Readonly<{ x: number; z: number; r: number; height: number }> = { x: 28, z: -10, r: 8, height: 1.3 };
const APRON_R = 17;

/**
 * The wall around the platform. Its face is just outside the sloped edge of the heightfield, so
 * cars meet a vertical face, never the bevel. Its top is a hair under the plank's surface where the
 * plank crosses it, so a car on the plank rolls over it.
 */
export const PLATFORM_WALL = { face: PLATFORM.r + 0.3, thickness: 0.3, top: 1.28, bottom: -0.6 } as const;

const mask = (zone: Zone, x: number, z: number, feather: number): number => {
  const d = Math.hypot(x - zone.x, z - zone.z);
  return 1 - smooth(zone.r - feather, zone.r, d);
};

/**
 * The terrain of a map. With no map it is the backyard, exactly as it always was (tests and old callers
 * pass only a seed). A map of another kind is built by its own generator.
 */
export function generateTerrain(seed: number, map?: MapDef): Terrain {
  if (map && map.id === 'field') return generateField(seed, map);
  if (map && map.lunar) return generateMoon(seed, map);
  if (map && map.monster) return generateArena(seed, map);
  if (map && map.track) return generateTrackMap(seed, map);
  return generateBackyard(seed);
}

/** What a track's road is made of, as the ground type. */
const roadTile = (r: RoadSurface): Surface => (r === 'dirt' ? Surface.Dirt : r === 'sand' ? Surface.Sand : r === 'regolith' ? Surface.Regolith : Surface.Tarmac);

/** A crater: a bowl, a raised rim and a skirt of ejecta. Positions and sizes come from the seed. */
export interface Crater {
  x: number;
  z: number;
  r: number;
  depth: number;
  rim: number;
}

/** The craters of a lunar map, deterministic from its seed, none on the landing pad and none sitting on another. */
export function moonCraters(seed: number, map: MapDef): Crater[] {
  const rand = mulberry32(seed ^ 0x5bd1e995);
  const half = map.size / 2 - 30;
  // A map with a race track keeps its random craters off the road: the craters in the road are the track's own.
  const def = map.track ? trackById(map.track) : undefined;
  const field = def ? new TrackField(startPath(def, 2)) : null;
  const out: Crater[] = [];
  for (let tries = 0; tries < 600 && out.length < 34; tries++) {
    const r = 7 + 38 * Math.pow(rand(), 2.2); // many small, a few big
    const x = (rand() * 2 - 1) * (half - r);
    const z = (rand() * 2 - 1) * (half - r);
    if (!def && Math.hypot(x - map.spawn.x, z - map.spawn.z) < r + 48) continue; // the landing pad stays flat
    if (field && def && field.nearest(x, z, r * 2.4 + def.width / 2 + 8)) continue;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r + r) * 0.9)) continue;
    out.push({ x, z, r, depth: r * (0.16 + rand() * 0.06), rim: r * (0.05 + rand() * 0.03) });
  }
  return out;
}

/** Height a crater adds at distance d from its centre. */
function craterHeight(c: Crater, d: number): number {
  const u = d / c.r;
  if (u >= 2.4) return 0;
  const bowl = u < 1 ? -c.depth * (1 - u * u) * (1 - 0.25 * u * u) : 0;
  const rim = c.rim * Math.exp(-(((u - 1.06) / 0.2) ** 2));
  const ejecta = u > 1.1 ? c.rim * 0.35 * Math.exp(-(u - 1.1) / 0.55) : 0;
  return bowl + rim + ejecta;
}

/**
 * The Moon: a grey plain of dust with craters, a flat landing pad at the spawn, rocky crater rims, and a wall round
 * the edge instead of a hedge. Lunar gravity is a property of the ground, so the physics world takes it from here.
 */
function generateMoon(seed: number, map: MapDef): Terrain {
  const noise = createNoise(seed);
  const craters = moonCraters(seed, map);
  const def = map.track ? trackById(map.track) : undefined;
  const moonRoad = def ? { ...def, surface: def.surface ?? ('regolith' as const) } : undefined; // a Moon road with no surface named is regolith
  const field = def ? new TrackField(startPath(def, 2)) : null;
  const road = def ? def.width / 2 : 0;
  const features = def?.features ?? [];
  const ROAD_LEVEL = 0.2;
  const half = map.size / 2;
  const n = map.points;
  const cell = map.size / (n - 1);
  const heights = new Float32Array(n * n);
  const surfaces = new Uint8Array(n * n);
  const pad: Zone = { x: map.spawn.x, z: map.spawn.z, r: 40 };
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = -half + col * cell;
      const z = -half + row * cell;
      let h = noise(x * 0.008, z * 0.008, 3) * 2.4 + noise(x * 0.03, z * 0.03, 2) * 0.55 + noise(x * 0.12, z * 0.12, 2) * 0.08;
      let rocky = 0;
      for (const c of craters) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d > c.r * 2.4) continue;
        h += craterHeight(c, d);
        const u = d / c.r;
        if (u > 0.92 && u < 1.25) rocky = Math.max(rocky, 1 - Math.abs(u - 1.08) / 0.17);
      }
      // With a track the pad is the road itself; without one it is a flat landing site at the spawn.
      const p = def ? 0 : mask(pad, x, z, 14);
      h = h * (1 - p) + 0.3 * p;
      let d = 99;
      let surf: Surface = Surface.Regolith;
      if (def && field) {
        const near = field.nearest(x, z, road + 34);
        d = near ? near.dist : 99;
        // The ground eases down to the flat road, then the track's own craters and jumps are shaped into it.
        h = ROAD_LEVEL + (h - ROAD_LEVEL) * smooth(road + 4, road + 30, d);
        if (near) {
          const lat = Math.abs(near.side);
          for (const f of features) {
            const reach = road + FEATURE_REACH[f.kind];
            if (lat > reach) continue;
            const u = near.s - f.at;
            if (u < 0 || u > featureLength(f)) continue;
            const taper = 1 - smooth(f.kind === 'jump' ? road + 1 : reach - 5, reach, lat);
            h += featureHeight(f, u, lat) * taper;
          }
        }
        if (d <= road) surf = roadTile(roadSurfaceAt(moonRoad!, near!.s));
      }
      const edge = Math.max(Math.abs(x), Math.abs(z));
      h += smooth(half - 5.5, half - 2.5, edge) * 12;
      heights[row * n + col] = h;
      const rough = noise(x * 0.4, z * 0.4, 2);
      if (rocky > 0.35 && rough > -0.1 && p < 0.1 && d > road + 6) surf = Surface.Rock;
      surfaces[row * n + col] = surf;
    }
  }
  const { heightAt, surfaceAt } = sampler(heights, surfaces, n, half, cell);
  return { seed, size: map.size, points: n, heights, surfaces, heightAt, surfaceAt, platforms: [], fenced: true, gravity: LUNAR_GRAVITY, lunar: true };
}

/** The Monster Arena: the ground is the stadium's (arena.ts), sampled onto the map's grid. */
function generateArena(seed: number, map: MapDef): Terrain {
  const ground = arenaGround(seed);
  const half = map.size / 2;
  const n = map.points;
  const cell = map.size / (n - 1);
  const heights = new Float32Array(n * n);
  const surfaces = new Uint8Array(n * n);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = -half + col * cell;
      const z = -half + row * cell;
      heights[row * n + col] = ground.height(x, z);
      surfaces[row * n + col] = ground.surface(x, z);
    }
  }
  const { heightAt, surfaceAt } = sampler(heights, surfaces, n, half, cell);
  return { seed, size: map.size, points: n, heights, surfaces, heightAt, surfaceAt, platforms: [], fenced: true, arena: true };
}

/** The proving ground: gently rolling grass, a paved apron where cars start, a sand patch and a mud patch. */
function generateField(seed: number, map: MapDef): Terrain {
  const noise = createNoise(seed);
  const half = map.size / 2;
  const n = map.points;
  const cell = map.size / (n - 1);
  const heights = new Float32Array(n * n);
  const surfaces = new Uint8Array(n * n);
  const apron: Zone = { x: map.spawn.x, z: map.spawn.z, r: 22 };
  const sand: Zone = { x: 120, z: 80, r: 55 };
  const mud: Zone = { x: -110, z: -80, r: 38 };

  const rawHeight = (x: number, z: number): number => {
    let h = noise(x * 0.012, z * 0.012, 3) * 3 + noise(x * 0.045, z * 0.045, 2) * 0.6;
    h += mask(sand, x, z, 18) * (0.8 + Math.sin(x * 0.18 + z * 0.09) * 0.5);
    const m = mask(mud, x, z, 14);
    h = h * (1 - m) + m * (MUD_FLOOR + noise(x * 0.2, z * 0.2, 2) * 0.25);
    const a = mask(apron, x, z, 9);
    h = h * (1 - a) + 0.3 * a;
    const edge = Math.max(Math.abs(x), Math.abs(z));
    h += smooth(half - 5.5, half - 2.5, edge) * 12;
    return h;
  };
  const classify = (x: number, z: number): Surface => {
    if (mask(apron, x, z, 9) > 0.5) return Surface.Patio;
    if (mask(mud, x, z, 14) > 0.45) return Surface.Mud;
    if (mask(sand, x, z, 18) > 0.45) return Surface.Sand;
    return Surface.Grass;
  };
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = -half + col * cell;
      const z = -half + row * cell;
      heights[row * n + col] = rawHeight(x, z);
      surfaces[row * n + col] = classify(x, z);
    }
  }
  const { heightAt, surfaceAt } = sampler(heights, surfaces, n, half, cell);
  return { seed, size: map.size, points: n, heights, surfaces, heightAt, surfaceAt, platforms: [], grassRegion: { x: map.spawn.x, z: map.spawn.z, r: 70 }, fenced: true };
}

/**
 * A map with a race track laid on it. The ground rolls gently away from the road, which is flat tarmac
 * (the same level all round, so nothing about the road can launch a car), with a verge of grass either side.
 * The edge rises into a fence like the other big map.
 */
function generateTrackMap(seed: number, map: MapDef): Terrain {
  const def = trackById(map.track ?? '');
  if (!def) throw new Error(`map ${map.id} names a track that does not exist: ${map.track}`);
  const noise = createNoise(seed);
  const field = new TrackField(startPath(def, 2)); // distances count from the start line, where the track's features are placed
  const roadSurface = roadTile(def.surface ?? 'tarmac');
  const features = def.features ?? [];
  const half = map.size / 2;
  const n = map.points;
  const cell = map.size / (n - 1);
  const heights = new Float32Array(n * n);
  const surfaces = new Uint8Array(n * n);
  const road = def.width / 2;
  const ROAD_LEVEL = 0.2;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = -half + col * cell;
      const z = -half + row * cell;
      const near = field.nearest(x, z, road + 34); // beyond this the ground no longer cares about the road
      const d = near ? near.dist : 99;
      // Rolling grass beyond the verge, blended out to the flat road.
      // The forest is hillier, and the hills come closer to the trail.
      const roll = noise(x * 0.012, z * 0.012, 3) * (map.forest ? 5.4 : 3) + noise(x * 0.045, z * 0.045, 2) * (map.forest ? 1.1 : 0.6);
      const away = smooth(road + 4, road + (map.forest ? 16 : 30), d);
      let h = ROAD_LEVEL + (roll - ROAD_LEVEL) * away;
      // Jumps, mud pits and fords are shaped into the ground along the road.
      let hazard: 'mud' | 'water' | null = null;
      if (near) {
        const lat = Math.abs(near.side);
        for (const f of features) {
          const reach = road + FEATURE_REACH[f.kind];
          if (lat > reach) continue;
          const u = near.s - f.at;
          if (u < 0 || u > featureLength(f)) continue;
          const taper = 1 - smooth(f.kind === 'jump' ? road + 1 : reach - 5, reach, lat);
          const dh = featureHeight(f, u, lat) * taper;
          h += dh;
          if (f.kind === 'mud' && dh < -0.3) hazard = 'mud';
        }
      }
      const edge = Math.max(Math.abs(x), Math.abs(z));
      h += smooth(half - 5.5, half - 2.5, edge) * 12;
      heights[row * n + col] = h;
      const roadHere = near && def.surfaces ? roadTile(roadSurfaceAt(def, near.s)) : roadSurface;
      let surf: Surface = d <= road ? roadHere : Surface.Grass;
      if (hazard === 'mud') surf = Surface.Mud;
      if (features.length && h < WATER_LEVEL + 0.15 && d < road + 30) surf = Surface.Water;
      surfaces[row * n + col] = surf;
    }
  }
  const { heightAt, surfaceAt } = sampler(heights, surfaces, n, half, cell);
  return { seed, size: map.size, points: n, heights, surfaces, heightAt, surfaceAt, platforms: [], grassRegion: { x: map.spawn.x, z: map.spawn.z, r: 60 }, fenced: true, forest: map.forest };
}

/** Bilinear height and nearest surface over a regular grid. Shared by every map's terrain. */
function sampler(
  heights: Float32Array,
  surfaces: Uint8Array,
  n: number,
  half: number,
  cell: number,
): { heightAt: (x: number, z: number) => number; surfaceAt: (x: number, z: number) => Surface } {
  const clampIdx = (v: number): number => Math.min(n - 1, Math.max(0, v));
  const heightAt = (x: number, z: number): number => {
    const fx = (x + half) / cell;
    const fz = (z + half) / cell;
    const c0 = clampIdx(Math.floor(fx));
    const r0 = clampIdx(Math.floor(fz));
    const c1 = clampIdx(c0 + 1);
    const r1 = clampIdx(r0 + 1);
    const tx = Math.min(1, Math.max(0, fx - c0));
    const tz = Math.min(1, Math.max(0, fz - r0));
    const h = (r: number, c: number): number => heights[r * n + c] ?? 0;
    const a = h(r0, c0);
    const b = h(r0, c1);
    const c = h(r1, c0);
    const d = h(r1, c1);
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  const surfaceAt = (x: number, z: number): Surface => {
    const col = clampIdx(Math.round((x + half) / cell));
    const row = clampIdx(Math.round((z + half) / cell));
    return (surfaces[row * n + col] ?? Surface.Grass) as Surface;
  };
  return { heightAt, surfaceAt };
}

function generateBackyard(seed: number): Terrain {
  const noise = createNoise(seed);
  const half = TERRAIN_SIZE / 2;
  const n = TERRAIN_POINTS;
  const cell = TERRAIN_SIZE / (n - 1);
  const heights = new Float32Array(n * n);
  const surfaces = new Uint8Array(n * n);

  const levels: number[] = [];
  const padLevel = (i: number): number => (levels[i] ??= rawHeight(YARD_PADS[i]!.x, YARD_PADS[i]!.z, false));
  const rawHeight = (x: number, z: number, pads = true): number => {
    // Gentle lawn hills everywhere.
    let h = noise(x * 0.035, z * 0.035, 3) * 2.2;

    const sand = mask(SAND, x, z, 12);
    h += sand * (1.8 + Math.sin(x * 0.22 + z * 0.1) * 1.4 + noise(x * 0.09, z * 0.09, 2) * 1.2);

    const mud = mask(MUD, x, z, 9);
    // A shallow bog floor, always above the waterline (WATER_LEVEL) so it reads as mud, never as a pond.
    h = h * (1 - mud) + mud * (MUD_FLOOR + noise(x * 0.2, z * 0.2, 2) * 0.3);

    const rock = mask(ROCK, x, z, 8);
    h += rock * (1.2 + (noise(x * 0.14, z * 0.14, 3) + 1) * 1.6);

    const pond = mask(POND, x, z, 8);
    h = h * (1 - pond) + pond * (-3.2 + noise(x * 0.1, z * 0.1, 2) * 0.5);

    const wood = mask(WOODPILE, x, z, 23);
    h += wood * (9 + noise(x * 0.12, z * 0.12, 3) * 1.2);

    // Flat patio at the spawn.
    const patio = mask(PATIO, x, z, 6);
    h = h * (1 - patio) + 0.3 * patio;

    // The terrace: level apron, then a flat-topped platform with a near-vertical wall.
    const dP = Math.hypot(x - PLATFORM.x, z - PLATFORM.z);
    const apron = 1 - smooth(APRON_R - 7, APRON_R, dP);
    h = h * (1 - apron) + 0.15 * apron;
    const top = 1 - smooth(PLATFORM.r - 0.3, PLATFORM.r + 0.3, dP);
    h = h * (1 - top) + (0.15 + PLATFORM.height) * top;

    // Level ground under the play things (yard-layout.ts), at the lawn's own height there, and a little heap of
    // sand in the sandpit.
    if (pads) {
      YARD_PADS.forEach((p, i) => {
        const k = 1 - smooth(p.r, p.r + p.feather, Math.hypot(x - p.x, z - p.z));
        if (k > 0) h = h * (1 - k) + (padLevel(i) + p.h) * k;
      });
      if (inSandpit(x, z, 0.6)) h += 0.12;
    }

    // Fence: the edge rises steeply so nobody leaves the yard.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    h += smooth(half - 5.5, half - 2.5, edge) * 12;
    return h;
  };

  const classify = (x: number, z: number, h: number): Surface => {
    if (mask(PATIO, x, z, 6) > 0.5) return Surface.Patio;
    if (inPool(x, z)) return Surface.Water; // the paddling pool
    if (inSandpit(x, z)) return Surface.Sand;
    if (Math.hypot(x - PLATFORM.x, z - PLATFORM.z) < PLATFORM.r + 0.2) return Surface.Patio; // paved terrace
    if (mask(POND, x, z, 8) > 0.35 && h < WATER_LEVEL + 0.4) return Surface.Water;
    if (mask(MUD, x, z, 9) > 0.45) return Surface.Mud;
    const rock = mask(ROCK, x, z, 8);
    if (rock > 0.7) return Surface.Rock; // boulder field core
    if (rock > 0.25) return Surface.Gravel; // loose stones around it
    if (mask(SAND, x, z, 12) > 0.45) return Surface.Sand;
    if (mask(WOODPILE, x, z, 23) > 0.7) return Surface.Rock;
    return Surface.Grass;
  };

  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = -half + col * cell;
      const z = -half + row * cell;
      const h = rawHeight(x, z);
      heights[row * n + col] = h;
      surfaces[row * n + col] = classify(x, z, h);
    }
  }

  const { heightAt, surfaceAt } = sampler(heights, surfaces, n, half, cell);

  return { seed, size: TERRAIN_SIZE, points: n, heights, surfaces, heightAt, surfaceAt, platforms: [PLATFORM], fenced: true };
}
