import type { CarRole } from '../../shared/cars';
import type { PoseState } from '../../shared/net/pose';
import { REEL_SPEED } from '../../shared/bot';

/**
 * Playing the missions alone, you run a crew: the cars you are not driving wait where you parked
 * them, and the number keys hop you between them. These are the small pure parts of that.
 */

/** The names the crew cars carry above them. */
export const CREW_NAMES: Readonly<Record<CarRole, string>> = { scout: 'Scout', hauler: 'Hauler', relay: 'Relay', f1: 'F1' };

/** The crew for a player in this car: the other two of the mission cars (the Scout, the Hauler and the Relay). */
export function crewRoles(mine: CarRole): CarRole[] {
  return (['scout', 'hauler', 'relay'] as const).filter((r) => r !== mine).slice(0, 2);
}

/**
 * Height of a parked car's body above the ground, metres, measured settled on the patio. A parked car
 * is placed, not simulated, so it must sit where a real one would.
 */
export const PARK_HEIGHT: Readonly<Record<CarRole, number>> = { scout: 0.564, hauler: 0.956, relay: 0.692, f1: 0.55 };

/** How fast a winch reels in a parked crew car, m/s: about what it does to a driven car on grass. */
/** As fast as the stuck bot comes in, so a crew car is out of the pond well inside one battery. */
export const CREW_REEL_SPEED = REEL_SPEED;

/** One step of a winch reeling a parked car toward the Hauler: where it is next, on the ground. */
export function reelStep(from: { x: number; z: number }, to: { x: number; z: number }, dt: number): { x: number; z: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return { x: from.x, z: from.z };
  const step = Math.min(d, CREW_REEL_SPEED * dt);
  return { x: from.x + (dx / d) * step, z: from.z + (dz / d) * step };
}

/** Spacing between parked crew cars on the patio, metres: wide enough for the Hauler. */
export const CREW_GAP = 3.6;

/** Where crew car `i` parks: in a row beside the player's spawn, to its right. */
export function crewSlot(spawn: { x: number; z: number }, yaw: number, i: number): { x: number; z: number } {
  // Right of a car facing `yaw` is (-cos yaw, sin yaw); the player is at the spawn itself.
  const d = (i + 1) * CREW_GAP;
  return { x: spawn.x - Math.cos(yaw) * d, z: spawn.z + Math.sin(yaw) * d };
}

/** A parked car's pose: upright, facing `yaw`, standing on the ground at `groundY`. */
export function parkedPose(role: CarRole, x: number, groundY: number, z: number, yaw: number): PoseState {
  return { x, y: groundY + PARK_HEIGHT[role], z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2), v: 0, steer: 0 };
}

/** The heading of a pose, the same way the car physics reads it. */
export function yawOfPose(p: Pick<PoseState, 'qx' | 'qy' | 'qz' | 'qw'>): number {
  return Math.atan2(2 * (p.qw * p.qy + p.qx * p.qz), 1 - 2 * (p.qy * p.qy + p.qz * p.qz));
}

/** How to do each mission's two-car step alone, shown when it starts in a crew room. */
export const CREW_TIPS: Readonly<Record<string, string>> = {
  tutorial: 'Hook one end of the plank (F), press 2 to hop into the Hauler and hook the other. Then let go with one car and drag the plank to the wall with the other.',
  deadsignal: 'Chain both beacons (E) out from the base toward the red beam, or park the Relay (3) as a link. Find the lost car with the Scout (1), then drive the Relay up to it, staying in signal, and charge it (B).',
  mudbog: 'Hook the bot with the Hauler (2, then Z). Hop into the Relay (3) and charge (B) while the parked Hauler reels. Hop back into the Hauler to tow.',
};
