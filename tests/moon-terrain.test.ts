import { describe, expect, it } from 'vitest';
import { MAPS, MOON_MAP, mapById, parseMapId } from '../src/shared/maps';
import { generateTerrain, moonCraters } from '../src/shared/terrain';
import { LUNAR_GRAVITY } from '../src/shared/lunar-cars';
import { Surface } from '../src/shared/surfaces';
import { SURFACE_PROPS } from '../src/shared/surfaces';

const terrain = generateTerrain(MOON_MAP.seed, MOON_MAP);

describe('the Moon map', () => {
  it('is in the map list, can be asked for by id, and is lunar', () => {
    expect(MAPS).toContain(MOON_MAP);
    expect(mapById('moon')).toBe(MOON_MAP);
    expect(parseMapId('moon')).toBe('moon');
    expect(MOON_MAP.lunar).toBe(true);
  });

  it('has no backyard features: no terrace, boulders, missions, radio rules or mud trap', () => {
    expect(Object.values(MOON_MAP.features).every((v) => v === false)).toBe(true);
  });

  it('is one of two lunar maps: the free Moon and Crater Run', () => {
    expect(MAPS.filter((m) => m.lunar).map((m) => m.id)).toEqual(['moon', 'crater-run']);
  });
});

describe('the lunar terrain', () => {
  it('knows its gravity (1.62), that it is lunar, and that it has a wall round the edge', () => {
    expect(terrain.gravity).toBe(LUNAR_GRAVITY);
    expect(terrain.lunar).toBe(true);
    expect(terrain.fenced).toBe(true);
    expect(terrain.size).toBe(450);
  });

  it('is the same from the same seed, and different from another', () => {
    const again = generateTerrain(MOON_MAP.seed, MOON_MAP);
    const other = generateTerrain(MOON_MAP.seed + 1, MOON_MAP);
    expect(Array.from(again.heights)).toEqual(Array.from(terrain.heights));
    expect(Array.from(other.heights)).not.toEqual(Array.from(terrain.heights));
  });

  it('has craters: deterministic, none on the landing pad, none on top of another', () => {
    const craters = moonCraters(MOON_MAP.seed, MOON_MAP);
    expect(craters.length).toBeGreaterThan(15);
    expect(moonCraters(MOON_MAP.seed, MOON_MAP)).toEqual(craters);
    for (const c of craters) {
      expect(Math.hypot(c.x - MOON_MAP.spawn.x, c.z - MOON_MAP.spawn.z)).toBeGreaterThanOrEqual(c.r + 48);
      expect(c.depth).toBeGreaterThan(0);
      expect(c.rim).toBeGreaterThan(0);
    }
    for (let i = 0; i < craters.length; i++) for (let j = i + 1; j < craters.length; j++) {
      expect(Math.hypot(craters[i]!.x - craters[j]!.x, craters[i]!.z - craters[j]!.z)).toBeGreaterThanOrEqual((craters[i]!.r + craters[j]!.r) * 0.9);
    }
  });

  it('digs the crater floors below the plain and raises the rims above it', () => {
    const big = moonCraters(MOON_MAP.seed, MOON_MAP).sort((a, b) => b.r - a.r)[0]!;
    const floor = terrain.heightAt(big.x, big.z);
    const rim = terrain.heightAt(big.x + big.r * 1.06, big.z);
    const far = terrain.heightAt(big.x + big.r * 2.6, big.z);
    expect(floor).toBeLessThan(far - big.depth * 0.5);
    expect(rim).toBeGreaterThan(floor + big.depth * 0.5);
  });

  it('keeps a flat landing pad at the spawn (within 0.15 m over 25 m)', () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let a = 0; a < 24; a++) for (const r of [0, 12, 25]) {
      const h = terrain.heightAt(MOON_MAP.spawn.x + Math.cos(a) * r, MOON_MAP.spawn.z + Math.sin(a) * r);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    expect(hi - lo).toBeLessThan(0.15);
  });

  it('is regolith with rock on the crater rims, and never grass, sand, mud or water', () => {
    const seen = new Set<number>(terrain.surfaces);
    expect(seen.has(Surface.Regolith)).toBe(true);
    expect(seen.has(Surface.Rock)).toBe(true);
    for (const bad of [Surface.Grass, Surface.Sand, Surface.Mud, Surface.Water]) expect(seen.has(bad)).toBe(false);
    expect(terrain.surfaceAt(MOON_MAP.spawn.x, MOON_MAP.spawn.z)).toBe(Surface.Regolith);
  });

  it('rises into a wall at the edge, so a car cannot drive off the world', () => {
    expect(terrain.heightAt(MOON_MAP.size / 2 - 3, 0)).toBeGreaterThan(terrain.heightAt(MOON_MAP.size / 2 - 30, 0) + 5);
  });

  it('has regolith that holds a tyre almost like dirt and a bit less than tarmac, with a little drag', () => {
    const p = SURFACE_PROPS[Surface.Regolith];
    expect(p.grip).toBeGreaterThan(0.8);
    expect(p.grip).toBeLessThan(1);
    expect(p.drag).toBeLessThan(0.2);
  });
});

describe('the Earth maps are untouched by the Moon', () => {
  it('have no gravity setting and are not lunar', () => {
    for (const m of MAPS.filter((m) => !m.lunar)) {
      const t = generateTerrain(m.seed, m);
      expect(t.gravity).toBeUndefined();
      expect(t.lunar).toBeFalsy();
    }
  });
});
