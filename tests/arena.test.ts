import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ARENA_SPAWN, BOG, BOWL_TOP, CRUSH, CRUSH_ROW_HALF, FLOOR, FLOOR_Y, HILL, JUNK_CAR, MUD_BOWL, STANDS, TABLETOP, WALKWAY_Y, WALL, WHOOPS,
  arenaGround, floorEdge, floorRing, junkCars,
} from '../src/shared/arena';
import { crushedBy } from '../src/shared/crush';
import { ARENA_MAP, mapById } from '../src/shared/maps';
import { fleetCars, fleetOf } from '../src/shared/fleets';
import { MONSTER_CARS } from '../src/shared/monster-cars';
import { CARS, CAR_ORDER } from '../src/shared/cars';
import { generateTerrain, WATER_LEVEL } from '../src/shared/terrain';
import { sceneryFor, arenaWallShapes } from '../src/shared/scenery';
import { Surface } from '../src/shared/surfaces';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { CrushController } from '../src/client/game/crush';

beforeAll(initRapier);

describe('the arena layout', () => {
  it('is a map you can pick, driven in the monster trucks', () => {
    expect(mapById('arena')).toBe(ARENA_MAP);
    expect(fleetOf(ARENA_MAP)).toBe('monster');
    expect(fleetCars('monster')).toBe(MONSTER_CARS);
    expect(fleetOf(mapById('backyard'))).toBe('earth');
    expect(fleetOf(mapById('moon'))).toBe('lunar');
  });

  it('starts on the south straight inside the floor, facing the tabletop with a long run-up', () => {
    expect(floorEdge(ARENA_SPAWN.x, ARENA_SPAWN.z)).toBeLessThan(-10);
    expect(ARENA_SPAWN.z).toBe(TABLETOP.z);
    expect(TABLETOP.x - TABLETOP.up - TABLETOP.top / 2 - ARENA_SPAWN.x).toBeGreaterThan(30);
  });

  it('keeps every feature on the floor, well clear of the wall', () => {
    const corners: Array<[number, number]> = [
      [TABLETOP.x - TABLETOP.up - TABLETOP.top / 2, TABLETOP.z - TABLETOP.halfWidth], [TABLETOP.x + TABLETOP.up + TABLETOP.top / 2, TABLETOP.z + TABLETOP.halfWidth],
      [CRUSH.x - CRUSH_ROW_HALF - CRUSH.ramp, CRUSH.z - CRUSH.halfWidth], [CRUSH.x + CRUSH_ROW_HALF + CRUSH.ramp, CRUSH.z + CRUSH.halfWidth],
      [WHOOPS.x + WHOOPS.halfWidth, WHOOPS.z1], [WHOOPS.x - WHOOPS.halfWidth, WHOOPS.z0],
      [BOG.x - BOG.rx, BOG.z], [BOG.x, BOG.z + BOG.rz], [MUD_BOWL.x + MUD_BOWL.rx, MUD_BOWL.z], [MUD_BOWL.x, MUD_BOWL.z - MUD_BOWL.rz],
      [HILL.x - HILL.r, HILL.z], [HILL.x, HILL.z + HILL.r],
    ];
    for (const [x, z] of corners) expect(floorEdge(x, z), `${x},${z}`).toBeLessThan(-7);
    // The hill and the two bogs do not run into each other.
    expect(HILL.x + HILL.r).toBeLessThan(MUD_BOWL.x - MUD_BOWL.rx - 5);
    expect(BOG.x + BOG.rx).toBeLessThan(HILL.x - HILL.r - 5);
  });

  it('lines up a row of junk cars across the north straight, end to end between the ramps', () => {
    const cars = junkCars();
    expect(cars.length).toBe(CRUSH.count);
    for (const c of cars) expect(c.z).toBe(CRUSH.z);
    const span = cars[cars.length - 1]!.x - cars[0]!.x + JUNK_CAR.width;
    expect(span).toBeCloseTo(CRUSH_ROW_HALF * 2, 5);
  });

  it('walks the floor edge all the way round, a closed loop', () => {
    const ring = floorRing(3);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(3.5);
      expect(Math.abs(floorEdge(a.x, a.z))).toBeLessThan(1e-6);
    }
  });
});

describe('the arena ground', () => {
  const terrain = generateTerrain(ARENA_MAP.seed, ARENA_MAP);
  const g = arenaGround(ARENA_MAP.seed);

  it('is a dirt floor with mud in the two bogs, and no water anywhere', () => {
    expect(terrain.surfaceAt(ARENA_SPAWN.x, ARENA_SPAWN.z)).toBe(Surface.Dirt);
    expect(terrain.surfaceAt(MUD_BOWL.x, MUD_BOWL.z)).toBe(Surface.Mud);
    expect(terrain.surfaceAt(BOG.x, BOG.z)).toBe(Surface.Mud);
    expect(terrain.surfaceAt(0, 0 + 30)).toBe(Surface.Dirt);
    for (let i = 0; i < terrain.surfaces.length; i++) expect(terrain.surfaces[i]).not.toBe(Surface.Water);
    for (let i = 0; i < terrain.heights.length; i++) expect(terrain.heights[i]!).toBeGreaterThan(WATER_LEVEL + 0.5);
    expect(terrain.arena).toBe(true);
    expect(terrain.fenced).toBe(true);
  });

  it('sinks the bogs below the floor, the bog deeper than the bowl', () => {
    expect(g.height(MUD_BOWL.x, MUD_BOWL.z)).toBeLessThan(FLOOR_Y - MUD_BOWL.depth + 0.15);
    expect(g.height(BOG.x, BOG.z)).toBeLessThan(FLOOR_Y - BOG.depth + 0.15);
    expect(BOG.depth).toBeGreaterThan(MUD_BOWL.depth);
  });

  it('raises the tabletop, the hill and the crush ramps to their heights', () => {
    expect(g.height(TABLETOP.x, TABLETOP.z)).toBeCloseTo(FLOOR_Y + TABLETOP.height, 0);
    expect(g.height(HILL.x, HILL.z)).toBeCloseTo(FLOOR_Y + HILL.height, 0);
    // A ramp meets the row at roof height, and its foot is the floor.
    expect(g.height(CRUSH.x - CRUSH_ROW_HALF - 0.02, CRUSH.z)).toBeCloseTo(FLOOR_Y + JUNK_CAR.height, 0);
    expect(g.height(CRUSH.x - CRUSH_ROW_HALF - CRUSH.ramp - 0.5, CRUSH.z)).toBeCloseTo(FLOOR_Y, 0);
    // The whoops roll up and down.
    let lo = 9, hi = -9;
    for (let z = WHOOPS.z0; z < WHOOPS.z1; z += 0.25) { const h = g.height(WHOOPS.x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    expect(hi - lo).toBeGreaterThan(WHOOPS.height * 0.8);
  });

  it('is flat at the wall\'s foot, so the step up to the walkway is behind the wall, then rises tier by tier', () => {
    for (const p of floorRing(5)) {
      expect(g.height(p.x - p.nx * 1.5, p.z - p.nz * 1.5)).toBeLessThan(FLOOR_Y + 0.2);
      expect(g.height(p.x + p.nx * 0.5, p.z + p.nz * 0.5)).toBeCloseTo(FLOOR_Y, 5);
      expect(g.height(p.x + p.nx * 2.5, p.z + p.nz * 2.5)).toBeCloseTo(FLOOR_Y + WALKWAY_Y, 5);
    }
    expect(WALL.thick).toBeGreaterThan(0.9 + 0.5);
    let prev = -1;
    for (let i = 0; i < STANDS.tiers; i++) {
      const h = g.height(FLOOR.hx + STANDS.walk + (i + 0.4) * STANDS.tread, 0);
      expect(h).toBeGreaterThan(prev);
      prev = h;
    }
    expect(g.height(FLOOR.hx + 60, 0)).toBeGreaterThanOrEqual(BOWL_TOP);
  });
});

describe('the arena scenery', () => {
  const terrain = generateTerrain(ARENA_MAP.seed, ARENA_MAP);
  const sc = sceneryFor(ARENA_MAP, terrain);

  it('puts light towers on the rim of the bowl and tyre stacks by the tabletop, nothing near the spawn', () => {
    const towers = sc.items.filter((i) => i.kind === 'floodlight');
    expect(towers.length).toBe(10);
    for (const t of towers) expect(t.y).toBeGreaterThan(BOWL_TOP - 0.5);
    expect(sc.items.filter((i) => i.kind === 'tyres').length).toBe(4);
    for (const s of sc.shapes) expect(Math.hypot(s.x - ARENA_SPAWN.x, s.z - ARENA_SPAWN.z)).toBeGreaterThan(14);
  });

  it('walls the floor all the way round with a collider taller than the wall', () => {
    const wall = arenaWallShapes();
    expect(sc.shapes.length).toBe(sc.items.flatMap(() => []).length + sc.shapes.length);
    for (let i = 0; i < wall.length; i++) {
      const a = wall[i]!;
      const b = wall[(i + 1) % wall.length]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(a.hx * 2); // panels overlap: no gap to slip through
      expect(a.y + a.hy).toBeGreaterThan(FLOOR_Y + WALL.height + 1);
    }
  });
});

describe('crushing a junk car', () => {
  const at = { x: 0, z: CRUSH.z };
  const roof = FLOOR_Y + JUNK_CAR.height;
  it('is a truck whose wheels are on the roof, not one flying over it or driving past', () => {
    expect(crushedBy(at, [{ x: 0.3, y: roof + 1.2, z: CRUSH.z + 0.5, ride: 1.3, mine: true }])?.mine).toBe(true);
    expect(crushedBy(at, [{ x: 0, y: roof + 6, z: CRUSH.z, ride: 1.3, mine: true }])).toBeNull();
    expect(crushedBy(at, [{ x: 3, y: roof + 1.2, z: CRUSH.z, ride: 1.3, mine: true }])).toBeNull();
    expect(crushedBy(at, [{ x: 0, y: roof + 1.2, z: CRUSH.z + 3, ride: 1.3, mine: true }])).toBeNull();
  });
});

/** Drives a truck with a fixed input on the arena's real ground and colliders. */
function drive(spec = MONSTER_CARS.scout, from: { x: number; z: number; yaw: number }, seconds: number, steer = 0, withCrush = false, stopX = Infinity) {
  const terrain = generateTerrain(ARENA_MAP.seed, ARENA_MAP);
  const sc = sceneryFor(ARENA_MAP, terrain);
  const pw = createPhysicsWorld(terrain, [], sc.shapes);
  const v = new Vehicle(pw, spec, from.x, from.z, from.yaw);
  let crushes = 0;
  const crush = withCrush
    ? new CrushController({ scene: new THREE.Scene(), pw, cars: () => { const t = v.body.translation(); return [{ x: t.x, y: t.y, z: t.z, ride: Vehicle.rideHeight(spec), mine: true }]; }, onCrush: () => crushes++ })
    : null;
  let minUp = 1;
  let maxY = -9;
  let speedSum = 0;
  let n = 0;
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    v.step({ throttle: i < 20 ? 0 : 1, steer, handbrake: false }, FIXED_DT);
    pw.world.step();
    v.afterPhysics();
    crush?.update(i * FIXED_DT * 1000);
    minUp = Math.min(minUp, v.upright);
    maxY = Math.max(maxY, v.body.translation().y);
    if (i > 60) { speedSum += Math.abs(v.forwardSpeed()); n++; }
    if (v.body.translation().x > stopX && v.grounded === 4) break; // landed past the jump: done, before the wall
  }
  const t = v.body.translation();
  return { x: t.x, z: t.z, y: t.y, minUp, maxY, upright: v.upright, mean: speedSum / Math.max(1, n), crushes };
}

describe('monster trucks in the arena (real physics)', () => {
  it.each(CAR_ORDER)('the %s flies the tabletop and lands on its wheels', (role) => {
    const past = TABLETOP.x + TABLETOP.up + TABLETOP.top / 2 + 4;
    const r = drive(MONSTER_CARS[role], ARENA_SPAWN, 8, 0, false, past);
    expect(r.x).toBeGreaterThan(TABLETOP.x + TABLETOP.up + TABLETOP.top / 2); // cleared it
    expect(r.maxY).toBeGreaterThan(FLOOR_Y + TABLETOP.height); // went up it
    expect(r.minUp).toBeGreaterThan(0.6);
    expect(r.upright).toBeGreaterThan(0.95);
  }, 60000);

  it.each(['scout', 'relay'] as const)('the %s ploughs through the deep bog where its RC car bogs down', (role) => {
    const from = { x: BOG.x, z: BOG.z + BOG.rz + 14, yaw: Math.PI }; // heading south through the middle of the bog
    const monster = drive(MONSTER_CARS[role], from, 5);
    const rc = drive(CARS[role], from, 5);
    expect(monster.z).toBeLessThan(BOG.z - BOG.rz); // out the far side
    expect(monster.mean).toBeGreaterThan(rc.mean * 1.6);
    expect(monster.upright).toBeGreaterThan(0.95);
  }, 60000);

  it('crushes the junk cars when it drives over the row, and stays on its wheels', () => {
    const from = { x: CRUSH.x + CRUSH_ROW_HALF + CRUSH.ramp + 14, z: CRUSH.z, yaw: -Math.PI / 2 }; // heading west, the way of travel
    const r = drive(MONSTER_CARS.hauler, from, 7, 0, true);
    expect(r.x).toBeLessThan(CRUSH.x - CRUSH_ROW_HALF);
    expect(r.crushes).toBeGreaterThanOrEqual(3);
    expect(r.upright).toBeGreaterThan(0.95);
  }, 60000);

  it('cannot leave the floor: the wall holds a truck driven straight at it', () => {
    const r = drive(MONSTER_CARS.f1, { x: 0, z: 0, yaw: Math.PI / 2 }, 7);
    expect(floorEdge(r.x, r.z)).toBeLessThan(0.5);
  }, 60000);
});
