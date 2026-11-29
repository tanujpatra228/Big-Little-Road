import { beforeAll, describe, expect, it } from 'vitest';
import { initRapier } from '../src/client/physics/world';
import { CARS } from '../src/shared/cars';
import { mapById } from '../src/shared/maps';
import { raceById } from '../src/shared/races';
import { Surface } from '../src/shared/surfaces';
import { WATER_LEVEL, generateTerrain } from '../src/shared/terrain';
import { DIRT_CIRCUIT, FORD_DROP, MUD_DROP, featureHeight, featureLength, startPath, straights, type TrackFeature } from '../src/shared/tracks';
import { runLap, type StepInfo } from './lap-sim';
import { dirtTrack } from './lap-tracks';

beforeAll(initRapier);

const features = DIRT_CIRCUIT.features!;
const path = startPath(DIRT_CIRCUIT, 2);
const jumps = features.filter((f): f is Extract<TrackFeature, { kind: 'jump' }> => f.kind === 'jump');
const gap = features.find((f): f is Extract<TrackFeature, { kind: 'gap' }> => f.kind === 'gap')!;

describe('the feature profiles', () => {
  const jump: TrackFeature = { kind: 'jump', at: 0, up: 10, top: 5, down: 10, height: 1.2 };
  it('are zero outside the feature', () => {
    for (const f of features) {
      expect(featureHeight(f, -0.1)).toBe(0);
      expect(featureHeight(f, featureLength(f) + 0.1)).toBe(0);
    }
  });
  it('a jump rises in a ramp, holds a flat top, and comes down; the ramp never dips', () => {
    let last = -1;
    for (let u = 0; u <= 10; u += 0.5) {
      const h = featureHeight(jump, u);
      expect(h).toBeGreaterThanOrEqual(last - 1e-9);
      last = h;
    }
    expect(featureHeight(jump, 10)).toBeCloseTo(1.2, 6);
    expect(featureHeight(jump, 12.5)).toBeCloseTo(1.2, 6);
    expect(featureHeight(jump, 20)).toBeCloseTo(0.6, 6); // half way down the landing slope
    expect(featureHeight(jump, 25)).toBeCloseTo(0, 6);
    expect(featureHeight(jump, 5)).toBeGreaterThan(0.4); // a straight slope, not an easing
  });
  it('mud and water are dips, the ford below the waterline and the mud above it', () => {
    const mud: TrackFeature = { kind: 'mud', at: 0, length: 26 };
    const ford: TrackFeature = { kind: 'water', at: 0, length: 22 };
    expect(featureHeight(mud, 13)).toBeCloseTo(-MUD_DROP, 6);
    expect(0.2 + featureHeight(ford, 11)).toBeLessThan(WATER_LEVEL);
    expect(0.2 + featureHeight(mud, 13)).toBeGreaterThan(WATER_LEVEL + 0.3);
    expect(FORD_DROP).toBeGreaterThan(1.4);
  });
  it('the gap has a ramp in the lane and the ford outside it, and the lane ends at the road on the far bank', () => {
    const lane = (u: number) => featureHeight(gap, u, 0);
    const side = (u: number) => featureHeight(gap, u, 7);
    expect(lane(gap.up - 0.5)).toBeGreaterThan(1.2); // up the ramp
    expect(side(gap.up - 0.5)).toBeLessThan(0); // beside it, still the ford
    expect(lane(gap.up + gap.pit / 2)).toBeCloseTo(-FORD_DROP, 2); // the pit is as deep as the ford
    expect(lane(featureLength(gap) - 0.2)).toBeGreaterThan(-0.2); // the bank is back at the road
  });
});

describe('the Dirt Circuit layout', () => {
  it('is a loop of 1.5 to 1.65 km', () => {
    expect(path.length).toBeGreaterThan(1500);
    expect(path.length).toBeLessThan(1650);
  });
  it('has its features in order, clear of each other, and each on a straight', () => {
    const straightZones = straights(path, 90, 0.004, 4);
    let end = 0;
    for (const f of features) {
      expect(f.at).toBeGreaterThan(end + 20);
      end = f.at + featureLength(f);
      // A zone that wraps past the start line has a > b: it covers a..lap length and 0..b.
      const inside = straightZones.some(([a, b]) => (a <= b ? f.at >= a - 1 && end <= b + 1 : end <= b + 1 || f.at >= a - 1));
      expect(inside, `${f.kind} at ${f.at}`).toBe(true);
    }
    expect(end).toBeLessThan(path.length);
  });
  it('gives the gap jump a run-up of at least 100 m', () => {
    const z = straights(path, 90, 0.004, 4).find(([a, b]) => gap.at >= a && gap.at <= b)!;
    expect(gap.at - z[0]).toBeGreaterThanOrEqual(100);
  });
});

describe('the Dirt Circuit ground', () => {
  const map = mapById('dirt')!;
  const terrain = generateTerrain(map.seed, map);
  const at = (s: number, lateral = 0) => {
    const p = path.pts[Math.round(s / path.spacing)]!;
    const x = p.x + p.hz * lateral;
    const z = p.z - p.hx * lateral;
    return { x, z, h: terrain.heightAt(x, z), surface: terrain.surfaceAt(x, z) };
  };
  it('is dirt on the road away from the features', () => {
    for (const s of [20, 300, 600, 1000, 1500]) expect(at(s).surface).toBe(Surface.Dirt);
  });
  it('is mud in the mud pit and water in the ford', () => {
    const mud = features.find((f) => f.kind === 'mud')!;
    const ford = features.find((f) => f.kind === 'water')!;
    expect(at(mud.at + 13).surface).toBe(Surface.Mud);
    expect(at(mud.at + 13, 9).surface).toBe(Surface.Mud); // wide: the grass beside it is no way round
    expect(at(ford.at + 11).surface).toBe(Surface.Water);
    expect(at(ford.at + 11, 9).surface).toBe(Surface.Water);
  });
  it('has the table jump up at its height, and flat road after it', () => {
    const j = jumps[0]!;
    expect(at(j.at + j.up + 1).h).toBeCloseTo(0.2 + j.height, 1);
    expect(at(j.at + featureLength(j) + 6).h).toBeCloseTo(0.2, 1);
  });
  it('has the gap: a lane ramp over water, and plain ford beside it', () => {
    expect(at(gap.at + gap.up - 1).h).toBeGreaterThan(1.2);
    expect(at(gap.at + gap.up + 12).surface).toBe(Surface.Water);
    expect(at(gap.at + gap.up + 12).h).toBeLessThan(WATER_LEVEL);
  });
  it('has a gate on the road at least every 60 m, and the race is on this map', () => {
    const def = raceById('dirt')!;
    expect(def.map).toBe('dirt');
    for (let i = 0; i < def.gates.length; i++) {
      const a = def.gates[i]!;
      const b = def.gates[(i + 1) % def.gates.length]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(60);
    }
  });
});

/** Drives a car at a speed over a stretch and returns how it landed. */
function trial(role: 'scout' | 'relay' | 'hauler' | 'f1', f: TrackFeature, frac: number, boost = false) {
  const tr = dirtTrack(role);
  const end = f.at + featureLength(f) + 40;
  if (boost) tr.boostZones = [[f.at - 95, f.at + 5]];
  let maxTilt = 0;
  let late = 0;
  let minY = 99;
  const r = runLap(tr, role, { aLat: 14, startS: f.at - 95, endS: end, startSpeed: CARS[role].topSpeed * frac, holdSpeed: 80, policy: boost ? 'boost' : 'plain', maxSeconds: 40, onStep: (i: StepInfo) => {
    if (i.s > f.at) maxTilt = Math.max(maxTilt, i.tilt);
    if (i.s > f.at + featureLength(f) + 15) late = Math.max(late, i.tilt);
    if (i.s > f.at + 14 && i.s < f.at + featureLength(f)) minY = Math.min(minY, i.y);
  } });
  return { r, maxTilt, late, minY };
}

describe('every car lands the jumps on its wheels, at a slow, a normal and a fast approach', () => {
  for (const role of ['scout', 'relay', 'hauler'] as const) {
    for (const [i, f] of jumps.entries()) {
      it(`${role} on jump ${i + 1}`, () => {
        for (const frac of [0.6, 1.0, 1.3]) {
          const t = trial(role, f, frac);
          expect(t.r.flipped, `${role} ${frac}`).toBe(false);
          expect(t.maxTilt, `${role} ${frac} tilt`).toBeLessThan(45);
          expect(t.late, `${role} ${frac} after`).toBeLessThan(20);
        }
      }, 120000);
    }
  }
});

describe('the gap jump is a boost-only shortcut', () => {
  it('a boosted Scout flies it', () => {
    expect(trial('scout', gap, 0.9, true).minY).toBeGreaterThan(-0.6);
  }, 120000);
  it('a Scout without a boost drops into the water', () => {
    expect(trial('scout', gap, 0.9, false).minY).toBeLessThan(-0.9);
  }, 120000);
  it('a Hauler cannot clear it even with a boost', () => {
    expect(trial('hauler', gap, 0.9, true).minY).toBeLessThan(-0.9);
  }, 120000);
  it('a boosted Relay cannot clear it, and an F1 clears it even without a boost', () => {
    expect(trial('relay', gap, 0.9, true).minY).toBeLessThan(-0.9);
    expect(trial('f1', gap, 0.9, false).minY).toBeGreaterThan(-0.6);
  }, 120000);
  it('a car that falls in is not stuck: it drives out the far side', () => {
    const t = trial('hauler', gap, 0.9, false);
    expect(t.r.time).not.toBeNull();
  }, 120000);
});
