import type { CarRole } from '../../shared/cars';
import { encode, parseClientMessage, type ClientMsg, type PoseFrame } from '../../shared/net/protocol';
import { RoomLogic, type Player, type Result } from '../../shared/net/room-logic';
import { CREW_NAMES } from '../game/crew';

/** The room code a crew room reports. Never put in the address bar: there is no server room behind it. */
export const LOCAL_CODE = 'CREW';

const OPEN = 1;
const CLOSED = 3;
/** How often a parked crew car repeats where it is, so it stays drawn and the room knows where it is. */
const CREW_POSE_MS = 250;

/** The small part of a WebSocket that RoomClient uses, served by a room in this tab. */
export class LocalSocket {
  readyState = OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { reason: string; code: number }) => void) | null = null;

  constructor(private readonly room: LocalRoom) {
    queueMicrotask(() => this.onopen?.());
  }

  send(text: string): void {
    if (this.readyState !== OPEN) return;
    this.room.fromHuman(text);
  }

  close(code = 1000, reason = ''): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.room.socketClosed(this);
    queueMicrotask(() => this.onclose?.({ code, reason }));
  }

  /** A frame from the room, delivered on a later tick as a real socket would. */
  deliver(text: string): void {
    queueMicrotask(() => this.readyState === OPEN && this.onmessage?.({ data: text }));
  }
}

interface Crew {
  name: string;
  role: CarRole;
  frame: PoseFrame | null;
}

/**
 * A room that runs in this tab: the same RoomLogic the server runs, so missions, the team battery,
 * the winch, the plank and the toolbox all work offline. You play with a crew: parked cars that are
 * players to the room. Hopping into one hands your seat over: the socket now speaks for that car,
 * and the car you left stays parked where it was, still a player (a plank end it holds, a winch it
 * runs and a radio link it makes all carry on).
 */
export class LocalRoom {
  readonly logic = new RoomLogic(LOCAL_CODE);
  private socket: LocalSocket | null = null;
  /** The connection the player's socket speaks for right now. */
  private human = 'h0';
  private lastHumanFrame: PoseFrame | null = null;
  private readonly crew = new Map<string, Crew>();
  /** Race rivals: players to the room that a driver in this tab drives (see game/rivals.ts). Not crew: no hopping. */
  private readonly rivals = new Set<string>();
  private readonly sentAt = new Map<string, number>();
  private nextConn = 1;
  private timer: ReturnType<typeof setInterval> | undefined;

  open(): LocalSocket {
    this.socket?.close(1000, 'replaced');
    this.socket = new LocalSocket(this);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tickCrew(), CREW_POSE_MS);
    return this.socket;
  }

  socketClosed(s: LocalSocket): void {
    if (s !== this.socket) return;
    this.socket = null;
    clearInterval(this.timer);
  }

  fromHuman(text: string): void {
    if (text === 'ping') {
      this.socket?.deliver('pong');
      return;
    }
    const msg = parseClientMessage(text);
    if (!msg) return;
    if (msg.type === 'pose') {
      const { type: _t, ...frame } = msg;
      this.lastHumanFrame = frame;
    }
    const now = Date.now();
    this.dispatch(msg.type === 'hello' ? this.logic.hello(this.human, msg, now) : this.logic.message(this.human, msg, now));
  }

  /** Add a parked car to the crew. Returns its player id, or null when the room is full. */
  addCrew(name: string, role: CarRole, frame: PoseFrame): string | null {
    const conn = `c${this.nextConn++}`;
    this.crew.set(conn, { name, role, frame });
    const r = this.logic.hello(conn, { type: 'hello', name, role, key: `crew-${conn}` }, Date.now());
    this.dispatch(r);
    const id = this.idOf(conn);
    if (!id) {
      this.crew.delete(conn);
      return null;
    }
    this.crewSay(conn, { type: 'pose', ...frame });
    this.crewSay(conn, { type: 'lobby', op: 'ready', on: true }); // the crew is always ready
    return id;
  }

  /** Add a race rival. Returns its player id, or null when the room is full. */
  addRival(name: string, role: CarRole): string | null {
    const conn = `r${this.nextConn++}`;
    this.rivals.add(conn);
    this.dispatch(this.logic.hello(conn, { type: 'hello', name, role, key: `rival-${conn}` }, Date.now()));
    const id = this.idOf(conn);
    if (!id) {
      this.rivals.delete(conn);
      return null;
    }
    this.crewSay(conn, { type: 'lobby', op: 'ready', on: true });
    return id;
  }

  /** A rival does something in the room (passes a gate, resets): the room hears it from that rival. */
  rivalSay(id: string, msg: ClientMsg): void {
    for (const conn of this.rivals) if (this.idOf(conn) === id) this.crewSay(conn, msg);
  }

  isRival(id: string): boolean {
    for (const conn of this.rivals) if (this.idOf(conn) === id) return true;
    return false;
  }

  /** Every crew car: its player id and role. */
  crewList(): Array<{ id: string; role: CarRole }> {
    const out: Array<{ id: string; role: CarRole }> = [];
    for (const conn of this.crew.keys()) {
      const p = this.logic.info(this.byConn(conn)!);
      out.push({ id: p.id, role: p.role });
    }
    return out;
  }

  /**
   * Take the seat of a crew car. The car you were driving stays parked at `leaveAt` (your last pose if
   * not given). Returns the id you now drive, or null if there is no such crew car.
   */
  hop(targetId: string, leaveAt?: PoseFrame): string | null {
    let targetConn: string | null = null;
    for (const conn of this.crew.keys()) if (this.idOf(conn) === targetId) targetConn = conn;
    if (!targetConn) return null;
    const me = this.byConn(this.human);
    if (!me) return null;
    const target = this.crew.get(targetConn)!;
    const oldConn = this.human;
    // The driver's name goes with the driver; the car left behind is called by what it is.
    const them = this.byConn(targetConn)!;
    them.name = me.name;
    me.name = CREW_NAMES[me.role];
    const frame = leaveAt ?? this.lastHumanFrame;
    this.crew.delete(targetConn);
    this.crew.set(oldConn, { name: me.name, role: me.role, frame });
    this.human = targetConn;
    this.lastHumanFrame = target.frame;
    // The car left behind says where it is straight away, so it is drawn there at once.
    if (frame) this.sendPose(oldConn, frame, performance.now());
    // The player runs the room from whichever car they drive.
    if (this.logic.host !== targetId) {
      this.logic.host = targetId;
      this.dispatch({ out: [{ to: 'all', msg: { type: 'lobby', lobby: this.logic.lobbyInfo() } }], close: [] });
    }
    return targetId;
  }

  /** Is this player a parked crew car (not the one the player drives). */
  isCrew(id: string): boolean {
    for (const conn of this.crew.keys()) if (this.idOf(conn) === id) return true;
    return false;
  }

  /** A parked crew car does something: the room hears it from that car. */
  crewAct(id: string, msg: ClientMsg): void {
    for (const conn of this.crew.keys()) if (this.idOf(conn) === id) this.crewSay(conn, msg);
  }

  /** Move a parked crew car (a winch is reeling it in). Tells the room at most ten times a second. */
  moveCrew(id: string, frame: PoseFrame): void {
    for (const [conn, c] of this.crew) {
      if (this.idOf(conn) !== id) continue;
      c.frame = frame;
      const now = performance.now();
      if (now - (this.sentAt.get(conn) ?? -Infinity) < 100) return;
      this.sendPose(conn, frame, now);
    }
  }

  /** Where a crew car is parked, by player id. */
  frameOf(id: string): PoseFrame | null {
    for (const [conn, c] of this.crew) if (this.idOf(conn) === id) return c.frame;
    return null;
  }

  /** The id the player drives right now. */
  get selfId(): string | null {
    return this.idOf(this.human);
  }

  close(): void {
    clearInterval(this.timer);
    this.socket?.close(1000, 'leaving');
    this.socket = null;
  }

  private byConn(conn: string): Player | undefined {
    for (const p of this.logic.players.values()) if (p.conn === conn) return p;
    return undefined;
  }

  private idOf(conn: string): string | null {
    return this.byConn(conn)?.id ?? null;
  }

  private tickCrew(): void {
    const now = performance.now();
    for (const [conn, c] of this.crew) {
      // One clock for every pose a crew car sends: two poses a moment apart would read as a leap.
      if (!c.frame || now - (this.sentAt.get(conn) ?? -Infinity) < CREW_POSE_MS) continue;
      this.sendPose(conn, c.frame, now);
    }
  }

  private sendPose(conn: string, frame: PoseFrame, now: number): void {
    this.sentAt.set(conn, now);
    this.crewSay(conn, { type: 'pose', ...frame, t: Math.round(now) });
  }

  private crewSay(conn: string, msg: ClientMsg): void {
    // A parked car never floods: give it a full bucket so the room's rate limit never drops it.
    const p = this.byConn(conn);
    if (p) p.tokens = Math.max(p.tokens, 5);
    this.dispatch(this.logic.message(conn, msg, Date.now()));
  }

  private dispatch(r: Result): void {
    let lobby = false;
    for (const { to, msg } of r.out) {
      if (msg.type === 'lobby') lobby = true;
      const hit = to === 'all' || ('conn' in to && to.conn === this.human) || ('except' in to && to.except !== this.human);
      if (hit) this.socket?.deliver(encode(msg));
    }
    for (const { conn, reason } of r.close) if (conn === this.human) this.socket?.close(1008, reason);
    // The crew is always ready for whatever the player picks.
    if (lobby) for (const conn of [...this.crew.keys(), ...this.rivals]) {
      const p = this.byConn(conn);
      if (p && !this.logic.ready.has(p.id)) this.crewSay(conn, { type: 'lobby', op: 'ready', on: true });
    }
  }
}
