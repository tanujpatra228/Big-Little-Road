import type { CarRole } from '../../shared/cars';
import type { RaceNotice } from '../../shared/net/protocol';
import { bestLap, lastGate, scoreMs, standings, totalMs, type RaceInfo, type RaceMode, type RacePhase, type Racer } from '../../shared/race-logic';
import { checkpointPose, gridSlot, isSprint, raceById, type GridSlot, type RaceDef } from '../../shared/races';
import { PitTimer, inPitBox } from '../../shared/pit';
import type { GameAudio } from '../audio/game-audio';
import type { RoomClient } from '../net/room-client';
import type { Vehicle } from '../physics/vehicle';

export interface RaceDeps {
  net: () => RoomClient;
  selfId: () => string;
  vehicle: () => Vehicle;
  /** Where every car is (self and the others), metres. */
  positions: () => Record<string, { x: number; z: number }>;
  /** Put our car at a place, upright and still. */
  placeCar: (role: CarRole, pose: GridSlot, keepTank?: boolean) => void;
  /** The car we are driving now, and a way to change to another without asking (used when the room says no). */
  role: () => CarRole;
  forceCar: (role: CarRole) => void;
  toast: (title: string, sub?: string, ms?: number) => void;
  nameOf: (id: string) => string;
  audio: GameAudio;
}

export interface RaceRow {
  id: string;
  name: string;
  role: CarRole;
  place: number;
  lap: number;
  finished: boolean;
  totalMs: number | null;
  scoreMs: number | null;
  bestMs: number | null;
  penaltyMs: number;
  you: boolean;
}

/** What the HUD draws. */
export interface RaceView {
  def: RaceDef;
  mode: RaceMode;
  phase: RacePhase;
  /** 4 is "ready", 3 2 1, then 0 for GO (shown for a second), or null. */
  count: number | null;
  /** Race clock in ms, 0 before the start. */
  clockMs: number;
  rows: RaceRow[];
  me: { place: number; of: number; lap: number; lapMs: number | null; bestMs: number | null; penaltyMs: number; finished: boolean; /** Mixed race: 0 when a car change is ready, else the seconds until it is. Null in a class race. */ carChange: number | null } | null;
}

/** How often a gate report is sent again if the room has not moved us on, in ms. */
const RESEND_MS = 700;
/** Resets are at most this often, so the penalty cannot be spammed by a held key. */
const RESET_COOLDOWN_MS = 1200;

/**
 * The race in play, from one player's seat. The room keeps the books; this watches our car for the
 * next gate and reports it, places the car on the grid and holds it for the countdown, and turns what
 * the room says into toasts, sounds and the view the HUD draws.
 */
export class RaceController {
  info: RaceInfo | null = null;
  private rxAt = 0;
  private sentGate = -1;
  private sentAt = 0;
  private placedFor = '';
  private lastCount: number | null = null;
  private lastResetAt = -1e9;
  /** The pit stop clock. */
  readonly pit = new PitTimer();
  private lastUpdate = 0;
  /** When the race finished, so the results card can wait a moment before it opens. */
  completedAt = 0;

  constructor(private readonly d: RaceDeps) {}

  get def(): RaceDef | undefined {
    return this.info ? raceById(this.info.id) : undefined;
  }

  /** From pressing Start until the last car is over the line: personal tanks, no car changes. */
  get active(): boolean {
    return !!this.info && this.info.phase !== 'finished';
  }

  get me(): Racer | undefined {
    return this.info?.racers.find((r) => r.id === this.d.selfId());
  }

  /** In the race, not watching it. */
  get isRacer(): boolean {
    return !!this.me;
  }

  /** The lights are not green yet and we are on the grid: the car is held. */
  holding(now: number): boolean {
    return this.isRacer && this.phaseAt(now) === 'countdown';
  }

  private key(info: RaceInfo | null): string {
    return info ? `${info.id}:${info.racers.map((r) => r.id).join(',')}:${info.mode}` : '';
  }

  /** The room's clock for this race, now: what it last said plus the time since. */
  elapsedMs(now: number): number {
    if (!this.info) return 0;
    return this.info.elapsedMs + (this.info.phase === 'finished' ? 0 : Math.max(0, now - this.rxAt));
  }

  phaseAt(now: number): RacePhase {
    if (!this.info) return 'finished';
    if (this.info.phase === 'finished') return 'finished';
    return this.elapsedMs(now) < 0 ? 'countdown' : 'racing';
  }

  onWelcome(info: RaceInfo | null | undefined, now: number): void {
    this.info = info ?? null;
    this.rxAt = now;
    this.sentGate = -1;
    this.lastCount = null;
    // Joined during a countdown as one of the racers (a reload): go to the grid.
    if (this.info && this.phaseAt(now) === 'countdown') this.placeOnGrid(now);
  }

  /** Called for every race message from the room. */
  onMessage(info: RaceInfo | null, event: RaceNotice | undefined, by: string | undefined, reason: string | undefined, now: number): void {
    const who = by ? (by === this.d.selfId() ? 'You' : this.d.nameOf(by)) : 'Someone';
    if (event === 'refused') {
      this.d.toast('Not allowed', reason ?? '', 4500);
      // We changed car on our own side and the room said no: go back to the car it has us in.
      const mine = info?.racers.find((r) => r.id === this.d.selfId());
      if (mine && mine.role !== this.d.role()) this.d.forceCar(mine.role);
      return;
    }
    const before = this.info;
    this.info = info;
    this.rxAt = now;
    if (!info) {
      if (event === 'abort') this.d.toast('Race ended', `${who} ended it.`, 3200);
      return;
    }
    const def = raceById(info.id);
    if (event === 'start' && def) {
      this.placedFor = '';
      this.lastCount = null;
      this.sentGate = -1;
      this.d.toast(def.name, `${who} started a ${info.mode === 'class' ? 'class' : 'mixed'} race, ${isSprint(def) ? 'one run to the finish' : `${def.laps} laps`}`, 3500);
      this.placeOnGrid(now);
    } else if (event === 'lap' && by === this.d.selfId() && def) {
      const me = this.me;
      const last = me?.lapMs[me.lapMs.length - 1];
      this.d.audio.ping('go', 0.7, 0);
      if (me && last !== undefined && !isSprint(def)) this.d.toast(`Lap ${me.lap} of ${def.laps}`, `${(last / 1000).toFixed(1)} s`, 2400);
    } else if (event === 'finish' || event === 'complete') {
      if (event === 'complete') this.completedAt = now;
      const who2 = by ? (by === this.d.selfId() ? 'You' : this.d.nameOf(by)) : '';
      if (by && event === 'finish' && before) this.d.toast(`${who2} finished`, '', 2400);
      if (by === this.d.selfId()) this.d.audio.ping('battery', 0.9, 0);
    }
  }

  /** Seconds until a car change is allowed (0 when it is), or null when this is not a mixed race we are in. */
  carChangeIn(now: number): number | null {
    const me = this.me;
    if (!this.info || this.info.mode !== 'mixed' || !me || me.finishedMs !== null) return null;
    if (this.phaseAt(now) !== 'racing') return 0;
    const left = (this.info.racers.find((r) => r.id === me.id)?.switchIn ?? 0) - Math.max(0, now - this.rxAt);
    return Math.max(0, Math.ceil(left / 1000));
  }

  /** May we change to this car now? A racer in a class race may not; in a mixed race there is a cooldown. */
  checkSwitch(role: CarRole, now: number): { ok: true } | { ok: false; reason: string } {
    const me = this.me;
    if (!this.info || !me) return { ok: true };
    if (this.info.mode !== 'mixed') return { ok: false, reason: 'A class race is one kind of car. A mixed race allows car changes.' };
    if (me.finishedMs !== null) return { ok: false, reason: 'You have finished.' };
    if (me.role === role) return { ok: true };
    const wait = this.carChangeIn(now);
    if (wait) return { ok: false, reason: `Car change ready in ${wait} s.` };
    return { ok: true };
  }

  /** We changed car: tell the room (it checks the cooldown too). */
  requestCar(role: CarRole): void {
    this.d.net().sendRace({ op: 'car', role });
  }

  start(id: string, mode: RaceMode): void {
    this.d.net().sendRace({ op: 'start', id, mode });
  }

  abort(): void {
    this.d.net().sendRace({ op: 'abort' });
  }

  /** The grid slot of this player: their place in the room's list of racers. */
  private placeOnGrid(now: number): void {
    const info = this.info;
    const def = this.def;
    const me = this.me;
    if (!info || !def || !me) return;
    const k = `${this.key(info)}@${Math.round(now - info.elapsedMs)}`;
    if (this.placedFor === k) return;
    this.placedFor = k;
    const slot = info.racers.findIndex((r) => r.id === me.id);
    this.d.placeCar(me.role, gridSlot(def, Math.max(0, slot)));
  }

  /** The R key during a race: back to the last gate, for a time penalty. False when it did nothing. */
  resetToGate(now: number): boolean {
    const def = this.def;
    const me = this.me;
    if (!def || !me || this.phaseAt(now) !== 'racing' || me.finishedMs !== null) return false;
    if (now - this.lastResetAt < RESET_COOLDOWN_MS) return false;
    this.lastResetAt = now;
    this.d.net().sendRace({ op: 'reset' });
    this.d.placeCar(me.role, checkpointPose(def, lastGate(def, me)), true); // the same tank: a reset does not refill it
    this.d.toast('Back on the last gate', '+5 s', 1800);
    return true;
  }

  /** Call every frame: the countdown beeps, and reporting the gate we are at. */
  update(now: number): void {
    const info = this.info;
    const def = this.def;
    if (!info || !def) return;
    const phase = this.phaseAt(now);
    if (phase === 'countdown' || (phase === 'racing' && this.elapsedMs(now) < 1000)) {
      const c = this.count(now);
      if (c !== this.lastCount) {
        this.lastCount = c;
        if (c !== null && c > 0 && c <= 3) this.d.audio.ping('wait', 0.7, 0);
        else if (c === 0) this.d.audio.ping('go', 1, 0);
      }
    }
    const me = this.me;
    const dt = this.lastUpdate ? Math.min(0.2, (now - this.lastUpdate) / 1000) : 0;
    this.lastUpdate = now;
    if (phase !== 'racing' || !me || me.finishedMs !== null) {
      this.pit.reset();
      return;
    }
    this.pitStop(def, now, dt);
    const gate = def.gates[me.gate];
    if (!gate) return;
    const t = this.d.vehicle().body.translation();
    if (Math.hypot(t.x - gate.x, t.z - gate.z) > gate.r) return;
    if (this.sentGate === me.gate && now - this.sentAt < RESEND_MS) return;
    this.sentGate = me.gate;
    this.sentAt = now;
    this.d.net().sendRace({ op: 'gate', i: me.gate });
  }

  /**
   * The pit box: sit still in it for a couple of seconds and the nitro tank is full again. Free, but the
   * seconds you spend there are not spent driving.
   */
  private pitStop(def: RaceDef, now: number, dt: number): void {
    const pit = def.pit;
    if (!pit) return;
    const car = this.d.vehicle();
    const t = car.body.translation();
    if (!this.pit.update(inPitBox(pit, t.x, t.z), car.speed, dt, now)) return;
    car.nitro.level = 1;
    this.d.audio.ping('battery', 0.8, 0);
    this.d.toast('Tank full', 'Pit stop done: go and use it', 2200);
  }

  /** 4 is "ready", 3 2 1, 0 is GO (for a second after the lights), null otherwise. */
  count(now: number): number | null {
    const e = this.elapsedMs(now);
    if (e < 0) return Math.ceil(-e / 1000);
    return e < 1000 ? 0 : null;
  }

  view(now: number): RaceView | null {
    const info = this.info;
    const def = this.def;
    if (!info || !def) return null;
    const selfId = this.d.selfId();
    const at = this.d.positions();
    const order = standings(def, { id: info.id, mode: info.mode, goAt: 0, racers: info.racers, startedBy: '', finishedAt: info.phase === 'finished' ? 1 : null }, at);
    const placeOf = new Map(order.map((p) => [p.id, p.place]));
    const rows: RaceRow[] = [...info.racers]
      .map((r) => ({
        id: r.id,
        name: this.d.nameOf(r.id),
        role: r.role,
        place: placeOf.get(r.id) ?? 0,
        lap: Math.min(info.laps, r.lap + (r.finishedMs === null ? 1 : 0)),
        finished: r.finishedMs !== null,
        totalMs: totalMs(r),
        scoreMs: scoreMs(def, info.mode, r),
        bestMs: bestLap(r),
        penaltyMs: r.penaltyMs,
        you: r.id === selfId,
      }))
      .sort((a, b) => a.place - b.place);
    const mine = rows.find((r) => r.you);
    const me = this.me;
    return {
      def,
      mode: info.mode,
      phase: this.phaseAt(now),
      count: this.count(now),
      clockMs: Math.max(0, this.elapsedMs(now)),
      rows,
      me: mine && me ? { place: mine.place, of: rows.length, lap: mine.lap, lapMs: me.lapMs[me.lapMs.length - 1] ?? null, bestMs: mine.bestMs, penaltyMs: me.penaltyMs, finished: mine.finished, carChange: this.carChangeIn(now) } : null,
    };
  }
}
