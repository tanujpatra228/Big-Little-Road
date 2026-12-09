import type { CarRole } from './cars';
import type { MapId } from './maps';
import { CRATER_RUN, DIRT_CIRCUIT, FOREST_TRAILS, RALLY_CROSS, SPEEDWAY, pitBox, startPath, type PitBox, type TrackDef, type TrackPath } from './tracks';

/**
 * Race courses, as data. A course is a closed loop of gates on a map. Gate 0 is the start and finish
 * line; a lap is gates 1, 2, ... n-1 and then 0 again, in that order. The race runtime (race-logic.ts)
 * knows nothing about any one course, and the same data builds the gate markers in every browser.
 *
 * The first course is laid on the open Proving Ground with no road at all: it exists to prove the race
 * itself (countdown, gates, laps, positions, results). The built tracks (a paved Speedway, a Dirt
 * Circuit) replace it in later steps and reuse everything here.
 */

export interface Gate {
  x: number;
  z: number;
  /** A car counts as through the gate when it is within this many metres of its centre. */
  r: number;
}

export interface RaceDef {
  id: string;
  name: string;
  blurb: string;
  map: MapId;
  laps: number;
  /**
   * Gate 0 is the start and finish line of a circuit. In a sprint gate 0 is the start line and the last gate is the
   * finish, a different place.
   */
  gates: readonly Gate[];
  /** `circuit` (the default): laps round a loop. `sprint`: one run from the start line to a separate finish gate. */
  kind?: 'circuit' | 'sprint';
  /** Direction the cars face on the grid, in radians (0 faces +z). */
  startYaw: number;
  /**
   * Seconds for one lap by a car of each class, driven by the lap simulator's plain driver (no boost, no
   * drift) from a standing start on the real physics. A mixed race is scored against these, so each class
   * races its own pace. Measured by `LAPSIM=1 npx vitest run tests/lap-report.test.ts`, and checked by
   * tests/lap-sim.test.ts.
   */
  lapPar: Record<CarRole, number>;
  /** A pit box: stop in it and the nitro tank is full again. Free, but it costs the time you stand there. */
  pit?: PitBox;
}

export const isSprint = (def: RaceDef): boolean => def.kind === 'sprint';

/** What a class's time is multiplied by in a mixed race on this course: the Scout is 1, slower classes less. */
export function classFactor(def: RaceDef, role: CarRole): number {
  return def.lapPar.scout / def.lapPar[role];
}

const R = 14;

/** About a kilometre round the open field: grass, a corner of the sand, and the edge of the mud. */
const PROVING_LOOP: RaceDef = {
  id: 'proving-loop',
  name: 'Proving Loop',
  blurb: 'One kilometre round the open field: grass, the edge of the sand, and the rim of the mud.',
  map: 'field',
  laps: 3,
  startYaw: Math.atan2(50, -20),
  lapPar: { scout: 53.1, relay: 60.3, hauler: 83.9, f1: 49.5 },
  gates: [
    { x: 0, z: 0, r: R },
    { x: 50, z: -20, r: R },
    { x: 100, z: -60, r: R },
    { x: 150, z: -40, r: R },
    { x: 175, z: 10, r: R },
    { x: 150, z: 70, r: R },
    { x: 100, z: 120, r: R },
    { x: 40, z: 150, r: R },
    { x: -30, z: 160, r: R },
    { x: -100, z: 140, r: R },
    { x: -160, z: 90, r: R },
    { x: -170, z: 20, r: R },
    { x: -135, z: -50, r: R },
    { x: -80, z: -100, r: R },
    { x: -40, z: -70, r: R },
    { x: -15, z: -35, r: R },
  ],
};

/** Gates every `spacing` metres round a track from its start line. Gate 0 is the line. */
export function gatesAlong(path: TrackPath, spacing: number, r: number): Gate[] {
  const gates: Gate[] = [];
  const count = Math.max(1, Math.round(path.length / spacing));
  // A loop has `count` gates and the line is both ends of it. An open road has one more: the last is the finish.
  const total = path.closed ? count : count + 1;
  for (let i = 0; i < total; i++) {
    const p = path.pts[Math.min(path.pts.length - 1, Math.round((i * path.length) / count / path.spacing) % (path.closed ? path.pts.length : path.pts.length + 1))]!;
    gates.push({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, r });
  }
  return gates;
}

/** Gates every `spacing` metres along an open road from `startS` (metres along it, where the start line is) to its end. Gate 0 is the line, the last is the finish. */
export function gatesFrom(path: TrackPath, startS: number, spacing: number, r: number): Gate[] {
  const run = Math.max(spacing, path.length - startS);
  const count = Math.max(1, Math.round(run / spacing));
  const gates: Gate[] = [];
  for (let i = 0; i <= count; i++) {
    const s = startS + (i * run) / count;
    const p = path.pts[Math.min(path.pts.length - 1, Math.round(s / path.spacing))]!;
    gates.push({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, r });
  }
  return gates;
}

/** The Speedway, from the track's own data: the start line is on the bottom straight. */
const SPEEDWAY_PATH = startPath(SPEEDWAY, 2);
const SPEEDWAY_START = SPEEDWAY_PATH.pts[0]!;
const SPEEDWAY_RACE: RaceDef = {
  id: 'speedway',
  name: 'Speedway',
  blurb: 'Three laps of the paved circuit. Drift the corners to fill the nitro tank, spend it on the straights.',
  map: 'speedway',
  laps: 3,
  startYaw: Math.atan2(SPEEDWAY_START.hx, SPEEDWAY_START.hz),
  lapPar: { scout: 57.9, relay: 65.9, hauler: 106.0, f1: 49.5 },
  gates: gatesAlong(SPEEDWAY_PATH, 50, 13),
  pit: pitBox(SPEEDWAY) ?? undefined,
};

/** The Dirt Circuit: mud, jumps, a ford and a boost-only gap, all in one lap. */
const DIRT_PATH = startPath(DIRT_CIRCUIT, 2);
const DIRT_START = DIRT_PATH.pts[0]!;
const DIRT_RACE: RaceDef = {
  id: 'dirt',
  name: 'Dirt Circuit',
  blurb: 'Three laps of mud, jumps and a ford. A boosted Scout can fly the gap; everyone else takes the water.',
  map: 'dirt',
  laps: 3,
  startYaw: Math.atan2(DIRT_START.hx, DIRT_START.hz),
  lapPar: { scout: 71.2, relay: 78.2, hauler: 113.5, f1: 62.2 },
  gates: gatesAlong(DIRT_PATH, 50, 12),
};

/** Rally Cross: tarmac, then dirt with mud, jumps and a ford, then tarmac. */
const RALLY_PATH = startPath(RALLY_CROSS, 2);
const RALLY_START = RALLY_PATH.pts[0]!;
const RALLY_RACE: RaceDef = {
  id: 'rally',
  name: 'Rally Cross',
  blurb: 'Three laps of tarmac and dirt, with a mud pit, a ford and jumps in the middle. The grip changes at the seams.',
  map: 'rally',
  laps: 3,
  startYaw: Math.atan2(RALLY_START.hx, RALLY_START.hz),
  lapPar: { scout: 68.4, relay: 76.3, hauler: 116.9, f1: 60.4 },
  gates: gatesAlong(RALLY_PATH, 50, 12),
  pit: pitBox(RALLY_CROSS) ?? undefined,
};

/** Crater Run: the Moon's course, driven in the rovers. Pars are for the rovers, measured with their own specs. */
const CRATER_PATH = startPath(CRATER_RUN, 2);
const CRATER_START = CRATER_PATH.pts[0]!;
const CRATER_RACE: RaceDef = {
  id: 'crater-run',
  name: 'Crater Run',
  blurb: 'Three laps round the Moon: wide bends, a crater in the road and two long jumps.',
  map: 'crater-run',
  laps: 3,
  startYaw: Math.atan2(CRATER_START.hx, CRATER_START.hz),
  lapPar: { scout: 70.3, relay: 76.7, hauler: 112.6, f1: 47.7 },
  gates: gatesAlong(CRATER_PATH, 50, 13),
  pit: pitBox(CRATER_RUN) ?? undefined,
};

/** Forest Trails: a narrow, winding dirt trail with two fords, a mud clearing and a log jump. */
const FOREST_PATH = startPath(FOREST_TRAILS, 2);
const FOREST_START = FOREST_PATH.pts[0]!;
const FOREST_RACE: RaceDef = {
  id: 'forest',
  name: 'Forest Trails',
  blurb: 'Three laps of a narrow trail through the woods: bend after bend, two fords, a mud clearing and a log jump. It is narrow and twisty, so grip and nerve count for more than top speed: the F1 barely beats a Relay.',
  map: 'forest',
  laps: 3,
  startYaw: Math.atan2(FOREST_START.hx, FOREST_START.hz),
  lapPar: { scout: 74.7, relay: 82.5, hauler: 122.3, f1: 80.2 },
  gates: gatesAlong(FOREST_PATH, 50, 11),
};

export const RACES: readonly RaceDef[] = [PROVING_LOOP, SPEEDWAY_RACE, DIRT_RACE, RALLY_RACE, CRATER_RACE, FOREST_RACE];

/** The id of the race on a drawn track. There is one per track, and it is made from the track (see `customRace`). */
export const CUSTOM_RACE_ID = 'custom-race';

/** Races made while the game runs (a browser holds one: the race on the drawn track it loaded). The Worker never registers: a room builds its own from its track. */
const registered = new Map<string, RaceDef>();
export const registerRace = (def: RaceDef): void => {
  if (RACES.some((r) => r.id === def.id)) throw new Error(`race ${def.id} is built in`);
  registered.set(def.id, def);
};
export const unregisterRace = (id: string): void => void registered.delete(id);

export function raceById(id: string): RaceDef | undefined {
  return RACES.find((r) => r.id === id) ?? registered.get(id);
}

export function racesOn(map: MapId): RaceDef[] {
  return [...RACES, ...registered.values()].filter((r) => r.map === map);
}

/**
 * Average speeds (m/s) of each class on the built courses, from their measured pars: the guess for a drawn track
 * whose pars have not been measured. A road of other bends or surfaces will differ, by a tenth or two: the measured
 * pars (E5b) replace this.
 */
const TYPICAL_SPEED: Record<'earth' | 'moon', Record<CarRole, number>> = {
  earth: { scout: 22, relay: 20, hauler: 13.5, f1: 27 },
  moon: { scout: 22, relay: 20, hauler: 13.8, f1: 32 },
};

export function estimatePars(length: number, moon: boolean): Record<CarRole, number> {
  const v = TYPICAL_SPEED[moon ? 'moon' : 'earth'];
  const round = (n: number): number => Math.round(n * 10) / 10;
  return { scout: round(length / v.scout), relay: round(length / v.relay), hauler: round(length / v.hauler), f1: round(length / v.f1) };
}

/** Laps of a drawn circuit. A drawn open road is one run. */
export const CUSTOM_LAPS = 3;

/**
 * The race on a drawn track: laps of a circuit, or one run of an open road, with a gate every 50 m. Everyone holding
 * the same track builds the same race, so the room and every browser agree on the gates. `pars` are the measured
 * times for each class when there are any, else an estimate from the length.
 */
export function customRace(track: TrackDef, moon: boolean, pars?: Record<CarRole, number>): RaceDef {
  const path = startPath(track, 2);
  const sprint = !path.closed;
  // An open road has a lead-in behind its start line (see DrawnTrack.runup): the line is that far along.
  const runup = sprint ? track.drawn?.runup ?? 0 : 0;
  const start = path.pts[Math.min(path.pts.length - 1, Math.round(runup / path.spacing))]!;
  return {
    id: CUSTOM_RACE_ID,
    name: track.name,
    blurb: sprint ? 'A run from the start to the finish line.' : `${CUSTOM_LAPS} laps of a track somebody drew.`,
    map: 'custom',
    laps: sprint ? 1 : CUSTOM_LAPS,
    ...(sprint ? { kind: 'sprint' as const } : {}),
    startYaw: Math.atan2(start.hx, start.hz),
    lapPar: pars ?? estimatePars(path.length - runup, moon),
    gates: runup > 0 ? gatesFrom(path, runup, 50, track.width * 0.9) : gatesAlong(path, 50, track.width * 0.9),
  };
}

/** Length of one lap in metres, straight line between gate centres (a little under what is driven). */
export function lapLength(def: RaceDef): number {
  let sum = 0;
  // A sprint does not come back to the start: the stretch from the last gate to the first is not driven.
  const stretches = isSprint(def) ? def.gates.length - 1 : def.gates.length;
  for (let i = 0; i < stretches; i++) {
    const a = def.gates[i]!;
    const b = def.gates[(i + 1) % def.gates.length]!;
    sum += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return sum;
}

export interface GridSlot {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Where each starting car stands: two abreast, in rows behind the line. Slot 0 is pole position, on the
 * left of the front row. `slot` counts in the order the room lists the racers.
 */
export function gridSlot(def: RaceDef, slot: number): GridSlot {
  const g = def.gates[0]!;
  const fx = Math.sin(def.startYaw);
  const fz = Math.cos(def.startYaw);
  const rx = fz; // right of forward, in the ground plane
  const rz = -fx;
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 7 + row * 8;
  const lateral = side * 3.2;
  return { x: g.x - fx * back + rx * lateral, z: g.z - fz * back + rz * lateral, yaw: def.startYaw };
}

/** Where a car is put after a reset: on the last gate it passed, facing the next one. */
export function checkpointPose(def: RaceDef, passedGate: number): GridSlot {
  const n = def.gates.length;
  const ia = ((passedGate % n) + n) % n;
  // In a sprint the road ends at the last gate: a car put back there faces along the road it came by.
  const ib = isSprint(def) && ia === n - 1 ? n - 1 : (((passedGate + 1) % n) + n) % n;
  const a = def.gates[ia]!;
  const b = def.gates[ib]!;
  if (ib === ia) {
    const p = def.gates[Math.max(0, ia - 1)]!;
    return { x: a.x, z: a.z, yaw: Math.atan2(a.x - p.x, a.z - p.z) };
  }
  return { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}
