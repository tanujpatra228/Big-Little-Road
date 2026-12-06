import { CUSTOM_MAP, type MapDef } from '../../shared/maps';
import { buildTrack, parseDrawing, serializeDrawing, type Drawing } from '../../shared/track-build';
import { decodeDrawing, prepareShare } from '../../shared/track-share';
import { registerTrack, type TrackDef } from '../../shared/tracks';

/** The drawing the player is working on, kept in the browser. */
const KEY = 'blr-track';
/** The code of the track a room or a link gave this tab. Per tab: it is somebody else's track, not the player's own. */
const SHARED_KEY = 'blr-shared-track';

export function loadDrawing(): Drawing | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseDrawing(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveDrawing(d: Drawing): void {
  try {
    localStorage.setItem(KEY, serializeDrawing(d));
  } catch {
    // Private windows and full storage: the editor still works, it just cannot keep the drawing.
  }
}

export function sharedTrackCode(): string | null {
  try {
    return sessionStorage.getItem(SHARED_KEY);
  } catch {
    return null;
  }
}

/** Keep a track a room or a link gave us, so this tab can load it. Returns false if the text is not a track that builds. */
export function keepSharedTrack(code: string): boolean {
  const d = decodeDrawing(code);
  if (!d || !buildTrack(d).ok) return false;
  try {
    sessionStorage.setItem(SHARED_KEY, code);
    return true;
  } catch {
    return false;
  }
}

export interface CustomMap {
  map: MapDef;
  track: TrackDef;
  /** The track as text: what a room holds and a link carries. */
  code: string;
}

/**
 * The map a drawing is laid on, with its track registered. The drawing always goes through its share code first, so
 * what the author drives is exactly the road everyone else gets.
 */
function mapOf(code: string): CustomMap | null {
  const d = decodeDrawing(code);
  if (!d) return null;
  const built = buildTrack(d);
  if (!built.ok) return null;
  registerTrack(built.track);
  // The car starts on the road a little past the start line, facing along it.
  const pts = built.drawn.points;
  // (An open road has a lead-in: its start line is `runup` metres along.)
  const p = pts[Math.min(pts.length - 1, Math.round((built.track.drawn?.runup ?? 0) / built.drawn.spacing) + 4)]!;
  const map: MapDef = { ...CUSTOM_MAP, name: built.track.name, lunar: d.theme === 'moon', spawn: { x: p.x, z: p.z, yaw: Math.atan2(p.hx, p.hz) } };
  return { map, track: built.track, code };
}

/** The player's own saved drawing as a map, or null if there is none or it cannot be shared (so it is not a road others can drive either). */
export function resolveOwnMap(): CustomMap | null {
  const d = loadDrawing();
  if (!d) return null;
  const r = prepareShare(d);
  return r.ok ? mapOf(r.code) : null;
}

/** The track this tab was given by a room or a link, as a map. */
export function resolveSharedMap(): CustomMap | null {
  const code = sharedTrackCode();
  return code ? mapOf(code) : null;
}

/** The link that opens a track. */
export function trackLink(code: string): string {
  return `${location.origin}${location.pathname}?track=${code}`;
}

// ---- finished runs: the proof that a track can be driven to the end, and the best time on it ----

const RECORDS_KEY = 'blr-records';
const MAX_RECORDS = 60;

/** A short key for a track's code: the same code always has the same key, a changed track a different one. */
export function trackKey(code: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Newest last. A list, not an object: keys that look like numbers would not keep their order. */
type Records = Array<[string, number]>;

function loadRecords(): Records {
  try {
    const raw = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const out: Records = [];
    for (const e of raw as unknown[]) if (Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0) out.push([e[0], e[1]]);
    return out;
  } catch {
    return [];
  }
}

/** The best finished time on this track (ms) in this browser, or null if it has not been driven to the end. */
export function bestTime(code: string): number | null {
  const key = trackKey(code);
  return loadRecords().find(([k]) => k === key)?.[1] ?? null;
}

/** Keep a finished time if it is the best so far. Returns true when it is. */
export function saveBest(code: string, ms: number): boolean {
  const key = trackKey(code);
  const all = loadRecords();
  const old = all.find(([k]) => k === key)?.[1];
  if (old !== undefined && old <= ms) return false;
  const next = [...all.filter(([k]) => k !== key), [key, ms] as [string, number]].slice(-MAX_RECORDS);
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
  } catch {
    // Private windows and full storage: the run still counted for this visit.
  }
  return true;
}
