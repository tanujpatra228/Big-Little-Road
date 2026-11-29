import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, CAR_ORDER } from '../src/shared/cars';
import { DRIFT, DriftState, STEER_HOLDS_DRIFT, type DriftInput } from '../src/shared/drift';
import { initRapier } from '../src/client/physics/world';
import { steadyCircle, type CircleResult } from './turn-sim';

beforeAll(initRapier);

describe('the cars turn tight (steady circle at full lock)', () => {
  // Radii before the handling pass: Scout 16.9 m at 90% of top speed and 8.6 at 60%; Relay 13.7 at 90%; Hauler 7.3 at 90%.
  it('a Scout at 21.6 m/s corners at over 24 m/s squared (it managed 23 before the handling pass)', () => {
    const r = steadyCircle('scout', 21.6);
    expect(r.speed ** 2 / r.radius).toBeGreaterThan(24);
  });
  it('a Scout at 14.4 m/s is round in under 9 m', () => {
    expect(steadyCircle('scout', 14.4).radius).toBeLessThan(9);
  });
  it('a Relay and a Hauler at 90% are tighter than before too', () => {
    const relay = steadyCircle('relay', 18);
    expect(relay.speed ** 2 / relay.radius).toBeGreaterThan(22); // it managed 21.5 before the handling pass; trimmed back a little to stay on its wheels
    expect(steadyCircle('hauler', 10.8).radius).toBeLessThan(6.5);
  });
  it('and the turn is a turn: nobody spins out or stops dead at 60% speed', () => {
    for (const role of CAR_ORDER) {
      const r = steadyCircle(role, CARS[role].topSpeed * 0.6);
      expect(Number.isFinite(r.radius), role).toBe(true);
      expect(r.speed, role).toBeGreaterThan(CARS[role].topSpeed * 0.3);
    }
  });
});

describe('no car rolls over at full lock, at any speed it can reach', () => {
  for (const role of CAR_ORDER) {
    it(`${role} stays on its wheels`, () => {
      for (const frac of [0.3, 0.5, 0.7, 0.9]) {
        const c = steadyCircle(role, CARS[role].topSpeed * frac);
        expect(c.minUpright, `${role} at ${(frac * 100).toFixed(0)}% of top speed`).toBeGreaterThan(0.85);
      }
    }, 60000);
  }
});

describe('the drift turns like an arcade drift', () => {
  let grip: CircleResult;
  let drift: CircleResult;
  beforeAll(async () => {
    await initRapier();
    grip = steadyCircle('scout', 21.6);
    drift = steadyCircle('scout', 21.6, { handbrakeFor: 0.45 });
  });
  it('a tap of the handbrake into a corner starts a drift that lasts as long as the wheel is held', () => {
    expect(drift.driftSeconds).toBeGreaterThan(3.5);
  });
  it('it turns far tighter than gripping the same corner, for a cost in speed that stays modest', () => {
    expect(drift.radius).toBeLessThan(grip.radius * 0.5);
    expect(drift.speed).toBeGreaterThan(grip.speed * 0.7);
    expect(drift.speed ** 2 / drift.radius).toBeGreaterThan(grip.speed ** 2 / grip.radius * 1.4);
  });
  it('the car slides visibly but under the slip cap', () => {
    expect(drift.slipDeg).toBeGreaterThan(3);
    expect(drift.slipDeg).toBeLessThan((DRIFT.scout.maxSlip * 180) / Math.PI);
  });
  it('a Relay drift keeps its speed where gripping the same corner stalls it', () => {
    const g = steadyCircle('relay', 18);
    const d = steadyCircle('relay', 18, { handbrakeFor: 0.45 });
    expect(d.driftSeconds).toBeGreaterThan(3);
    expect(d.speed).toBeGreaterThan(g.speed);
  });
});

describe('the drift rules', () => {
  const input = (o: Partial<DriftInput> = {}): DriftInput => ({ role: 'scout', speed: 15, slip: 0.3, steer: 1, handbrake: false, grounded: true, surfaceGrip: 1, forward: true, ...o });
  const started = (): DriftState => {
    const d = new DriftState();
    d.update(0.016, input({ handbrake: true }));
    for (let i = 0; i < 60; i++) d.update(0.016, input());
    return d;
  };
  it('turns the car the way you steer, and not at all with the wheel straight', () => {
    expect(new DriftState().update(0.016, input({ handbrake: true, steer: 1 })).turn).toBeLessThan(0); // right is clockwise: negative
    const left = new DriftState();
    left.update(0.016, input({ handbrake: true, steer: -1, slip: -0.3 }));
    expect(left.update(0.016, input({ steer: -1, slip: -0.3 })).turn).toBeGreaterThan(0);
    expect(Math.abs(started().update(0.016, input({ steer: 0 })).turn)).toBe(0);
  });
  it('the turn rate is limited by the car, and by speed so it cannot spin a nearly stopped car', () => {
    const t = DRIFT.scout;
    const fast = started().update(0.016, input({ speed: 40, slip: 0.4 }));
    expect(Math.abs(fast.turn)).toBeLessThanOrEqual(t.turnRate + 1e-9);
    const slow = started().update(0.016, input({ speed: 6, slip: 0.4 }));
    expect(Math.abs(slow.turn)).toBeLessThanOrEqual(6 / t.minRadius + 1e-9);
  });
  it('holding the wheel keeps an established drift going even when the slide has straightened', () => {
    const d = started();
    for (let i = 0; i < 120; i++) d.update(0.016, input({ slip: 0.03, steer: 0.6 }));
    expect(d.active).toBe(true);
  });
  it('letting go of the wheel (and the handbrake) ends it once it has straightened', () => {
    const d = started();
    for (let i = 0; i < 120; i++) d.update(0.016, input({ slip: 0.03, steer: STEER_HOLDS_DRIFT * 0.5 }));
    expect(d.active).toBe(false);
  });
  it('the wheel asks for a slide angle: it pushes the nose round until the slide matches, and then stops pushing', () => {
    // A right-hand drift slides to the left, which is a negative slip.
    const d = started();
    const target = -DRIFT.scout.maxSlip * 0.6;
    const shallow = d.update(0.016, input({ slip: -0.05, steer: 1 }));
    const there = d.update(0.016, input({ slip: target, steer: 1 }));
    expect(shallow.yawAccel).toBeLessThan(0); // nose rotates clockwise: more slide to the left
    expect(Math.abs(there.yawAccel)).toBeLessThan(Math.abs(shallow.yawAccel) * 0.3);
});
});
