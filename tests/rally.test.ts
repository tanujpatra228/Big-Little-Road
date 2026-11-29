import { describe, expect, it } from 'vitest';
import { mapById } from '../src/shared/maps';
import { gridSlot, raceById, racesOn } from '../src/shared/races';
import { Surface } from '../src/shared/surfaces';
import { WATER_LEVEL, generateTerrain } from '../src/shared/terrain';
import { DIRT_CIRCUIT, RALLY_CROSS, SPEEDWAY, TrackField, featureLength, pitBox, roadSurfaceAt, startPath } from '../src/shared/tracks';

const path = startPath(RALLY_CROSS, 2);
const map = mapById('rally')!;
const terrain = generateTerrain(map.seed, map);
const at = (s: number, lateral = 0) => {
  const p = path.pts[Math.round(s / path.spacing)]!;
  const x = p.x + p.hz * lateral;
  const z = p.z - p.hx * lateral;
  return { x, z, h: terrain.heightAt(x, z), surface: terrain.surfaceAt(x, z) };
};

describe('roadSurfaceAt', () => {
  it('is tarmac by default, dirt for a dirt track, and the override inside a stretch', () => {
    expect(roadSurfaceAt(SPEEDWAY, 100)).toBe('tarmac');
    expect(roadSurfaceAt(DIRT_CIRCUIT, 100)).toBe('dirt');
    expect(roadSurfaceAt(RALLY_CROSS, 100)).toBe('tarmac');
    expect(roadSurfaceAt(RALLY_CROSS, 379.9)).toBe('tarmac');
    expect(roadSurfaceAt(RALLY_CROSS, 380)).toBe('dirt');
    expect(roadSurfaceAt(RALLY_CROSS, 1129.9)).toBe('dirt');
    expect(roadSurfaceAt(RALLY_CROSS, 1130)).toBe('tarmac');
  });
});

describe('the Rally Cross layout', () => {
  it('is a loop of 1.6 to 1.75 km', () => {
    expect(path.length).toBeGreaterThan(1600);
    expect(path.length).toBeLessThan(1750);
  });
  it('is the paved start and finish with dirt in the middle: tarmac, then dirt, then tarmac again', () => {
    const kinds = [100, 250, 340, 420, 700, 1000, 1120, 1200, 1400, 1650].map((s) => roadSurfaceAt(RALLY_CROSS, s));
    expect(kinds).toEqual(['tarmac', 'tarmac', 'tarmac', 'dirt', 'dirt', 'dirt', 'dirt', 'tarmac', 'tarmac', 'tarmac']);
  });
  it('keeps every feature in the dirt, in order and clear of each other and of the seams', () => {
    let end = 380;
    for (const f of RALLY_CROSS.features!) {
      expect(f.at).toBeGreaterThan(end + 10);
      end = f.at + featureLength(f);
      expect(end).toBeLessThan(1130 - 10);
    }
  });
  it('keeps its stretches at least 60 m apart', () => {
    let clear = Infinity;
    for (let i = 0; i < path.pts.length; i += 3) {
      for (let j = i + 1; j < path.pts.length; j += 3) {
        const ds = Math.min(Math.abs(path.pts[j]!.s - path.pts[i]!.s), path.length - Math.abs(path.pts[j]!.s - path.pts[i]!.s));
        if (ds > 120) clear = Math.min(clear, Math.hypot(path.pts[i]!.x - path.pts[j]!.x, path.pts[i]!.z - path.pts[j]!.z));
      }
    }
    expect(clear).toBeGreaterThan(60);
  });
  it('fits its map', () => {
    for (const p of path.pts) expect(Math.max(Math.abs(p.x), Math.abs(p.z)) + RALLY_CROSS.width / 2 + 10).toBeLessThan(map.size / 2 - 10);
  });
});

describe('the Rally Cross ground', () => {
  it('is tarmac on the paved stretches and dirt on the dirt one, at the road centre', () => {
    for (const s of [30, 150, 260, 330, 1180, 1300, 1450, 1600]) expect(at(s).surface, `s ${s}`).toBe(Surface.Tarmac);
    for (const s of [400, 480, 560, 700, 840, 900, 1000, 1100]) {
      const g = at(s);
      expect([Surface.Dirt, Surface.Mud, Surface.Water], `s ${s}`).toContain(g.surface);
    }
  });
  it('changes at the seams, both ways', () => {
    expect(at(370).surface).toBe(Surface.Tarmac);
    expect(at(392).surface).toBe(Surface.Dirt);
    expect(at(1120).surface).toBe(Surface.Dirt);
    expect(at(1140).surface).toBe(Surface.Tarmac);
  });
  it('has the mud pit, the ford and the jump in the dirt, and none of them on the tarmac', () => {
    const mud = RALLY_CROSS.features!.find((f) => f.kind === 'mud')!;
    const ford = RALLY_CROSS.features!.find((f) => f.kind === 'water')!;
    expect(at(mud.at + 13).surface).toBe(Surface.Mud);
    expect(at(ford.at + 11).surface).toBe(Surface.Water);
    expect(at(ford.at + 11).h).toBeLessThan(WATER_LEVEL);
    const jump = RALLY_CROSS.features!.find((f) => f.kind === 'jump')!;
    expect(at(jump.at + 11).h).toBeGreaterThan(1.2);
    // The paved parts are flat and level.
    for (const s of [30, 150, 250, 1200, 1400, 1600]) expect(Math.abs(at(s).h - 0.2)).toBeLessThan(0.06);
  });
  it('builds in under 3 s', () => {
    const t0 = performance.now();
    generateTerrain(map.seed, map);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('the Rally Cross race', () => {
  const def = raceById('rally')!;
  it('is on its map with gates about 50 m apart round the lap', () => {
    expect(racesOn('rally')).toContain(def);
    for (let i = 0; i < def.gates.length; i++) {
      const a = def.gates[i]!;
      const b = def.gates[(i + 1) % def.gates.length]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(60);
    }
  });
  it('starts on the tarmac with the grid behind the line, facing along the road', () => {
    for (let i = 0; i < 4; i++) {
      const s = gridSlot(def, i);
      expect(terrain.surfaceAt(s.x, s.z)).toBe(Surface.Tarmac);
      expect(s.x).toBeLessThan(def.gates[0]!.x);
    }
    expect(terrain.surfaceAt(map.spawn.x, map.spawn.z)).toBe(Surface.Tarmac);
    expect(map.spawn.yaw).toBeCloseTo(def.startYaw, 3);
  });
  it('has a pit box on the paved start straight, clear of the road', () => {
    const pit = pitBox(RALLY_CROSS)!;
    const near = new TrackField(path).nearest(pit.x, pit.z)!;
    expect(near.dist).toBeGreaterThan(RALLY_CROSS.width / 2 + 2);
    expect(near.s).toBeLessThan(380);
    expect(def.pit).toBeDefined();
  });
});
