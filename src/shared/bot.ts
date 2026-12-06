/**
 * Mud Bog Rescue's bot: a little car stuck deep in a mud pit. Pure, so every browser runs the same rules from the
 * same inputs (the winch messages, where the Hauler is, the team battery) and the room needs no extra state.
 *
 * stuck: the bot digs itself out only while a powered winch pulls it (`DIG_TOTAL` seconds of pull, more than one full
 *        battery, so the Relay has to top the battery up part way through).
 * reel:  free of the mud, it comes toward the Hauler at `REEL_SPEED`.
 * tow:   hitched (within `HITCH_DIST`), it follows the Hauler on a `ROPE` metre rope.
 * ashore: towed to within `ASHORE_DIST` of the flag, it stays there.
 */

export interface Pt {
  x: number;
  z: number;
}

export type BotPhase = 'stuck' | 'reel' | 'tow' | 'ashore';

export interface BotState extends Pt {
  yaw: number;
  phase: BotPhase;
  /** Seconds of powered pull so far, up to `DIG_TOTAL`. */
  dig: number;
  /** Who it is hitched to once it is in tow. */
  towBy: string | null;
}

/** Seconds of powered winching it takes to pull the bot out of the deep mud. */
export const DIG_TOTAL = 14;
/** How fast a freed bot comes toward the Hauler, m/s. */
export const REEL_SPEED = 4;
/** Within this far of the Hauler the bot hitches, metres. */
export const HITCH_DIST = 5.5;
/** The tow rope, metres: the bot trails the Hauler by this much. */
export const ROPE = 5.5;
/** The bot counts as ashore within this far of the flag, metres. */
export const ASHORE_DIST = 5;
/** How far the bot creeps toward the Hauler while it digs, at most, metres. */
const CREEP = 1.2;

export type BotEvent = 'free' | 'hitched' | 'ashore' | null;

export interface BotInput {
  /** The Hauler whose winch is hooked to the bot, or null. */
  winchBy: string | null;
  /** The team battery can run the winch. */
  powered: boolean;
  /** Where a car is, by id, or null if it is out of sight. */
  where: (id: string) => Pt | null;
  /** The flag it is towed to. */
  shore: Pt;
}

export function newBot(at: Pt & { yaw?: number }): BotState {
  return { x: at.x, z: at.z, yaw: at.yaw ?? 0, phase: 'stuck', dig: 0, towBy: null };
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);

function moveToward(s: BotState, to: Pt, step: number): void {
  const d = dist(s, to);
  if (d < 1e-6) return;
  const k = Math.min(step, d) / d;
  s.yaw = Math.atan2(to.x - s.x, to.z - s.z);
  s.x += (to.x - s.x) * k;
  s.z += (to.z - s.z) * k;
}

/** Advances the bot by `dt`. Returns a new state and the event of this step, if any. */
export function stepBot(prev: BotState, dt: number, i: BotInput): { state: BotState; event: BotEvent } {
  const s: BotState = { ...prev };
  let event: BotEvent = null;
  const hauler = i.winchBy ? i.where(i.winchBy) : null;
  switch (s.phase) {
    case 'stuck': {
      if (i.winchBy && i.powered) {
        s.dig = Math.min(DIG_TOTAL, s.dig + dt);
        // It rocks toward the Hauler as the mud lets go.
        if (hauler) moveToward(s, hauler, (CREEP / DIG_TOTAL) * dt);
        if (s.dig >= DIG_TOTAL) {
          s.phase = 'reel';
          event = 'free';
        }
      }
      break;
    }
    case 'reel': {
      if (i.winchBy && i.powered && hauler) {
        moveToward(s, hauler, REEL_SPEED * dt);
        if (dist(s, hauler) <= HITCH_DIST) {
          s.phase = 'tow';
          s.towBy = i.winchBy;
          event = 'hitched';
        }
      }
      break;
    }
    case 'tow': {
      if (dist(s, i.shore) <= ASHORE_DIST) {
        s.phase = 'ashore';
        event = 'ashore';
        break;
      }
      const by = s.towBy ? i.where(s.towBy) : null;
      if (by) {
        const d = dist(s, by);
        if (d > ROPE) moveToward(s, by, Math.min(d - ROPE, 14 * dt));
      }
      break;
    }
    case 'ashore':
      break;
  }
  return { state: s, event };
}

/** How deep the bot sits in the mud, 0 to 1, for the drawing: sunk while it digs, up once it is free. */
export function sinkOf(s: BotState): number {
  if (s.phase === 'stuck') return 1 - 0.55 * (s.dig / DIG_TOTAL);
  return 0;
}
