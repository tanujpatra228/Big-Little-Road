import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { CARS, CAR_ORDER, type CarRole } from '../src/shared/cars';
import { Surface } from '../src/shared/surfaces';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { flatTerrain } from './flat-world';

beforeAll(initRapier);

const others = (r: CarRole): CarRole[] => CAR_ORDER.filter((x) => x !== r);

describe('the sizes of the cars', () => {
  it('the Hauler is the biggest: longest, widest, tallest, on the biggest tyres and the heaviest', () => {
    const h = CARS.hauler;
    for (const r of others('hauler')) {
      const c = CARS[r];
      expect(h.half.z, `length vs ${r}`).toBeGreaterThan(c.half.z * 1.1);
      expect(h.half.x, `width vs ${r}`).toBeGreaterThan(c.half.x * 1.3);
      expect(h.half.y, `height vs ${r}`).toBeGreaterThan(c.half.y);
      expect(h.wheelRadius, `tyres vs ${r}`).toBeGreaterThan(c.wheelRadius * 1.3);
      expect(h.mass, `weight vs ${r}`).toBeGreaterThan(c.mass * 2);
    }
  });

  it('the F1 car is the longest and lowest of the fast ones, and the narrowest in the body', () => {
    const f = CARS.f1;
    for (const r of ['scout', 'relay'] as const) {
      expect(f.half.z).toBeGreaterThan(CARS[r].half.z);
      expect(f.half.y).toBeLessThan(CARS[r].half.y);
      expect(f.half.x).toBeLessThan(CARS[r].half.x);
    }
  });
});

describe('no wheelies', () => {
  function pitchOf(v: Vehicle): number {
    const q = v.body.rotation();
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fy = 2 * (q.y * q.z - q.w * q.x);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return (Math.asin(Math.max(-1, Math.min(1, fy / Math.hypot(fx, fy, fz)))) * 180) / Math.PI;
  }

  it('from a standing start to full speed with nitro, the nose never comes up more than a few degrees', () => {
    for (const role of CAR_ORDER) {
      const pw = createPhysicsWorld(flatTerrain(Surface.Tarmac));
      const v = new Vehicle(pw, CARS[role], 0, -250, 0);
      let max = -90;
      let top = 0;
      for (let i = 0; i < 20 / FIXED_DT; i++) {
        v.step({ throttle: i < 30 ? 0 : 1, steer: 0, handbrake: false, nitro: i > 8 / FIXED_DT }, FIXED_DT);
        pw.world.step();
        v.afterPhysics();
        if (i > 6 / FIXED_DT) {
          max = Math.max(max, pitchOf(v));
          top = Math.max(top, v.forwardSpeed());
        }
      }
      expect(max, `${role} pitch`).toBeLessThan(7);
      expect(top, `${role} still fast`).toBeGreaterThan(CARS[role].topSpeed * 0.95);
    }
  });
});

describe('climbing', () => {
  /** The tallest square step (metres) a car drives up when it runs at it at about `approach` m/s. */
  function climb(role: CarRole, approach: number): number {
    let best = 0;
    for (let h = 0.1; h <= 1.4; h += 0.05) {
      const pw = createPhysicsWorld(flatTerrain(Surface.Grass));
      const body = pw.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, h / 2, 0));
      pw.world.createCollider(RAPIER.ColliderDesc.cuboid(30, h / 2, 6), body);
      const v = new Vehicle(pw, CARS[role], 0, -12, 0);
      for (let i = 0; i < 12 / FIXED_DT; i++) {
        v.step({ throttle: v.forwardSpeed() < approach ? 1 : 0.35, steer: 0, handbrake: false }, FIXED_DT);
        pw.world.step();
        v.afterPhysics();
      }
      if (v.body.translation().z > 2 && v.upright > 0.5) best = h;
      else break;
    }
    return best;
  }

  it('the Hauler gets over a step the other cars cannot, crawling or at a run', () => {
    for (const approach of [5, 12]) {
      const h = climb('hauler', approach);
      expect(h, `hauler @${approach}`).toBeGreaterThanOrEqual(0.8);
      for (const r of others('hauler')) expect(climb(r, approach) + 0.05, `${r} @${approach}`).toBeLessThan(h);
    }
  });
});

