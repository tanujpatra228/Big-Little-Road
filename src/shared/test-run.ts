import { isSprint, type RaceDef } from './races';

/** What a frame of the run changed: it began, a gate was taken, or the run is over. */
export type RunEvent = 'start' | 'gate' | 'finish' | null;

/** The car must be at least this fast to count as having driven off (m/s): the clock starts then, not when the run is asked for. */
const MOVING = 1.5;

/**
 * One lap of a drawn track, or its one run, on your own: the test run that shows a track can be finished, and the
 * time trial on a track from a friend. The gates are the ones the race uses, taken in order from the first after the
 * start line to the line again (a circuit) or to the finish (a sprint). The clock starts when the car first moves, so
 * the player can sit on the grid as long as they like.
 *
 * It trusts the player: nothing stops a cheat, and nothing needs to. It is a proof for friends, not a leaderboard.
 */
export class TestRun {
  /** The gate to take next. */
  next = 1;
  /** Gates taken so far. */
  taken = 0;
  startedAt: number | null = null;
  finishedMs: number | null = null;

  constructor(readonly def: RaceDef) {}

  /** How many gates make the run, the finish line included. */
  get total(): number {
    return isSprint(this.def) ? this.def.gates.length - 1 : this.def.gates.length;
  }

  get finished(): boolean {
    return this.finishedMs !== null;
  }

  reset(): void {
    this.next = 1;
    this.taken = 0;
    this.startedAt = null;
    this.finishedMs = null;
  }

  /** Milliseconds on the clock: nothing before the car moves, then counting, then the final time. */
  elapsed(now: number): number {
    if (this.finishedMs !== null) return this.finishedMs;
    return this.startedAt === null ? 0 : Math.max(0, now - this.startedAt);
  }

  /** Feed the car's place and speed every frame. `now` is in milliseconds. */
  update(x: number, z: number, speed: number, now: number): RunEvent {
    if (this.finishedMs !== null) return null;
    if (this.startedAt === null) {
      if (speed < MOVING) return null;
      this.startedAt = now;
      return 'start';
    }
    const gate = this.def.gates[this.next];
    if (!gate || Math.hypot(x - gate.x, z - gate.z) > gate.r) return null;
    this.taken++;
    const sprint = isSprint(this.def);
    if (this.taken >= this.total) {
      this.finishedMs = Math.round(now - this.startedAt);
      return 'finish';
    }
    this.next = sprint ? this.next + 1 : (this.next + 1) % this.def.gates.length;
    return 'gate';
  }
}

/** A time as m:ss.s */
export function clock(ms: number): string {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
