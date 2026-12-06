import { beforeAll, describe, expect, it } from 'vitest';
import { CARS } from '../src/shared/cars';
import { DrownState, isSubmerged } from '../src/shared/drown';
import { scenarioFor, stampScenario, yardObstacles, type Scenario } from '../src/shared/scenario';
import { WATER_LEVEL, generateTerrain } from '../src/shared/terrain';
import { pullToward, WINCH_ACCEL } from '../src/shared/winch';
import { Vehicle } from '../src/client/physics/vehicle';
import { FIXED_DT, createPhysicsWorld, initRapier, replaceGround } from '../src/client/physics/world';

beforeAll(initRapier);

const GO = { throttle: 1, steer: 0, handbrake: false };

/** A fresh yard with a pond dug into it, and a physics world that knows. */
function pondWorld(): { pw: ReturnType<typeof createPhysicsWorld>; pond: Scenario['ponds'][number] } {
  const t = generateTerrain(20260);
  const obs = yardObstacles(t);
  let sc: Scenario | null = null;
  for (let s = 1; s < 400 && !sc?.ponds.some((p) => p.island === 0); s++) sc = scenarioFor('deadsignal', s * 977, t, obs);
  const pond = sc!.ponds.find((p) => p.island === 0)!;
  stampScenario(t, sc!);
  const pw = createPhysicsWorld(t);
  replaceGround(pw);
  return { pw, pond };
}

function frames(v: Vehicle, pw: ReturnType<typeof createPhysicsWorld>, seconds: number, each: () => void = () => {}): void {
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    v.step(GO, FIXED_DT);
    pw.world.step();
    v.afterPhysics();
    each();
  }
}

describe('a car in a pond (physics)', () => {
  it('the pond floor is dug into the physics ground, so a car sinks to it and is under water', () => {
    const { pw, pond } = pondWorld();
    const v = new Vehicle(pw, CARS.scout, pond.x + pond.r * 0.4, pond.z, 0);
    v.powered = false;
    frames(v, pw, 2);
    const y = v.body.translation().y;
    expect(isSubmerged(y, CARS.scout.half.y, WATER_LEVEL)).toBe(true);
  });

  it('without power, full throttle goes nowhere', () => {
    const { pw, pond } = pondWorld();
    const v = new Vehicle(pw, CARS.scout, pond.x + pond.r * 0.4, pond.z, 0);
    v.powered = false;
    frames(v, pw, 1.5);
    const a = v.body.translation();
    frames(v, pw, 3);
    const b = v.body.translation();
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(1);
  });

  it('comes to rest under water and drowns; a 7 m/s2 pull brings it out and it works again after drying', () => {
    const { pw, pond } = pondWorld();
    const state = new DrownState();
    const v = new Vehicle(pw, CARS.hauler, pond.x + pond.r * 0.4, pond.z, 0);
    const half = CARS.hauler.half.y;
    // A direction out of the pond whose far bank is clear dry lawn, where a Hauler could be parked.
    let out = { x: pond.x + pond.r + 6, z: pond.z };
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const at = (d: number) => ({ x: pond.x + Math.cos(a) * d, z: pond.z + Math.sin(a) * d });
      if ([4, 6, 8, 10].every((d) => pw.terrain.heightAt(at(pond.r + d).x, at(pond.r + d).z) > WATER_LEVEL + 0.4)) { out = at(pond.r + 6); break; }
    }
    const tick = (pull: boolean, input = GO): void => {
      const t = v.body.translation();
      const sub = isSubmerged(t.y, half, WATER_LEVEL);
      state.update(FIXED_DT, { submerged: sub, speed: Math.abs(v.speed), dry: pw.terrain.heightAt(t.x, t.z) > WATER_LEVEL + 0.2, x: t.x, z: t.z, yaw: 0 });
      v.powered = state.powered(sub);
      if (pull) {
        const p = pullToward({ x: t.x, z: t.z }, out);
        v.pushPlanar(p.x, p.z, FIXED_DT, true);
      }
      v.step(input, FIXED_DT);
      pw.world.step();
      v.afterPhysics();
    };
    for (let i = 0; i < 4 / FIXED_DT; i++) tick(false);
    expect(state.drowned).toBe(true);
    // The winch reels the car to a spot on the lawn beyond the bank, as a Hauler parked there would.
    for (let i = 0; i < 25 / FIXED_DT; i++) tick(true);
    const t = v.body.translation();
    expect(pw.terrain.heightAt(t.x, t.z)).toBeGreaterThan(WATER_LEVEL);
    // On the bank it dries out and works again (the player has let go of the throttle).
    for (let i = 0; i < 4 / FIXED_DT; i++) tick(false, { throttle: 0, steer: 0, handbrake: false });
    expect(state.drowned).toBe(false);
    expect(v.powered).toBe(true);
    expect(WINCH_ACCEL).toBeGreaterThan(0);
  });
});
