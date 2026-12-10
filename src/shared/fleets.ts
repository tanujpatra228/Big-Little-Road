import { CARS, type CarRole, type CarSpec } from './cars';
import { LUNAR_CARS } from './lunar-cars';
import { MONSTER_CARS } from './monster-cars';

/**
 * Which cars a map is driven in: the RC cars, the lunar rovers of the Moon, or the monster trucks of the arena. Always
 * the same four roles, so every system (pings, battery, winch, races, the car bar) works on every map.
 */
export type Fleet = 'earth' | 'lunar' | 'monster';

export function fleetOf(map: { lunar?: boolean; monster?: boolean } | null | undefined): Fleet {
  return map?.lunar ? 'lunar' : map?.monster ? 'monster' : 'earth';
}

export function fleetCars(fleet: Fleet): Readonly<Record<CarRole, CarSpec>> {
  return fleet === 'lunar' ? LUNAR_CARS : fleet === 'monster' ? MONSTER_CARS : CARS;
}
