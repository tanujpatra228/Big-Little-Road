/**
 * What the R key does, as pure rules so the game and the tests agree.
 *
 * Two behaviours. Tap R to REPAIR: the car goes upright where it stands, facing where the camera looks. Hold R for
 * `RESPAWN_HOLD` seconds to RESPAWN at the map's respawn point (the way out of water, mud or any other trouble).
 * In a race a tap goes back to the last gate (the race has its own cost) and a hold does nothing. A hold is also
 * not allowed while the Terrace plank is held (a jump would break the hitch).
 *
 * Cost: in a mission a reset costs the "no resets" star. A repair of a car that was fine (a free "face the
 * camera") costs nothing, and a second paid reset within `RESET_COOLDOWN` seconds does not count twice.
 */
export const RESET_COOLDOWN = 1.5;
/** Seconds R must be held to respawn at the start. */
export const RESPAWN_HOLD = 1;
/** The hold ring only shows after this long, so a plain tap never flashes it. */
export const RESPAWN_RING_AFTER = 0.25;

export type ResetAction = 'gate' | 'repair';

export interface ResetInput {
  /** This player is racing. */
  racing: boolean;
  /** Seconds since this player's last paid reset. */
  sinceLast: number;
  /** The car is on its roof, or on its side. */
  flipped: boolean;
}

export interface ResetResult {
  action: ResetAction;
  /** Counts as a reset against the mission's "no resets" star. */
  costs: boolean;
}

/** What a tap of R does now. */
export function resetAction(i: ResetInput): ResetResult {
  if (i.racing) return { action: 'gate', costs: false };
  const paid = i.sinceLast >= RESET_COOLDOWN;
  return { action: 'repair', costs: i.flipped && paid };
}

/** May a long press respawn at the start now. */
export function canRespawn(i: { racing: boolean; plankHeld: boolean }): boolean {
  return !i.racing && !i.plankHeld;
}

/**
 * The hold on R. Call `update` every frame; it says `true` once, on the frame the hold completes, and needs a
 * fresh press to go again. `progress` is for the ring, 0 until the ring should show.
 */
export class RespawnHold {
  private held = 0;
  private fired = false;

  update(down: boolean, dt: number, allowed: boolean): boolean {
    if (!down || !allowed) {
      this.held = 0;
      this.fired = false;
      return false;
    }
    this.held += dt;
    if (!this.fired && this.held >= RESPAWN_HOLD) {
      this.fired = true;
      return true;
    }
    return false;
  }

  /** 0 to 1 for the ring; 0 while the hold is too short to show it. */
  get progress(): number {
    if (this.fired || this.held < RESPAWN_RING_AFTER) return 0;
    return Math.min(1, this.held / RESPAWN_HOLD);
  }
}
