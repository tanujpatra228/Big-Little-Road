import type { CarRole } from '../cars';
import { MAX_PLAYERS, type ClientMsg, type LobbyInfo, type LobbyNotice, type LobbyPlan, type MissionNotice, type PlayerInfo, type RaceNotice, type RoomRules, type ServerMsg } from './protocol';
import { PropsLogic, toInfo, type PropState } from './props';
import { GOAL_COOLDOWN_MS, goalById } from '../goals';
import { CHARGE_AMOUNT, CHARGE_COOLDOWN, SharedBattery, toBatteryInfo } from '../battery';
import { addReset, playerLeft, report, startMission, toInfo as missionToInfo, type MissionDef, type MissionEvent, type MissionInfo, type MissionState } from '../mission-logic';
import { missionById } from '../missions';
import { canSwitch, carReset, gatePassed, phaseOf, racerLeft, startRace, switchCar as raceSwitchCar, toInfo as raceToInfo, type RaceInfo, type RaceMode, type RaceState } from '../race-logic';
import { CUSTOM_RACE_ID, raceById, type RaceDef } from '../races';
import { raceFromCode } from '../custom-race';
import { DEFAULT_MAP, mapById, parseMapId, type MapId } from '../maps';
import { buildTrack } from '../track-build';
import { decodeDrawing } from '../track-share';
import { DROP_REACH, ITEM_KINDS, ITEMS, PICKUP_RANGE, REFUSALS, dropItem, newTools, pickUp, restoreTools, toWire, toolsFor, type Tools } from '../toolbox';

/**
 * All room rules in one pure state machine: no sockets, no timers, no clock of its own.
 * The Durable Object feeds it messages and the time, and sends what it returns.
 */

export type Target = { conn: string } | { except: string } | 'all';
export interface Out {
  to: Target;
  msg: ServerMsg;
}
export interface Result {
  out: Out[];
  close: Array<{ conn: string; reason: string }>;
}

export interface Player {
  id: string;
  name: string;
  role: CarRole;
  key: string;
  conn: string;
  tokens: number;
  lastRefill: number;
  violations: number;
  /** Where this player's car last said it was (metres). Not saved: it is known again with the next pose. */
  pos?: { x: number; z: number };
}

/** What survives a hibernation: rebuilt from storage when the room wakes. */
export interface SavedPlayer {
  id: string;
  name: string;
  role: CarRole;
  key: string;
  conn: string;
}

/** The lobby as saved with the room. */
export interface SavedLobby {
  host: string | null;
  session: 'lobby' | 'live';
  plan: LobbyPlan;
  ready: string[];
  returnAfter: boolean;
}

const BUCKET = 40; // burst of frames
const REFILL_PER_S = 30;
const MAX_VIOLATIONS = 300;
const none = (): Result => ({ out: [], close: [] });

export class RoomLogic {
  readonly players = new Map<string, Player>();
  props = new PropsLogic();
  /** The team battery. Not saved across a hibernation: a room that slept long enough has refilled anyway. */
  readonly battery = new SharedBattery();
  private lastNow = 0;
  /** Rules the whole room shares. Saved with the room: a room that slept must still remember what everyone agreed. */
  rules: RoomRules = { signal: false };
  /** The mission being played, if any. Saved with the room so a hibernation does not lose it. */
  mission: MissionState | null = null;
  /** The race being run, if any (it stays, finished, until someone ends it). Saved with the room. */
  race: RaceState | null = null;
  /** Which map the room is on. Saved with the room, so a room that slept wakes on the same ground. */
  map: MapId = DEFAULT_MAP;
  /** The drawn track the room is on (its code, see track-share.ts), when the map is 'custom'. Saved with the room. */
  track: string | null = null;
  /** A solo race against rivals: this player starts from the back of the grid, to fight their way to the front. */
  backOfGrid: string | null = null;
  /** The shared toolbox and what has been put down from it. Saved with the room. */
  tools: Tools = newTools();
  /** When each Relay last charged the battery (room clock, ms). Not saved: a slept room has cooled down. */
  private readonly chargedAt = new Map<string, number>();
  /** Winches that are reeling: the Hauler's id to what it hooked. In memory only: a winch lasts seconds. */
  private readonly winches = new Map<string, string>();
  /** When each goal last fired, to avoid celebrating one run many times. Not persisted. */
  private readonly goalAt = new Map<string, number>();
  /** Who sets the room up: the first in, passed to the longest-standing player (lowest slot) when they leave. Saved. */
  host: string | null = null;
  /** In the lobby (between sessions) or playing. Saved. */
  session: 'lobby' | 'live' = 'lobby';
  /** What the room plays next. Saved. */
  plan: LobbyPlan = { kind: 'free' };
  /** Who has said they are ready for the plan. Saved. */
  readonly ready = new Set<string>();
  /** The session was started from the lobby with a race or a mission: when that ends, the room goes back to the lobby. */
  private returnAfter = false;

  constructor(readonly code: string) {}

  static restore(code: string, saved: SavedPlayer[], liveConns: Iterable<string>, now: number, props: PropState[] = [], rules: RoomRules = { signal: false }, mission: MissionState | null = null, tools: Tools | null = null, map: string | null = null, race: RaceState | null = null, track: string | null = null, lobby: SavedLobby | null = null): RoomLogic {
    const room = new RoomLogic(code);
    room.map = parseMapId(map);
    // A room on a drawn track needs the track: without a good one it goes back to the default map.
    if (room.map === 'custom') {
      if (track && decodeDrawing(track)) room.track = track;
      else room.map = DEFAULT_MAP;
    }
    room.mission = mission && missionById(mission.id) ? mission : null;
    room.race = race && room.raceDef(race.id) && Array.isArray(race.racers) ? { ...race, racers: race.racers.map((r) => ({ ...r, adjMs: r.adjMs ?? 0, adjAt: r.adjAt ?? 0, switchAt: r.switchAt ?? null })) } : null;
    room.props = PropsLogic.restore(props);
    room.rules = { signal: !!rules.signal };
    room.tools = restoreTools(tools);
    const live = new Set(liveConns);
    for (const p of saved) {
      if (!live.has(p.conn)) continue; // their socket died while we slept
      room.players.set(p.id, { ...p, tokens: BUCKET, lastRefill: now, violations: 0 });
    }
    // Nobody is left from the group that started it: do not hand the next group a half-finished mission,
    // and put back any rules it had changed.
    if (room.players.size === 0 && room.mission) {
      if (room.mission.rulesBefore) room.rules = { ...room.mission.rulesBefore };
      room.mission = null;
    }
    if (room.players.size === 0) {
      room.race = null; // nobody left to race
      room.tools = newTools();
    } // the next group starts with a full box and an empty yard
    if (lobby && room.players.size > 0) {
      room.host = lobby.host && room.players.has(lobby.host) ? lobby.host : room.firstPlayer();
      room.session = lobby.session === 'live' ? 'live' : 'lobby';
      room.plan = room.validPlan(lobby.plan) ? lobby.plan : { kind: 'free' };
      for (const id of Array.isArray(lobby.ready) ? lobby.ready : []) if (room.players.has(id)) room.ready.add(id);
      room.returnAfter = !!lobby.returnAfter;
    } else room.host = room.firstPlayer();
    return room;
  }

  save(): SavedPlayer[] {
    return [...this.players.values()].map(({ id, name, role, key, conn }) => ({ id, name, role, key, conn }));
  }

  saveMission(): MissionState | null {
    return this.mission ? { ...this.mission, progress: { ...this.mission.progress } } : null;
  }

  saveRace(): RaceState | null {
    return this.race ? { ...this.race, racers: this.race.racers.map((r) => ({ ...r, lapMs: [...r.lapMs] })) } : null;
  }

  saveLobby(): SavedLobby {
    return { host: this.host, session: this.session, plan: { ...this.plan }, ready: [...this.ready], returnAfter: this.returnAfter };
  }

  saveMap(): string {
    return this.map;
  }

  saveTrack(): string | null {
    return this.track;
  }

  saveTools(): Tools {
    return { stock: { ...this.tools.stock }, placed: this.tools.placed.map((p) => ({ ...p })), next: this.tools.next };
  }

  saveRules(): RoomRules {
    return { ...this.rules };
  }

  saveProps(): PropState[] {
    return this.props.save();
  }

  info(p: Player): PlayerInfo {
    return { id: p.id, name: p.name, role: p.role };
  }

  private byConn(conn: string): Player | undefined {
    for (const p of this.players.values()) if (p.conn === conn) return p;
    return undefined;
  }

  /** The longest-standing player (the lowest slot): who becomes host when the host goes. */
  private firstPlayer(): string | null {
    return [...this.players.keys()].sort()[0] ?? null;
  }

  lobbyInfo(): LobbyInfo {
    return { host: this.host, session: this.session, plan: { ...this.plan }, ready: [...this.ready].sort() };
  }

  private lobbyOut(event?: LobbyNotice, by?: string): Out {
    return { to: 'all', msg: { type: 'lobby', lobby: this.lobbyInfo(), ...(event ? { event } : {}), ...(by ? { by } : {}) } };
  }

  /** A refusal for anything only the host may do, or null when this player is the host. */
  private notHost(conn: string, p: Player): Result | null {
    if (!this.host || this.host === p.id) return null;
    const name = this.players.get(this.host)?.name ?? 'the host';
    return { out: [{ to: { conn }, msg: { type: 'lobby', lobby: this.lobbyInfo(), event: 'refused', reason: `Only the host (${name}) can do that.` } }], close: [] };
  }

  /** A plan this room can play on its map. */
  private validPlan(plan: LobbyPlan | null | undefined): plan is LobbyPlan {
    if (!plan || typeof plan !== 'object') return false;
    if (plan.kind === 'free') return true;
    if (plan.kind === 'race') return this.raceDef(plan.id)?.map === this.map && (plan.mode === 'class' || plan.mode === 'mixed');
    if (plan.kind === 'mission') return !!missionById(plan.id) && !!mapById(this.map)?.features.missions;
    return false;
  }

  /** Back to the lobby: the session is over, nobody is ready for the next one yet. */
  private toLobby(by?: string): Out[] {
    if (this.session === 'lobby' && !this.returnAfter && this.ready.size === 0) return [];
    this.session = 'lobby';
    this.returnAfter = false;
    this.ready.clear();
    return [this.lobbyOut('back', by)];
  }

  private lobbyMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'lobby' }>, now: number): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'lobby', lobby: this.lobbyInfo(), event: 'refused', reason } }], close: [] });
    if (msg.op === 'ready') {
      if (this.ready.has(p.id) === msg.on) return none();
      if (msg.on) this.ready.add(p.id);
      else this.ready.delete(p.id);
      return { out: [this.lobbyOut(undefined, p.id)], close: [] };
    }
    const host = this.notHost(conn, p);
    if (host) return host;
    switch (msg.op) {
      case 'plan': {
        const kind = msg.plan.kind;
        if (!this.validPlan(msg.plan)) return refuse(kind === 'mission' ? 'Missions are played in the backyard.' : 'That race is not on this map.');
        this.plan = { ...msg.plan };
        this.ready.clear(); // ready for something else is not ready for this
        return { out: [this.lobbyOut(undefined, p.id)], close: [] };
      }
      case 'start': {
        const waiting = [...this.players.values()].filter((q) => q.id !== p.id && !this.ready.has(q.id));
        if (waiting.length) return refuse(`Waiting for ${waiting.map((q) => q.name).join(', ')} to be ready.`);
        const plan = this.plan;
        let started: Result = none();
        if (plan.kind === 'race') started = this.beginRace(conn, p, plan.id, plan.mode, now);
        else if (plan.kind === 'mission') started = this.beginMission(conn, p, plan.id, now);
        // A refusal goes only to the host; a start goes to everyone.
        if (started.out.some((o) => typeof o.to === 'object' && 'conn' in o.to)) return started;
        this.session = 'live';
        this.returnAfter = plan.kind !== 'free';
        this.ready.clear();
        return { out: [...started.out, this.lobbyOut('start', p.id)], close: [] };
      }
      case 'back': {
        const out: Out[] = [];
        if (this.raceActive(now)) {
          this.race = null;
          out.push({ to: 'all', msg: { type: 'race', race: null, event: 'abort', by: p.id } });
        }
        if (this.mission?.status === 'running') {
          out.push(...this.restoreRules(), ...this.stopWinchesOn('bot', now));
          this.mission = null;
          out.push({ to: 'all', msg: { type: 'mission', mission: null, event: 'abort', by: p.id } });
        }
        if (this.session === 'lobby' && !out.length) return none();
        this.session = 'lobby';
        this.returnAfter = false;
        this.ready.clear();
        out.push(this.lobbyOut('back', p.id));
        return { out, close: [] };
      }
    }
  }

  private freeId(): string | null {
    for (let i = 1; i <= MAX_PLAYERS; i++) if (!this.players.has(`p${i}`)) return `p${i}`;
    return null;
  }

  hello(conn: string, msg: Extract<ClientMsg, { type: 'hello' }>, now: number): Result {
    if (this.byConn(conn)) return { out: [], close: [{ conn, reason: 'duplicate hello' }] };

    // Same key: a reload or a reconnect. Take the old slot back and drop the stale socket.
    let existing: Player | undefined;
    for (const p of this.players.values()) if (p.key === msg.key) existing = p;
    if (existing) {
      const stale = existing.conn;
      existing.conn = conn;
      existing.name = msg.name;
      existing.role = msg.role;
      existing.tokens = BUCKET;
      existing.lastRefill = now;
      return {
        out: this.welcomeAndJoin(existing, conn, now),
        close: stale !== conn ? [{ conn: stale, reason: 'replaced' }] : [],
      };
    }

    const id = this.freeId();
    if (!id) return { out: [{ to: { conn }, msg: { type: 'full' } }], close: [{ conn, reason: 'room full' }] };
    const p: Player = { id, name: msg.name, role: msg.role, key: msg.key, conn, tokens: BUCKET, lastRefill: now, violations: 0 };
    this.players.set(id, p);
    if (!this.host || !this.players.has(this.host)) this.host = id; // the first in sets the room up
    return { out: this.welcomeAndJoin(p, conn, now), close: [] };
  }

  private welcomeAndJoin(p: Player, conn: string, now: number): Out[] {
    return [
      { to: { conn }, msg: { type: 'welcome', id: p.id, code: this.code, max: MAX_PLAYERS, players: [...this.players.values()].map((q) => this.info(q)), props: [...this.props.props.values()].map(toInfo), battery: toBatteryInfo(this.battery.snapshot(now)), rules: { ...this.rules }, mission: this.missionInfo(now), tools: toWire(this.tools), map: this.map, ...(this.track ? { track: this.track } : {}), race: this.raceInfo(now), lobby: this.lobbyInfo() } },
      { to: { except: conn }, msg: { type: 'join', player: this.info(p) } },
    ];
  }

  /** Every non-hello frame. Unknown connections get closed. Flooders get dropped, then closed. */
  message(conn: string, msg: ClientMsg, now: number): Result {
    const p = this.byConn(conn);
    if (!p) return { out: [], close: [{ conn, reason: 'no hello' }] };
    this.lastNow = now;

    p.tokens = Math.min(BUCKET, p.tokens + ((now - p.lastRefill) / 1000) * REFILL_PER_S);
    p.lastRefill = now;
    if (p.tokens < 1) {
      p.violations++;
      return p.violations > MAX_VIOLATIONS ? { out: [], close: [{ conn, reason: 'rate limit' }] } : none();
    }
    p.tokens -= 1;

    switch (msg.type) {
      case 'hello':
        return { out: [], close: [{ conn, reason: 'duplicate hello' }] };
      case 'pose': {
        const { type: _t, ...frame } = msg;
        p.pos = { x: frame.x / 100, z: frame.z / 100 };
        return { out: [{ to: { except: conn }, msg: { type: 'pose', id: p.id, ...frame } }], close: [] };
      }
      case 'car': {
        p.role = msg.role;
        const out: Out[] = [{ to: 'all', msg: { type: 'car', id: p.id, role: msg.role } }];
        if (msg.role !== 'hauler') out.push(...this.stopWinch(p.id, now)); // the winch is on the Hauler
        return { out, close: [] };
      }
      case 'horn':
        return { out: [{ to: { except: conn }, msg: { type: 'horn', id: p.id, on: msg.on } }], close: [] };
      case 'nitro': {
        // The flame goes to everyone else as before. The battery is the room's: boosting spends it.
        const flame: Out = { to: { except: conn }, msg: { type: 'nitro', id: p.id, on: msg.on } };
        // In a race everyone has their own tank, kept on their own browser: the team battery is not theirs to spend.
        if (this.raceActive(now)) return { out: [flame], close: [] };
        if (msg.on) {
          if (!this.battery.start(p.id, now)) {
            // Empty or locked out: do not show a flame, and tell this player so their own view agrees.
            return { out: [{ to: { conn }, msg: { type: 'battery', battery: toBatteryInfo(this.battery.snapshot(now)) } }], close: [] };
          }
          return { out: [flame, this.batteryOut(now)], close: [] };
        }
        const was = this.battery.isBoosting(p.id);
        this.battery.stop(p.id, now);
        return { out: was ? [flame, this.batteryOut(now)] : [flame], close: [] };
      }
      case 'rules': {
        if (this.rules.signal === msg.signal) return none();
        if (msg.signal && !mapById(this.map)?.features.radio) return none(); // there is no radio base on this map
        const host = this.notHost(conn, p);
        if (host) return host;
        this.rules = { ...this.rules, signal: msg.signal };
        return { out: [{ to: 'all', msg: { type: 'rules', signal: msg.signal, by: p.id } }], close: [] };
      }
      case 'mission':
        return this.missionMessage(conn, p, msg, now);
      case 'race':
        return this.raceMessage(conn, p, msg, now);
      case 'tool':
        return this.toolMessage(conn, p, msg);
      case 'map':
        return this.mapMessage(conn, p, msg);
      case 'track':
        return this.trackMessage(conn, p, msg);
      case 'lobby':
        return this.lobbyMessage(conn, p, msg, now);
      case 'charge':
        return this.charge(conn, p, msg, now);
      case 'winch':
        return this.winch(conn, p, msg, now);
      case 'ping':
        return { out: [{ to: { except: conn }, msg: { type: 'ping', id: p.id, kind: msg.kind, x: msg.x, z: msg.z } }], close: [] };
      case 'attach': {
        const changed = this.props.attach(p.id, msg.prop, msg.end);
        return changed ? { out: [{ to: 'all', msg: { type: 'prop', prop: toInfo(changed) } }], close: [] } : none();
      }
      case 'reset': {
        const changed = this.props.reset(msg.prop);
        return changed ? { out: [{ to: 'all', msg: { type: 'prop', prop: toInfo(changed) } }], close: [] } : none();
      }
      case 'goal': {
        if (!goalById(msg.id) || goalById(msg.id)?.missionOnly) return none(); // mission goals are reported through the mission
        const last = this.goalAt.get(msg.id);
        if (last !== undefined && now - last < GOAL_COOLDOWN_MS) return none();
        this.goalAt.set(msg.id, now);
        return { out: [{ to: 'all', msg: { type: 'goal', id: msg.id, by: p.id } }], close: [] };
      }
      case 'detach': {
        const changed = this.props.detach(p.id, { x: msg.x / 100, z: msg.z / 100, yaw: msg.yaw / 1000 });
        return changed ? { out: [{ to: 'all', msg: { type: 'prop', prop: toInfo(changed) } }], close: [] } : none();
      }
    }
  }

  private winchId(playerId: string): string {
    return `winch:${playerId}`;
  }

  /** Stops one player's winch, if it is running: gives the battery back its drain and tells everyone. */
  private stopWinch(playerId: string, now: number): Out[] {
    if (!this.winches.delete(playerId)) return [];
    this.battery.stop(this.winchId(playerId), now);
    return [{ to: 'all', msg: { type: 'winch', by: playerId, on: false } }, this.batteryOut(now)];
  }

  /** Stops every winch that is hooked to this target (a player who left, a stake that was picked up). */
  private stopWinchesOn(target: string, now: number): Out[] {
    const out: Out[] = [];
    for (const [by, to] of [...this.winches]) if (to === target) out.push(...this.stopWinch(by, now));
    return out;
  }

  private winch(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'winch' }>, now: number): Result {
    const no = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'winch', by: p.id, on: false, reason } }], close: [] });
    if (msg.op === 'stop') return { out: this.stopWinch(p.id, now), close: [] };
    if (p.role !== 'hauler') return no('Only the Hauler has a winch. Press 2 for the Hauler.');
    const t = msg.target;
    if (t === 'bot') {
      if (this.mission?.id !== 'mudbog' || this.mission.status !== 'running') return no('There is no bot to hook.');
    } else if (t.startsWith('p')) {
      if (t === p.id || !this.players.has(t)) return no('There is no one there to hook.');
    } else if (!this.tools.placed.some((o) => o.id === t && o.kind === 'stake')) return no('That stake is gone.');
    const out = this.stopWinch(p.id, now); // hooking something new lets go of the old one
    if (!this.battery.start(this.winchId(p.id), now)) return { out: [...out, ...no('The team battery is empty.').out], close: [] };
    this.winches.set(p.id, t);
    out.push({ to: 'all', msg: { type: 'winch', by: p.id, on: true, target: t } }, this.batteryOut(now));
    return { out, close: [] };
  }

  /** A Relay truck tops up the team battery. Relay only, and not more often than the cooldown. */
  private charge(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'charge' }>, now: number): Result {
    const no = (reason: string, wait?: number): Result => ({ out: [{ to: { conn }, msg: { type: 'charge', by: p.id, ok: false, x: 0, z: 0, wait, reason } }], close: [] });
    if (p.role !== 'relay') return no('Only the Relay truck can charge the battery. Press 3 for the Relay.');
    const last = this.chargedAt.get(p.id);
    if (last !== undefined && now - last < CHARGE_COOLDOWN * 1000) return no('The charger is still warming up.', Math.ceil((CHARGE_COOLDOWN * 1000 - (now - last)) / 1000));
    this.chargedAt.set(p.id, now);
    this.battery.topUp(CHARGE_AMOUNT, now);
    // Where the Relay says it is: a parked car sends no poses, and a room that slept has forgotten them.
    return { out: [{ to: 'all', msg: { type: 'charge', by: p.id, ok: true, x: msg.x, z: msg.z } }, this.batteryOut(now)], close: [] };
  }

  /** Anyone can change the room's map, unless a mission is running. Everyone is told and reloads into it. */
  private mapMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'map' }>): Result {
    const def = mapById(msg.id);
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'map', id: this.map, reason } }], close: [] });
    if (!def) return refuse('There is no such map.');
    if (def.id === 'custom') return refuse('A drawn track is shared from the editor, not picked from the list.');
    if (def.id === this.map) return none();
    const host = this.notHost(conn, p);
    if (host) return host;
    if (this.mission?.status === 'running') return refuse('Finish or end the mission first.');
    if (this.raceActive(this.lastNow)) return refuse('Finish or end the race first.');
    this.map = def.id;
    this.track = null;
    this.startFresh();
    return { out: [{ to: 'all', msg: { type: 'map', id: def.id, by: p.id } }, this.lobbyOut(undefined, p.id)], close: [] };
  }

  /** A new place starts clean: no race, no mission, no radio rule, a full toolbox, the plank where it starts. */
  private startFresh(): void {
    // A new place is a new session: back in the lobby, with a plan that fits anywhere.
    this.session = 'lobby';
    this.plan = { kind: 'free' };
    this.ready.clear();
    this.returnAfter = false;
    this.race = null;
    this.mission = null;
    this.rules = { signal: false };
    this.props = new PropsLogic();
    this.tools = newTools();
    this.winches.clear();
  }

  /** Anyone can put a drawn track in the room, under the same rules as a map change. The room checks the track builds, as it must for everyone. */
  private trackMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'track' }>): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'map', id: this.map, reason, ...(this.track ? { track: this.track } : {}) } }], close: [] });
    const drawing = decodeDrawing(msg.code);
    if (!drawing) return refuse('That is not a track.');
    const built = buildTrack(drawing);
    if (!built.ok) return refuse(`That track is not a road: ${built.message}`);
    if (this.map === 'custom' && this.track === msg.code) return none();
    const host = this.notHost(conn, p);
    if (host) return host;
    if (this.mission?.status === 'running') return refuse('Finish or end the mission first.');
    if (this.raceActive(this.lastNow)) return refuse('Finish or end the race first.');
    this.map = 'custom';
    this.track = msg.code;
    this.startFresh();
    return { out: [{ to: 'all', msg: { type: 'map', id: 'custom', by: p.id, track: msg.code } }, this.lobbyOut(undefined, p.id)], close: [] };
  }

  private toolsOut(event?: 'drop' | 'pickup' | 'reset' | 'refused', by?: string, kind?: string): Out {
    return { to: 'all', msg: { type: 'tools', tools: toWire(this.tools), event, by, kind } };
  }

  private toolMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'tool' }>): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'tools', tools: toWire(this.tools), event: 'refused', reason } }], close: [] });
    if (msg.op === 'drop') {
      const x = msg.x / 100;
      const z = msg.z / 100;
      const reach = (mapById(this.map)?.size ?? 160) / 2 - 3;
      if (Math.abs(x) > reach || Math.abs(z) > reach) return refuse('That is outside the map.');
      // A drop must be near the car that makes it (checked when the room knows where the car is).
      if (p.pos && Math.hypot(p.pos.x - x, p.pos.z - z) > DROP_REACH) return refuse('That is too far from your car.');
      const kind = ITEM_KINDS.find((k) => ITEMS[k].letter === msg.kind);
      if (!kind) return refuse(REFUSALS['bad-kind']);
      if (!toolsFor(this.missionDef()?.tools).includes(kind)) return refuse(REFUSALS['not-offered']);
      const r = dropItem(this.tools, kind, { x, z, yaw: msg.yaw / 1000 }, p.id);
      if ('error' in r) return refuse(REFUSALS[r.error]);
      this.tools = r.tools;
      return { out: [this.toolsOut('drop', p.id, r.placed.kind)], close: [] };
    }
    const item = this.tools.placed.find((o) => o.id === msg.id);
    if (!item) return refuse(REFUSALS.unknown);
    if (p.pos && Math.hypot(p.pos.x - item.x, p.pos.z - item.z) > PICKUP_RANGE + 3) return refuse('You are too far from it.');
    const r = pickUp(this.tools, msg.id);
    if ('error' in r) return refuse(REFUSALS[r.error]);
    this.tools = r.tools;
    return { out: [this.toolsOut('pickup', p.id, r.kind), ...this.stopWinchesOn(msg.id, this.lastNow)], close: [] };
  }

  private playerIds(): string[] {
    return [...this.players.keys()];
  }

  private missionDef(): MissionDef | undefined {
    return this.mission ? missionById(this.mission.id) : undefined;
  }

  /** The mission as everyone is told about it, or null when there is none. */
  missionInfo(now: number): MissionInfo | null {
    const def = this.missionDef();
    return this.mission && def ? missionToInfo(def, this.mission, now, this.playerIds()) : null;
  }

  private missionOut(now: number, event?: MissionNotice, by?: string): Out {
    return { to: 'all', msg: { type: 'mission', mission: this.missionInfo(now), event, by } };
  }

  /** Puts the room rules back the way they were before the mission changed them. */
  private restoreRules(): Out[] {
    const before = this.mission?.rulesBefore;
    if (!before) return [];
    this.rules = { ...before };
    return [{ to: 'all', msg: { type: 'rules', signal: this.rules.signal, by: this.mission!.startedBy } }];
  }

  /** The events a change produced, as messages: a stage moved on, or the mission was completed (rules go back). */
  private missionEvents(events: MissionEvent[], now: number, by: string): Out[] {
    const out: Out[] = [];
    if (events.includes('complete')) {
      out.push(this.missionOut(now, 'complete', by));
      out.push(...this.restoreRules(), ...this.stopWinchesOn('bot', now));
      if (this.returnAfter) out.push(...this.toLobby());
    } else if (events.includes('stage')) out.push(this.missionOut(now, 'stage', by));
    else out.push(this.missionOut(now));
    return out;
  }

  /** Starts a mission (checked as for everyone): the start messages, or a refusal to the one who asked. */
  private beginMission(conn: string, p: Player, id: string, now: number): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'mission', mission: this.missionInfo(now), event: 'refused', reason } }], close: [] });
    const def = missionById(id);
    if (!def) return refuse('There is no such mission.');
    if (this.mission?.status === 'running') return refuse('A mission is already running.');
    if (this.raceActive(now)) return refuse('A race is on. Finish or end it first.');
    if (this.players.size < def.minPlayers) return refuse(`${def.name} needs ${def.minPlayers} players.`);
    if (!mapById(this.map)?.features.missions) return refuse('Missions are played in the backyard. Change the map first.');
    const out: Out[] = [];
    // The mission may need its own rules (restored when it ends).
    const changes = def.rules && Object.entries(def.rules).some(([k, v]) => this.rules[k as keyof RoomRules] !== v);
    const before = changes ? { ...this.rules } : null;
    if (def.rules) this.rules = { ...this.rules, ...def.rules };
    // A fresh scenario every run (where the lost car is, new ponds), the same for everyone.
    let seed = 2166136261;
    for (const ch of `${this.code}:${now}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    this.mission = startMission(def, now, p.id, before, seed >>> 0 || 1);
    // Props that nobody holds go back to where they start, so every attempt begins the same way.
    for (const prop of this.props.props.values()) {
      if (prop.holders[0] || prop.holders[1]) continue;
      const changed = this.props.reset(prop.id);
      if (changed) out.push({ to: 'all', msg: { type: 'prop', prop: toInfo(changed) } });
    }
    if (changes) out.push({ to: 'all', msg: { type: 'rules', signal: this.rules.signal, by: p.id } });
    // A full box and an empty yard, so every attempt begins the same way.
    this.tools = newTools();
    out.push(this.toolsOut('reset', p.id));
    out.push(this.missionOut(now, 'start', p.id));
    return { out, close: [] };
  }

  private missionMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'mission' }>, now: number): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'mission', mission: this.missionInfo(now), event: 'refused', reason } }], close: [] });
    switch (msg.op) {
      case 'start': {
        const host = this.notHost(conn, p);
        if (host) return host;
        return this.beginMission(conn, p, msg.id, now);
      }
      case 'abort': {
        if (!this.mission) return none();
        const host = this.notHost(conn, p);
        if (host) return host;
        const out = [...this.restoreRules(), ...this.stopWinchesOn('bot', now)];
        this.mission = null;
        out.push({ to: 'all', msg: { type: 'mission', mission: null, event: 'abort', by: p.id } });
        if (this.returnAfter) out.push(...this.toLobby(p.id));
        return { out, close: [] };
      }
      case 'reset': {
        if (!this.mission || this.mission.status !== 'running') return none();
        this.mission = addReset(this.mission);
        return { out: [this.missionOut(now)], close: [] };
      }
      case 'reach':
      case 'flag': {
        const def = this.missionDef();
        if (!this.mission || !def) return none();
        const r = report(def, this.mission, p.id, msg.obj, msg.op, this.playerIds(), now, p.role);
        if (!r.changed) return none();
        this.mission = r.state;
        return { out: this.missionEvents(r.events, now, p.id), close: [] };
      }
    }
  }

  /** The race on the drawn track, built once for the track the room holds. */
  private customRaceCache: { code: string; def: RaceDef | null } | null = null;

  /** A race by its id: a built-in course, or the race on this room's drawn track. */
  private raceDef(id: string): RaceDef | undefined {
    if (id !== CUSTOM_RACE_ID) return raceById(id);
    if (this.map !== 'custom' || !this.track) return undefined;
    if (this.customRaceCache?.code !== this.track) this.customRaceCache = { code: this.track, def: raceFromCode(this.track) };
    return this.customRaceCache.def ?? undefined;
  }

  /** True from pressing Start until the last car is over the line. */
  private raceActive(now: number): boolean {
    return !!this.race && phaseOf(this.race, now) !== 'finished';
  }

  /** The race as everyone is told about it, or null when there is none. */
  raceInfo(now: number): RaceInfo | null {
    const def = this.race ? this.raceDef(this.race.id) : undefined;
    return this.race && def ? raceToInfo(def, this.race, now) : null;
  }

  private raceOut(now: number, event?: RaceNotice, by?: string): Out {
    return { to: 'all', msg: { type: 'race', race: this.raceInfo(now), event, by } };
  }

  /** Starts a race (checked as for everyone): the start message, or a refusal to the one who asked. */
  private beginRace(conn: string, p: Player, id: string, mode: RaceMode, now: number): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'race', race: this.raceInfo(now), event: 'refused', reason } }], close: [] });
    const def = this.raceDef(id);
    if (!def) return refuse('There is no such race.');
    if (def.map !== this.map) return refuse(`${def.name} is on ${mapById(def.map)?.name ?? def.map}. Change the map first.`);
    if (this.raceActive(now)) return refuse('A race is already on.');
    if (this.mission?.status === 'running') return refuse('Finish or end the mission first.');
    const back = this.backOfGrid;
    const racers = [...this.players.values()].sort((a, b) => (a.id === back ? 1 : 0) - (b.id === back ? 1 : 0) || a.id.localeCompare(b.id));
    if (mode === 'class' && racers.some((r) => r.role !== racers[0]!.role)) return refuse('A class race is one kind of car. Everyone press the same number (1 to 4), or start a mixed race.');
    this.race = startRace(def, mode, racers.map((r) => ({ id: r.id, role: r.role })), now, p.id);
    return { out: [this.raceOut(now, 'start', p.id)], close: [] };
  }

  private raceMessage(conn: string, p: Player, msg: Extract<ClientMsg, { type: 'race' }>, now: number): Result {
    const refuse = (reason: string): Result => ({ out: [{ to: { conn }, msg: { type: 'race', race: this.raceInfo(now), event: 'refused', reason } }], close: [] });
    switch (msg.op) {
      case 'start': {
        const host = this.notHost(conn, p);
        if (host) return host;
        return this.beginRace(conn, p, msg.id, msg.mode, now);
      }
      case 'abort': {
        if (!this.race) return none();
        const host = this.notHost(conn, p);
        if (host) return host;
        this.race = null;
        return { out: [{ to: 'all', msg: { type: 'race', race: null, event: 'abort', by: p.id } }, ...(this.returnAfter ? this.toLobby(p.id) : [])], close: [] };
      }
      case 'car': {
        const def = this.race ? this.raceDef(this.race.id) : undefined;
        if (!this.race || !def) return none();
        const check = canSwitch(this.race, p.id, msg.role, now);
        if (!check.ok) return refuse(check.reason);
        this.race = raceSwitchCar(def, this.race, p.id, msg.role, now).state;
        p.role = msg.role;
        return { out: [{ to: 'all', msg: { type: 'car', id: p.id, role: msg.role } }, this.raceOut(now, undefined, p.id)], close: [] };
      }
      case 'gate':
      case 'reset': {
        const def = this.race ? this.raceDef(this.race.id) : undefined;
        if (!this.race || !def) return none();
        const r = msg.op === 'gate' ? gatePassed(def, this.race, p.id, msg.i, now) : carReset(def, this.race, p.id, now);
        if (!r.changed) return none();
        this.race = r.state;
        const event: RaceNotice | undefined = r.events.includes('complete') ? 'complete' : r.events.includes('finish') ? 'finish' : r.events.includes('lap') ? 'lap' : undefined;
        // The last car is over the line: a race started from the lobby goes back to it, results and all.
        return { out: [this.raceOut(now, event, p.id), ...(event === 'complete' && this.returnAfter ? this.toLobby() : [])], close: [] };
      }
    }
  }

  private batteryOut(now: number): Out {
    return { to: 'all', msg: { type: 'battery', battery: toBatteryInfo(this.battery.snapshot(now)) } };
  }

  /** `now` defaults to the last time we heard from anyone, which is all a test without a clock needs. */
  close(conn: string, now: number = this.lastNow): Result {
    const p = this.byConn(conn);
    if (!p) return none(); // an already-replaced socket closing: nothing to announce
    this.players.delete(p.id);
    this.chargedAt.delete(p.id);
    this.ready.delete(p.id);
    const stopped = [...this.stopWinch(p.id, now), ...this.stopWinchesOn(p.id, now)];
    const out: Out[] = [{ to: 'all', msg: { type: 'leave', id: p.id } }, ...stopped];
    if (this.host === p.id) {
      // The host left: the longest-standing player sets the room up now.
      this.host = this.firstPlayer();
      if (this.host) out.push(this.lobbyOut('host'));
    }
    if (this.players.size === 0) {
      this.session = 'lobby';
      this.plan = { kind: 'free' };
      this.returnAfter = false;
    }
    if (this.players.size === 0) this.tools = newTools();
    if (this.race) {
      if (this.players.size === 0) this.race = null;
      else {
        const r = racerLeft(this.race, p.id, now);
        this.race = r.state;
        if (r.changed) out.push(this.raceOut(now, r.events.includes('complete') ? 'complete' : undefined, p.id));
        if (r.events.includes('complete') && this.returnAfter) out.push(...this.toLobby());
      }
    }
    // The mission goes on without them; an objective that needed everyone may now be met.
    const def = this.missionDef();
    if (this.mission && def) {
      if (this.players.size === 0) {
        // Nobody left: the next group should not walk into a half-finished mission.
        out.push(...this.restoreRules());
        this.mission = null;
      } else {
        const r = playerLeft(def, this.mission, p.id, this.playerIds(), this.lastNow);
        this.mission = r.state;
        if (r.changed) out.push(...this.missionEvents(r.events, this.lastNow, p.id));
      }
    }
    // A car that leaves stops draining the team battery.
    if (this.battery.isBoosting(p.id)) {
      this.battery.stop(p.id, now);
      out.push(this.batteryOut(now));
    }
    const freed = this.props.release(p.id); // a car that leaves lets go of the plank
    if (freed) out.push({ to: 'all', msg: { type: 'prop', prop: toInfo(freed) } });
    return { out, close: [] };
  }
}
