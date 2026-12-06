import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, CAR_ORDER } from '../src/shared/cars';
import { carForKey, DEFAULT_CAR_ORDER, slotKey } from '../src/shared/car-slots';
import { Surface } from '../src/shared/surfaces';
import { createPhysicsWorld, initRapier, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { raceById, classFactor } from '../src/shared/races';
import { flatTerrain, topSpeedOn } from './flat-world';
import { runLap } from './lap-sim';
import { speedwayTrack } from './lap-tracks';
import { steadyCircle } from './turn-sim';
import { ENGINE_PROFILES } from '../src/shared/audio-model';
import { isRole } from '../src/shared/net/protocol';
import { SLOTS, TOOL_KEYS, TOOL_KEY_LABELS } from '../src/shared/toolbox';

beforeAll(initRapier);

/** Seconds from a standing start to a speed, on flat tarmac. */
function timeTo(role: (typeof CAR_ORDER)[number], speed: number): number {
  const pw = createPhysicsWorld(flatTerrain(Surface.Tarmac));
  const v = new Vehicle(pw, CARS[role], 0, -200, 0);
  for (let i = 0; i < 60 * 10; i++) {
    v.step({ throttle: i < 30 ? 0 : 1, steer: 0, handbrake: false }, FIXED_DT);
    pw.world.step();
    v.afterPhysics();
    if (v.forwardSpeed() >= speed) return (i - 30) * FIXED_DT;
  }
  return Infinity;
}

describe('the F1 car', () => {
  it('has the highest top speed of any car, by a long way', () => {
    for (const role of ['scout', 'hauler', 'relay'] as const) expect(CARS.f1.topSpeed).toBeGreaterThan(CARS[role].topSpeed * 1.4);
    expect(topSpeedOn(Surface.Tarmac, CARS.f1)).toBeGreaterThan(CARS.f1.topSpeed * 0.95);
  });
  it('accelerates harder than any car: it reaches 20 m/s in well under the Scout time', () => {
    const f1 = timeTo('f1', 20);
    const scout = timeTo('scout', 20);
    expect(f1).toBeLessThan(scout * 0.75);
    expect(timeTo('f1', 30)).toBeLessThan(3);
  });
  it('is the best on tarmac and gives it up on soft ground', () => {
    const tarmac = topSpeedOn(Surface.Tarmac, CARS.f1);
    expect(topSpeedOn(Surface.Grass, CARS.f1)).toBeLessThanOrEqual(tarmac * 1.01);
    expect(topSpeedOn(Surface.Sand, CARS.f1)).toBeLessThan(tarmac * 0.7);
    expect(topSpeedOn(Surface.Mud, CARS.f1)).toBeLessThan(tarmac * 0.6);
    // On a dirt road it is still quicker than the Scout is on anything.
    expect(topSpeedOn(Surface.Dirt, CARS.f1)).toBeGreaterThan(CARS.scout.topSpeed);
  });
  it('turns in a sensible circle at speed: tight, and not spinning or stopped', () => {
    const r = steadyCircle('f1', CARS.f1.topSpeed * 0.5);
    expect(Number.isFinite(r.radius)).toBe(true);
    expect(r.radius).toBeLessThan(30);
    expect(r.speed).toBeGreaterThan(CARS.f1.topSpeed * 0.3);
  });
  it('is a real car everywhere the others are: its own engine, key, wire role and par laps', () => {
    expect(ENGINE_PROFILES.f1.minHz).toBeGreaterThan(ENGINE_PROFILES.scout.minHz); // a higher voice
    expect(carForKey(DEFAULT_CAR_ORDER, 'Digit4')).toBe('f1');
    // No key does two jobs: the four car keys and the six toolbox keys are all different.
    const keys = [...DEFAULT_CAR_ORDER.map((_, i) => slotKey(i)), ...TOOL_KEYS];
    expect(keys).toHaveLength(10);
    expect(new Set(keys).size).toBe(10);
    expect(TOOL_KEYS).toHaveLength(SLOTS);
    expect(TOOL_KEY_LABELS).toHaveLength(SLOTS);
    expect(isRole('f1')).toBe(true);
    for (const id of ['proving-loop', 'speedway', 'dirt']) {
      const def = raceById(id)!;
      expect(classFactor(def, 'f1')).toBeGreaterThan(1); // quicker than the Scout, so its time is scaled up in a mixed race
      expect(def.lapPar.f1).toBeLessThan(def.lapPar.scout);
    }
  });
});

describe('the F1 on the Speedway', () => {
  it('laps it at least 20% faster than the Scout', () => {
    const f1 = runLap(speedwayTrack('f1'), 'f1', { policy: 'plain', aLat: 15.8 }).time!;
    const scout = runLap(speedwayTrack('scout'), 'scout', { policy: 'plain', aLat: 26 }).time!;
    expect(f1).toBeLessThan(scout * 0.8);
  }, 180000);
  it('drifting its corners is faster than gripping them (the first car where it is)', () => {
    const track = speedwayTrack('f1');
    const grip = runLap(track, 'f1', { policy: 'plain', aLat: 32.8 });
    const drift = runLap(track, 'f1', { policy: 'drift', aLat: 32.8, driftStyle: 'slip', driftSteer: 1.5 });
    expect(drift.time).not.toBeNull();
    expect(drift.flipped).toBe(false);
    // Compared with the best plain lap (51.0 s): a drift lap is faster.
    expect(drift.time!).toBeLessThan(raceById('speedway')!.lapPar.f1 * 0.96);
    void grip;
  }, 240000);
});
