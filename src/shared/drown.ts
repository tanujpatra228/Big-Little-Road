/**
 * Drowning. An RC car is not a boat: when it is under water its electronics are off, and it has to be pulled out
 * (the Hauler's winch) or put back on dry ground (R) before it works again. Pure, so it is tested without a browser.
 *
 * - **Submerged:** the top of the body is under the water surface. While submerged the car has no power at all.
 * - **Carried through:** a car that comes out of the water before it stops is fine; only a car that comes to rest
 *   under water is drowned.
 * - **Pulled out:** once it is on dry ground and clear of the water it dries for `DRY_SECONDS`, then works again.
 */

/** Slower than this (m/s) counts as at rest. */
export const REST_SPEED = 0.6;
/** Seconds at rest under water before the car is drowned. */
export const REST_SECONDS = 0.8;
/** Seconds on dry ground before a drowned car works again. */
export const DRY_SECONDS = 2;
/** How often the last dry spot is noted while the car is on dry ground (s). */
export const DRY_SAVE_EVERY = 0.5;

/** Is a body whose centre is at `y`, with half-height `halfY`, fully under water at `waterLevel`? */
export function isSubmerged(y: number, halfY: number, waterLevel: number): boolean {
  return y + halfY < waterLevel;
}

export interface DrownInput {
  submerged: boolean;
  /** Speed in m/s. */
  speed: number;
  /** On dry ground: the ground under the car is above the water. */
  dry: boolean;
  x: number;
  z: number;
  yaw: number;
}

export interface DrySpot {
  x: number;
  z: number;
  yaw: number;
}

export type DrownEvent = 'drowned' | 'revived' | null;

export class DrownState {
  drowned = false;
  /** Seconds the drowned car has been drying out on dry ground. */
  dryTimer = 0;
  /** The last place the car stood on dry ground, or null if it has not yet. */
  lastDry: DrySpot | null = null;
  private rest = 0;
  private saveTimer = 0;

  /** Whether the car's electronics work right now. */
  powered(submerged: boolean): boolean {
    return !submerged && !this.drowned;
  }

  update(dt: number, i: DrownInput): DrownEvent {
    if (!this.drowned) {
      if (i.submerged) {
        this.rest = i.speed < REST_SPEED ? this.rest + dt : 0;
        if (this.rest >= REST_SECONDS) {
          this.drowned = true;
          this.dryTimer = 0;
          this.rest = 0;
          return 'drowned';
        }
      } else {
        this.rest = 0;
        if (i.dry) {
          this.saveTimer += dt;
          if (this.saveTimer >= DRY_SAVE_EVERY || !this.lastDry) {
            this.lastDry = { x: i.x, z: i.z, yaw: i.yaw };
            this.saveTimer = 0;
          }
        }
      }
      return null;
    }
    if (!i.submerged && i.dry) {
      this.dryTimer += dt;
      if (this.dryTimer >= DRY_SECONDS) {
        this.drowned = false;
        this.dryTimer = 0;
        return 'revived';
      }
    } else this.dryTimer = 0;
    return null;
  }

  /** Back to normal (the car was put somewhere dry, or the game reset). Keeps the last dry spot. */
  reset(): void {
    this.drowned = false;
    this.dryTimer = 0;
    this.rest = 0;
  }
}
