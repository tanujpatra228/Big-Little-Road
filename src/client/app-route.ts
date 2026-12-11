/**
 * Which screen a page load opens on, from its URL, and the "Continue" memory. Pure, so it is tested in node.
 *
 * `/` alone is the Title. Every link that worked before still lands where it did: a room link, a track link, the
 * editor, the showcase, and `?map=` (tests and reloads between maps).
 */
import { ROOM_CODE } from '../shared/net/protocol';
import { CAR_ORDER, type CarRole } from '../shared/cars';

export type Route = 'title' | 'editor' | 'track' | 'showcase' | 'game';

/** Any of these in the URL means "go straight to the game". */
const GAME_PARAMS = ['map', 'room', 'host', 'debug', 'tune', 'perf'];

export function routeOf(params: URLSearchParams): Route {
  if (params.has('editor')) return 'editor';
  if (params.has('track')) return 'track';
  if (params.has('showcase')) return 'showcase';
  return GAME_PARAMS.some((p) => params.has(p)) ? 'game' : 'title';
}

/** What was played last, for the Title's Continue button. */
export interface LastPlayed {
  map: string;
  src?: 'shared';
  name: string;
  /** Left out for free drive. */
  mode?: 'trial' | 'race';
  car?: CarRole;
}

/** How a solo game is played: drive anywhere, one lap against the clock, or a race against three rivals. */
export type PlayMode = 'free' | 'trial' | 'race';

export const parseCar = (v: unknown): CarRole | undefined => (CAR_ORDER.includes(v as CarRole) ? (v as CarRole) : undefined);
export const parseMode = (v: unknown): PlayMode => (v === 'trial' || v === 'race' ? v : 'free');

export const LAST_KEY = 'blr-last';

export function parseLast(raw: string | null): LastPlayed | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LastPlayed>;
    if (typeof v.map !== 'string' || !/^[a-z0-9-]{1,32}$/.test(v.map) || typeof v.name !== 'string') return null;
    const car = parseCar(v.car);
    return {
      map: v.map,
      name: v.name.slice(0, 60),
      ...(v.src === 'shared' ? { src: 'shared' as const } : {}),
      ...(v.mode === 'trial' || v.mode === 'race' ? { mode: v.mode } : {}),
      ...(car ? { car } : {}),
    };
  } catch {
    return null;
  }
}

export interface PlayOptions {
  src?: 'shared';
  /** Open a room on arrival (Play with friends: Create a room). */
  host?: boolean;
  /** The missions alone, with a crew (a room in this tab). */
  crew?: boolean;
  mode?: PlayMode;
  car?: CarRole;
}

/** The query string that plays a map (again), how and in which car, optionally opening a room for friends. */
export function playQuery(map: string, o: PlayOptions = {}): string {
  const q = new URLSearchParams({ map });
  if (map === 'custom' && o.src === 'shared') q.set('src', 'shared');
  if (o.mode === 'trial' || o.mode === 'race') q.set('mode', o.mode);
  if (o.car) q.set('car', o.car);
  if (o.host) q.set('host', '1');
  if (o.crew) q.set('crew', '1');
  return `?${q.toString()}`;
}

/** What Continue says: the map, then the mode and car when they are not the defaults. */
export function continueLabel(last: LastPlayed, carName: (r: CarRole) => string): string {
  return [last.name, last.mode === 'trial' ? 'time trial' : last.mode === 'race' ? 'race' : null, last.car ? carName(last.car) : null].filter(Boolean).join(', ');
}

/** A room code from what a player typed or pasted: the four letters, or a whole link with ?room=. */
export function roomFromInput(text: string): string | null {
  const t = text.trim();
  const m = /[?&]room=([A-Za-z]{4})\b/.exec(t) ?? /^([A-Za-z]{4})$/.exec(t);
  const code = m ? m[1]!.toUpperCase() : null;
  return code && ROOM_CODE.test(code) ? code : null;
}
