import { describe, expect, it } from 'vitest';
import { BACKYARD, MAPS, mapById } from '../src/shared/maps';
import { WATER_LEVEL, generateTerrain } from '../src/shared/terrain';
import { FOOT, isTree, sceneryFor, shapesOf, yardKeepOut, type Scenery } from '../src/shared/scenery';
import { TrackField, startPath, trackById } from '../src/shared/tracks';
import { Surface } from '../src/shared/surfaces';
import { YARD, YARD_PADS, inPool, inSandpit } from '../src/shared/yard-layout';

const yardTerrain = generateTerrain(BACKYARD.seed, BACKYARD);
const yard = sceneryFor(BACKYARD, yardTerrain);

/** How far a collider reaches sideways from its centre, roughly. */
const reach = (s: Scenery['shapes'][number]): number => {
  const tilted = Math.abs(s.pitch) > 0.01;
  if (s.t === 'box') return Math.max(Math.hypot(s.hx, s.hz), tilted ? s.hy : 0);
  if (s.t === 'ball') return s.r;
  return s.r + (tilted || s.t === 'capsule' ? s.hh : 0);
};

describe('backyard scenery', () => {
  it('has the play things a backyard has', () => {
    const kinds = new Set(yard.items.map((i) => i.kind));
    for (const k of ['slide', 'swings', 'sandpit', 'pool', 'seesawbase', 'tiretree', 'lamp', 'washline', 'shed', 'goal', 'picnic', 'reel', 'bush', 'oak'] as const) {
      expect(kinds.has(k), k).toBe(true);
    }
    expect(yard.hose.length).toBeGreaterThan(4);
  });

  it('keeps every mission spot, the spawn and the terrace clear', () => {
    const keep = yardKeepOut();
    for (const it of yard.items) {
      for (const k of keep) {
        const d = Math.hypot(it.x - k.x, it.z - k.z);
        expect(d, `${it.kind} at ${it.x.toFixed(1)},${it.z.toFixed(1)} is inside a keep-out at ${k.x.toFixed(1)},${k.z.toFixed(1)}`).toBeGreaterThan(k.r + FOOT[it.kind] * it.s * 0.5);
      }
    }
    for (const s of yard.shapes) {
      for (const k of keep) expect(Math.hypot(s.x - k.x, s.z - k.z)).toBeGreaterThan(k.r * 0.8);
    }
  });

  it('stands inside the fence', () => {
    for (const s of yard.shapes) {
      expect(Math.abs(s.x) + reach(s)).toBeLessThan(74);
      expect(Math.abs(s.z) + reach(s)).toBeLessThan(74);
    }
  });

  it('levels the ground under the slide, the seesaw and the pool, with sand and water where they belong', () => {
    const t = yardTerrain;
    const flat = (x: number, z: number, r: number): number => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let a = 0; a < 6.28; a += 0.5) {
        const h = t.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      return hi - lo;
    };
    expect(flat(YARD.seesaw.x, YARD.seesaw.z, 3.5)).toBeLessThan(0.05);
    expect(flat(YARD.pool.x, YARD.pool.z, 3)).toBeLessThan(0.05);
    expect(inSandpit(YARD.sandpit.x + 2, YARD.sandpit.z - 1)).toBe(true);
    expect(t.surfaceAt(YARD.sandpit.x + 2, YARD.sandpit.z - 1)).toBe(Surface.Sand);
    expect(inPool(YARD.pool.x + 1, YARD.pool.z)).toBe(true);
    expect(t.surfaceAt(YARD.pool.x + 1, YARD.pool.z)).toBe(Surface.Water);
  });

  it('levels nothing near the mission spots', () => {
    for (const p of YARD_PADS) {
      for (const k of yardKeepOut()) {
        if (k.r < 6) continue; // the crawl line's small circles: the pads are nowhere near the rock field
        expect(Math.hypot(p.x - k.x, p.z - k.z), `pad at ${p.x},${p.z}`).toBeGreaterThan(p.r + p.feather + k.r * 0.5);
      }
    }
  });

  it('is the same every time', () => {
    expect(sceneryFor(BACKYARD, yardTerrain).items).toEqual(yard.items);
  });
});

describe('scenery on the other maps', () => {
  for (const map of MAPS.filter((m) => m.id !== 'backyard' && m.id !== 'custom' && m.id !== 'arena')) {
    it(`${map.name} has things standing on it, clear of the road and the spawn`, () => {
      const terrain = generateTerrain(map.seed, map);
      const track = map.track ? trackById(map.track) : undefined;
      const sc = sceneryFor(map, terrain, track);
      expect(sc.items.length).toBeGreaterThan(40);
      if (terrain.lunar) {
        expect(sc.items.some((i) => i.kind === 'lander')).toBe(true);
        expect(sc.items.some((i) => i.kind === 'oak' || i.kind === 'bush')).toBe(false);
      } else expect(sc.items.some((i) => i.kind === 'oak' || i.kind === 'pine')).toBe(true);
      for (const s of sc.shapes) expect(Math.hypot(s.x - map.spawn.x, s.z - map.spawn.z)).toBeGreaterThan(18);
      if (!terrain.lunar) for (const it of sc.items) expect(it.y, `${it.kind} in a lake`).toBeGreaterThan(WATER_LEVEL + 0.25);
      if (track) {
        const road = new TrackField(startPath(track, 2));
        for (const s of sc.shapes) {
          const n = road.nearest(s.x, s.z, track.width / 2 + 10);
          if (n) expect(n.dist - reach(s), `${s.t} at ${s.x.toFixed(0)},${s.z.toFixed(0)}`).toBeGreaterThan(track.width / 2 + 2);
        }
        if (!terrain.lunar && !map.forest) expect(sc.items.some((i) => i.kind === 'grandstand')).toBe(true);
        // The woods: hundreds of trees, and a grandstand has no place in them.
        if (map.forest) {
          expect(sc.items.filter((i) => isTree(i.kind)).length).toBeGreaterThan(250);
          expect(sc.items.some((i) => i.kind === 'grandstand')).toBe(false);
        }
      }
    });
  }

  it('gives every collider a real size', () => {
    const map = mapById('field')!;
    const sc = sceneryFor(map, generateTerrain(map.seed, map));
    for (const it of sc.items) for (const s of shapesOf(it)) expect(reach(s)).toBeGreaterThan(0.05);
  });
});
