import type * as THREE from 'three';
import { ASHORE_DIST, newBot, sinkOf, stepBot, type BotEvent, type BotState, type Pt } from '../../shared/bot';
import type { Scenario } from '../../shared/scenario';
import type { Terrain } from '../../shared/terrain';
import { DeadCar, MUD_BOT } from '../render/dead-car';

/** How close a car must get to the bot to have found it, metres. */
export const BOT_FIND_REACH = 8;
/** How deep a fully stuck bot sits in the mud, metres. */
const SINK = 0.45;

export interface BotDeps {
  scene: THREE.Scene;
  terrain: Terrain;
  /** Is Mud Bog Rescue the mission in play (running or just finished). */
  active: () => boolean;
  /** The Hauler whose winch is hooked to the bot, or null. */
  winchBy: () => string | null;
  /** Can the team battery run a winch right now. */
  powered: () => boolean;
  /** Where a car is, by id. */
  where: (id: string) => Pt | null;
  /** Our own and every visible teammate's position. */
  cars: () => Pt[];
  /** Our own id. */
  selfId: () => string;
  /** Called on a step event, for toasts and for the Hauler to let go of the winch. */
  onEvent: (e: Exclude<BotEvent, null>, by: string | null) => void;
}

/**
 * Mud Bog Rescue's bot on this player's screen. Every browser runs the same pure rules (shared/bot.ts) from the same
 * winch messages, so the room keeps no state for it. It also owns the mission's flags, each latched for the run.
 */
export class BotController {
  private readonly car: DeadCar;
  private state: BotState = newBot({ x: 0, z: 0 });
  private shoreAt: Pt = { x: 0, z: 0 };
  private has = false;
  private found = false;
  private hooked = false;
  private charged = false;
  /** What to tell the crew about this run's trouble, or null. */
  hint: string | null = null;

  constructor(private readonly d: BotDeps) {
    this.car = new DeadCar(d.scene, d.terrain, { x: 0, z: 0 }, MUD_BOT);
  }

  /** The yard for a new run (or none): put the bot where the scenario says. */
  setScenario(sc: Scenario | null): void {
    const b = sc?.bot;
    this.has = !!b;
    this.hint = b?.hint ?? null;
    this.shoreAt = sc?.shore ?? { x: 0, z: 0 };
    this.state = newBot(b ?? { x: 0, z: 0 });
    this.found = this.hooked = this.charged = false;
    this.place();
  }

  /** Where the bot is now (it moves while it is towed). */
  get spot(): Readonly<Pt> {
    return this.state;
  }

  /** The flag it is towed to. */
  get shore(): Readonly<Pt> {
    return this.shoreAt;
  }

  get phase(): BotState['phase'] {
    return this.state.phase;
  }

  get carVisible(): boolean {
    return this.car.visible;
  }

  // The mission's flags. Each latches for the run, so a stage can be ticked even after the moment has passed.
  get isFound(): boolean {
    return this.found;
  }
  get isHooked(): boolean {
    return this.hooked || this.state.phase !== 'stuck';
  }
  get isFree(): boolean {
    return this.state.phase !== 'stuck';
  }
  get isAshore(): boolean {
    return this.state.phase === 'ashore';
  }
  get isCharged(): boolean {
    return this.charged;
  }

  /** The room told us a Relay charged the battery. It counts when it happens while the winch digs the bot out. */
  onCharge(): void {
    if (this.d.active() && this.state.phase === 'stuck' && this.d.winchBy()) this.charged = true;
  }

  private place(): void {
    this.car.moveTo(this.state.x, this.state.z, this.state.yaw, sinkOf(this.state) * SINK, this.state.phase === 'stuck' ? 0.12 : 0);
  }

  /** Every frame. */
  update(dt: number): void {
    const on = this.has && this.d.active();
    this.car.show(on);
    if (!on) return;
    const by = this.d.winchBy();
    if (by) this.hooked = true;
    if (!this.found && this.d.cars().some((c) => Math.hypot(c.x - this.state.x, c.z - this.state.z) <= BOT_FIND_REACH)) this.found = true;
    const r = stepBot(this.state, dt, { winchBy: by, powered: this.d.powered(), where: this.d.where, shore: this.shoreAt });
    this.state = r.state;
    if (r.event) this.d.onEvent(r.event, by ?? this.state.towBy);
    this.car.setAlive(this.state.phase === 'ashore');
    this.place();
    this.car.update(dt);
  }

  /** Is (x, z) at the flag. For the fireworks and tests. */
  atShore(x: number, z: number): boolean {
    return Math.hypot(x - this.shoreAt.x, z - this.shoreAt.z) <= ASHORE_DIST;
  }
}
