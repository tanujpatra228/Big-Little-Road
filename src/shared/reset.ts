/**
 * What the R key does, as pure rules so the game and the tests agree.
 *
 * Two behaviours. Tap R (press and let go) to REPAIR: the car goes upright where it stands, facing where the camera
 * looks. Hold R for `RESPAWN_HOLD` seconds to RESTART THE MAP: the car respawns at the start and the loose yard
 * things (the football, the seesaw) go back where they began. A tap acts on release, a hold when the ring fills.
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

export type RKey = 'none' | 'tap' | 'respawn';

/**
 * The R key. Call `update` every frame with whether it is down. A TAP acts when the key is let go (so a hold never
 * also repairs): it answers `'tap'` on the frame of release if the hold did not complete. A HOLD of `RESPAWN_HOLD`
 * seconds answers `'respawn'` once, while still down; letting go afterwards does nothing. Where a hold is not
 * allowed (a race, the plank in hand) a long press is still just a tap on release. `progress` is for the ring.
 */
export class RespawnHold {
  private held = 0;
  private fired = false;
  private pressed = false;
  private ok = false;

  update(down: boolean, dt: number, allowed: boolean): RKey {
    if (!down) {
      const tap = this.pressed && !this.fired;
      this.held = 0;
      this.fired = false;
      this.pressed = false;
      this.ok = false;
      return tap ? 'tap' : 'none';
    }
    this.pressed = true;
    this.ok = allowed;
    this.held += dt;
    if (allowed && !this.fired && this.held >= RESPAWN_HOLD) {
      this.fired = true;
      return 'respawn';
    }
    return 'none';
  }

  /** 0 to 1 for the ring; 0 while the hold is too short to show it, or not allowed. */
  get progress(): number {
    if (this.fired || !this.ok || this.held < RESPAWN_RING_AFTER) return 0;
    return Math.min(1, this.held / RESPAWN_HOLD);
  }
}
