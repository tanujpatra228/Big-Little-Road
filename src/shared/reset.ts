/**
 * What the R key does, as a pure rule so the game and the tests agree.
 * In a race R goes back to the last gate (the race has its own cost and rules). Anywhere else R puts the car
 * back on its wheels where it is, at once, but not twice within `RESET_COOLDOWN` seconds, so a double tap does
 * not cost two resets (a reset costs the mission's "no resets" star).
 */
export const RESET_COOLDOWN = 1.5;

export type ResetAction = 'gate' | 'upright';

export interface ResetInput {
  /** This player is racing. */
  racing: boolean;
  /** Seconds since this player's last reset. */
  sinceLast: number;
}

/** What pressing R should do now, or null when it is too soon after the last reset. */
export function resetAction(i: ResetInput): ResetAction | null {
  if (i.racing) return 'gate';
  return i.sinceLast >= RESET_COOLDOWN ? 'upright' : null;
}
