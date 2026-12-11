import { describe, expect, it } from 'vitest';
import { decodeGhost, encodeGhost, fmtDelta, GHOST_HZ, GhostRecorder, sampleGhost, splitDelta, type GhostPose } from '../src/shared/ghost';

const pose = (x: number, yaw = 0, v = 10): GhostPose => ({ x, y: 0.3, z: 0, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2), v, steer: 0.1, boost: x > 50 });

/** A car going +x at 10 m/s for `secs`, fed at 60 fps like the game. */
function drive(secs: number): GhostRecorder {
  const r = new GhostRecorder();
  for (let f = 0; f <= secs * 60; f++) r.add((f * 1000) / 60, pose((f * 1000) / 60 / 100));
  return r;
}

describe('ghost', () => {
  it('records at a steady rate whatever the frame rate', () => {
    const r = drive(3);
    expect(r.frameCount).toBe(3 * GHOST_HZ + 1);
    // A slow frame fills the gap with the pose it has, so time never slips.
    const s = new GhostRecorder();
    s.add(0, pose(0));
    s.add(1000, pose(10));
    expect(s.frameCount).toBe(GHOST_HZ + 1);
    // ...and each filled frame is where the car was at that tick, not where it ended up.
    expect(sampleGhost(s.finish('scout', 1000)!, 500)!.x).toBeCloseTo(5, 4);
  });

  it('replays between frames and stops at the end', () => {
    const run = drive(2).finish('scout', 2000)!;
    const p = sampleGhost(run, 1025)!;
    expect(p.x).toBeCloseTo(10.25, 1);
    expect(p.qw).toBeCloseTo(1, 5);
    expect(sampleGhost(run, -1)).toBeNull();
    expect(sampleGhost(run, 5000)).toBeNull();
  });

  it('turns the short way round between quaternions', () => {
    const r = new GhostRecorder();
    r.add(0, pose(0, 0));
    const q = pose(1, 0);
    r.add(50, { ...q, qw: -q.qw, qy: -q.qy }); // the same heading, written the other way
    const p = sampleGhost(r.finish('scout', 50)!, 25)!;
    expect(Math.abs(p.qw)).toBeCloseTo(1, 5);
  });

  it('splits read as ahead (negative) or behind', () => {
    const r = drive(1);
    r.gate(400);
    r.gate(900);
    const run = r.finish('scout', 1000)!;
    expect(run.splits).toEqual([400, 900]);
    expect(splitDelta(run, 0, 350)).toBe(-50);
    expect(splitDelta(run, 1, 1000)).toBe(100);
    expect(splitDelta(run, 2, 1000)).toBeNull();
    expect(fmtDelta(-420)).toBe('-0.42');
    expect(fmtDelta(1300)).toBe('+1.30');
  });

  it('survives being kept as text, and refuses junk', () => {
    const r = drive(2);
    r.gate(1000);
    const run = r.finish('hauler', 2000)!;
    const text = encodeGhost(run);
    expect(text.length).toBeLessThan(5000);
    const back = decodeGhost(text)!;
    expect(back.role).toBe('hauler');
    expect(back.ms).toBe(2000);
    expect(back.splits).toEqual([1000]);
    expect(Array.from(back.frames)).toEqual(Array.from(run.frames));
    expect(decodeGhost(null)).toBeNull();
    expect(decodeGhost('nope')).toBeNull();
    expect(decodeGhost(JSON.stringify({ ...JSON.parse(text), frames: 'AAAA' }))).toBeNull();
    expect(decodeGhost(JSON.stringify({ ...JSON.parse(text), ms: -1 }))).toBeNull();
  });

  it('keeps no ghost of a run past ten minutes', () => {
    const r = new GhostRecorder();
    r.add(601_000, pose(0));
    expect(r.finish('scout', 601_000)).toBeNull();
  });
});
