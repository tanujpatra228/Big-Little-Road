/**
 * Maps. The game has always had one place, the backyard, and many parts of it assume that: where the
 * cars start, where the radio base is, where the terrace and the rock field are. A map is the data that
 * says what a place is, so a second place can exist without the first one's parts being in the way.
 *
 * The backyard is the first map and is exactly what it was. The Proving Ground is a big plain field, the
 * ground the race tracks will be laid on: it proves a large map works (size, terrain detail, the bake,
 * the network's position limits) before any track is built on it.
 */

import { ARENA_SPAWN } from './arena';

export type MapId = 'backyard' | 'field' | 'speedway' | 'dirt' | 'rally' | 'moon' | 'crater-run' | 'forest' | 'arena' | 'custom';

export interface MapFeatures {
  /** The terrace platform and its goal. */
  terrace: boolean;
  /** The rock field's boulders. */
  boulders: boolean;
  /** Missions can be started here (they are authored for the backyard). */
  missions: boolean;
  /** The radio base and range rule mean something here. */
  radio: boolean;
  /** The deep mud in the middle of the bog traps cars. */
  mudTrap: boolean;
}

export interface MapDef {
  id: MapId;
  name: string;
  blurb: string;
  /** Metres across (the map is square, centred on the origin). */
  size: number;
  /** Terrain points along one side. A cell is size / (points - 1) metres. */
  points: number;
  seed: number;
  /** Where cars start, and which way they face (0 faces +z). */
  spawn: { x: number; z: number; yaw?: number };
  features: MapFeatures;
  /** The Moon: lunar gravity, the rover fleet, a black sky, no air to hear. */
  lunar?: boolean;
  /** Forest Trails: steeper hills, dense woods close to the road. */
  forest?: boolean;
  /** The Monster Arena: a stadium floor of dirt and mud, driven in the monster trucks. */
  monster?: boolean;
  /** The race track laid on this map (an id from tracks.ts), if there is one. */
  track?: string;
}

export const BACKYARD: MapDef = {
  id: 'backyard',
  name: 'The Backyard',
  blurb: 'The patio, the terrace, the rock field, the mud bog and the pond. Where the missions are.',
  size: 160,
  points: 257,
  seed: 20260,
  spawn: { x: 0, z: -2 },
  features: { terrace: true, boulders: true, missions: true, radio: true, mudTrap: true },
};

/** About 450 m across with cells under a metre: room for a 1.2 km lap, and ramps and pits with real shape. */
export const FIELD: MapDef = {
  id: 'field',
  name: 'Proving Ground',
  blurb: 'A big open field with a paved apron, a sand patch and a mud patch. Room to drive, and the ground the race tracks will be built on.',
  size: 450,
  points: 513,
  seed: 31415,
  spawn: { x: 0, z: 0 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
};

export const SPEEDWAY_MAP: MapDef = {
  id: 'speedway',
  name: 'Speedway',
  blurb: 'A paved race circuit of about 1.5 km: five long straights, a hairpin and a sweeper. Race it in a room, or just drive it.',
  size: 560,
  points: 513,
  seed: 27182,
  spawn: { x: -110, z: -205, yaw: Math.PI / 2 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'speedway',
};

export const DIRT_MAP: MapDef = {
  id: 'dirt',
  name: 'Dirt Circuit',
  blurb: 'A rough dirt loop of about 1.5 km with mud pits, a ford and jumps. The Hauler is at home here.',
  size: 560,
  points: 513,
  seed: 16180,
  spawn: { x: -110, z: -205, yaw: Math.PI / 2 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'dirt',
};

export const RALLY_MAP: MapDef = {
  id: 'rally',
  name: 'Rally Cross',
  blurb: 'Tarmac, then dirt with a mud pit, a ford and jumps, then tarmac again. Every car is best in a different place.',
  size: 560,
  points: 513,
  seed: 14142,
  spawn: { x: -120, z: -205, yaw: Math.PI / 2 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'rally',
};

export const MOON_MAP: MapDef = {
  id: 'moon',
  name: 'The Moon',
  blurb: 'Craters and grey dust under a black sky, at a sixth of Earth\'s gravity. You drive lunar rovers: they start slow, stop slowly and hang in the air.',
  size: 450,
  points: 513,
  seed: 1969,
  spawn: { x: 0, z: 0, yaw: 0 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  lunar: true,
};

export const CRATER_MAP: MapDef = {
  id: 'crater-run',
  name: 'Crater Run',
  blurb: 'A 1.5 km course on the Moon: wide bends, a crater the road runs through and two jumps that carry a rover far through the air.',
  size: 560,
  points: 513,
  seed: 1972,
  spawn: { x: -120, z: -215, yaw: Math.PI / 2 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'crater-run',
  lunar: true,
};

export const FOREST_MAP: MapDef = {
  id: 'forest',
  name: 'Forest Trails',
  blurb: 'A narrow dirt trail winding through dense woods: two creek fords, a mud clearing and a log jump. Trees close in on both sides.',
  size: 560,
  points: 513,
  seed: 8675,
  spawn: { x: -110, z: -205, yaw: Math.PI / 2 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'forest',
  forest: true,
};

/** A stadium bowl with a dirt floor, mud bogs, jumps and a row of junk cars, driven in monster trucks (see arena.ts). */
export const ARENA_MAP: MapDef = {
  id: 'arena',
  name: 'Monster Arena',
  blurb: 'A packed stadium with a dirt floor: two mud bogs, a tabletop jump, whoops, a hill and a row of junk cars to crush. You drive monster trucks.',
  size: 260,
  points: 417,
  seed: 4404,
  spawn: { ...ARENA_SPAWN },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  monster: true,
};

/**
 * The map a drawn track is laid on (the track editor). It is not in `MAPS`, so the map picker never lists it: a room
 * gets onto it by someone sharing a track (the room then holds the track's code), and a player alone gets onto it with
 * `?map=custom`. The spawn and whether it is the Moon come from the drawing.
 */
export const CUSTOM_MAP: MapDef = {
  id: 'custom',
  name: 'Your track',
  blurb: 'The track you drew in the editor.',
  size: 560,
  points: 513,
  seed: 4242,
  spawn: { x: 0, z: 0, yaw: 0 },
  features: { terrace: false, boulders: false, missions: false, radio: false, mudTrap: false },
  track: 'custom',
};

export const MAPS: readonly MapDef[] = [BACKYARD, FIELD, SPEEDWAY_MAP, DIRT_MAP, RALLY_MAP, MOON_MAP, CRATER_MAP, FOREST_MAP, ARENA_MAP];
export const DEFAULT_MAP: MapId = 'backyard';

export const MAP_ID = /^[a-z0-9-]{1,16}$/;

export function mapById(id: string | null | undefined): MapDef | undefined {
  if (id === CUSTOM_MAP.id) return CUSTOM_MAP;
  return MAPS.find((m) => m.id === id);
}

/** An id from the address bar or the network, or the default if it is missing or unknown. */
export function parseMapId(id: string | null | undefined): MapId {
  return mapById(id)?.id ?? DEFAULT_MAP;
}

/** Metres between terrain points. */
export function cellSize(map: MapDef): number {
  return map.size / (map.points - 1);
}

/** A car this far from the middle is out of the map (the fence is a few metres inside the edge). */
export function mapHalf(map: MapDef): number {
  return map.size / 2;
}
