import { CUSTOM_MAP, type MapDef } from '../../shared/maps';
import { buildTrack, parseDrawing, serializeDrawing, type Drawing } from '../../shared/track-build';
import { registerTrack, type TrackDef } from '../../shared/tracks';

/** The drawing the player is working on, kept in the browser. (Step E4 moves it into the room so friends can drive it.) */
const KEY = 'blr-track';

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

/** The saved drawing as a map the game can load, with its track registered, or null if there is none or it is not a road. */
export function resolveCustomMap(): { map: MapDef; track: TrackDef } | null {
  const d = loadDrawing();
  if (!d) return null;
  const built = buildTrack(d);
  if (!built.ok) return null;
  registerTrack(built.track);
  // The car starts on the road a little past the start line, facing along it.
  const pts = built.drawn.points;
  const i = Math.min(pts.length - 1, 4);
  const p = pts[i]!;
  const map: MapDef = { ...CUSTOM_MAP, name: built.track.name, lunar: d.theme === 'moon', spawn: { x: p.x, z: p.z, yaw: Math.atan2(p.hx, p.hz) } };
  return { map, track: built.track };
}
