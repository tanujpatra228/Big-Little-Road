import { describe, expect, it } from 'vitest';
import { PIT_COOLDOWN_MS, PIT_SECONDS, PitTimer, inPitBox } from '../src/shared/pit';
import { SPEEDWAY, pitBox } from '../src/shared/tracks';

const pit = pitBox(SPEEDWAY)!;

describe('the pit box', () => {
  it('contains its centre and not a point just outside either way', () => {
    expect(inPitBox(pit, pit.x, pit.z)).toBe(true);
    const fx = Math.sin(pit.yaw);
    const fz = Math.cos(pit.yaw);
    expect(inPitBox(pit, pit.x + fx * (pit.length / 2 - 0.2), pit.z + fz * (pit.length / 2 - 0.2))).toBe(true);
    expect(inPitBox(pit, pit.x + fx * (pit.length / 2 + 0.5), pit.z + fz * (pit.length / 2 + 0.5))).toBe(false);
    expect(inPitBox(pit, pit.x - fz * (pit.width / 2 + 0.5), pit.z + fx * (pit.width / 2 + 0.5))).toBe(false);
  });
  it('is not the road: the middle of the road is outside it', () => {
    expect(inPitBox(pit, pit.x, pit.z - 12)).toBe(false);
  });
});

describe('the pit stop clock', () => {
  const run = (t: PitTimer, inside: boolean, speed: number, seconds: number, startMs = 0, dt = 0.1): boolean => {
    let done = false;
    for (let s = 0; s < seconds; s += dt) done = t.update(inside, speed, dt, startMs + s * 1000) || done;
    return done;
  };
  it('completes after sitting still in the box for the time, and not before', () => {
    expect(run(new PitTimer(), true, 0, PIT_SECONDS - 0.3)).toBe(false);
    expect(run(new PitTimer(), true, 0, PIT_SECONDS + 0.3)).toBe(true);
  });
  it('driving through at speed does not count, and moving restarts the count', () => {
    expect(run(new PitTimer(), true, 12, 6)).toBe(false);
    const t = new PitTimer();
    run(t, true, 0, 1.5);
    t.update(true, 8, 0.1, 2000); // a burst of movement
    expect(t.dwell).toBe(0);
    expect(run(t, true, 0, 1.5, 2100)).toBe(false);
  });
  it('leaving the box restarts the count', () => {
    const t = new PitTimer();
    run(t, true, 0, 1.5);
    t.update(false, 0, 0.1, 1600);
    expect(t.dwell).toBe(0);
  });
  it('a second stop only counts after the cooldown', () => {
    const t = new PitTimer();
    expect(run(t, true, 0, PIT_SECONDS + 0.3)).toBe(true);
    expect(run(t, true, 0, PIT_SECONDS + 0.3, 3000)).toBe(false); // too soon
    expect(run(t, true, 0, PIT_SECONDS + 0.3, PIT_COOLDOWN_MS + 3000)).toBe(true);
  });
  it('a slow frame rate takes longer in real time but the game time is what counts', () => {
    // 5 frames per second, 0.2 s each: still 2 s of game time to fill
    expect(run(new PitTimer(), true, 0, PIT_SECONDS - 0.2, 0, 0.2)).toBe(false);
    expect(run(new PitTimer(), true, 0, PIT_SECONDS + 0.2, 0, 0.2)).toBe(true);
  });
});
