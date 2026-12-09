import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier } from '../src/client/physics/world';
import { Surface } from '../src/shared/surfaces';
import { flatTerrain } from './flat-world';
import { closedPath, lineArcLine, runLap, speedProfile, straightZones, type SimTrack } from './lap-sim';
import { BOOST_MIN_STRAIGHT, cornerZones, craterTrack, dirtTrack, forestTrack, provingLoop, rallyTrack, referenceCircuit, speedwayTrack } from './lap-tracks';
import { raceById } from '../src/shared/races';

beforeAll(initRapier);

describe('paths', () => {
  it('the reference stadium is a closed loop of about 980 m with two long straights and two ends', () => {
    const t = referenceCircuit('scout');
    expect(t.path.closed).toBe(true);
    expect(t.path.length).toBeGreaterThan(930);
    expect(t.path.length).toBeLessThan(1030);
    expect(t.boostZones).toHaveLength(2);
    for (const [a, b] of t.boostZones) expect(b - a).toBeGreaterThan(BOOST_MIN_STRAIGHT.scout);
    expect(t.driftZones).toHaveLength(2);
  });
  it('curvature is about one over the radius in the ends and about nothing on the straights', () => {
    const t = referenceCircuit('scout');
    const ends = t.path.pts.filter((p) => Math.abs(p.z) > 160);
    const mid = ends.filter((p) => Math.abs(p.x) < 20);
    for (const p of mid) expect(p.k).toBeGreaterThan(0.012);
    expect(Math.max(...mid.map((p) => p.k))).toBeLessThan(0.025);
    for (const p of t.path.pts.filter((q) => Math.abs(q.z) < 100)) expect(p.k).toBeLessThan(0.003);
  });
  it('a line, an arc and a line has the right length and radius, and a positive angle turns toward +x', () => {
    const p = lineArcLine(0, 0, 50, 30, Math.PI / 2, 50);
    expect(p.length).toBeGreaterThan(50 + 47 + 49);
    expect(p.length).toBeLessThan(50 + 48 + 51 + 1);
    const arc = p.pts.filter((q) => q.s > 60 && q.s < 90);
    for (const q of arc) expect(q.k).toBeCloseTo(1 / 30, 2);
    const end = p.pts[p.pts.length - 1]!;
    expect(end.x).toBeGreaterThan(70); // 30 m radius and 50 m after it: it turned toward +x
    expect(lineArcLine(0, 0, 50, 30, -Math.PI / 2, 50).pts.at(-1)!.x).toBeLessThan(-70);
  });
  it('finds only the straights that are long enough, kept clear of the corners', () => {
    const t = referenceCircuit('scout');
    expect(straightZones(t.path, 400)).toHaveLength(0);
    const zs = straightZones(t.path, 100);
    expect(zs).toHaveLength(2);
    expect(cornerZones(t.path)).toHaveLength(2);
    for (const [a, b] of zs) for (const [c, d] of cornerZones(t.path)) expect(b <= c || d <= a).toBe(true);
  });
});

describe('the speed profile', () => {
  it('slows for a corner, and starts braking early enough', () => {
    const p = lineArcLine(0, 0, 200, 20, Math.PI / 2, 100);
    const v = speedProfile(p, 40, 8, 8);
    const cornerV = Math.sqrt(8 * 20);
    expect(Math.min(...v)).toBeCloseTo(cornerV, 0);
    // Before the corner, the plan never asks for more than can be braked from.
    const arcStart = 200;
    for (let i = 0; i < arcStart; i++) {
      const d = arcStart - i;
      expect(v[i]!).toBeLessThanOrEqual(Math.sqrt(cornerV * cornerV + 2 * 8 * (d + 6)) + 0.5);
    }
    expect(v[0]!).toBeGreaterThan(cornerV);
  });
});

describe('the driver on real physics', () => {
  const corner = (): SimTrack => ({ name: 'corner', terrain: flatTerrain(Surface.Patio, 600), path: lineArcLine(0, -200, 90, 40, Math.PI / 2, 90), halfWidth: 6, boostZones: [], driftZones: [] });
  it('a Scout drives a corner from the start and finishes within the corridor, upright', () => {
    const r = runLap(corner(), 'scout', { aLat: 8 });
    expect(r.time).not.toBeNull();
    expect(r.flipped).toBe(false);
    expect(r.maxOff).toBeLessThan(6);
  }, 60000);
  it('is deterministic: the same lap twice gives the same time', () => {
    const a = runLap(corner(), 'relay', { aLat: 8 });
    const b = runLap(corner(), 'relay', { aLat: 8 });
    expect(a.time).toBe(b.time);
  }, 60000);
  it('the cars rank on the straight and the corner as their top speeds say: Scout, then Relay, then Hauler', () => {
    const t = corner();
    const s = runLap(t, 'scout', { aLat: 8 }).time!;
    const r = runLap(t, 'relay', { aLat: 8 }).time!;
    const h = runLap(t, 'hauler', { aLat: 8 }).time!;
    expect(s).toBeLessThan(r);
    expect(r).toBeLessThan(h);
  }, 120000);
});

describe('what boost buys on a straight', () => {
  const straight = (zones: Array<[number, number]>): SimTrack => ({ name: 'straight', terrain: flatTerrain(Surface.Patio, 800), path: lineArcLine(0, -300, 600, 50, 0, 0), halfWidth: 6, boostZones: zones, driftZones: [] });
  it('a Scout on a 600 m straight is faster with a boost than without, and used about one tank', () => {
    const plain = runLap(straight([]), 'scout', { aLat: 8, policy: 'plain', startSpeed: 18 });
    const boost = runLap(straight([[10, 560]]), 'scout', { aLat: 8, policy: 'boost', startSpeed: 18 });
    expect(plain.time).not.toBeNull();
    expect(boost.time).not.toBeNull();
    expect(boost.time!).toBeLessThan(plain.time! - 0.5);
    expect(boost.boostSeconds).toBeGreaterThan(3.5); // a whole tank went into it
  }, 120000);
});

describe('the par times of the Proving Loop', () => {
  // The aLat each class's best plain lap was found at (LAPSIM=1 npx vitest run tests/lap-report.test.ts).
  const ALAT = { scout: 33.8, relay: 30.0, hauler: 18.0, f1: 10.3 } as const;
  const def = raceById('proving-loop')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role}'s plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(provingLoop(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 300 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(r.maxOff).toBeLessThan(14);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 120000);
  }
});

describe('the par times of the Speedway', () => {
  const ALAT = { scout: 30.0, relay: 26.0, hauler: 18.0, f1: 10.5 } as const;
  const def = raceById('speedway')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role}'s plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(speedwayTrack(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 300 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(r.maxOff).toBeLessThan(7);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 120000);
  }
  it('boost on the five straights is worth 3 to 8% of a Scout lap (the plan wanted at least 4%)', () => {
    const t = speedwayTrack('scout');
    const plain = runLap(t, 'scout', { policy: 'plain', aLat: ALAT.scout }).time!;
    const boost = runLap(t, 'scout', { policy: 'boost', aLat: ALAT.scout }).time!;
    const gain = (plain - boost) / plain;
    expect(gain).toBeGreaterThan(0.03);
    expect(gain).toBeLessThan(0.08);
  }, 120000);
});

describe('the par times of Forest Trails', () => {
  const ALAT = { scout: 26.0, relay: 26.0, hauler: 18.0, f1: 8.5 } as const;
  const def = raceById('forest')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role}'s plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(forestTrack(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 400 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(r.maxOff).toBeLessThan(4.5);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 180000);
  }
});

describe('the par times of the Dirt Circuit', () => {
  const ALAT = { scout: 26.0, relay: 26.0, hauler: 18.0, f1: 10.3 } as const;
  const def = raceById('dirt')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role}'s plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(dirtTrack(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 400 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 180000);
  }
});

describe('the par times of Rally Cross', () => {
  const ALAT = { scout: 26.0, relay: 26.0, hauler: 18.0, f1: 12.0 } as const;
  const def = raceById('rally')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role}'s plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(rallyTrack(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 400 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 180000);
  }
  it('the F1 is quickest and the order is Scout, Relay, Hauler behind it, as on the other tracks', () => {
    expect(def.lapPar.f1).toBeLessThan(def.lapPar.scout);
    expect(def.lapPar.scout).toBeLessThan(def.lapPar.relay);
    expect(def.lapPar.relay).toBeLessThan(def.lapPar.hauler);
  });
});

describe('the par times of Crater Run (the rovers, on the Moon)', () => {
  const ALAT = { scout: 18.0, relay: 18.0, hauler: 18.0, f1: 30.0 } as const;
  const def = raceById('crater-run')!;
  for (const role of ['scout', 'relay', 'hauler', 'f1'] as const) {
    it(`the ${role} rover's plain standing lap is within 2% of its recorded par`, () => {
      const r = runLap(craterTrack(role), role, { policy: 'plain', aLat: ALAT[role], maxSeconds: 300 });
      expect(r.time).not.toBeNull();
      expect(r.flipped).toBe(false);
      expect(r.maxOff).toBeLessThan(8);
      expect(Math.abs(r.time! - def.lapPar[role]) / def.lapPar[role]).toBeLessThan(0.02);
    }, 120000);
  }
});
