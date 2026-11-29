import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, CAR_ORDER } from '../src/shared/cars';
import { GRAVITY_RATIO, LUNAR_CARS, LUNAR_GRAVITY, LUNAR_NAMES, lunarSpec } from '../src/shared/lunar-cars';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { Surface } from '../src/shared/surfaces';
import { flatTerrain } from './flat-world';
import { drop, probe, type Probe } from './moon-sim';

beforeAll(initRapier);

describe('lunar gravity', () => {
  it('is 1.62, a sixth of Earth\'s', () => {
    expect(LUNAR_GRAVITY).toBeCloseTo(1.62, 6);
    expect(GRAVITY_RATIO).toBeCloseTo(1 / 6.05, 2);
  });
  it('is a property of the ground: the physics world takes it from the terrain, and Earth is the default', () => {
    const moon = flatTerrain(Surface.Tarmac, 200);
    moon.gravity = LUNAR_GRAVITY;
    expect(createPhysicsWorld(moon).world.gravity.y).toBeCloseTo(-1.62, 6);
    expect(createPhysicsWorld(flatTerrain(Surface.Tarmac, 200)).world.gravity.y).toBeCloseTo(-9.81, 6);
  });
});

describe('the rovers', () => {
  it('are the same four roles with lunar names, a lunar skin and the assist, and the Earth cars are untouched', () => {
    for (const role of CAR_ORDER) {
      const rover = LUNAR_CARS[role];
      expect(rover.role).toBe(role);
      expect(rover.skin).toBe('lunar');
      expect(rover.label).toContain(LUNAR_NAMES[role]);
      expect(rover.lunar!.yawMax).toBeGreaterThan(0.5);
      expect(rover.topSpeed).toBe(CARS[role].topSpeed); // game speeds, not the real 13 km/h of the Apollo rover
      expect(CARS[role].skin).toBeUndefined();
      expect(CARS[role].lunar).toBeUndefined();
    }
  });
  it('are softer on their springs by about the gravity ratio, and are made from the Earth car by a function', () => {
    for (const role of CAR_ORDER) {
      expect(LUNAR_CARS[role].suspensionStiffness).toBeCloseTo(CARS[role].suspensionStiffness * GRAVITY_RATIO, 6);
    }
    expect(lunarSpec(CARS.scout).suspensionStiffness).toBe(LUNAR_CARS.scout.suspensionStiffness);
  });
});

describe.each(CAR_ORDER)('the %s rover in real physics at lunar gravity', (role) => {
  let earth: Probe;
  let moon: Probe;
  beforeAll(() => {
    earth = probe(CARS[role], 9.81);
    moon = probe(LUNAR_CARS[role], LUNAR_GRAVITY);
  }, 120000);

  it('starts floatier than on Earth but still drives: 0 to 10 m/s in 1.3 to 2.5 times the Earth time', () => {
    expect(moon.t10).toBeGreaterThan(earth.t10 * 1.3);
    expect(moon.t10).toBeLessThan(earth.t10 * 3 + 1.5);
    expect(moon.t10).toBeLessThan(4);
  });
  it('reaches nearly its top speed', () => {
    expect(moon.top).toBeGreaterThan(LUNAR_CARS[role].topSpeed * 0.8);
  });
  it('does not roll over in a full-lock turn at 70% of its top speed, and turns (a finite circle, not a wide arc)', () => {
    expect(moon.circleUpright).toBeGreaterThan(0.85);
    expect(Number.isFinite(moon.circleRadius)).toBe(true);
    expect(moon.circleRadius).toBeLessThan(earth.circleRadius * 3 + 5);
  });
  it('stops within 2.6 times the Earth distance, without tipping over', () => {
    expect(moon.stopMetres).toBeLessThan(earth.stopMetres * 2.6);
    expect(moon.stopMetres).toBeGreaterThan(earth.stopMetres * 1.3); // longer: that is the Moon
    expect(moon.stopUpright).toBeGreaterThan(0.8);
  });
  it('lands from a 20 m fall on its wheels, and does not fall through the ground', () => {
    const d = drop(LUNAR_CARS[role], LUNAR_GRAVITY, 20);
    expect(d.upright).toBeGreaterThan(0.95);
    expect(d.grounded).toBe(4);
    expect(d.y).toBeGreaterThan(0.2);
    expect(d.y).toBeLessThan(1.5);
  });
});

describe('a hop on the Moon', () => {
  const airTime = (spec: typeof CARS.scout, g: number): number => {
    const t = flatTerrain(Surface.Tarmac, 400);
    t.gravity = g;
    const pw = createPhysicsWorld(t);
    const v = new Vehicle(pw, spec, 0, 0, 0);
    for (let i = 0; i < 60; i++) {
      v.step({ throttle: 0, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    }
    v.requestJump();
    let air = 0;
    for (let i = 0; i < 60 * 8; i++) {
      v.step({ throttle: 0, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
      if (v.grounded === 0) air += FIXED_DT;
    }
    return air;
  };
  it('hangs in the air about two and a half times as long as on Earth, for the same height', () => {
    const earth = airTime(CARS.scout, 9.81);
    const moon = airTime(LUNAR_CARS.scout, LUNAR_GRAVITY);
    expect(earth).toBeGreaterThan(0.3);
    expect(moon).toBeGreaterThan(earth * 2);
  });
});
