import { describe, expect, it } from 'vitest';
import { DRY_SAVE_EVERY, DRY_SECONDS, DrownState, REST_SECONDS, isSubmerged, type DrownInput } from '../src/shared/drown';

const wet = (over: Partial<DrownInput> = {}): DrownInput => ({ submerged: true, speed: 0, dry: false, x: 5, z: 6, yaw: 1, ...over });
const land = (over: Partial<DrownInput> = {}): DrownInput => ({ submerged: false, speed: 3, dry: true, x: 1, z: 2, yaw: 0.5, ...over });

function run(s: DrownState, secs: number, i: DrownInput, step = 0.1) {
  const events: Array<string | null> = [];
  for (let t = 0; t < secs - 1e-9; t += step) events.push(s.update(step, i));
  return events.filter(Boolean);
}

describe('submerged', () => {
  it('is when the roof is under the surface', () => {
    expect(isSubmerged(-0.5, 0.3, 0)).toBe(true);
    expect(isSubmerged(-0.2, 0.3, -0.4)).toBe(false);
    expect(isSubmerged(0.5, 0.3, 0)).toBe(false);
  });
});

describe('drowning', () => {
  it('a car that is carried through the water does not drown', () => {
    const s = new DrownState();
    expect(run(s, 5, wet({ speed: 4 }))).toEqual([]);
    expect(s.drowned).toBe(false);
  });

  it('a car that comes to rest under water drowns, once', () => {
    const s = new DrownState();
    expect(run(s, REST_SECONDS + 0.3, wet())).toEqual(['drowned']);
    expect(s.drowned).toBe(true);
    expect(run(s, 3, wet())).toEqual([]);
  });

  it('resting for a moment and then moving again resets the timer', () => {
    const s = new DrownState();
    run(s, REST_SECONDS - 0.3, wet());
    run(s, 0.2, wet({ speed: 3 }));
    expect(run(s, REST_SECONDS - 0.3, wet())).toEqual([]);
    expect(s.drowned).toBe(false);
  });

  it('has no power while submerged or drowned, even once the car is out of the water', () => {
    const s = new DrownState();
    expect(s.powered(false)).toBe(true);
    expect(s.powered(true)).toBe(false);
    run(s, 2, wet());
    expect(s.powered(false)).toBe(false); // drowned, still drying
  });

  it('revives only after DRY_SECONDS on dry ground, and the count restarts if it goes back in', () => {
    const s = new DrownState();
    run(s, 2, wet());
    run(s, DRY_SECONDS - 0.5, land({ speed: 0 }));
    expect(s.drowned).toBe(true);
    run(s, 0.3, wet());
    expect(s.dryTimer).toBe(0);
    expect(run(s, DRY_SECONDS + 0.2, land({ speed: 0 }))).toEqual(['revived']);
    expect(s.drowned).toBe(false);
  });

  it('being pulled out of the water onto the shore ends it (a winch)', () => {
    const s = new DrownState();
    run(s, 2, wet());
    // Out of the water but still on wet ground does not count as dry.
    run(s, 5, { submerged: false, speed: 2, dry: false, x: 0, z: 0, yaw: 0 });
    expect(s.drowned).toBe(true);
    expect(run(s, DRY_SECONDS + 0.2, land({ speed: 2 }))).toEqual(['revived']);
  });
});

describe('the last dry spot', () => {
  it('is noted on dry ground, not while submerged, and not while drowned', () => {
    const s = new DrownState();
    expect(s.lastDry).toBeNull();
    run(s, DRY_SAVE_EVERY + 0.2, land({ x: 10, z: 20, yaw: 2 }));
    expect(s.lastDry).toEqual({ x: 10, z: 20, yaw: 2 });
    run(s, 3, wet({ x: 30, z: 30 }));
    expect(s.lastDry).toEqual({ x: 10, z: 20, yaw: 2 });
    run(s, 1, land({ x: 40, z: 40, speed: 0 })); // drowned and drying: it does not move the spot
    expect(s.lastDry).toEqual({ x: 10, z: 20, yaw: 2 });
  });

  it('survives a reset', () => {
    const s = new DrownState();
    run(s, 1, land({ x: 3, z: 4 }));
    run(s, 2, wet());
    s.reset();
    expect(s.drowned).toBe(false);
    expect(s.lastDry).toMatchObject({ x: 3, z: 4 });
  });
});
