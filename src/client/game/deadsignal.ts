import { DEAD_CAR, REVIVE_REACH } from '../../shared/goals';
import type { Scenario } from '../../shared/scenario';
import { DeadCar, LOST_CAR } from '../render/dead-car';
import type * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';

/** How deep a lost car sits in a mud pit, metres. */
const SINK = 0.35;
/** How close a car must get to the lost car to count as having found it. */
export const FIND_REACH = 6;

/**
 * Dead Signal on this player's screen: the lost car appears while the mission runs, wherever this run's scenario put
 * it, and it comes back to life when the Relay charges it from close by. The charge itself is the room's: it tells
 * everyone where the Relay was when it did.
 */
export class DeadSignalController {
  private readonly car: DeadCar;
  private revived = false;
  private at: { x: number; z: number } = DEAD_CAR;
  /** What to tell the crew about this run's trouble, or null. */
  hint: string | null = null;

  constructor(scene: THREE.Scene, terrain: Terrain) {
    this.car = new DeadCar(scene, terrain, DEAD_CAR, LOST_CAR);
  }

  /** The yard for a new run (or none): put the lost car where the scenario says. */
  setScenario(sc: Scenario | null): void {
    this.revived = false;
    const d = sc?.deadCar;
    this.at = d ? { x: d.x, z: d.z } : DEAD_CAR;
    this.hint = d?.hint ?? null;
    this.car.moveTo(this.at.x, this.at.z, d?.yaw ?? 2.2, d?.situation === 'bog' ? SINK : 0);
  }

  /** Where the lost car is, for the signal check, the flags and the fireworks. */
  get spot(): Readonly<{ x: number; z: number }> {
    return this.at;
  }

  /** For tests and the HUD: is the lost car on show. */
  get carVisible(): boolean {
    return this.car.visible;
  }

  /** Whether the Relay has charged it this run. The mission's last flag. */
  get isRevived(): boolean {
    return this.revived;
  }

  /** Is (x, z) within `reach` metres of the lost car. */
  near(x: number, z: number, reach: number = FIND_REACH): boolean {
    return Math.hypot(x - this.at.x, z - this.at.z) <= reach;
  }

  /** Call every frame with whether Dead Signal is the mission in play (running or just finished). */
  update(active: boolean, finished: boolean, dt: number): void {
    this.car.show(active);
    if (!active) this.revived = false;
    this.car.setAlive(this.revived || finished);
    this.car.update(dt);
  }

  /** The room told us a Relay charged the battery at (x, z). */
  onCharge(x: number, z: number, active: boolean): boolean {
    if (!active) return false;
    const near = this.near(x, z, REVIVE_REACH);
    if (near) this.revived = true;
    return near;
  }
}
