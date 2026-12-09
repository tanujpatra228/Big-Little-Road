import type { BatteryInfo } from '../../shared/battery';
import { apiUrl, wsUrl } from './server';
import { LOCAL_CODE, type LocalRoom } from './local-room';
import type { MissionInfo } from '../../shared/mission-logic';
import type { RaceInfo, RaceMode } from '../../shared/race-logic';
import type { CarRole } from '../../shared/cars';
import { quantizePose, type PoseState } from '../../shared/net/pose';
import { encode, parseServerMessage, type PingKind, type PlayerInfo, type PoseFrame, type MissionNotice, type RaceNotice, type LobbyInfo, type LobbyNotice, type LobbyPlan, type RoomRules, type ToolNotice } from '../../shared/net/protocol';
import type { PropInfo } from '../../shared/net/props';
import type { ToolsInfo } from '../../shared/toolbox';

export type NetStatus = 'off' | 'connecting' | 'on' | 'reconnecting' | 'full' | 'failed';

export interface RoomHandlers {
  welcome(id: string, code: string, players: PlayerInfo[], props: PropInfo[], battery?: BatteryInfo, rules?: RoomRules, mission?: MissionInfo | null, tools?: ToolsInfo, map?: string, race?: RaceInfo | null, track?: string): void;
  /** The room's map changed (everyone reloads into it), or a change was refused (`reason`). */
  map(id: string, by: string | undefined, reason: string | undefined, track?: string): void;
  /** The toolbox or the placed items changed. `reason` says why a request was refused. */
  tools(info: ToolsInfo, event: ToolNotice | undefined, by: string | undefined, kind: string | undefined, reason: string | undefined): void;
  /** The mission changed (or ended: null). `event` says what just happened, `reason` why a request was refused. */
  mission(info: MissionInfo | null, event: MissionNotice | undefined, by: string | undefined, reason: string | undefined): void;
  /** The race changed (or ended: null). `event` says what just happened, `reason` why a request was refused. */
  race(info: RaceInfo | null, event: RaceNotice | undefined, by: string | undefined, reason: string | undefined): void;
  /** The room's rules changed (anyone can change them). */
  rules(signal: boolean, by: string): void;
  /** A Relay charged the team battery, or the room refused. Position in metres. */
  charge(by: string, ok: boolean, x: number, z: number, wait: number | undefined, reason: string | undefined): void;
  /** A winch started (`on`, with its target) or stopped, or was refused (`reason`). */
  winch(by: string, on: boolean, target: string | undefined, reason: string | undefined): void;
  /** The team battery changed. */
  battery(info: BatteryInfo): void;
  join(p: PlayerInfo): void;
  leave(id: string): void;
  /** Crew room only: the player hopped from one crew car (`from`) into another (`to`). */
  hop(from: string, to: string): void;
  /** `at` is performance.now() when the frame arrived. */
  pose(id: string, frame: PoseFrame, at: number): void;
  car(id: string, role: CarRole): void;
  horn(id: string, on: boolean): void;
  nitro(id: string, on: boolean): void;
  /** Position in metres (the wire carries centimetres). */
  ping(id: string, kind: PingKind, x: number, z: number): void;
  prop(p: PropInfo): void;
  goal(id: string, by: string): void;
  status(s: NetStatus): void;
  /** How the room stands (host, lobby or playing, the plan, who is ready). `event` says what just happened; on the welcome it is undefined. */
  lobby(info: LobbyInfo, event: LobbyNotice | undefined, by: string | undefined, reason: string | undefined): void;
}

const KEY_STORAGE = 'blr-key';

/** Per-tab secret: lets a reload or a dropped connection take the same slot back. */
function tabKey(): string {
  try {
    let k = sessionStorage.getItem(KEY_STORAGE);
    if (!k) {
      k = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
      sessionStorage.setItem(KEY_STORAGE, k);
    }
    return k;
  } catch {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  }
}

/** The WebSocket side of multiplayer. Knows nothing about rendering or physics. */
export class RoomClient {
  status: NetStatus = 'off';
  code = '';
  selfId = '';
  rttMs = 0;
  /** Simulated one-way delay in ms, from ?lag=. Lets you feel a slow link on a fast one. */
  readonly lagMs: number;
  private readonly jitterMs: number;

  private ws: WebSocket | null = null;
  /** A crew room in this tab (solo missions), instead of the server. */
  private local: LocalRoom | null = null;
  private readonly key = tabKey();
  private wantOpen = false;
  private tries = 0;
  private seq = 0;
  private pingTimer: number | undefined;
  private pingSentAt = 0;
  private lastOut = 0;
  private lastIn = 0;

  constructor(
    private readonly h: RoomHandlers,
    private readonly who: { name(): string; role(): CarRole },
  ) {
    const q = new URLSearchParams(location.search);
    this.lagMs = Math.min(1500, Math.max(0, Number(q.get('lag')) || 0));
    this.jitterMs = Math.min(500, Math.max(0, Number(q.get('jitter')) || 0));
  }

  /** Runs `fn` after the simulated delay, keeping messages in order. */
  private delayed(dir: 'in' | 'out', fn: () => void): void {
    if (this.lagMs <= 0) {
      fn();
      return;
    }
    const now = performance.now();
    const last = dir === 'in' ? this.lastIn : this.lastOut;
    const due = Math.max(last, now + this.lagMs + Math.random() * this.jitterMs);
    if (dir === 'in') this.lastIn = due;
    else this.lastOut = due;
    window.setTimeout(fn, due - now);
  }

  /** Ask the server for a fresh room code. */
  async create(): Promise<string> {
    const res = await fetch(apiUrl('/api/rooms'), { method: 'POST' });
    if (!res.ok) throw new Error(`create failed: ${res.status}`);
    return ((await res.json()) as { code: string }).code;
  }

  /** Is this a crew room in this tab (solo, no server). */
  get isLocal(): boolean {
    return this.local !== null;
  }

  /** The crew room in this tab, if that is what we are in. */
  get localRoom(): LocalRoom | null {
    return this.local;
  }

  /** Play in a crew room in this tab: the room's rules run here, with parked crew cars as teammates. */
  connectLocal(room: LocalRoom): void {
    this.local = room;
    this.connect(LOCAL_CODE);
  }

  /** Crew room only: take the seat of crew car `id`, leaving ours parked where it is. Returns false if there is no such car. */
  hop(id: string, leaveAt: PoseState): boolean {
    if (!this.local || this.status !== 'on') return false;
    const from = this.selfId;
    const to = this.local.hop(id, quantizePose(leaveAt, ++this.seq, performance.now()));
    if (!to) return false;
    this.selfId = to;
    this.h.hop(from, to);
    return true;
  }

  connect(code: string): void {
    this.wantOpen = true;
    this.code = code;
    this.tries = 0;
    this.open();
  }

  leave(): void {
    this.wantOpen = false;
    window.clearInterval(this.pingTimer);
    this.ws?.close(1000, 'leaving');
    this.ws = null;
    this.local?.close();
    this.local = null;
    this.selfId = '';
    this.setStatus('off');
  }

  private setStatus(s: NetStatus): void {
    if (s === this.status) return;
    this.status = s;
    this.h.status(s);
  }

  private open(): void {
    this.setStatus(this.tries === 0 ? 'connecting' : 'reconnecting');
    const ws = this.local ? (this.local.open() as unknown as WebSocket) : new WebSocket(wsUrl(`/api/rooms/${this.code}/ws`));
    this.ws = ws;

    ws.onopen = () => {
      this.delayed('out', () => ws.readyState === WebSocket.OPEN && ws.send(encode({ type: 'hello', name: this.who.name(), role: this.who.role(), key: this.key })));
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          this.pingSentAt = performance.now();
          this.delayed('out', () => ws.readyState === WebSocket.OPEN && ws.send('ping')); // answered by the runtime without waking the room
        }
      }, 2000);
    };

    ws.onmessage = (e: MessageEvent<unknown>) => this.delayed('in', () => this.handle(e.data));

    ws.onclose = (e) => {
      window.clearInterval(this.pingTimer);
      if (this.ws !== ws) return; // an old socket
      this.ws = null;
      if (!this.wantOpen) return;
      // Taken over by another tab with the same key, or kicked for bad behaviour: do not fight it.
      if (e.reason === 'replaced' || e.reason === 'rate limit') {
        this.wantOpen = false;
        this.setStatus('off');
        return;
      }
      if (this.tries >= 5) {
        this.wantOpen = false;
        this.setStatus('failed');
        return;
      }
      const delay = 500 * 2 ** this.tries++;
      this.setStatus('reconnecting');
      window.setTimeout(() => this.wantOpen && this.open(), delay);
    };
  }

  private handle(data: unknown): void {
    if (data === 'pong') {
      this.rttMs = Math.round(performance.now() - this.pingSentAt);
      return;
    }
    const msg = parseServerMessage(data);
    if (!msg) return;
    switch (msg.type) {
      case 'welcome':
        this.selfId = msg.id;
        this.tries = 0;
        this.setStatus('on');
        this.h.welcome(msg.id, msg.code, msg.players, msg.props ?? [], msg.battery, msg.rules, msg.mission, msg.tools, msg.map, msg.race, msg.track);
        if (msg.lobby) this.h.lobby(msg.lobby, undefined, undefined, undefined);
        break;
      case 'join':
        this.h.join(msg.player);
        break;
      case 'leave':
        this.h.leave(msg.id);
        break;
      case 'pose': {
        const { type: _t, id, ...frame } = msg;
        this.h.pose(id, frame, performance.now());
        break;
      }
      case 'car':
        this.h.car(msg.id, msg.role);
        break;
      case 'battery':
        this.h.battery(msg.battery);
        break;
      case 'rules':
        this.h.rules(msg.signal, msg.by);
        break;
      case 'mission':
        this.h.mission(msg.mission, msg.event, msg.by, msg.reason);
        break;
      case 'race':
        this.h.race(msg.race, msg.event, msg.by, msg.reason);
        break;
      case 'map':
        this.h.map(msg.id, msg.by, msg.reason, msg.track);
        break;
      case 'winch':
        this.h.winch(msg.by, msg.on, msg.target, msg.reason);
        break;
      case 'charge':
        this.h.charge(msg.by, msg.ok, msg.x / 100, msg.z / 100, msg.wait, msg.reason);
        break;
      case 'tools':
        this.h.tools(msg.tools, msg.event, msg.by, msg.kind, msg.reason);
        break;
      case 'horn':
        this.h.horn(msg.id, msg.on);
        break;
      case 'nitro':
        this.h.nitro(msg.id, msg.on);
        break;
      case 'ping':
        this.h.ping(msg.id, msg.kind, msg.x / 100, msg.z / 100); // the wire carries whole centimetres
        break;
      case 'prop':
        this.h.prop(msg.prop);
        break;
      case 'goal':
        this.h.goal(msg.id, msg.by);
        break;
      case 'lobby':
        this.h.lobby(msg.lobby, msg.event, msg.by, msg.reason);
        break;
      case 'full':
        this.wantOpen = false;
        this.setStatus('full');
        break;
      case 'error':
        break;
    }
  }

  private send(text: string): boolean {
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN || this.status !== 'on') return false;
    this.delayed('out', () => ws.readyState === WebSocket.OPEN && ws.send(text));
    return true;
  }

  sendPose(state: PoseState): void {
    this.send(encode({ type: 'pose', ...quantizePose(state, ++this.seq, performance.now()) }));
  }

  sendCar(role: CarRole): void {
    this.send(encode({ type: 'car', role }));
  }

  sendMission(op: 'start', id: string): void;
  sendMission(op: 'abort' | 'reset'): void;
  sendMission(op: 'reach' | 'flag', obj: string): void;
  sendMission(op: 'start' | 'abort' | 'reset' | 'reach' | 'flag', arg?: string): void {
    if (op === 'start') this.send(encode({ type: 'mission', op, id: arg! }));
    else if (op === 'reach' || op === 'flag') this.send(encode({ type: 'mission', op, obj: arg! }));
    else this.send(encode({ type: 'mission', op }));
  }

  sendRace(m: { op: 'start'; id: string; mode: RaceMode } | { op: 'abort' } | { op: 'reset' } | { op: 'gate'; i: number } | { op: 'car'; role: CarRole }): void {
    this.send(encode({ type: 'race', ...m }));
  }

  sendLobby(m: { op: 'ready'; on: boolean } | { op: 'plan'; plan: LobbyPlan } | { op: 'start' } | { op: 'back' }): void {
    this.send(encode({ type: 'lobby', ...m }));
  }

  sendTool(m: { op: 'drop'; kind: string; x: number; z: number; yaw: number } | { op: 'pickup'; id: string }): void {
    if (m.op === 'pickup') this.send(encode({ type: 'tool', op: 'pickup', id: m.id }));
    else this.send(encode({ type: 'tool', op: 'drop', kind: m.kind, x: Math.round(m.x * 100), z: Math.round(m.z * 100), yaw: Math.round(m.yaw * 1000) }));
  }

  sendMap(id: string): void {
    this.send(encode({ type: 'map', id }));
  }

  /** Put a drawn track (its code) in the room as its map. */
  sendTrack(code: string): void {
    this.send(encode({ type: 'track', code }));
  }

  sendWinch(m: { op: 'start'; target: string } | { op: 'stop' }): void {
    this.send(encode(m.op === 'start' ? { type: 'winch', op: 'start', target: m.target } : { type: 'winch', op: 'stop' }));
  }

  sendCharge(x: number, z: number): void {
    this.send(encode({ type: 'charge', x: Math.round(x * 100), z: Math.round(z * 100) }));
  }

  sendRules(signal: boolean): void {
    this.send(encode({ type: 'rules', signal }));
  }

  sendNitro(on: boolean): void {
    this.send(encode({ type: 'nitro', on }));
  }

  sendHorn(on: boolean): void {
    this.send(encode({ type: 'horn', on }));
  }

  sendPing(kind: PingKind, x: number, z: number): void {
    this.send(encode({ type: 'ping', kind, x: Math.round(x * 100), z: Math.round(z * 100) }));
  }

  sendAttach(prop: string, end: 0 | 1): void {
    this.send(encode({ type: 'attach', prop, end }));
  }

  sendGoal(id: string): void {
    this.send(encode({ type: 'goal', id }));
  }

  sendReset(prop: string): void {
    this.send(encode({ type: 'reset', prop }));
  }

  /** Let go of whatever we hold, reporting where we saw it (used if nobody else holds it). */
  sendDetach(x: number, z: number, yaw: number): void {
    this.send(encode({ type: 'detach', x: Math.round(x * 100), z: Math.round(z * 100), yaw: Math.round(yaw * 1000) }));
  }
}
