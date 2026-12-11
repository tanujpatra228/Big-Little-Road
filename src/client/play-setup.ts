/**
 * What the solo setup screens offer: which maps a mode can be played on, and how the cars compare. Pure data, tested
 * in node; the screens (ui/setup-screens.ts) only lay it out.
 */
import { CAR_ORDER, CARS, type CarRole, type CarSpec } from '../shared/cars';
import { fleetCars, type Fleet } from '../shared/fleets';
import { MAPS, type MapDef } from '../shared/maps';
import { lapLength, racesOn } from '../shared/races';
import type { PlayMode } from './app-route';

export interface ModeInfo {
  id: PlayMode | 'missions';
  name: string;
  line: string;
}

export const MODES: readonly ModeInfo[] = [
  { id: 'free', name: 'Free drive', line: 'Drive anywhere. Jumps, mud, the toolbox, no clock.' },
  { id: 'race', name: 'Race', line: 'Three laps against three rival drivers. They brake late, block and bump. Beat them to the line.' },
  { id: 'trial', name: 'Time trial', line: 'One lap against the clock and the ghost of your best lap.' },
  { id: 'missions', name: 'Missions', line: 'The co-op puzzles in the backyard. Alone, you run a crew of three cars and hop between them.' },
];

/** The built-in maps a mode can be played on. Races and time trials need a course; free drive goes anywhere. */
export function mapsFor(mode: PlayMode): MapDef[] {
  return mode === 'trial' || mode === 'race' ? MAPS.filter((m) => racesOn(m.id).length > 0) : [...MAPS];
}

/** The small labels on a map card. */
export function mapTags(map: MapDef): string[] {
  const tags = [map.lunar ? 'Moon' : map.monster ? 'Monster trucks' : 'Earth'];
  const race = racesOn(map.id)[0];
  if (race) tags.push(`${(lapLength(race) / 1000).toFixed(1)} km lap`);
  if (map.features.missions) tags.push('Missions');
  if (race) tags.push('Race');
  return tags;
}

/** How each car feels off the road, 0 to 1: the one thing the specs do not say in a single number. */
const OFFROAD: Record<CarRole, number> = { scout: 0.6, hauler: 1, relay: 0.8, f1: 0.15 };

const ABILITY: Record<CarRole, string> = {
  scout: 'Light and quick. Jumps far, and sees the safe line through the rocks.',
  hauler: 'Slow and unstoppable. Low range for rocks, a winch to pull friends out of the mud.',
  relay: 'Carries the radio signal and charges the team battery for everyone.',
  f1: 'The fastest by far, on tarmac. Grass, dirt and sand slow it right down.',
};

export interface CarCard {
  role: CarRole;
  name: string;
  kind: string;
  color: number;
  ability: string;
  /** 0 to 1 against the rest of the fleet. */
  speed: number;
  offroad: number;
  weight: number;
}

/** The four cars as cards: the rovers on the Moon, the monster trucks in the arena, the RC cars everywhere else. */
export function carCards(fleet: Fleet): CarCard[] {
  const specs: Readonly<Record<CarRole, CarSpec>> = fleetCars(fleet);
  const top = Math.max(...CAR_ORDER.map((r) => specs[r].topSpeed));
  const heavy = Math.max(...CAR_ORDER.map((r) => specs[r].mass));
  return CAR_ORDER.map((role) => {
    const s = specs[role];
    const m = /^(.*?) \((.*)\)$/.exec(s.label);
    return {
      role,
      name: m ? m[1]! : s.label,
      kind: m ? m[2]! : '',
      color: s.color,
      ability: ABILITY[role],
      speed: s.topSpeed / top,
      offroad: OFFROAD[role],
      weight: s.mass / heavy,
    };
  });
}
