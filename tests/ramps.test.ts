/**
 * The track editor's jumps and ramps, driven in real physics: each one on a long straight drawn road, its own terrain,
 * every car at a slow, a normal and a fast approach. Every ramp is landed on four wheels and the car drives on.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRapier } from '../src/client/physics/world';
import { CARS, type CarRole } from '../src/shared/cars';
import { LUNAR_CARS } from '../src/shared/lunar-cars';
import { CUSTOM_MAP } from '../src/shared/maps';
import { generateTerrain } from '../src/shared/terrain';
import { THEMES, buildTrack, featureFor, type FeatureSticker, type Theme } from '../src/shared/track-build';
import { featureLength, registerTrack, startPath, unregisterTrack, type TrackFeature } from '../src/shared/tracks';
import { runLap, type SimTrack, type StepInfo } from './lap-sim';

beforeAll(initRapier);

const AT = 180;
const ids: string[] = [];
afterAll(() => ids.forEach(unregisterTrack));

/** A 460 m straight with one sticker on it, as the editor would build it, and the terrain under it. */
function rampTrack(theme: Theme, sticker: FeatureSticker): { track: SimTrack; f: TrackFeature } {
  const stroke: Array<[number, number]> = [];
  for (let x = -230; x <= 230; x += 3) stroke.push([x, 0]);
  const id = `ramp-${theme}-${sticker}`;
  const built = buildTrack({ v: 1, name: id, theme, stroke, stickers: [{ kind: 'feature', feature: sticker, at: AT }] }, id);
  if (!built.ok) throw new Error(built.message);
  expect(built.warnings).toEqual([]);
  registerTrack(built.track);
  ids.push(id);
  const map = { ...CUSTOM_MAP, track: id, lunar: theme === 'moon' };
  const path = startPath(built.track, 2);
  const f = built.track.features![0]!;
  return {
    f,
    track: { name: id, terrain: generateTerrain(map.seed, map), path, halfWidth: built.track.width / 2, boostZones: [], driftZones: [], ...(theme === 'moon' ? { fleet: LUNAR_CARS } : {}) },
  };
}

function trial(t: { track: SimTrack; f: TrackFeature }, role: CarRole, frac: number) {
  const { track, f } = t;
  const spec = track.fleet?.[role] ?? CARS[role];
  const len = featureLength(f);
  let maxTilt = 0;
  let late = 0;
  let top = -99;
  const r = runLap(track, role, {
    aLat: 14,
    startS: Math.max(5, f.at - 90),
    endS: f.at + len + 45,
    startSpeed: spec.topSpeed * frac,
    holdSpeed: spec.topSpeed * frac,
    maxSeconds: 60,
    onStep: (i: StepInfo) => {
      if (i.s > f.at) maxTilt = Math.max(maxTilt, i.tilt);
      if (i.s > f.at + len + 20) late = Math.max(late, i.tilt);
      if (i.s > f.at && i.s < f.at + len + 20) top = Math.max(top, i.y);
    },
  });
  return { r, maxTilt, late, top };
}

const ROLES: readonly CarRole[] = ['scout', 'relay', 'hauler', 'f1'];
const SPEEDS = [0.5, 0.8, 1.0];

for (const theme of ['field', 'moon'] as const) {
  describe(`${theme}: every car lands every jump on its wheels and drives on`, () => {
    for (const sticker of THEMES[theme].features) {
      const shape = featureFor(theme, sticker, 0);
      if (shape.kind !== 'jump' && shape.kind !== 'double' && shape.kind !== 'whoops') continue;
      it(sticker, () => {
        const t = rampTrack(theme, sticker);
        for (const role of ROLES) {
          for (const frac of SPEEDS) {
            const res = trial(t, role, frac);
            const tag = `${theme} ${sticker} ${role} ${frac}`;
            expect(res.r.flipped, tag).toBe(false);
            expect(res.maxTilt, `${tag} tilt`).toBeLessThan(60);
            expect(res.late, `${tag} after`).toBeLessThan(20);
          }
        }
      }, 600000);
    }
  });
}

describe('the sizes are what they say', () => {
  const height = (theme: Theme, s: FeatureSticker): number => {
    const f = featureFor(theme, s, 0);
    return 'height' in f ? f.height : 0;
  };
  it('small, big and mega jumps go up in height on both themes, and the Moon ones are lower', () => {
    for (const theme of ['field', 'moon'] as const) {
      expect(height(theme, 'table')).toBeGreaterThan(height(theme, 'jump') * 1.5);
      expect(height(theme, 'mega')).toBeGreaterThan(height(theme, 'table') * 1.5);
    }
    for (const s of ['jump', 'table', 'mega', 'kicker', 'launch', 'stepup', 'double'] as const) expect(height('moon', s)).toBeLessThan(height('field', s));
  });

  it('a big jump sends a car higher than a small one', () => {
    const small = trial(rampTrack('field', 'jump'), 'scout', 1.0).top;
    const mega = trial(rampTrack('field', 'mega'), 'scout', 1.0).top;
    expect(mega).toBeGreaterThan(small + 1.5);
  }, 120000);
});
