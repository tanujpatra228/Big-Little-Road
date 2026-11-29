/**
 * Steady-circle turning test on real physics: hold a speed with full steering lock and measure the radius of the
 * circle the car settles into. The smaller the radius, the tighter the car turns at that speed.
 */
import { CARS, type CarRole, type CarSpec } from '../src/shared/cars';
import { Surface } from '../src/shared/surfaces';
import { createPhysicsWorld, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { flatTerrain } from './flat-world';

export interface CircleResult {
  /** Metres. Infinity if the car did not turn. */
  radius: number;
  /** Mean speed over the measured part, m/s. */
  speed: number;
  /** Mean slip angle over the measured part, degrees. */
  slipDeg: number;
  /** Seconds of the measured part spent drifting. */
  driftSeconds: number;
  /** The lowest uprightness (1 level, 0 on its side, negative upside down) at any time in the whole run. */
  minUpright: number;
}

export function steadyCircle(role: CarRole, speed: number, opts: { surface?: Surface; handbrakeFor?: number; spec?: CarSpec; steer?: number; gravity?: number } = {}): CircleResult {
  const spec = opts.spec ?? CARS[role];
  const terrain = flatTerrain(opts.surface ?? Surface.Tarmac, 800);
  if (opts.gravity) terrain.gravity = opts.gravity;
  const pw = createPhysicsWorld(terrain);
  const car = new Vehicle(pw, spec, 0, 0, 0);
  car.body.setLinvel({ x: 0, y: 0, z: speed }, true);
  const seconds = 9;
  const steps = Math.round(seconds / FIXED_DT);
  let minUpright = 1;
  const samples: Array<{ x: number; z: number; yaw: number; v: number; slip: number; drifting: boolean }> = [];
  for (let i = 0; i < steps; i++) {
    const v = car.forwardSpeed();
    const throttle = Math.max(-1, Math.min(1, (speed - v) * 0.8));
    const t = i * FIXED_DT;
    car.step({ throttle, steer: opts.steer ?? -1, handbrake: opts.handbrakeFor !== undefined && t < opts.handbrakeFor }, FIXED_DT);
    pw.world.step();
    car.afterPhysics();
    minUpright = Math.min(minUpright, car.upright);
    if (t > 5) {
      const p = car.body.translation();
      const q = car.body.rotation();
      const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
      samples.push({ x: p.x, z: p.z, yaw, v: Math.hypot(car.body.linvel().x, car.body.linvel().z), slip: car.slip, drifting: car.driftOut.intensity > 0.05 });
    }
  }
  // Radius from the path length and the heading change over the measured part.
  let path = 0;
  let turned = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    path += Math.hypot(b.x - a.x, b.z - a.z);
    let dy = b.yaw - a.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    turned += Math.abs(dy);
  }
  car.dispose();
  const n = samples.length || 1;
  return {
    radius: turned > 1e-3 ? path / turned : Infinity,
    speed: samples.reduce((s, x) => s + x.v, 0) / n,
    slipDeg: (samples.reduce((s, x) => s + Math.abs(x.slip), 0) / n) * (180 / Math.PI),
    driftSeconds: samples.filter((x) => x.drifting).length * FIXED_DT,
    minUpright,
  };
}
