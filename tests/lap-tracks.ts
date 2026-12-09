import { Surface } from '../src/shared/surfaces';
import { generateTerrain } from '../src/shared/terrain';
import { mapById } from '../src/shared/maps';
import { raceById } from '../src/shared/races';
import { CRATER_RUN, DIRT_CIRCUIT, FOREST_TRAILS, RALLY_CROSS, SPEEDWAY, corners, startPath, straights, type TrackDef } from '../src/shared/tracks';
import { flatTerrain } from './flat-world';
import { closedPath, straightZones, type Path, type SimTrack } from './lap-sim';
import type { CarRole } from '../src/shared/cars';
import { LUNAR_CARS } from '../src/shared/lunar-cars';

/** The boost straights a car needs (design rule 1 of the plan): long enough that a full boost pays. */
export const BOOST_MIN_STRAIGHT: Record<CarRole, number> = { scout: 150, relay: 120, hauler: 70, f1: 220 };

/** Path distances of the stretches whose curvature is over `k`: the corners. */
export function cornerZones(path: Path, minK = 0.012): Array<[number, number]> {
  const zones: Array<[number, number]> = [];
  let start = -1;
  const n = path.pts.length;
  for (let i = 0; i <= n; i++) {
    const hot = i < n && path.pts[i]!.k > minK;
    if (hot && start < 0) start = i;
    if (!hot && start >= 0) {
      const a = path.pts[start]!.s;
      const b = i < n ? path.pts[i]!.s : path.length;
      if (b - a > 20) zones.push([a, b]);
      start = -1;
    }
  }
  return zones;
}

/** A paved stadium: two 300 m straights joined by two R60 ends, a lap of about 980 m, flat, on paving. */
export function referenceCircuit(role: CarRole): SimTrack {
  const wps: Array<{ x: number; z: number }> = [];
  const R = 60;
  const half = 150;
  // Left straight going up (+z), then the top end, the right straight going down, then the bottom end.
  wps.push({ x: -R, z: -half }, { x: -R, z: 0 }, { x: -R, z: half });
  for (let a = 20; a < 180; a += 20) wps.push({ x: -R * Math.cos((a * Math.PI) / 180), z: half + R * Math.sin((a * Math.PI) / 180) });
  wps.push({ x: R, z: half }, { x: R, z: 0 }, { x: R, z: -half });
  for (let a = 20; a < 180; a += 20) wps.push({ x: R * Math.cos((a * Math.PI) / 180), z: -half - R * Math.sin((a * Math.PI) / 180) });
  const path = closedPath(wps, 2);
  return {
    name: 'Reference stadium (paved)',
    terrain: flatTerrain(Surface.Patio, 800),
    path,
    halfWidth: 7,
    boostZones: straightZones(path, BOOST_MIN_STRAIGHT[role]),
    driftZones: cornerZones(path),
  };
}

/** The Proving Loop on the real field terrain: grass, a corner of the sand and the rim of the mud. */
export function provingLoop(role: CarRole): SimTrack {
  const def = raceById('proving-loop')!;
  const map = mapById(def.map)!;
  const path = closedPath(def.gates, 2);
  return {
    name: 'Proving Loop (field)',
    terrain: generateTerrain(map.seed, map),
    path,
    halfWidth: 14,
    boostZones: straightZones(path, BOOST_MIN_STRAIGHT[role], 0.006),
    driftZones: cornerZones(path, 0.012),
  };
}

/** A built track on its real terrain, from the start line, with the boost straights and corners the track data defines. */
function builtTrack(def: TrackDef, mapId: string, name: string, role: CarRole): SimTrack {
  const map = mapById(mapId)!;
  const path = startPath(def, 2);
  return {
    name,
    terrain: generateTerrain(map.seed, map),
    path,
    halfWidth: def.width / 2,
    boostZones: straights(path, BOOST_MIN_STRAIGHT[role]),
    driftZones: corners(path),
  };
}

export const speedwayTrack = (role: CarRole): SimTrack => builtTrack(SPEEDWAY, 'speedway', 'Speedway', role);
export const dirtTrack = (role: CarRole): SimTrack => builtTrack(DIRT_CIRCUIT, 'dirt', 'Dirt Circuit', role);
export const rallyTrack = (role: CarRole): SimTrack => builtTrack(RALLY_CROSS, 'rally', 'Rally Cross', role);
export const forestTrack = (role: CarRole): SimTrack => builtTrack(FOREST_TRAILS, 'forest', 'Forest Trails', role);
export const craterTrack = (role: CarRole): SimTrack => ({ ...builtTrack(CRATER_RUN, 'crater-run', 'Crater Run', role), fleet: LUNAR_CARS });
