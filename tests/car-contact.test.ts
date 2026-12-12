import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, CAR_ORDER } from '../src/shared/cars';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { Surface } from '../src/shared/surfaces';
import { flatTerrain } from './flat-world';

beforeAll(initRapier);

/**
 * Two cars side by side, one steering into the other. The wheels used to be suspension rays only, so an open-wheel F1
 * could slide its wheels into a neighbour's and through its body. Every step now pushes apart cars whose tyre footprints
 * overlap.
 */
describe.each(CAR_ORDER)('%s against another of its kind', (role) => {
  it.each([0.5, -0.5])('cannot drive through it from the side (steer %d): they stay at least a track apart', (steer) => {
    const spec = CARS[role];
    const pw = createPhysicsWorld(flatTerrain(Surface.Tarmac));
    const gap = (spec.trackHalf + spec.wheelRadius * 0.45) * 2 + 0.4;
    const a = new Vehicle(pw, spec, 0, -250, 0);
    const b = new Vehicle(pw, spec, gap * Math.sign(-steer), -250, 0);
    let closest = Infinity;
    for (let i = 0; i < 60 * 5; i++) {
      // Both at full throttle; A steers toward B.
      a.step({ throttle: 1, steer: i > 60 ? steer : 0, handbrake: false }, FIXED_DT);
      b.step({ throttle: 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      a.afterPhysics();
      b.afterPhysics();
      const pa = a.body.translation();
      const pb = b.body.translation();
      if (Math.abs(pa.z - pb.z) < spec.wheelBaseHalf) closest = Math.min(closest, Math.abs(pa.x - pb.x));
    }
    // Side by side, the centres can come no closer than the two half widths over the tyres (a little give allowed).
    expect(closest).toBeGreaterThan((spec.trackHalf + spec.wheelRadius * 0.45) * 2 * 0.85);
  });

  it('still drives exactly as before on its own', () => {
    const spec = CARS[role];
    const pw = createPhysicsWorld(flatTerrain(Surface.Tarmac));
    const v = new Vehicle(pw, spec, 0, -250, 0);
    for (let i = 0; i < 60 * 3; i++) {
      v.step({ throttle: 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    }
    expect(v.grounded).toBe(4);
    expect(v.forwardSpeed()).toBeGreaterThan(spec.topSpeed * 0.3);
  });
});
