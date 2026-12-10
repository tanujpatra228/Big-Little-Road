import { FLOOR_Y, JUNK_CAR } from './arena';

/** A car that might be crushing a junk car: where its body is, and whether it is the player's own. */
export interface CrushCar {
  x: number;
  y: number;
  z: number;
  /** How far the body sits above its wheels' contact, roughly: a truck is on a roof when its body is this close above it. */
  ride: number;
  mine: boolean;
}

/**
 * Which car, if any, is crushing a junk car at (x, z): its body is over the roof (inside the car's outline, with a
 * little reach for the wheels either side) and low enough that its wheels are on it, not flying over it.
 */
export function crushedBy(j: { x: number; z: number }, cars: readonly CrushCar[]): CrushCar | null {
  for (const c of cars) {
    if (Math.abs(c.x - j.x) > JUNK_CAR.width / 2 + 0.35) continue;
    if (Math.abs(c.z - j.z) > JUNK_CAR.length / 2) continue;
    const above = c.y - (FLOOR_Y + JUNK_CAR.height);
    if (above > c.ride + 0.6) continue; // in the air over it
    return c;
  }
  return null;
}
