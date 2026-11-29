/**
 * Probes a rover on flat ground at a given gravity, in real physics: how fast it starts, how it turns, how far it
 * takes to stop, whether it lands from a fall. Used to tune the lunar rovers and to hold them to acceptance rules.
 */
import type { CarSpec } from '../src/shared/cars';
import { Surface } from '../src/shared/surfaces';
import { createPhysicsWorld, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { flatTerrain } from './flat-world';
import { steadyCircle } from './turn-sim';

export interface Probe {
  /** Seconds from a standing start to 10 m/s, or Infinity. */
  t10: number;
  /** Best forward speed after 16 s of full throttle. */
  top: number;
  /** Full-lock circle at 70% of the spec's top speed. */
  circleRadius: number;
  circleSpeed: number;
  circleUpright: number;
  /** Metres to stop from 85% of top speed with the brakes on, and the lowest uprightness while doing it. */
  stopMetres: number;
  stopUpright: number;
}

export function probe(spec: CarSpec, gravity: number, surface: Surface = Surface.Tarmac): Probe {
  const terrain = flatTerrain(surface, 1600);
  terrain.gravity = gravity;
  let t10 = Infinity;
  let top = 0;
  {
    const pw = createPhysicsWorld(terrain);
    const v = new Vehicle(pw, spec, 0, -700, 0);
    for (let i = 0; i < 60 * 16; i++) {
      v.step({ throttle: i < 30 ? 0 : 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
      const s = v.forwardSpeed();
      top = Math.max(top, s);
      if (t10 === Infinity && s >= 10) t10 = (i - 30) / 60;
    }
  }
  const c = steadyCircle(spec.role, spec.topSpeed * 0.7, { spec, gravity, surface });
  let stopMetres = Infinity;
  let stopUpright = 1;
  {
    const pw = createPhysicsWorld(terrain);
    const v = new Vehicle(pw, spec, 0, -700, 0);
    let z0 = 0;
    let braking = false;
    for (let i = 0; i < 60 * 40; i++) {
      v.step(braking ? { throttle: -1, steer: 0, handbrake: false } : { throttle: 1, steer: 0, handbrake: false }, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
      if (!braking && v.forwardSpeed() > Math.min(top, spec.topSpeed) * 0.85) {
        braking = true;
        z0 = v.body.translation().z;
      } else if (braking) {
        stopUpright = Math.min(stopUpright, v.upright);
        if (v.forwardSpeed() < 0.8) {
          stopMetres = v.body.translation().z - z0;
          break;
        }
      }
    }
  }
  return { t10, top, circleRadius: c.radius, circleSpeed: c.speed, circleUpright: c.minUpright, stopMetres, stopUpright };
}

/** Drops the car from `height` metres and reports how it ended up after settling. */
export function drop(spec: CarSpec, gravity: number, height: number, surface: Surface = Surface.Tarmac): { upright: number; y: number; grounded: number } {
  const terrain = flatTerrain(surface, 600);
  terrain.gravity = gravity;
  const pw = createPhysicsWorld(terrain);
  const v = new Vehicle(pw, spec, 0, 0, 0);
  v.body.setTranslation({ x: 0, y: height, z: 0 }, true);
  v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  for (let i = 0; i < 60 * 12; i++) {
    v.step({ throttle: 0, steer: 0, handbrake: false }, FIXED_DT);
    pw.world.step();
    v.afterPhysics();
  }
  return { upright: v.upright, y: v.body.translation().y, grounded: v.grounded };
}
