import { describe, expect, it } from 'vitest';
import { SPEEDWAY, TRACKS, TrackField, corners, pitBox, startPath, straights, trackById, trackPath } from '../src/shared/tracks';
import { MAPS, mapById } from '../src/shared/maps';
import { generateTerrain } from '../src/shared/terrain';
import { Surface } from '../src/shared/surfaces';
import { RACES, gridSlot, lapLength, raceById, racesOn } from '../src/shared/races';
import { BOOST_MIN_STRAIGHT } from './lap-tracks';

const path = startPath(SPEEDWAY, 2);

describe('the Speedway layout', () => {
  it('is a closed loop of 1.5 to 1.65 km', () => {
    expect(path.length).toBeGreaterThan(1500);
    expect(path.length).toBeLessThan(1650);
    const a = path.pts[0]!;
    const z = path.pts[path.pts.length - 1]!;
    expect(Math.hypot(a.x - z.x, a.z - z.z)).toBeLessThan(path.spacing * 1.6); // the loop closes
  });
  it('has five straights long enough for a Scout boost (150 m)', () => {
    expect(straights(path, BOOST_MIN_STRAIGHT.scout)).toHaveLength(5);
  });
  it('has corners, none tighter than a 28 m radius (the cars grip, but not unboundedly)', () => {
    expect(corners(path).length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...path.pts.map((p) => p.k))).toBeLessThan(1 / 28);
  });
  it('keeps its separate stretches at least 60 m apart, so a car on one is never next to another', () => {
    let clear = Infinity;
    for (let i = 0; i < path.pts.length; i += 3) {
      for (let j = i + 1; j < path.pts.length; j += 3) {
        const ds = Math.min(Math.abs(path.pts[j]!.s - path.pts[i]!.s), path.length - Math.abs(path.pts[j]!.s - path.pts[i]!.s));
        if (ds > 120) clear = Math.min(clear, Math.hypot(path.pts[i]!.x - path.pts[j]!.x, path.pts[i]!.z - path.pts[j]!.z));
      }
    }
    expect(clear).toBeGreaterThan(60);
  });
  it('fits its map, with room for the road and the verge', () => {
    const map = mapById('speedway')!;
    for (const p of path.pts) expect(Math.max(Math.abs(p.x), Math.abs(p.z)) + SPEEDWAY.width / 2 + 10).toBeLessThan(map.size / 2 - 10);
  });
  it('starts on a straight, heading along it, at the start line', () => {
    const p = path.pts[0]!;
    expect(Math.hypot(p.x - SPEEDWAY.start.x, p.z - SPEEDWAY.start.z)).toBeLessThan(2);
    expect(p.k).toBeLessThan(0.003);
    expect(Math.hypot(p.hx, p.hz)).toBeCloseTo(1, 6);
  });
  it('the registry finds it', () => {
    expect(trackById('speedway')).toBe(SPEEDWAY);
    expect(trackById('nope')).toBeUndefined();
    expect(TRACKS.length).toBeGreaterThan(0);
  });
});

describe('the track field', () => {
  const field = new TrackField(trackPath(SPEEDWAY, 2));
  it('is on the road at the centreline and off it beside', () => {
    const p = path.pts[100]!;
    expect(field.nearest(p.x, p.z)!.dist).toBeLessThan(1.1);
    expect(field.nearest(p.x - p.hz * 10, p.z + p.hx * 10)!.dist).toBeGreaterThan(8.5);
  });
  it('says which side of the road a point is on', () => {
    const p = path.pts[100]!;
    const left = field.nearest(p.x + p.hz * 5, p.z - p.hx * 5)!;
    const right = field.nearest(p.x - p.hz * 5, p.z + p.hx * 5)!;
    expect(left.side).toBeGreaterThan(0);
    expect(right.side).toBeLessThan(0);
  });
  it('knows nothing of a point far from the road', () => {
    expect(field.nearest(5000, 5000, 60)).toBeNull();
  });
});

describe('the Speedway ground', () => {
  const map = mapById('speedway')!;
  const t0 = performance.now();
  const terrain = generateTerrain(map.seed, map);
  const ms = performance.now() - t0;
  it('builds in under 3 s', () => {
    expect(ms).toBeLessThan(3000);
  });
  it('is tarmac on the road and grass off it, with the road flat', () => {
    for (let i = 0; i < path.pts.length; i += 20) {
      const p = path.pts[i]!;
      expect(terrain.surfaceAt(p.x, p.z)).toBe(Surface.Tarmac);
      expect(Math.abs(terrain.heightAt(p.x, p.z) - 0.2)).toBeLessThan(0.05);
      expect(terrain.surfaceAt(p.x - p.hz * 14, p.z + p.hx * 14)).toBe(Surface.Grass);
    }
  });
  it('is deterministic', () => {
    const again = generateTerrain(map.seed, map);
    expect(Array.from(again.heights.slice(1000, 1050))).toEqual(Array.from(terrain.heights.slice(1000, 1050)));
  });
  it('rises into a fence at the edge', () => {
    expect(terrain.heightAt(map.size / 2 - 2, 0)).toBeGreaterThan(5);
  });
  it('the map names a track that exists', () => {
    for (const m of MAPS) if (m.track) expect(trackById(m.track)).toBeDefined();
  });
});

describe('the Speedway race', () => {
  const def = raceById('speedway')!;
  it('is on the speedway map, with gates about 50 m apart round the whole loop', () => {
    expect(racesOn('speedway')).toContain(def);
    expect(def.map).toBe('speedway');
    const n = def.gates.length;
    expect(n).toBeGreaterThan(26);
    for (let i = 0; i < n; i++) {
      const a = def.gates[i]!;
      const b = def.gates[(i + 1) % n]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(60);
    }
    expect(lapLength(def)).toBeGreaterThan(1400);
    expect(RACES.length).toBeGreaterThan(1);
  });
  it('every gate stands on the road', () => {
    const terrain = generateTerrain(mapById('speedway')!.seed, mapById('speedway')!);
    for (const g of def.gates) expect(terrain.surfaceAt(g.x, g.z)).toBe(Surface.Tarmac);
  });
  it('the grid is on the start straight behind the line, on the road, facing the way the road goes', () => {
    const terrain = generateTerrain(mapById('speedway')!.seed, mapById('speedway')!);
    for (let i = 0; i < 4; i++) {
      const s = gridSlot(def, i);
      expect(terrain.surfaceAt(s.x, s.z)).toBe(Surface.Tarmac);
      expect(s.yaw).toBeCloseTo(def.startYaw);
      expect(s.x).toBeLessThan(def.gates[0]!.x); // behind the line: the road goes +x here
    }
    expect(Math.sin(def.startYaw)).toBeGreaterThan(0.99);
  });
  it('the spawn is on the road too, facing along it', () => {
    const map = mapById('speedway')!;
    const terrain = generateTerrain(map.seed, map);
    expect(terrain.surfaceAt(map.spawn.x, map.spawn.z)).toBe(Surface.Tarmac);
    expect(map.spawn.yaw).toBeCloseTo(def.startYaw, 3);
  });
});

describe('the pit box', () => {
  it('is on the inside verge just after the line, clear of the road and of the kerb', () => {
    const pit = pitBox(SPEEDWAY)!;
    const field = new TrackField(trackPath(SPEEDWAY, 2));
    const near = field.nearest(pit.x, pit.z)!;
    expect(near.dist).toBeGreaterThan(SPEEDWAY.width / 2 + 2.5 - 0.1);
    expect(near.dist).toBeLessThan(SPEEDWAY.width / 2 + 8);
    // On the infield side: the loop is to the right of the way of travel, so the box is to the right.
    expect(near.side).toBeLessThan(0);
    // Just after the line.
    expect(near.s).toBeGreaterThan(SPEEDWAY.pit!.ahead - 5);
  });
  it('a track with no pit has none', () => {
    expect(pitBox({ ...SPEEDWAY, pit: undefined })).toBeNull();
  });
});
