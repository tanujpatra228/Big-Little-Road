import { describe, expect, it } from 'vitest';
import { CRATER_MAP, MAPS, mapById } from '../src/shared/maps';
import { CRATER_RUN, TRACKS, featureLength, startPath, trackById } from '../src/shared/tracks';
import { generateTerrain, moonCraters } from '../src/shared/terrain';
import { RACES, classFactor, gridSlot, raceById, racesOn } from '../src/shared/races';
import { LUNAR_GRAVITY } from '../src/shared/lunar-cars';
import { Surface } from '../src/shared/surfaces';
import { TrackField } from '../src/shared/tracks';

const path = startPath(CRATER_RUN, 2);
const field = new TrackField(path);
const terrain = generateTerrain(CRATER_MAP.seed, CRATER_MAP);

describe('the Crater Run map', () => {
  it('is a lunar map with a track, in the map list, and the plain Moon still has none', () => {
    expect(MAPS).toContain(CRATER_MAP);
    expect(mapById('crater-run')).toBe(CRATER_MAP);
    expect(CRATER_MAP.lunar).toBe(true);
    expect(CRATER_MAP.track).toBe('crater-run');
    expect(trackById('crater-run')).toBe(CRATER_RUN);
    expect(TRACKS).toContain(CRATER_RUN);
    expect(mapById('moon')!.track).toBeUndefined();
  });

  it('has lunar gravity and a wall round the edge, like the Moon', () => {
    expect(terrain.gravity).toBe(LUNAR_GRAVITY);
    expect(terrain.lunar).toBe(true);
    expect(terrain.fenced).toBe(true);
  });
});

describe('the Crater Run track', () => {
  it('is a 1.4 to 1.7 km loop that fits inside the map with room for the wall', () => {
    expect(path.length).toBeGreaterThan(1400);
    expect(path.length).toBeLessThan(1700);
    for (const p of path.pts) expect(Math.max(Math.abs(p.x), Math.abs(p.z)) + CRATER_RUN.width / 2).toBeLessThan(CRATER_MAP.size / 2 - 12);
  });

  it('has every feature inside the lap, on a straight, and none overlapping another', () => {
    const fs = [...(CRATER_RUN.features ?? [])].sort((a, b) => a.at - b.at);
    expect(fs.length).toBe(3);
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]!;
      expect(f.at).toBeGreaterThan(40);
      expect(f.at + featureLength(f)).toBeLessThan(path.length - 40);
      if (i > 0) expect(f.at).toBeGreaterThan(fs[i - 1]!.at + featureLength(fs[i - 1]!) + 40);
      // Straight: the road does not bend (a radius of 160 m or wider) over the feature itself.
      for (const p of path.pts) if (p.s > f.at && p.s < f.at + featureLength(f)) expect(p.k).toBeLessThan(0.006);
    }
  });

  it('is flat packed regolith at one level, with the line and the pit on it', () => {
    const plain = path.pts.filter((p) => !(CRATER_RUN.features ?? []).some((f) => p.s > f.at - 10 && p.s < f.at + featureLength(f) + 10));
    for (const p of plain) {
      expect(terrain.surfaceAt(p.x, p.z)).toBe(Surface.Regolith);
      expect(Math.abs(terrain.heightAt(p.x, p.z) - 0.2)).toBeLessThan(0.08);
    }
  });

  it('puts its own crater in the road: a dip well below the road level, and jumps above it', () => {
    const at = (s: number): { x: number; z: number } => path.pts[Math.round(s / path.spacing)]!;
    const dip = CRATER_RUN.features!.find((f) => f.kind === 'dip')!;
    const mid = at(dip.at + featureLength(dip) / 2);
    expect(terrain.heightAt(mid.x, mid.z)).toBeLessThan(0.2 - 1);
    const jump = CRATER_RUN.features!.find((f) => f.kind === 'jump')!;
    const top = at(jump.at + 14);
    expect(terrain.heightAt(top.x, top.z)).toBeGreaterThan(0.2 + 0.3);
  });

  it('has no random crater on the road, and the landing pad rule does not apply', () => {
    const craters = moonCraters(CRATER_MAP.seed, CRATER_MAP);
    expect(craters.length).toBeGreaterThan(5);
    for (const c of craters) expect(field.nearest(c.x, c.z, c.r * 2.4 + CRATER_RUN.width / 2 + 8)).toBeNull();
    // The plain Moon still keeps its pad free instead.
    const moon = mapById('moon')!;
    for (const c of moonCraters(moon.seed, moon)) expect(Math.hypot(c.x - moon.spawn.x, c.z - moon.spawn.z)).toBeGreaterThanOrEqual(c.r + 48);
  });

  it('is the same terrain every time', () => {
    const again = generateTerrain(CRATER_MAP.seed, CRATER_MAP);
    expect(Array.from(again.heights)).toEqual(Array.from(terrain.heights));
  });
});

describe('the Crater Run race', () => {
  const def = raceById('crater-run')!;
  it('is on its own map, three laps, with a gate every 50 m and the start on the line', () => {
    expect(racesOn('crater-run')).toEqual([def]);
    expect(RACES).toContain(def);
    expect(def.laps).toBe(3);
    expect(def.gates.length).toBe(Math.round(path.length / 50));
    expect(def.pit).toBeDefined();
  });

  it('puts the grid on the road, facing along it', () => {
    for (let slot = 0; slot < 4; slot++) {
      const g = gridSlot(def, slot);
      const near = field.nearest(g.x, g.z, 20);
      expect(near, `slot ${slot}`).not.toBeNull();
      expect(near!.dist).toBeLessThan(CRATER_RUN.width / 2);
    }
  });

  it('has a par for every rover, in the order the rovers earned, and class factors that scale to the Scout', () => {
    expect(classFactor(def, 'scout')).toBe(1);
    expect(def.lapPar.f1).toBeLessThan(def.lapPar.scout);
    expect(def.lapPar.scout).toBeLessThan(def.lapPar.relay);
    expect(def.lapPar.relay).toBeLessThan(def.lapPar.hauler);
  });
});
