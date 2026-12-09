import { beforeAll, describe, expect, it } from 'vitest';
import { generateTerrain, ROCK } from '../src/shared/terrain';
import { generateBoulders } from '../src/shared/boulders';
import { CARS, CAR_ORDER, maxWheelRise, wheelRestY } from '../src/shared/cars';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';

beforeAll(initRapier);

describe.each(CAR_ORDER)('%s wheel travel', (role) => {
  const spec = CARS[role];

  it('never rises past the bump stop that fender flares are built around', () => {
    const t = generateTerrain(20260);
    const boulders = generateBoulders(t);
    const limit = maxWheelRise(spec);
    let worst = -Infinity;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const sx = ROCK.x + Math.cos(a) * 19;
      const sz = ROCK.z + Math.sin(a) * 19;
      const pw = createPhysicsWorld(t, boulders);
      const v = new Vehicle(pw, spec, sx, sz, Math.atan2(ROCK.x - sx, ROCK.z - sz));
      for (let i = 0; i < 60 * 14; i++) {
        const p = v.body.translation();
        const q = v.body.rotation();
        const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
        let err = Math.atan2(ROCK.x - p.x, ROCK.z - p.z) - yaw;
        err = Math.atan2(Math.sin(err), Math.cos(err));
        v.step({ throttle: 1, steer: -Math.max(-1, Math.min(1, err * 1.5 + Math.sin(i / 30) * 0.5)), handbrake: false }, FIXED_DT);
        pw.world.step();
        v.afterPhysics();
        for (let w = 0; w < 4; w++) worst = Math.max(worst, v.wheelState(w).y - wheelRestY(spec));
      }
    }
    expect(worst).toBeLessThanOrEqual(limit + 0.01);
  });

  it('seldom draws a wheel sunk well into the ground (the suspension has room to take the bumps)', () => {
    const t = generateTerrain(20260);
    const boulders = generateBoulders(t);
    let grounded = 0;
    let sunk = 0;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const sx = ROCK.x + Math.cos(a) * 26;
      const sz = ROCK.z + Math.sin(a) * 26;
      const pw = createPhysicsWorld(t, boulders);
      const v = new Vehicle(pw, spec, sx, sz, Math.atan2(ROCK.x - sx, ROCK.z - sz));
      for (let i = 0; i < 60 * 12; i++) {
        v.step({ throttle: 1, steer: Math.sin(i / 90) * 0.4, handbrake: false, nitro: spec.noseGuard === true && i > 60 }, FIXED_DT);
        pw.world.step();
        v.afterPhysics();
        if (v.upright < 0.8) continue;
        const b = v.body.translation();
        const q = v.body.rotation();
        // A vector from the chassis into the world.
        const rot = (x: number, y: number, z: number): [number, number, number] => {
          const tx = 2 * (q.y * z - q.z * y);
          const ty = 2 * (q.z * x - q.x * z);
          const tz = 2 * (q.x * y - q.y * x);
          return [x + q.w * tx + (q.y * tz - q.z * ty), y + q.w * ty + (q.z * tx - q.x * tz), z + q.w * tz + (q.x * ty - q.y * tx)];
        };
        const fwd = rot(0, 0, 1);
        const up = rot(0, 1, 0);
        for (let w = 0; w < 4; w++) {
          const ws = v.wheelState(w);
          if (!ws.contact) continue;
          const c = rot(ws.x, ws.y, ws.z);
          let pen = 0;
          for (let r = 0; r < 16; r++) {
            const ang = (r / 16) * Math.PI * 2;
            const px = b.x + c[0] + (fwd[0] * Math.cos(ang) + up[0] * Math.sin(ang)) * spec.wheelRadius;
            const py = b.y + c[1] + (fwd[1] * Math.cos(ang) + up[1] * Math.sin(ang)) * spec.wheelRadius;
            const pz = b.z + c[2] + (fwd[2] * Math.cos(ang) + up[2] * Math.sin(ang)) * spec.wheelRadius;
            if (Math.abs(px) > 70 || Math.abs(pz) > 70) continue;
            pen = Math.max(pen, t.heightAt(px, pz) - py);
          }
          grounded++;
          if (pen > 0.15) sunk++;
        }
      }
    }
    expect(grounded).toBeGreaterThan(2000);
    expect(sunk / grounded, `${role} sunk wheel frames`).toBeLessThan(0.08);
  }, 120000);

  it('bump stop leaves the wheel below its mount point', () => {
    // Wheel centre above the hardpoint would put it inside the body.
    const hardpointY = -spec.half.y * 0.4;
    expect(wheelRestY(spec) + maxWheelRise(spec)).toBeLessThan(hardpointY + 0.02);
  });
});
