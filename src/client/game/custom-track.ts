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
  const p = pts[Math.min(pts.length - 1, 4)]!;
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
