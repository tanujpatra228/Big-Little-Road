import { NAME_MAX, parseDrawing, serializeDrawing, type Drawing } from '../../shared/track-build';
import { decodeDrawing } from '../../shared/track-share';

/**
 * The player's tracks (U6): every drawing they have made, kept in the browser, and the one open in the editor.
 * Tracks other people shared with them (by link or in a room) are kept in a list of their own, as codes.
 * The pure functions here are tested; the storage wrappers below them are thin.
 */
export interface LibTrack {
  id: string;
  /** When it was last changed (ms since 1970). Newest first in the list. */
  at: number;
  d: Drawing;
}

export interface Library {
  tracks: LibTrack[];
  /** The track the editor works on, and the one "your track" means in the game. */
  open: string | null;
}

export interface SharedTrack {
  code: string;
  name: string;
  at: number;
}

export const LIB_KEY = 'blr-tracks';
/** Where the one drawing lived before the library. Moved in once, then removed. */
export const LEGACY_KEY = 'blr-track';
export const SHARED_LIST_KEY = 'blr-shared';
export const MAX_TRACKS = 40;
export const MAX_SHARED = 20;

const byNewest = (a: { at: number }, b: { at: number }): number => b.at - a.at;

/** Reads the library. A drawing saved before the library (`legacy`) becomes its first track, open. */
export function parseLibrary(raw: string | null, legacy: string | null = null, now = 0, newId: () => string = makeId): Library {
  const out: Library = { tracks: [], open: null };
  try {
    const o = raw ? (JSON.parse(raw) as unknown) : null;
    if (o && typeof o === 'object' && Array.isArray((o as { tracks?: unknown }).tracks)) {
      const seen = new Set<string>();
      for (const t of (o as { tracks: unknown[] }).tracks) {
        if (!t || typeof t !== 'object') continue;
        const { id, at, d } = t as Record<string, unknown>;
        const drawing = parseDrawing(d);
        if (typeof id !== 'string' || !/^[a-z0-9]{1,24}$/.test(id) || seen.has(id) || !drawing) continue;
        seen.add(id);
        out.tracks.push({ id, at: typeof at === 'number' && Number.isFinite(at) ? at : 0, d: drawing });
      }
      const open = (o as { open?: unknown }).open;
      if (typeof open === 'string' && seen.has(open)) out.open = open;
    }
  } catch {
    /* broken: start empty */
  }
  if (legacy && !out.tracks.length) {
    try {
      const d = parseDrawing(JSON.parse(legacy));
      if (d && d.stroke.length) {
        const id = newId();
        out.tracks.push({ id, at: now, d });
        out.open = id;
      }
    } catch {
      /* ignore */
    }
  }
  out.tracks.sort(byNewest);
  out.tracks = out.tracks.slice(0, MAX_TRACKS);
  if (out.open && !out.tracks.some((t) => t.id === out.open)) out.open = null;
  return out;
}

export function serializeLibrary(lib: Library): string {
  return JSON.stringify({ open: lib.open, tracks: lib.tracks.map((t) => ({ id: t.id, at: t.at, d: JSON.parse(serializeDrawing(t.d)) as unknown })) });
}

/** Saves a drawing into a track (a new one if `id` is not there), newest first. */
export function putTrack(lib: Library, id: string, d: Drawing, now: number): Library {
  const tracks = [{ id, at: now, d }, ...lib.tracks.filter((t) => t.id !== id)].slice(0, MAX_TRACKS);
  return { tracks, open: lib.open };
}

export function removeTrack(lib: Library, id: string): Library {
  return { tracks: lib.tracks.filter((t) => t.id !== id), open: lib.open === id ? null : lib.open };
}

/** "Copy of X", within the name limit. */
export function copyName(name: string): string {
  return `Copy of ${name.trim() || 'a track'}`.slice(0, NAME_MAX);
}

export function parseShared(raw: string | null): SharedTrack[] {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(v)) return [];
    const out: SharedTrack[] = [];
    for (const e of v) {
      if (!e || typeof e !== 'object') continue;
      const { code, name, at } = e as Record<string, unknown>;
      if (typeof code !== 'string' || code.length > 4000 || out.some((s) => s.code === code)) continue;
      out.push({ code, name: typeof name === 'string' ? name.slice(0, NAME_MAX) : '', at: typeof at === 'number' ? at : 0 });
    }
    return out.sort(byNewest).slice(0, MAX_SHARED);
  } catch {
    return [];
  }
}

/** Adds (or moves to the top) a shared track. Tracks that are not tracks are left out. */
export function addShared(list: SharedTrack[], code: string, now: number): SharedTrack[] {
  const d = decodeDrawing(code);
  if (!d) return list;
  return [{ code, name: d.name, at: now }, ...list.filter((s) => s.code !== code)].slice(0, MAX_SHARED);
}

export function makeId(): string {
  return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 24);
}

// ---- storage ----

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private windows and full storage: this visit still works */
  }
};

let cache: Library | null = null;

export function library(): Library {
  if (!cache) {
    const legacy = read(LEGACY_KEY);
    cache = parseLibrary(read(LIB_KEY), legacy, Date.now());
    if (legacy) {
      write(LIB_KEY, serializeLibrary(cache));
      try {
        if (read(LIB_KEY)) localStorage.removeItem(LEGACY_KEY); // only once the library holds it
      } catch {
        /* ignore */
      }
    }
  }
  return cache;
}

function store(lib: Library): void {
  cache = lib;
  write(LIB_KEY, serializeLibrary(lib));
}

/** The drawing open in the editor, or null. */
export function openDrawing(): Drawing | null {
  const lib = library();
  return lib.tracks.find((t) => t.id === lib.open)?.d ?? null;
}

/** Saves the open drawing (making it a new track if none is open). */
export function saveOpen(d: Drawing): void {
  const lib = library();
  const id = lib.open ?? makeId();
  store({ ...putTrack(lib, id, d, Date.now()), open: id });
}

export function setOpen(id: string | null): void {
  const lib = library();
  if (id === null || lib.tracks.some((t) => t.id === id)) store({ ...lib, open: id });
}

/** A new track from a drawing, opened. Returns its id. */
export function addTrack(d: Drawing): string {
  const id = makeId();
  store({ ...putTrack(library(), id, d, Date.now()), open: id });
  return id;
}

export function duplicateTrack(id: string): string | null {
  const t = library().tracks.find((x) => x.id === id);
  if (!t) return null;
  const nid = makeId();
  const lib = library();
  store({ ...putTrack(lib, nid, { ...t.d, name: copyName(t.d.name) }, Date.now()), open: lib.open });
  return nid;
}

export function deleteTrack(id: string): void {
  store(removeTrack(library(), id));
}

export function sharedList(): SharedTrack[] {
  return parseShared(read(SHARED_LIST_KEY));
}

export function rememberShared(code: string): void {
  write(SHARED_LIST_KEY, JSON.stringify(addShared(sharedList(), code, Date.now())));
}

export function forgetShared(code: string): void {
  write(SHARED_LIST_KEY, JSON.stringify(sharedList().filter((s) => s.code !== code)));
}
