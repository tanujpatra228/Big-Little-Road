import { beforeAll, describe, expect, it } from 'vitest';
import { BACKYARD, DEFAULT_MAP, FIELD, MAPS, MAP_ID, cellSize, mapById, parseMapId } from '../src/shared/maps';
import { generateTerrain } from '../src/shared/terrain';
import { Surface } from '../src/shared/surfaces';
import { scatterFlowers, scatterGrass } from '../src/shared/vegetation';
import { CARS } from '../src/shared/cars';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';

beforeAll(initRapier);

/** Whether two arrays hold exactly the same numbers. */
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);

describe('the map definitions', () => {
  it('have unique, valid ids and a default that exists', () => {
    const ids = MAPS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(MAP_ID.test(id)).toBe(true);
    expect(mapById(DEFAULT_MAP)).toBe(BACKYARD);
  });

  it('parse an id leniently: unknown or missing means the default', () => {
    expect(parseMapId('field')).toBe('field');
    expect(parseMapId('nope')).toBe(DEFAULT_MAP);
    expect(parseMapId(null)).toBe(DEFAULT_MAP);
    expect(parseMapId('')).toBe(DEFAULT_MAP);
  });

  it('the backyard is what it always was: 160 m, 257 points, the old seed and spawn, everything on', () => {
    expect(BACKYARD).toMatchObject({ size: 160, points: 257, seed: 20260, spawn: { x: 0, z: -2 } });
    expect(Object.values(BACKYARD.features).every(Boolean)).toBe(true);
  });

  it('the proving ground is big and fine enough for ramps: a cell under a metre, room for a 1.2 km lap', () => {
    expect(FIELD.size).toBeGreaterThanOrEqual(400);
    expect(cellSize(FIELD)).toBeLessThan(1);
    expect(FIELD.size * 4).toBeGreaterThan(1200); // the ring road round the edge alone is longer than a lap
    expect(Object.values(FIELD.features).some(Boolean)).toBe(false);
  });
});

describe('the terrain of each map', () => {
  it('the backyard is unchanged by the maps system: a seed alone, or the map, give the very same ground', () => {
    const a = generateTerrain(20260);
    const b = generateTerrain(BACKYARD.seed, BACKYARD);
    expect(b.size).toBe(a.size);
    expect(b.points).toBe(a.points);
    expect(same(b.heights, a.heights)).toBe(true);
    expect(same(b.surfaces, a.surfaces)).toBe(true);
    expect(a.grassRegion).toBeUndefined();
    expect(a.platforms).toHaveLength(1);
  });

  const field = generateTerrain(FIELD.seed, FIELD);

  it('the field has its size and detail, is deterministic, and builds quickly', () => {
    expect(field.size).toBe(450);
    expect(field.points).toBe(513);
    expect(field.heights.length).toBe(513 * 513);
    const again = generateTerrain(FIELD.seed, FIELD);
    expect(same(again.heights, field.heights)).toBe(true);
    const t0 = performance.now();
    generateTerrain(FIELD.seed + 1, FIELD);
    expect(performance.now() - t0).toBeLessThan(2500);
  });

  it('the spawn is on a flat paved apron', () => {
    expect(field.surfaceAt(FIELD.spawn.x, FIELD.spawn.z)).toBe(Surface.Patio);
    const hs = [[0, 0], [8, 0], [-8, 5], [0, -12]].map(([x, z]) => field.heightAt(x!, z!));
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(0.2);
  });

  it('has grass, sand and mud, and no water or rock to trap a car', () => {
    const seen = new Set<number>();
    for (let x = -200; x <= 200; x += 10) for (let z = -200; z <= 200; z += 10) seen.add(field.surfaceAt(x, z));
    expect(seen.has(Surface.Grass)).toBe(true);
    expect(seen.has(Surface.Sand)).toBe(true);
    expect(seen.has(Surface.Mud)).toBe(true);
    expect(seen.has(Surface.Patio)).toBe(true);
    expect(seen.has(Surface.Water)).toBe(false);
  });

  it('the edge rises into a fence so nobody leaves, and the middle is gentle', () => {
    expect(field.heightAt(224, 0)).toBeGreaterThan(8);
    expect(field.heightAt(0, -224)).toBeGreaterThan(8);
    let steepest = 0;
    for (let x = -150; x < 150; x += 1) steepest = Math.max(steepest, Math.abs(field.heightAt(x + 1, 40) - field.heightAt(x, 40)));
    expect(steepest).toBeLessThan(0.8);
  });

  it('keeps grass to a region, so a big map does not plant a million tufts', () => {
    expect(field.grassRegion).toBeDefined();
    const plants = scatterGrass(field);
    expect(plants.length).toBeGreaterThan(1000);
    expect(plants.length).toBeLessThan(160000);
    const r = field.grassRegion!;
    for (const p of plants.slice(0, 2000)) expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeLessThanOrEqual(r.r + 0.01);
    for (const f of scatterFlowers(field)) expect(Math.hypot(f.x - r.x, f.z - r.z)).toBeLessThanOrEqual(r.r + 3);
  });
});

describe('driving on the proving ground (real physics)', () => {
  it('a car settles on its wheels at the spawn and reaches its top speed over the paved apron and the grass', () => {
    const terrain = generateTerrain(FIELD.seed, FIELD);
    const pw = createPhysicsWorld(terrain, []);
    const v = new Vehicle(pw, CARS.scout, FIELD.spawn.x, FIELD.spawn.z, 0);
    for (let i = 0; i < 1.5 / FIXED_DT; i++) {
      v.step({ throttle: 0, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    }
    expect(v.grounded).toBe(4);
    expect(v.upright).toBeGreaterThan(0.98);
    // Six seconds: the Scout is now fast enough that twelve would take it to the wall at the far edge.
    for (let i = 0; i < 6 / FIXED_DT; i++) {
      v.step({ throttle: 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    }
    expect(v.speed).toBeGreaterThan(CARS.scout.topSpeed * 0.7);
    const t = v.body.translation();
    expect(t.z).toBeGreaterThan(80); // it drove a long way, on one map, without falling through
    expect(t.y).toBeLessThan(10);
    expect(v.isOutOfBounds()).toBe(false);
  });

  it('the fence holds: driving at the edge does not leave the map', () => {
    const terrain = generateTerrain(FIELD.seed, FIELD);
    const pw = createPhysicsWorld(terrain, []);
    const v = new Vehicle(pw, CARS.scout, 0, 205, 0);
    for (let i = 0; i < 12 / FIXED_DT; i++) {
      v.step({ throttle: 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    }
    const t = v.body.translation();
    expect(Math.abs(t.z)).toBeLessThan(FIELD.size / 2);
    expect(v.isOutOfBounds()).toBe(false);
  });
});
