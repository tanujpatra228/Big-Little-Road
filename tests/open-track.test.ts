import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compileStroke, type StrokePoint } from '../src/shared/track-draw';
import { SPEEDWAY, TrackField, pathFromPoints, registerTrack, startPath, trackById, trackPath, unregisterTrack, type TrackDef } from '../src/shared/tracks';
import { SPEEDWAY_MAP, MOON_MAP, type MapDef } from '../src/shared/maps';
import { generateTerrain } from '../src/shared/terrain';
import { Surface } from '../src/shared/surfaces';
import { checkpointPose, gatesAlong, gridSlot, isSprint, lapLength, type RaceDef } from '../src/shared/races';
import { carReset, gatePassed, lastGate, scoreMs, standings, startRace, type RaceState } from '../src/shared/race-logic';
import { buildTrackDecor } from '../src/client/render/track-decor';

/** An S-shaped stroke from the west to the east of the map: about 520 m, open. */
const stroke: StrokePoint[] = Array.from({ length: 174 }, (_, i) => {
  const t = i / 173;
  return { x: -200 + t * 400, z: Math.sin(t * Math.PI * 2) * 90 };
});
const compiled = compileStroke(stroke);
if (!compiled.ok) throw new Error(compiled.message);
const drawn = compiled.track;

const SPRINT: TrackDef = { id: 'test-sprint', name: 'Test Sprint', width: 14, vertices: [], start: { x: 0, z: 0 }, drawn: { points: drawn.points, closed: drawn.closed } };
const mapOf = (base: MapDef): MapDef => ({ ...base, track: 'test-sprint' });

beforeAll(() => registerTrack(SPRINT));
afterAll(() => unregisterTrack('test-sprint'));

describe('open and closed paths from points', () => {
  it('the stroke is an open run', () => {
    expect(drawn.closed).toBe(false);
  });

  it('an open path keeps both ends and its length is the distance along it, with no stretch back to the start', () => {
    const p = pathFromPoints(drawn.points, false, 2);
    expect(p.closed).toBe(false);
    expect(p.pts[0]!.x).toBeCloseTo(drawn.points[0]!.x, 3);
    const last = p.pts[p.pts.length - 1]!;
    expect(last.x).toBeCloseTo(drawn.points[drawn.points.length - 1]!.x, 3);
    expect(p.length).toBeCloseTo(last.s, 3);
    expect(p.length).toBeGreaterThan(450);
    // The first point is not joined to the last.
    expect(Math.hypot(last.x - p.pts[0]!.x, last.z - p.pts[0]!.z)).toBeGreaterThan(300);
  });

  it('a closed path wraps, and a path can be resampled at another spacing', () => {
    const loop = compileStroke(Array.from({ length: 210 }, (_, i) => ({ x: Math.cos((i / 209) * Math.PI * 2) * 100, z: Math.sin((i / 209) * Math.PI * 2) * 100 })));
    if (!loop.ok) throw new Error(loop.message);
    const p = pathFromPoints(loop.track.points, true, 5);
    expect(p.closed).toBe(true);
    expect(p.spacing).toBe(5);
    expect(p.length).toBeGreaterThan(2 * Math.PI * 100 * 0.95);
  });

  it('a drawn track is its own path from the pen-down point (no rotation to a start line), and the built-in tracks are still loops', () => {
    const p = startPath(SPRINT, 2);
    expect(p.closed).toBe(false);
    expect(p.pts[0]!.s).toBe(0);
    expect(p.pts[0]!.x).toBeCloseTo(-200, 1);
    expect(trackPath(SPRINT).pts.length).toBe(p.pts.length);
    expect(startPath(SPEEDWAY, 2).closed).toBe(true);
  });

  it('the track field knows the start and the finish, and a point past the end is nearest the end', () => {
    const p = startPath(SPRINT, 2);
    const f = new TrackField(p);
    expect(f.nearest(-200, p.pts[0]!.z, 5)!.s).toBe(0);
    const end = p.pts[p.pts.length - 1]!;
    expect(f.nearest(end.x, end.z, 5)!.s).toBeCloseTo(p.length, 0);
    const beyond = f.nearest(end.x + 12, end.z, 30)!;
    expect(beyond.s).toBeCloseTo(p.length, 0);
    expect(beyond.dist).toBeGreaterThan(8);
  });
});

describe('the registry of tracks added while the game runs', () => {
  it('finds a registered track, never replaces a built-in one, and forgets an unregistered one', () => {
    expect(trackById('test-sprint')).toBe(SPRINT);
    expect(() => registerTrack({ ...SPRINT, id: 'speedway' })).toThrow();
    registerTrack({ ...SPRINT, id: 'test-other' });
    expect(trackById('test-other')).toBeDefined();
    unregisterTrack('test-other');
    expect(trackById('test-other')).toBeUndefined();
  });
});

describe('terrain under an open road', () => {
  for (const [name, base, surface] of [['the field', SPEEDWAY_MAP, Surface.Tarmac], ['the Moon', MOON_MAP, Surface.Regolith]] as const) {
    it(`${name}: the road is flat and made of the road surface from the first point to the last, and the ground off it is not`, () => {
      const map = mapOf(base);
      const t = generateTerrain(map.seed, map);
      const p = startPath(SPRINT, 2);
      for (let i = 0; i < p.pts.length; i += 6) {
        const q = p.pts[i]!;
        expect(t.surfaceAt(q.x, q.z)).toBe(surface);
        expect(Math.abs(t.heightAt(q.x, q.z) - 0.2)).toBeLessThan(0.1);
      }
      // Well off the road, and past the end of it, it is not road.
      const end = p.pts[p.pts.length - 1]!;
      expect(t.surfaceAt(end.x + 40, end.z)).not.toBe(Surface.Tarmac === surface ? Surface.Tarmac : Surface.Dirt);
      expect(t.surfaceAt(p.pts[0]!.x - 40, p.pts[0]!.z)).not.toBe(surface === Surface.Tarmac ? Surface.Tarmac : Surface.Dirt);
    });
  }

  it('is the same terrain every time', () => {
    const map = mapOf(SPEEDWAY_MAP);
    expect(Array.from(generateTerrain(map.seed, map).heights)).toEqual(Array.from(generateTerrain(map.seed, map).heights));
  });
});

describe('gates along an open road', () => {
  const p = startPath(SPRINT, 2);

  it('puts the first at the start and the last at the finish, about 50 m apart', () => {
    const gates = gatesAlong(p, 50, 12);
    expect(gates.length).toBe(Math.round(p.length / 50) + 1);
    expect(gates[0]!.x).toBeCloseTo(p.pts[0]!.x, 0);
    const end = p.pts[p.pts.length - 1]!;
    expect(gates[gates.length - 1]!.x).toBeCloseTo(end.x, 0);
    expect(gates[gates.length - 1]!.z).toBeCloseTo(end.z, 0);
    for (let i = 1; i < gates.length; i++) {
      const d = Math.hypot(gates[i]!.x - gates[i - 1]!.x, gates[i]!.z - gates[i - 1]!.z);
      expect(d).toBeGreaterThan(30);
      expect(d).toBeLessThan(60);
    }
  });

  it('a loop still has one gate per 50 m and none at the far end', () => {
    const loop = startPath(SPEEDWAY, 2);
    expect(gatesAlong(loop, 50, 12).length).toBe(Math.round(loop.length / 50));
  });
});

/** A sprint race on the open road, three "laps" asked for to show that it is still one run. */
const gates = gatesAlong(startPath(SPRINT, 2), 50, 12);
const def: RaceDef = {
  id: 'test-sprint',
  name: 'Test Sprint',
  blurb: '',
  map: 'speedway',
  kind: 'sprint',
  laps: 3,
  startYaw: Math.atan2(startPath(SPRINT, 2).pts[0]!.hx, startPath(SPRINT, 2).pts[0]!.hz),
  gates,
  lapPar: { scout: 40, relay: 44, hauler: 60, f1: 30 },
};
const N = gates.length;

function run(players: Array<{ id: string; role: 'scout' | 'relay' | 'hauler' | 'f1' }> = [{ id: 'a', role: 'scout' }]): RaceState {
  return startRace(def, 'class', players, 0, 'a');
}
const GO = 4000;

describe('a sprint race', () => {
  it('is a sprint, and starts every racer at gate 1', () => {
    expect(isSprint(def)).toBe(true);
    expect(run().racers[0]!.gate).toBe(1);
  });

  it('takes the gates in order, and the last one is the finish: one run, finished, even though the course asks for three laps', () => {
    let s = run();
    let t = GO + 5000;
    let finish = false;
    for (let g = 1; g < N; g++) {
      const out = gatePassed(def, s, 'a', g, t);
      expect(out.changed, `gate ${g}`).toBe(true);
      s = out.state;
      if (out.events.includes('finish')) finish = g === N - 1;
      t += 6000;
    }
    expect(finish).toBe(true);
    const r = s.racers[0]!;
    expect(r.finishedMs).not.toBeNull();
    expect(r.lap).toBe(1);
    expect(r.lapMs).toHaveLength(1);
    expect(s.finishedAt).not.toBeNull();
  });

  it('does not finish before the last gate, and gate 0 (the start) is never taken', () => {
    let s = run();
    let t = GO + 5000;
    for (let g = 1; g < N - 1; g++) {
      s = gatePassed(def, s, 'a', g, t).state;
      t += 6000;
    }
    expect(s.racers[0]!.finishedMs).toBeNull();
    expect(gatePassed(def, s, 'a', 0, t).changed).toBe(false);
    expect(gatePassed(def, s, 'a', N - 1, t).events).toContain('finish');
  });

  it('refuses a gate out of order, like a circuit', () => {
    const s = run();
    expect(gatePassed(def, s, 'a', 3, GO + 90000).changed).toBe(false);
  });

  it('is over when every racer is over the finish, and ranks them by time', () => {
    let s = run([{ id: 'a', role: 'scout' }, { id: 'b', role: 'scout' }]);
    let ta = GO + 5000;
    let tb = GO + 5000;
    for (let g = 1; g < N; g++) {
      s = gatePassed(def, s, 'a', g, ta).state;
      ta += 5000;
    }
    expect(s.finishedAt).toBeNull();
    for (let g = 1; g < N; g++) {
      s = gatePassed(def, s, 'b', g, tb).state;
      tb += 7000;
    }
    expect(s.finishedAt).not.toBeNull();
    const order = standings(def, s);
    expect(order.map((o) => o.id)).toEqual(['a', 'b']);
    expect(scoreMs(def, 'class', s.racers[0]!)).toBeLessThan(scoreMs(def, 'class', s.racers[1]!)!);
  });

  it('ranks a racer further along the road ahead of one behind it', () => {
    let s = run([{ id: 'a', role: 'scout' }, { id: 'b', role: 'scout' }]);
    s = gatePassed(def, s, 'a', 1, GO + 8000).state;
    s = gatePassed(def, s, 'a', 2, GO + 16000).state;
    s = gatePassed(def, s, 'b', 1, GO + 9000).state;
    expect(standings(def, s)[0]!.id).toBe('a');
  });

  it('a reset costs 5 s and goes back to the last gate, the start before any', () => {
    let s = run();
    s = carReset(def, s, 'a', GO + 3000).state;
    expect(s.racers[0]!.penaltyMs).toBe(5000);
    expect(lastGate(def, s.racers[0]!)).toBe(0);
    s = gatePassed(def, s, 'a', 1, GO + 20000).state;
    expect(lastGate(def, s.racers[0]!)).toBe(1);
  });

  it('puts a car reset on the last gate back on the road, facing the way it came, and the grid behind the start', () => {
    const p = checkpointPose(def, N - 1);
    const prev = gates[N - 2]!;
    expect(p.x).toBeCloseTo(gates[N - 1]!.x, 5);
    expect(p.yaw).toBeCloseTo(Math.atan2(gates[N - 1]!.x - prev.x, gates[N - 1]!.z - prev.z), 5);
    const g = gridSlot(def, 0);
    expect(Math.hypot(g.x - gates[0]!.x, g.z - gates[0]!.z)).toBeLessThan(12);
  });

  it('does not count the stretch from the finish back to the start in its length', () => {
    let sum = 0;
    for (let i = 0; i < N - 1; i++) sum += Math.hypot(gates[i + 1]!.x - gates[i]!.x, gates[i + 1]!.z - gates[i]!.z);
    expect(lapLength(def)).toBeCloseTo(sum, 5);
    expect(lapLength({ ...def, kind: 'circuit' })).toBeGreaterThan(lapLength(def) + 200);
  });
});

describe('the paint on an open road', () => {
  let pos: THREE.BufferAttribute;
  let index: THREE.BufferAttribute;
  beforeAll(() => {
    const t = generateTerrain(mapOf(SPEEDWAY_MAP).seed, mapOf(SPEEDWAY_MAP));
    const mesh = buildTrackDecor(SPRINT, t).children[0] as THREE.Mesh;
    pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    index = mesh.geometry.getIndex()!;
  });

  it('has no stripe joining the finish back to the start', () => {
    let longest = 0;
    for (let i = 0; i < index.count; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = index.getX(i + e);
        const b = index.getX(i + ((e + 1) % 3));
        longest = Math.max(longest, Math.hypot(pos.getX(a) - pos.getX(b), pos.getZ(a) - pos.getZ(b)));
      }
    }
    expect(longest).toBeLessThan(20);
  });

  it('has a chequered line at the finish as well as at the start', () => {
    const p = startPath(SPRINT, 2);
    const near = (q: { x: number; z: number }): number => {
      let n = 0;
      for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - q.x, pos.getZ(i) - q.z) < 3.5) n++;
      return n;
    };
    expect(near(p.pts[0]!)).toBeGreaterThan(20);
    expect(near(p.pts[p.pts.length - 1]!)).toBeGreaterThan(20);
  });
});
