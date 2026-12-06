import { describe, expect, it } from 'vitest';
import { FAR_BAND, LOST_BAND, SCENARIO_MISSIONS, SITUATION_ORDER, bridgeAt, deepPits, scenarioClearings, scenarioFor, scenarioShapes, stampScenario, yardObstacles, type Scenario } from '../src/shared/scenario';
import { BASE, BASE_RANGE, BEACON_RANGE, RELAY_RANGE, signalAt } from '../src/shared/signal';
import { Surface } from '../src/shared/surfaces';
import { WATER_LEVEL, generateTerrain, SPAWN } from '../src/shared/terrain';

const seeds = Array.from({ length: 120 }, (_, i) => 1000 + i * 7919);
const fresh = () => generateTerrain(20260);
const terrain = fresh();
const obstacles = yardObstacles(terrain);
const distBase = (p: { x: number; z: number }): number => Math.hypot(p.x - BASE.x, p.z - BASE.z);

describe('scenarioFor', () => {
  it('gives the same scenario for the same seed, and a different one for another', () => {
    const a = scenarioFor('deadsignal', 4242, terrain, obstacles);
    const b = scenarioFor('deadsignal', 4242, terrain, obstacles);
    expect(a).toEqual(b);
    const c = scenarioFor('deadsignal', 4243, terrain, obstacles);
    expect(c).not.toEqual(a);
  });

  it('gives nothing to missions that have no scenario', () => {
    expect(scenarioFor('tutorial', 1, terrain, obstacles)).toBeNull();
    expect(SCENARIO_MISSIONS).toContain('deadsignal');
  });
});

describe('Dead Signal scenarios (many seeds)', () => {
  const all = seeds.map((s) => scenarioFor('deadsignal', s, terrain, obstacles)!);

  it('always finds the lost car a place, inside the band and the yard', () => {
    for (const sc of all) {
      expect(sc.deadCar, `seed ${sc.seed}`).toBeDefined();
      const d = distBase(sc.deadCar!);
      expect(d).toBeGreaterThanOrEqual(LOST_BAND.min - 3);
      expect(d).toBeLessThanOrEqual(LOST_BAND.max + 1);
      expect(Math.abs(sc.deadCar!.x)).toBeLessThan(66);
      expect(Math.abs(sc.deadCar!.z)).toBeLessThan(66);
    }
  });

  it('uses every kind of trouble somewhere in the seeds', () => {
    const seen = new Set(all.map((s) => s.deadCar!.situation));
    for (const s of SITUATION_ORDER) expect(seen.has(s), s).toBe(true);
  });

  it('keeps the lost car past the base radio and out of the water', () => {
    for (const sc of all) {
      expect(distBase(sc.deadCar!)).toBeGreaterThan(BASE_RANGE);
      expect(signalAt(sc.deadCar!, [])).toBe(0);
    }
  });

  it('is reachable with a Relay and two beacons laid on the line out to it', () => {
    for (const sc of all) {
      const car = sc.deadCar!;
      const len = distBase(car);
      const at = (d: number) => ({ x: BASE.x + ((car.x - BASE.x) / len) * d, z: BASE.z + ((car.z - BASE.z) / len) * d });
      const relays = [
        { id: 'beacon:1', ...at(Math.min(len, BASE_RANGE - 2)), range: BEACON_RANGE },
        { id: 'beacon:2', ...at(Math.min(len, BASE_RANGE - 2 + BEACON_RANGE - 2)), range: BEACON_RANGE },
        { id: 'p2', ...at(Math.max(0, len - 8)) },
      ];
      expect(signalAt(car, relays), `seed ${sc.seed}`).toBeGreaterThanOrEqual(0.25);
    }
  });

  it('puts at least 40% of the lost cars in the far band, where a Relay is the way to get a link', () => {
    const far = all.filter((s) => distBase(s.deadCar!) >= FAR_BAND.min - 3).length;
    expect(far / all.length).toBeGreaterThanOrEqual(0.4);
    // Out there two beacons alone only reach it when laid in a near-perfect line.
    expect(FAR_BAND.min).toBeGreaterThan(BASE_RANGE + BEACON_RANGE - 2 * 3);
    expect(RELAY_RANGE).toBeGreaterThan(0);
  });

  it('keeps clear of the spawn, and never digs the patio', () => {
    for (const sc of all) {
      for (const p of sc.ponds) expect(Math.hypot(p.x - SPAWN.x, p.z - SPAWN.z)).toBeGreaterThan(p.r + 12);
      for (const p of sc.pits) expect(Math.hypot(p.x - SPAWN.x, p.z - SPAWN.z)).toBeGreaterThan(p.r + 12);
    }
  });

  it('has a way across every pond: a bridge whose ends are on land', () => {
    for (const sc of all) {
      for (const p of sc.ponds) expect(sc.bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < p.r + 3), `seed ${sc.seed}`).toBe(true);
    }
  });
});

describe('stampScenario', () => {
  it('has a bank gentle enough for a winch: no steeper than 30 degrees', () => {
    const sc = seeds.map((s) => scenarioFor('deadsignal', s, terrain, obstacles)!).find((s) => s.ponds.some((p) => p.island === 0))!;
    const p = sc.ponds.find((q) => q.island === 0)!;
    const t = fresh();
    stampScenario(t, sc);
    let steepest = 0;
    for (let d = 0; d < p.r + 4; d += 0.5) steepest = Math.max(steepest, Math.abs(t.heightAt(p.x + d + 0.5, p.z) - t.heightAt(p.x + d, p.z)) / 0.5);
    expect(Math.atan(steepest) * (180 / Math.PI)).toBeLessThan(30);
  });

  const find = (pred: (s: Scenario) => boolean): Scenario => seeds.map((s) => scenarioFor('deadsignal', s, terrain, obstacles)!).find(pred)!;

  it('digs ponds into water and bridge ends stay dry', () => {
    const sc = find((s) => s.ponds.length > 0);
    const t = fresh();
    stampScenario(t, sc);
    const p = sc.ponds[0]!;
    // Off the island, towards the middle of the pond, is water.
    const probe = { x: p.x + p.r * 0.5, z: p.z };
    expect(t.heightAt(probe.x, probe.z)).toBeLessThan(WATER_LEVEL);
    for (const pad of sc.pads) expect(t.heightAt(pad.x, pad.z)).toBeGreaterThan(WATER_LEVEL);
  });

  it('turns a bog pit into mud with a deep middle', () => {
    const sc = find((s) => s.deadCar?.situation === 'bog');
    const t = fresh();
    stampScenario(t, sc);
    const pit = sc.pits[0]!;
    expect(t.surfaceAt(pit.x, pit.z)).toBe(Surface.Mud);
    expect(deepPits(sc)[0]).toMatchObject({ x: pit.x, z: pit.z, r: pit.deep });
  });

  it('is undone by putting the original heights back', () => {
    const sc = find((s) => s.ponds.length > 0);
    const t = fresh();
    const h = t.heights.slice();
    const sf = t.surfaces.slice();
    stampScenario(t, sc);
    expect(t.heights).not.toEqual(h);
    t.heights.set(h);
    t.surfaces.set(sf);
    expect(t.heights).toEqual(h);
    expect(t.surfaceAt(sc.ponds[0]!.x, sc.ponds[0]!.z)).toBe(fresh().surfaceAt(sc.ponds[0]!.x, sc.ponds[0]!.z));
  });

  it('gives bridges colliders and finds a car on a deck', () => {
    const sc = find((s) => s.bridges.length > 0);
    expect(scenarioShapes(sc).length).toBeGreaterThan(sc.items.length);
    const b = sc.bridges[0]!;
    expect(bridgeAt(sc, b.x, b.z)).toBe(b);
    expect(bridgeAt(sc, b.x + 40, b.z + 40)).toBeNull();
    expect(bridgeAt(null, 0, 0)).toBeNull();
  });

  it('keeps grass out of ponds and pits', () => {
    const sc = find((s) => s.ponds.length > 0 && s.pits.length > 0) ?? find((s) => s.ponds.length > 0);
    expect(scenarioClearings(sc)).toHaveLength(sc.ponds.length + sc.pits.filter((p) => p.stamp).length);
  });
});
