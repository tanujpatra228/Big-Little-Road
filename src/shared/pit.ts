import type { PitBox } from './tracks';

/** Sit this long, nearly still, in the pit box to refill the tank. */
export const PIT_SECONDS = 2;
/** After a stop, the next one counts only after this long. */
export const PIT_COOLDOWN_MS = 8000;
/** "Still" means slower than this (m/s). */
export const PIT_MAX_SPEED = 2;

/** Whether a point is inside the box, in the box's own frame (along the road and across it). */
export function inPitBox(pit: PitBox, x: number, z: number): boolean {
  const dx = x - pit.x;
  const dz = z - pit.z;
  const along = dx * Math.sin(pit.yaw) + dz * Math.cos(pit.yaw);
  const across = dx * -Math.cos(pit.yaw) + dz * Math.sin(pit.yaw);
  return Math.abs(along) <= pit.length / 2 && Math.abs(across) <= pit.width / 2;
}

/**
 * Counts the time a car sits still in the pit box. Leaving the box, or moving, starts the count again.
 * `update` says true on the step the stop completes (then the tank should be filled).
 */
export class PitTimer {
  dwell = 0;
  private lastStopAt = -Infinity;

  update(inside: boolean, speed: number, dt: number, nowMs: number): boolean {
    if (!inside || Math.abs(speed) > PIT_MAX_SPEED) {
      this.dwell = 0;
      return false;
    }
    if (nowMs - this.lastStopAt < PIT_COOLDOWN_MS) return false;
    this.dwell += dt;
    if (this.dwell < PIT_SECONDS) return false;
    this.dwell = 0;
    this.lastStopAt = nowMs;
    return true;
  }

  reset(): void {
    this.dwell = 0;
  }
}
