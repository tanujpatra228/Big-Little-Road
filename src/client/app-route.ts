/**
 * Which screen a page load opens on, from its URL, and the "Continue" memory. Pure, so it is tested in node.
 *
 * `/` alone is the Title. Every link that worked before still lands where it did: a room link, a track link, the
 * editor, the showcase, and `?map=` (tests and reloads between maps).
 */
import { ROOM_CODE } from '../shared/net/protocol';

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
}

export const LAST_KEY = 'blr-last';

export function parseLast(raw: string | null): LastPlayed | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LastPlayed>;
    if (typeof v.map !== 'string' || !/^[a-z0-9-]{1,32}$/.test(v.map) || typeof v.name !== 'string') return null;
    return { map: v.map, name: v.name.slice(0, 60), ...(v.src === 'shared' ? { src: 'shared' as const } : {}) };
  } catch {
    return null;
  }
}

/** The query string that plays this again (or plays a map at all), optionally opening a room for friends. */
export function playQuery(map: string, src?: 'shared', host = false): string {
  const q = new URLSearchParams({ map });
  if (map === 'custom' && src === 'shared') q.set('src', 'shared');
  if (host) q.set('host', '1');
  return `?${q.toString()}`;
}

/** A room code from what a player typed or pasted: the four letters, or a whole link with ?room=. */
export function roomFromInput(text: string): string | null {
  const t = text.trim();
  const m = /[?&]room=([A-Za-z]{4})\b/.exec(t) ?? /^([A-Za-z]{4})$/.exec(t);
  const code = m ? m[1]!.toUpperCase() : null;
  return code && ROOM_CODE.test(code) ? code : null;
}
