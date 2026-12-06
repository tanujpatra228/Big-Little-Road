/**
 * The race runtime, pure so it is tested without sockets or a browser. The same code runs in the room, so
 * every player sees one truth, and the room keeps the books from whatever clock it is given.
 *
 * A race has a countdown, then racing, then it is finished when every racer has. Players report the
 * gates they pass, in order; the room accepts only the next gate and only if there was time to drive
 * there. Time travels as `elapsedMs` against the moment the lights go green, so no clocks have to agree
 * (it is negative during the countdown).
 */
import type { CarRole } from './cars';
import { classFactor, isSprint, lapLength, type RaceDef } from './races';

/** `class`: everyone drives the same car. `mixed`: any cars, scored against each class's own pace. */
export type RaceMode = 'class' | 'mixed';
export type RacePhase = 'countdown' | 'racing' | 'finished';

/** Time from pressing Start to the lights going green. */
export const COUNTDOWN_MS = 4000;
/** After changing car in a mixed race, the next change is this long away (room clock). Free on the grid. */
export const CAR_SWITCH_COOLDOWN_MS = 20000;
/** What putting the car back on the last gate costs. */
export const RESET_PENALTY_MS = 5000;
/** The fastest a report may imply (m/s). Nitro on the best car on a good surface is well under this. */
export const MAX_REPORT_SPEED = 70;

export interface Racer {
  id: string;
  /** The car they are driving now. Fixed for the race in a class race; in a mixed race it can be changed (see `canSwitch`). */
  role: CarRole;
  /**
   * Class-adjusted time so far (ms): each stretch of the race counted at the pace factor of the car that drove
   * it, resets included. A mixed race is scored on this, so changing car mid-race is fair.
   */
  adjMs: number;
  /** Race time (ms) up to which `adjMs` has been counted. */
  adjAt: number;
  /** Room clock (ms) of the last car change in a race, or null if there has been none. */
  switchAt: number | null;
  /** The gate to pass next. Starts at 1; gate 0 comes last in each lap. */
  gate: number;
  /** Laps completed. */
  lap: number;
  /** Race time (ms after green) when the last gate was passed, and when this lap began. */
  gateAt: number;
  lapStart: number;
  lapMs: number[];
  penaltyMs: number;
  resets: number;
  /** Race time at the line, without penalties. Null while still racing. */
  finishedMs: number | null;
}

export interface RaceState {
  id: string;
  mode: RaceMode;
  /** Room clock (ms) when the lights go green. */
  goAt: number;
  /** Racers in grid order. */
  racers: Racer[];
  startedBy: string;
  /** Room clock (ms) when the last racer finished, once they all have. */
  finishedAt: number | null;
}

/** What goes over the wire. */
export interface RaceInfo {
  id: string;
  mode: RaceMode;
  phase: RacePhase;
  /** Milliseconds since the lights went green; negative during the countdown. */
  elapsedMs: number;
  laps: number;
  /** Racers, each with the time (ms) until they may change car again, as of this message (0 when they may). */
  racers: Array<Racer & { switchIn: number }>;
}

export type RaceEvent = 'gate' | 'lap' | 'finish' | 'complete';

export function startRace(def: RaceDef, mode: RaceMode, players: ReadonlyArray<{ id: string; role: CarRole }>, now: number, by: string): RaceState {
  return {
    id: def.id,
    mode,
    goAt: now + COUNTDOWN_MS,
    startedBy: by,
    finishedAt: null,
    racers: players.map((p) => ({ id: p.id, role: p.role, gate: 1, lap: 0, gateAt: 0, lapStart: 0, lapMs: [], penaltyMs: 0, resets: 0, finishedMs: null, adjMs: 0, adjAt: 0, switchAt: null })),
  };
}

export function phaseOf(state: RaceState, now: number): RacePhase {
  if (state.finishedAt !== null) return 'finished';
  return now < state.goAt ? 'countdown' : 'racing';
}

export function raceElapsed(state: RaceState, now: number): number {
  return (state.finishedAt ?? now) - state.goAt;
}

export function toInfo(def: RaceDef, state: RaceState, now: number): RaceInfo {
  return { id: state.id, mode: state.mode, phase: phaseOf(state, now), elapsedMs: raceElapsed(state, now), laps: def.laps, racers: state.racers.map((r) => ({ ...r, lapMs: [...r.lapMs], switchIn: r.switchAt !== null && now >= state.goAt ? Math.max(0, CAR_SWITCH_COOLDOWN_MS - (now - r.switchAt)) : 0 })) };
}

interface Outcome {
  state: RaceState;
  changed: boolean;
  events: RaceEvent[];
}

const unchanged = (state: RaceState): Outcome => ({ state, changed: false, events: [] });

/** Total time with penalties. Null until they finish. */
export function totalMs(r: Racer): number | null {
  return r.finishedMs === null ? null : r.finishedMs + r.penaltyMs;
}

/**
 * The time a result is ranked on: the clock time in a class race, and in a mixed race the class-adjusted time,
 * counted stretch by stretch at the factor of the car that drove it.
 */
export function scoreMs(_def: RaceDef, mode: RaceMode, r: Racer): number | null {
  const t = totalMs(r);
  if (t === null) return null;
  return mode === 'mixed' ? Math.round(r.adjMs) : t;
}

/** Counts the time since `adjAt` into `adjMs` at the factor of the car now, up to race time `t`. */
function counted(def: RaceDef, r: Racer, t: number): Racer {
  return { ...r, adjMs: r.adjMs + Math.max(0, t - r.adjAt) * classFactor(def, r.role), adjAt: Math.max(r.adjAt, t) };
}

function replace(state: RaceState, id: string, next: Racer): RaceState {
  return { ...state, racers: state.racers.map((r) => (r.id === id ? next : r)) };
}

/** The earliest a racer may report the gate after the one they last passed: the drive between, at the top speed. */
function minGapMs(def: RaceDef, from: number, to: number): number {
  const n = def.gates.length;
  const a = def.gates[from % n]!;
  const b = def.gates[to % n]!;
  const d = Math.max(0, Math.hypot(b.x - a.x, b.z - a.z) - a.r - b.r);
  return (d / MAX_REPORT_SPEED) * 1000;
}

/**
 * A racer says they went through gate `index`. Taken only when the lights are green, it is the gate
 * that racer is due at, and there was time to get there. Passing gate 0 closes a lap; the last lap
 * closes the race for them.
 */
export function gatePassed(def: RaceDef, state: RaceState, id: string, index: number, now: number): Outcome {
  if (phaseOf(state, now) !== 'racing') return unchanged(state);
  const racer = state.racers.find((r) => r.id === id);
  if (!racer || racer.finishedMs !== null || racer.gate !== index) return unchanged(state);
  const t = now - state.goAt;
  const n = def.gates.length;
  const sprint = isSprint(def);
  // In a circuit gate 0 closes the lap; in a sprint the last gate is the finish and gate 0 is never passed.
  const closing = sprint ? index === n - 1 : index === 0;
  if (sprint && index === 0) return unchanged(state);
  const from = index === 0 ? n - 1 : index - 1;
  if (t - racer.gateAt < minGapMs(def, from, index)) return unchanged(state);
  const events: RaceEvent[] = ['gate'];
  const base = counted(def, racer, t);
  let next: Racer;
  if (!closing) {
    next = { ...base, gate: (index + 1) % n, gateAt: t };
  } else {
    const lapMs = [...racer.lapMs, t - racer.lapStart];
    const lap = racer.lap + 1;
    if (lap >= (sprint ? 1 : def.laps)) {
      next = { ...base, lap, lapMs, gate: 1, gateAt: t, lapStart: t, finishedMs: t };
      events.push('lap', 'finish');
    } else {
      next = { ...base, lap, lapMs, gate: 1, gateAt: t, lapStart: t };
      events.push('lap');
    }
  }
  let out = replace(state, id, next);
  if (out.racers.every((r) => r.finishedMs !== null)) {
    out = { ...out, finishedAt: now };
    events.push('complete');
  }
  return { state: out, changed: true, events };
}

/** The gate a racer was last through (where a reset puts them): the start line before any gate. */
export function lastGate(def: RaceDef, r: Racer): number {
  if (r.gate === 0) return def.gates.length - 1;
  return r.gate - 1;
}

/** Putting a car back on the last gate costs time. Only while racing, and not once finished. */
export function carReset(def: RaceDef, state: RaceState, id: string, now: number): Outcome {
  if (phaseOf(state, now) !== 'racing') return unchanged(state);
  const racer = state.racers.find((r) => r.id === id);
  if (!racer || racer.finishedMs !== null) return unchanged(state);
  const t = now - state.goAt;
  const base = counted(def, racer, t);
  // The 5 s counts at the pace of the car being driven, like any other time.
  return { state: replace(state, id, { ...base, adjMs: base.adjMs + RESET_PENALTY_MS * classFactor(def, racer.role), penaltyMs: racer.penaltyMs + RESET_PENALTY_MS, resets: racer.resets + 1 }), changed: true, events: [] };
}

export type SwitchCheck = { ok: true } | { ok: false; reason: string; waitMs?: number };

/**
 * Can this racer change to `role` now? Only in a mixed race, only before they finish, and on the grid freely;
 * once the lights are green there is a cooldown after each change.
 */
export function canSwitch(state: RaceState, id: string, role: CarRole, now: number): SwitchCheck {
  if (state.mode !== 'mixed') return { ok: false, reason: 'A class race is one kind of car. Mixed races allow car changes.' };
  const r = state.racers.find((x) => x.id === id);
  if (!r) return { ok: false, reason: 'You are not in this race.' };
  if (r.finishedMs !== null) return { ok: false, reason: 'You have finished.' };
  if (r.role === role) return { ok: false, reason: 'You are already in that car.' };
  if (state.finishedAt !== null) return { ok: false, reason: 'The race is over.' };
  if (now < state.goAt) return { ok: true }; // on the grid
  if (r.switchAt !== null && now - r.switchAt < CAR_SWITCH_COOLDOWN_MS) {
    const waitMs = CAR_SWITCH_COOLDOWN_MS - (now - r.switchAt);
    return { ok: false, reason: `Car change ready in ${Math.ceil(waitMs / 1000)} s.`, waitMs };
  }
  return { ok: true };
}

/** Changes a racer's car (after `canSwitch` said yes). The time so far is counted at the old car's pace first. */
export function switchCar(def: RaceDef, state: RaceState, id: string, role: CarRole, now: number): Outcome {
  if (!canSwitch(state, id, role, now).ok) return unchanged(state);
  const racer = state.racers.find((x) => x.id === id)!;
  if (now < state.goAt) return { state: replace(state, id, { ...racer, role }), changed: true, events: [] };
  const base = counted(def, racer, now - state.goAt);
  return { state: replace(state, id, { ...base, role, switchAt: now }), changed: true, events: [] };
}

/** A player left. The race goes on without them; if they were the last one still racing it is over. */
export function racerLeft(state: RaceState, id: string, now: number): Outcome {
  if (!state.racers.some((r) => r.id === id)) return unchanged(state);
  const racers = state.racers.filter((r) => r.id !== id);
  let out: RaceState = { ...state, racers };
  const events: RaceEvent[] = [];
  if (racers.length > 0 && state.finishedAt === null && racers.every((r) => r.finishedMs !== null)) {
    out = { ...out, finishedAt: now };
    events.push('complete');
  }
  return { state: out, changed: true, events };
}

export interface Place {
  id: string;
  /** 1 for the leader. */
  place: number;
}

/**
 * Order of the field. Finished racers come first, ranked by their score (so a mixed race is decided on
 * the class-adjusted time). The rest are ranked by how far round they are: laps, then gates, then how
 * close they are to the next gate. `at` is where each car is now, when it is known.
 */
export function standings(def: RaceDef, state: RaceState, at: Readonly<Record<string, { x: number; z: number } | undefined>> = {}): Place[] {
  const n = def.gates.length;
  const progress = (r: Racer): number => {
    const passed = r.lap * n + (r.gate === 0 ? n - 1 : r.gate - 1);
    const p = at[r.id];
    if (!p) return passed;
    const prev = def.gates[lastGate(def, r)]!;
    const next = def.gates[r.gate]!;
    const seg = Math.max(1, Math.hypot(next.x - prev.x, next.z - prev.z));
    const frac = 1 - Math.hypot(next.x - p.x, next.z - p.z) / seg;
    return passed + Math.min(0.99, Math.max(0, frac));
  };
  const order = [...state.racers].sort((a, b) => {
    const sa = scoreMs(def, state.mode, a);
    const sb = scoreMs(def, state.mode, b);
    if (sa !== null && sb !== null) return sa - sb;
    if (sa !== null) return -1;
    if (sb !== null) return 1;
    return progress(b) - progress(a);
  });
  return order.map((r, i) => ({ id: r.id, place: i + 1 }));
}

/** The best lap a racer has driven, or null. */
export function bestLap(r: Racer): number | null {
  return r.lapMs.length ? Math.min(...r.lapMs) : null;
}

/** For tests and the plan: how long the course is, over the laps. */
export function raceLength(def: RaceDef): number {
  return lapLength(def) * def.laps;
}
