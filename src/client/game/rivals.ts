import type { CarRole, CarSpec } from '../../shared/cars';
import { lastGate } from '../../shared/race-logic';
import { checkpointPose, gridSlot, isSprint, type RaceDef } from '../../shared/races';
import { advance, BRAVE_A_LAT, IDLE_GAIN, IDLE_SECONDS, RivalDriver, rivalRoute, type Obstacle, type OtherCar, type Persona, type RivalPath } from '../../shared/rival-driver';
import type { TrackDef } from '../../shared/tracks';
import type { LocalRoom } from '../net/local-room';
import type { RemoteCar } from '../net/remote-car';
import { Vehicle } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import type { RaceController } from './race';

export type RivalLevel = 'easy' | 'normal' | 'hard';
export const RIVAL_LEVELS: readonly RivalLevel[] = ['easy', 'normal', 'hard'];
const LEVEL_KEY = 'blr-rival-level';
/** How brave the field is at each level, against the bravest lap that stays on the road. */
const LEVEL_SKILL: Record<RivalLevel, number> = { easy: 0.84, normal: 0.92, hard: 1 };

export function rivalLevel(): RivalLevel {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    return v === 'easy' || v === 'hard' ? v : 'normal';
  } catch {
    return 'normal';
  }
}

export function setRivalLevel(l: RivalLevel): void {
  try {
    localStorage.setItem(LEVEL_KEY, l);
  } catch {
    /* a private window: the level is for this race only */
  }
}

/** The three rivals: one quick and pushy, one tidy that saves its nitro, one fast but scrappy. */
export const RIVALS: ReadonlyArray<{ persona: Persona; paint: number; pace: number }> = [
  { persona: { name: 'Turbo Tess', skill: 1, consistency: 0.85, aggression: 0.85, reaction: 0.22, nitro: 'straights' }, paint: 0xe8364f, pace: 1 },
  { persona: { name: 'Professor Pip', skill: 0.97, consistency: 0.97, aggression: 0.3, reaction: 0.4, nitro: 'saver' }, paint: 0x2f9e5b, pace: 1 },
  { persona: { name: 'Skidmark', skill: 0.99, consistency: 0.55, aggression: 0.65, reaction: 0.3, nitro: 'straights' }, paint: 0x8a4fd8, pace: 1 },
];

export interface RivalDeps {
  pw: PhysicsWorld;
  specs: () => Readonly<Record<CarRole, CarSpec>>;
  room: () => LocalRoom | null;
  race: RaceController;
  remotes: () => ReadonlyMap<string, RemoteCar>;
  /** The player's car, for traffic and the catch-up. */
  player: () => Vehicle;
}

interface Rival {
  id: string;
  persona: Persona;
  paint: number;
  car: Vehicle;
  driver: RivalDriver;
  drawn: boolean;
  sentGate: number;
  sentAt: number;
  lostFor: number;
  stillFor: number;
  /** Seconds without gaining ground along the route, and the point it was last measured from. */
  idleFor: number;
  mark: number;
  resetAt: number;
}

const yawOf = (q: { x: number; y: number; z: number; w: number }): number => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));

/**
 * The rivals in a solo race: three cars this tab simulates on the same physics as the player's, each driven by a
 * RivalDriver, each a racer to the room (which keeps the books exactly as for players). They report their own gates,
 * take the same reset to the last gate, and ease off a little when far ahead of the player or push when far behind.
 */
export class RivalPack {
  private readonly rivals: Rival[] = [];
  private readonly path: RivalPath;
  private readonly halfWidth: number;
  private playerIdx = 0;
  readonly level: RivalLevel;

  constructor(
    private readonly d: RivalDeps,
    private readonly def: RaceDef,
    drawn: TrackDef | null,
    level: RivalLevel,
    obstacles: readonly Obstacle[] = [],
  ) {
    const r = rivalRoute(def, drawn, obstacles);
    this.path = r.path;
    this.halfWidth = r.halfWidth;
    this.level = level;
  }

  get ids(): string[] {
    return this.rivals.map((r) => r.id);
  }

  has(id: string): boolean {
    return this.rivals.some((r) => r.id === id);
  }

  /** Put the rivals in the room, in the player's class of car. */
  join(role: CarRole): void {
    const room = this.d.room();
    if (!room || this.rivals.length) return;
    const spec = this.d.specs()[role];
    RIVALS.forEach((x, i) => {
      const id = room.addRival(x.persona.name, role);
      if (!id) return;
      const g = gridSlot(this.def, i + 1);
      const car = new Vehicle(this.d.pw, spec, g.x, g.z, g.yaw);
      const persona = { ...x.persona, skill: x.persona.skill * LEVEL_SKILL[this.level] };
      const driver = new RivalDriver(this.path, spec, persona, this.halfWidth, BRAVE_A_LAT[role], 1000 + i * 77 + Math.floor(Math.random() * 1000));
      driver.locate(g.x, g.z);
      this.rivals.push({ id, persona, paint: x.paint, car, driver, drawn: false, sentGate: -1, sentAt: 0, lostFor: 0, stillFor: 0, idleFor: 0, mark: driver.index, resetAt: -1e9 });
    });
  }

  /** A race started: every rival to its grid slot (the room's order of racers). */
  toGrid(): void {
    const info = this.d.race.info;
    if (!info) return;
    for (const r of this.rivals) {
      const slot = info.racers.findIndex((x) => x.id === r.id);
      if (slot < 0) continue;
      const g = gridSlot(this.def, slot);
      r.car.placeAt(g.x, g.z, g.yaw);
      r.car.nitro.reset();
      r.driver.locate(g.x, g.z);
      r.sentGate = -1;
      r.lostFor = 0;
      r.stillFor = 0;
      r.idleFor = 0;
      r.mark = r.driver.index;
    }
  }

  /** Metres along the race: laps done and the distance round this lap. */
  private progress(lap: number, idx: number): number {
    return lap * this.path.length + idx * this.path.spacing;
  }

  private playerProgress(lap: number): number {
    const t = this.d.player().body.translation();
    const n = this.path.pts.length;
    let best = Infinity;
    for (let j = -10; j < 60; j++) {
      const i = this.path.closed ? (((this.playerIdx + j) % n) + n) % n : Math.min(n - 1, Math.max(0, this.playerIdx + j));
      const p = this.path.pts[i]!;
      const d = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
      if (d < best) {
        best = d;
        this.playerIdx = i;
      }
    }
    if (best > 40 * 40) {
      // Far from where we last saw it (a reset or a grid): look everywhere.
      this.path.pts.forEach((p, i) => {
        const d = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
        if (d < best) {
          best = d;
          this.playerIdx = i;
        }
      });
    }
    return this.progress(lap, this.playerIdx);
  }

  /** One physics step for every rival, before the world steps. */
  step(dt: number, now: number): void {
    const race = this.d.race;
    const info = race.info;
    if (!this.rivals.length) return;
    const phase = race.phaseAt(now);
    const sinceGreen = phase === 'racing' ? race.elapsedMs(now) / 1000 : 0;
    const me = race.me;
    const meProgress = me ? this.playerProgress(me.lap) : null;
    const pc = this.d.player();
    const pt = pc.body.translation();
    const plv = pc.body.linvel();
    const cars: Array<OtherCar & { id: string }> = this.rivals.map((r) => {
      const t = r.car.body.translation();
      const lv = r.car.body.linvel();
      return { id: r.id, x: t.x, z: t.z, vx: lv.x, vz: lv.z };
    });
    cars.push({ id: '', x: pt.x, z: pt.z, vx: plv.x, vz: plv.z });
    for (const r of this.rivals) {
      const racer = info?.racers.find((x) => x.id === r.id);
      const done = !racer || racer.finishedMs !== null || phase === 'finished';
      const hold = !info || phase === 'countdown';
      if (done && !hold) {
        // Over the line (or no race): roll to a stop.
        r.car.step({ throttle: 0, steer: 0, handbrake: r.car.speed < 2, nitro: false }, dt);
        continue;
      }
      // The catch-up: a little slower when far ahead of the player, a little quicker when far behind.
      let pace = 1;
      if (racer && meProgress !== null && me && me.finishedMs === null) {
        const gap = this.progress(racer.lap, r.driver.index) - meProgress;
        if (gap > 35) pace = Math.max(0.84, 1 - (gap - 35) / 350);
        else if (gap < -35) pace = Math.min(1.06, 1 + (-gap - 35) / 500);
      }
      const t = r.car.body.translation();
      const out = r.driver.drive(
        { x: t.x, z: t.z, yaw: yawOf(r.car.body.rotation()), speed: r.car.forwardSpeed(), tank: r.car.nitro.level, grounded: r.car.grounded },
        cars.filter((c) => c.id !== r.id),
        dt,
        { hold, sinceGreen, pace, lastLap: !!racer && (isSprint(this.def) || racer.lap >= this.def.laps - 1) },
      );
      r.lostFor = out.off > this.halfWidth * 3 || r.car.flippedFor > 1.5 ? r.lostFor + dt : 0;
      r.stillFor = phase === 'racing' && Math.abs(r.car.speed) < 0.8 ? r.stillFor + dt : 0;
      r.idleFor = phase === 'racing' && advance(r.mark, r.driver.index, this.path.pts.length) < IDLE_GAIN ? r.idleFor + dt : 0;
      if (r.idleFor === 0) r.mark = r.driver.index;
      r.car.step(out, dt);
    }
  }

  afterPhysics(): void {
    for (const r of this.rivals) r.car.afterPhysics();
  }

  /** Once a frame: gates, resets, and drawing them. */
  update(now: number, frame: number, alpha: number): void {
    const race = this.d.race;
    const info = race.info;
    const room = this.d.room();
    const remotes = this.d.remotes();
    for (const r of this.rivals) {
      const rc = remotes.get(r.id);
      if (rc && !r.drawn) {
        rc.drive(r.car, r.paint);
        r.drawn = true;
      }
      rc?.update(now, frame, alpha);
      const racer = info?.racers.find((x) => x.id === r.id);
      if (!info || !racer || !room || racer.finishedMs !== null || race.phaseAt(now) !== 'racing') continue;
      // Lost, flipped or stuck for good: the same reset to the last gate a player gets, with its penalty.
      if ((r.lostFor > 2 || r.stillFor > 6 || r.idleFor > IDLE_SECONDS) && now - r.resetAt > 3000) {
        r.resetAt = now;
        room.rivalSay(r.id, { type: 'race', op: 'reset' });
        const p = checkpointPose(this.def, lastGate(this.def, racer));
        r.car.placeAt(p.x, p.z, p.yaw);
        r.driver.locate(p.x, p.z);
        r.lostFor = 0;
        r.stillFor = 0;
        r.idleFor = 0;
        r.mark = r.driver.index;
        continue;
      }
      const gate = this.def.gates[racer.gate];
      if (!gate) continue;
      const t = r.car.body.translation();
      if (Math.hypot(t.x - gate.x, t.z - gate.z) > gate.r) continue;
      if (r.sentGate === racer.gate && now - r.sentAt < 400) continue;
      r.sentGate = racer.gate;
      r.sentAt = now;
      room.rivalSay(r.id, { type: 'race', op: 'gate', i: racer.gate });
    }
  }

  dispose(): void {
    for (const r of this.rivals) r.car.dispose();
    this.rivals.length = 0;
  }
}
