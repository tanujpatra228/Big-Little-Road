import { CAR_ORDER, type CarRole } from '../cars';
import { MAX_FRAME_BYTES, MAX_TRACK_FRAME_BYTES } from '../constants';
import { MAX_CODE } from '../track-share';
import type { BatteryInfo } from '../battery';
import type { MissionInfo } from '../mission-logic';
import type { RaceInfo, RaceMode } from '../race-logic';
import type { PropInfo } from './props';
import type { ToolsInfo } from '../toolbox';
import { MAP_ID } from '../maps';

/**
 * Wire protocol: small JSON frames, defined once, validated on arrival.
 * Positions are whole centimetres, rotations are quaternion parts times 10000, so frames stay tiny.
 */

export const MAX_PLAYERS = 4;
export const PING_KINDS = ['go', 'wait', 'tow', 'battery', 'look'] as const;
export type PingKind = (typeof PING_KINDS)[number];

/** The biggest map is a few hundred metres across; allow a little outside before a frame counts as bogus (300 m either way). */
const POS_LIMIT_CM = 30000;
const Y_LIMIT_CM = 5000;

export interface PoseFrame {
  /** Sequence number, rises by one per pose. */
  s: number;
  /** Sender clock in ms since it connected. The receiver uses it to smooth out network jitter. */
  t: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** Forward speed in 0.1 m/s. Drives wheel spin and extrapolation. */
  v: number;
  /** Front wheel steer in mrad. */
  st: number;
}

/** What just happened to the mission, for toasts and fanfares. */
export type MissionNotice = 'start' | 'stage' | 'complete' | 'abort' | 'refused';

/** What just happened in the race, for toasts and fanfares. */
export type RaceNotice = 'start' | 'lap' | 'finish' | 'complete' | 'abort' | 'refused';

const MISSION_ID = /^[a-z0-9-]{1,24}$/;

/** What just happened to the toolbox, for sounds and toasts. */
export type ToolNotice = 'drop' | 'pickup' | 'reset' | 'refused';

/** Rules every player in a room shares. */
export interface RoomRules {
  /** Radio range: cars lose control far from the base unless a Relay carries the signal. */
  signal: boolean;
}

/** What the room plays next, chosen by the host in the lobby. */
export type LobbyPlan = { kind: 'free' } | { kind: 'race'; id: string; mode: RaceMode } | { kind: 'mission'; id: string };

/**
 * The room between and around sessions: who the host is (the one who sets the room up), whether the room is in its
 * lobby or playing, what it plays next, and who is ready for it.
 */
export interface LobbyInfo {
  host: string | null;
  session: 'lobby' | 'live';
  plan: LobbyPlan;
  ready: string[];
}

export type LobbyNotice = 'start' | 'back' | 'host' | 'refused';

export interface PlayerInfo {
  id: string;
  name: string;
  role: CarRole;
}

export type ClientMsg =
  | { type: 'hello'; name: string; role: CarRole; key: string }
  | ({ type: 'pose' } & PoseFrame)
  | { type: 'car'; role: CarRole }
  | { type: 'horn'; on: boolean }
  /** Nitro started or stopped, so others can show the flame. */
  | { type: 'nitro'; on: boolean }
  /** Turn the room's radio range (signal web) on or off for everyone. */
  | { type: 'rules'; signal: boolean }
  /** Mission control: start one, abort it, or report that an objective was met (or that a car had to be reset). */
  | { type: 'mission'; op: 'start'; id: string }
  | { type: 'mission'; op: 'abort' }
  | { type: 'mission'; op: 'reach' | 'flag'; obj: string }
  | { type: 'mission'; op: 'reset' }
  /** Race control: start one (same car or mixed), end it, report a gate passed (by index), or say the car was put back on its last gate. */
  | { type: 'race'; op: 'start'; id: string; mode: RaceMode }
  | { type: 'race'; op: 'abort' }
  | { type: 'race'; op: 'gate'; i: number }
  | { type: 'race'; op: 'reset' }
  /** Change car in a mixed race (the room checks the cooldown). */
  | { type: 'race'; op: 'car'; role: CarRole }
  /** The crew tools: drop one of a kind (a letter from ITEMS) at x, z (cm) facing yaw (mrad), or pick up a placed item. */
  | { type: 'tool'; op: 'drop'; kind: string; x: number; z: number; yaw: number }
  | { type: 'tool'; op: 'pickup'; id: string }
  /** Change the room's map. Everyone is told, and reloads into it. */
  | { type: 'map'; id: string }
  /** Put a drawn track (its code, see track-share.ts) in the room as its map. Everyone is told, and reloads into it. */
  | { type: 'track'; code: string }
  /** A Relay truck tops up the team battery (cooldown, Relay only). x, z (cm) is where it is, so the lost car can tell it is close. */
  | { type: 'charge'; x: number; z: number }
  /** The Hauler's winch: hook a car (p1..p4), a stake (o1..) or Mud Bog Rescue's bot ('bot') and reel, which spends the team battery; or stop. */
  | { type: 'winch'; op: 'start'; target: string }
  | { type: 'winch'; op: 'stop' }
  | { type: 'ping'; kind: PingKind; x: number; z: number }
  /** Hook one end of a prop. */
  | { type: 'attach'; prop: string; end: 0 | 1 }
  /** Let go. x, z (cm) and yaw (mrad) say where the player saw the prop, used if nobody else holds it. */
  | { type: 'detach'; x: number; z: number; yaw: number }
  /** Return a prop to where it started (only works if nobody holds it). */
  | { type: 'reset'; prop: string }
  /** This player's car reached a goal. */
  | { type: 'goal'; id: string }
  | { type: 'lobby'; op: 'ready'; on: boolean }
  | { type: 'lobby'; op: 'plan'; plan: LobbyPlan }
  | { type: 'lobby'; op: 'start' | 'back' };

export type ServerMsg =
  | { type: 'welcome'; id: string; code: string; max: number; players: PlayerInfo[]; props: PropInfo[]; battery?: BatteryInfo; rules?: RoomRules; mission?: MissionInfo | null; tools?: ToolsInfo; map?: string; track?: string; race?: RaceInfo | null; lobby?: LobbyInfo }
  | { type: 'join'; player: PlayerInfo }
  | { type: 'leave'; id: string }
  | ({ type: 'pose'; id: string } & PoseFrame)
  | { type: 'car'; id: string; role: CarRole }
  | { type: 'horn'; id: string; on: boolean }
  | { type: 'nitro'; id: string; on: boolean }
  | { type: 'ping'; id: string; kind: PingKind; x: number; z: number }
  | { type: 'prop'; prop: PropInfo }
  | { type: 'goal'; id: string; by: string }
  /** The team battery changed (someone started or stopped boosting). Everyone extrapolates it from here. */
  | { type: 'battery'; battery: BatteryInfo }
  /** The room's rules changed; `by` is who changed them. */
  | { type: 'rules'; signal: boolean; by: string }
  /** The mission changed. `event` says what just happened; `mission` is null when none is running. */
  | { type: 'mission'; mission: MissionInfo | null; event?: MissionNotice; by?: string; reason?: string }
  /** The race changed. `event` says what just happened and `by` who did it; `race` is null when none is on. */
  | { type: 'race'; race: RaceInfo | null; event?: RaceNotice; by?: string; reason?: string }
  /** The toolbox or the placed items changed. Always the whole state: it is small and changes rarely. */
  | { type: 'tools'; tools: ToolsInfo; event?: ToolNotice; by?: string; kind?: string; reason?: string }
  /** A Relay charged the team battery (`ok`), at x, z (cm); or the room says no, and for how many more seconds. */
  | { type: 'charge'; by: string; ok: boolean; x: number; z: number; wait?: number; reason?: string }
  /** The room's map changed (`by` is who changed it), or the room refused (`reason`, to the sender only, with the map it is on). */
  | { type: 'map'; id: string; by?: string; reason?: string; track?: string }
  /** A winch started (`on`, with its target) or stopped, or the room refused (`reason`, to the sender only). */
  | { type: 'winch'; by: string; on: boolean; target?: string; reason?: string }
  /** The lobby changed (or, to the sender only, a refusal: something only the host may do). */
  | { type: 'lobby'; lobby: LobbyInfo; event?: LobbyNotice; by?: string; reason?: string }
  | { type: 'full' }
  | { type: 'error'; reason: string };

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

export function isRole(v: unknown): v is CarRole {
  return typeof v === 'string' && (CAR_ORDER as string[]).includes(v);
}

export const KEY_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Names: 1 to 16 printable characters. Returns the cleaned name or null. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  return s.length >= 1 && s.length <= 16 ? s : null;
}

export function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

export const ROOM_CODE = /^[A-HJ-NP-Z]{4}$/; // no I or O: they read as 1 and 0

export function parsePose(o: Record<string, unknown>): PoseFrame | null {
  const { s, t, x, y, z, qx, qy, qz, qw, v, st } = o;
  if (!isInt(s, 0, 2 ** 31) || !isInt(t, 0, 2 ** 31)) return null;
  if (!isInt(x, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(z, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(y, -Y_LIMIT_CM, Y_LIMIT_CM)) return null;
  if (!isInt(qx, -10000, 10000) || !isInt(qy, -10000, 10000) || !isInt(qz, -10000, 10000) || !isInt(qw, -10000, 10000)) return null;
  if (!isInt(v, -1000, 1000) || !isInt(st, -1500, 1500)) return null;
  const n2 = qx * qx + qy * qy + qz * qz + qw * qw; // should be about 1e8
  if (n2 < 0.9e8 || n2 > 1.1e8) return null;
  return { s, t, x, y, z, qx, qy, qz, qw, v, st };
}

/** Validates one client frame. Returns null for anything malformed, oversized or out of range. */
export function parseClientMessage(text: unknown): ClientMsg | null {
  if (typeof text !== 'string' || text.length > MAX_TRACK_FRAME_BYTES) return null;
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const m = o as Record<string, unknown>;
  // Only a track may be long; everything else stays within the small frame limit.
  if (m.type !== 'track' && (text.length > MAX_FRAME_BYTES || byteLength(text) > MAX_FRAME_BYTES)) return null;
  switch (m.type) {
    case 'hello': {
      const name = cleanName(m.name);
      if (!name || !isRole(m.role) || typeof m.key !== 'string' || !KEY_PATTERN.test(m.key)) return null;
      return { type: 'hello', name, role: m.role, key: m.key };
    }
    case 'pose': {
      const p = parsePose(m);
      return p ? { type: 'pose', ...p } : null;
    }
    case 'car':
      return isRole(m.role) ? { type: 'car', role: m.role } : null;
    case 'horn':
      return typeof m.on === 'boolean' ? { type: 'horn', on: m.on } : null;
    case 'nitro':
      return typeof m.on === 'boolean' ? { type: 'nitro', on: m.on } : null;
    case 'rules':
      return typeof m.signal === 'boolean' ? { type: 'rules', signal: m.signal } : null;
    case 'mission': {
      if (m.op === 'abort' || m.op === 'reset') return { type: 'mission', op: m.op };
      if (m.op === 'start') return typeof m.id === 'string' && MISSION_ID.test(m.id) ? { type: 'mission', op: 'start', id: m.id } : null;
      if (m.op === 'reach' || m.op === 'flag') return typeof m.obj === 'string' && MISSION_ID.test(m.obj) ? { type: 'mission', op: m.op, obj: m.obj } : null;
      return null;
    }
    case 'race': {
      if (m.op === 'abort' || m.op === 'reset') return { type: 'race', op: m.op };
      if (m.op === 'car') return isRole(m.role) ? { type: 'race', op: 'car', role: m.role } : null;
      if (m.op === 'gate') return isInt(m.i, 0, 63) ? { type: 'race', op: 'gate', i: m.i } : null;
      if (m.op === 'start') return typeof m.id === 'string' && MISSION_ID.test(m.id) && (m.mode === 'class' || m.mode === 'mixed') ? { type: 'race', op: 'start', id: m.id, mode: m.mode } : null;
      return null;
    }
    case 'winch':
      if (m.op === 'stop') return { type: 'winch', op: 'stop' };
      if (m.op === 'start' && typeof m.target === 'string' && /^(p[1-4]|o[0-9]{1,6}|bot)$/.test(m.target)) return { type: 'winch', op: 'start', target: m.target };
      return null;
    case 'map':
      return typeof m.id === 'string' && MAP_ID.test(m.id) ? { type: 'map', id: m.id } : null;
    case 'track':
      return typeof m.code === 'string' && m.code.length >= 4 && m.code.length <= MAX_CODE && /^[A-Za-z0-9_-]+$/.test(m.code) ? { type: 'track', code: m.code } : null;
    case 'charge':
      if (!isInt(m.x, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.z, -POS_LIMIT_CM, POS_LIMIT_CM)) return null;
      return { type: 'charge', x: m.x, z: m.z };
    case 'tool': {
      if (m.op === 'pickup') return typeof m.id === 'string' && /^[a-z0-9]{1,12}$/.test(m.id) ? { type: 'tool', op: 'pickup', id: m.id } : null;
      if (m.op === 'drop') {
        if (typeof m.kind !== 'string' || !/^[a-z]$/.test(m.kind) || !isInt(m.x, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.z, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.yaw, -7000, 7000)) return null;
        return { type: 'tool', op: 'drop', kind: m.kind, x: m.x, z: m.z, yaw: m.yaw };
      }
      return null;
    }
    case 'ping':
      if (!(PING_KINDS as readonly unknown[]).includes(m.kind)) return null;
      if (!isInt(m.x, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.z, -POS_LIMIT_CM, POS_LIMIT_CM)) return null;
      return { type: 'ping', kind: m.kind as PingKind, x: m.x, z: m.z };
    case 'attach':
      if (typeof m.prop !== 'string' || !/^[a-z0-9]{1,12}$/.test(m.prop) || (m.end !== 0 && m.end !== 1)) return null;
      return { type: 'attach', prop: m.prop, end: m.end };
    case 'detach':
      if (!isInt(m.x, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.z, -POS_LIMIT_CM, POS_LIMIT_CM) || !isInt(m.yaw, -7000, 7000)) return null;
      return { type: 'detach', x: m.x, z: m.z, yaw: m.yaw };
    case 'reset':
      if (typeof m.prop !== 'string' || !/^[a-z0-9]{1,12}$/.test(m.prop)) return null;
      return { type: 'reset', prop: m.prop };
    case 'goal':
      if (typeof m.id !== 'string' || !/^[a-z0-9]{1,12}$/.test(m.id)) return null;
      return { type: 'goal', id: m.id };
    case 'lobby': {
      if (m.op === 'start' || m.op === 'back') return { type: 'lobby', op: m.op };
      if (m.op === 'ready') return typeof m.on === 'boolean' ? { type: 'lobby', op: 'ready', on: m.on } : null;
      if (m.op !== 'plan' || typeof m.plan !== 'object' || m.plan === null) return null;
      const plan = parsePlan(m.plan as Record<string, unknown>);
      return plan ? { type: 'lobby', op: 'plan', plan } : null;
    }
    default:
      return null;
  }
}

function parsePlan(p: Record<string, unknown>): LobbyPlan | null {
  if (p.kind === 'free') return { kind: 'free' };
  if (typeof p.id !== 'string' || !MISSION_ID.test(p.id)) return null;
  if (p.kind === 'mission') return { kind: 'mission', id: p.id };
  if (p.kind === 'race' && (p.mode === 'class' || p.mode === 'mixed')) return { kind: 'race', id: p.id, mode: p.mode };
  return null;
}

export const encode = (msg: ServerMsg | ClientMsg): string => JSON.stringify(msg);

/** Client side: parse what the server sent. Lenient on extra fields, strict on type. */
export function parseServerMessage(text: unknown): ServerMsg | null {
  if (typeof text !== 'string' || text.length > 8192) return null;
  try {
    const o = JSON.parse(text) as { type?: string };
    return o && typeof o.type === 'string' ? (o as ServerMsg) : null;
  } catch {
    return null;
  }
}
