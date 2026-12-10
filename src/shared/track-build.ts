/**
 * Step E3 of the track editor, the part that is not on screen: a drawing (the pen stroke, a name, a theme and the
 * stickers laid on the road) becomes a `TrackDef` the game can build a world from.
 *
 * Stickers are the player's marks on the road. A surface sticker paints a stretch of the road dirt, sand, tarmac or
 * regolith. A feature sticker puts a jump, a mud pit, a ford or a crater in it. They snap to the road by their distance
 * along it, so they follow the road when the stroke is redrawn only if the player puts them back: a drawing keeps them as
 * numbers, and ones that no longer fit are dropped with a warning instead of breaking the track.
 *
 * Pure numbers: tested in node, and the same on every client.
 */
import { compileStroke, DRAW_DEFAULTS, type DrawFailure, type DrawnPoint, type DrawnTrack } from './track-draw';
import { FEATURE_REACH, featureLength, type RoadSurface, type TrackDef, type TrackFeature } from './tracks';

export type Theme = 'field' | 'moon';
/**
 * The jumps and ramps, from small to huge, then the hazards. `jump` is the small table jump every drawing had before
 * the others came; the order of this list is not the share code's (that has its own, append-only list).
 */
export const RAMP_STICKERS = ['jump', 'table', 'mega', 'kicker', 'launch', 'stepup', 'double', 'whoops', 'gap'] as const;
export type RampSticker = (typeof RAMP_STICKERS)[number];
export type FeatureSticker = RampSticker | 'mud' | 'water' | 'dip';

export interface SurfaceMark {
  kind: 'surface';
  surface: RoadSurface;
  /** Metres along the road where the stretch begins, and how long it is. */
  at: number;
  length: number;
}

export interface FeatureMark {
  kind: 'feature';
  feature: FeatureSticker;
  /** Metres along the road where the feature begins. */
  at: number;
}

export type Sticker = SurfaceMark | FeatureMark;

export interface Drawing {
  v: 1;
  name: string;
  theme: Theme;
  /** The pen's path, [x, z] in metres, in the order it was drawn. */
  stroke: Array<[number, number]>;
  stickers: Sticker[];
}

export interface ThemeInfo {
  label: string;
  width: number;
  /** What an unmarked road is made of. */
  base: RoadSurface;
  surfaces: readonly RoadSurface[];
  features: readonly FeatureSticker[];
  minRadius: number;
}

export const THEMES: Readonly<Record<Theme, ThemeInfo>> = {
  field: { label: 'Field', width: 14, base: 'tarmac', surfaces: ['tarmac', 'dirt', 'sand'], features: [...RAMP_STICKERS, 'mud', 'water'], minRadius: 4 },
  // No water on the Moon, so no water gap.
  moon: { label: 'Moon', width: 16, base: 'regolith', surfaces: ['regolith', 'tarmac'], features: [...RAMP_STICKERS.filter((r) => r !== 'gap'), 'dip'], minRadius: 6 },
};

/** The map the drawing is laid on: its half size, for the bounds of the road. */
export const CUSTOM_MAP_SIZE = 560;

export const MAX_STICKERS = 60;
export const MAX_STROKE_POINTS = 2000;
export const NAME_MAX = 40;
export const SURFACE_LENGTH = { min: 30, max: 400, default: 100 } as const;

type Shape<F> = F extends TrackFeature ? Omit<F, 'at'> : never;

/**
 * The shape of each feature, made for the theme. The Moon's ramps are about half as high, because a car flies six
 * times as far there; its double has a far longer gap for the same reason. Every ramp here is landed upright by
 * every car at a slow, a normal and a fast approach (tests/ramps.test.ts).
 */
const SHAPES: Readonly<Record<Theme, Partial<Record<FeatureSticker, Shape<TrackFeature>>>>> = {
  field: {
    jump: { kind: 'jump', up: 10, top: 5, down: 12, height: 1.0 },
    table: { kind: 'jump', up: 14, top: 8, down: 16, height: 1.8 },
    mega: { kind: 'jump', up: 20, top: 12, down: 24, height: 3.0 },
    kicker: { kind: 'jump', up: 6, top: 0.8, down: 4, height: 1.1 },
    launch: { kind: 'jump', up: 16, top: 0.8, down: 3, height: 2.4 },
    stepup: { kind: 'jump', up: 8, top: 30, down: 18, height: 1.6 },
    double: { kind: 'double', up: 9, height: 1.4, gap: 10, face: 4.5, down: 14 },
    whoops: { kind: 'whoops', count: 7, pitch: 6, height: 0.55 },
    gap: { kind: 'gap', up: 12, height: 1.6, pit: 18, bank: 10, lane: 6 },
    mud: { kind: 'mud', length: 26 },
    water: { kind: 'water', length: 22 },
    dip: { kind: 'dip', length: 70, depth: 1.8 },
  },
  moon: {
    jump: { kind: 'jump', up: 12, top: 6, down: 14, height: 0.55 },
    table: { kind: 'jump', up: 16, top: 8, down: 18, height: 0.9 },
    mega: { kind: 'jump', up: 26, top: 16, down: 46, height: 1.4 },
    kicker: { kind: 'jump', up: 6, top: 0.6, down: 2.5, height: 0.55 },
    launch: { kind: 'jump', up: 18, top: 0.8, down: 3.5, height: 1.2 },
    stepup: { kind: 'jump', up: 12, top: 34, down: 22, height: 0.6 },
    double: { kind: 'double', up: 14, height: 0.6, gap: 20, face: 6, down: 22 },
    whoops: { kind: 'whoops', count: 6, pitch: 11, height: 0.3 },
    dip: { kind: 'dip', length: 100, depth: 1.3 },
  },
};

/** The feature a sticker puts in the road at `at`, made for the theme. */
export function featureFor(theme: Theme, feature: FeatureSticker, at: number): TrackFeature {
  const shape = SHAPES[theme][feature] ?? SHAPES.field[feature]!;
  return { ...shape, at } as TrackFeature;
}

const isRampSticker = (f: FeatureSticker): boolean => (RAMP_STICKERS as readonly string[]).includes(f) && f !== 'gap';
/** Clear road between two features, metres. Two ramps may sit closer, for a run of jumps. */
const FEATURE_SPACING = 40;
const RAMP_SPACING = 20;

/** Why a feature cannot go at this place on the road, or null if it can. Features need a straight, clear stretch of their own. */
export function placementProblem(track: DrawnTrack, theme: Theme, others: readonly FeatureMark[], mark: FeatureMark): string | null {
  const info = THEMES[theme];
  if (!info.features.includes(mark.feature)) return `A ${mark.feature} is not for this theme.`;
  const f = featureFor(theme, mark.feature, mark.at);
  const len = featureLength(f);
  if (mark.at < (track.runup ?? 0) + 40 || mark.at + len > track.length - 40) return 'Too close to the start or the finish.';
  for (const p of track.points) {
    if (p.s >= mark.at && p.s <= mark.at + len && p.k > 0.008) return 'Put it on a straight: this part of the road bends.';
  }
  for (const o of others) {
    if (o === mark) continue;
    const of = featureFor(theme, o.feature, o.at);
    const room = isRampSticker(mark.feature) && isRampSticker(o.feature) ? RAMP_SPACING : FEATURE_SPACING;
    if (mark.at < o.at + featureLength(of) + room && o.at < mark.at + len + room) return 'Too close to another feature.';
  }
  for (const c of track.crossings) {
    for (const s of [c.s1, c.s2]) if (s > mark.at - 30 && s < mark.at + len + 30) return 'Too close to a crossing.';
  }
  // Another part of the road alongside would be dug up too: a feature shapes the ground a good way either side of its road.
  const reach = info.width / 2 + FEATURE_REACH[f.kind] + 6;
  const apart = Math.max(40, info.width * 4);
  for (const p of track.points) {
    if (p.s < mark.at || p.s > mark.at + len) continue;
    for (const q of track.points) {
      const gap = Math.abs(q.s - p.s);
      const arc = track.closed ? Math.min(gap, track.length - gap) : gap;
      if (arc > apart && Math.hypot(q.x - p.x, q.z - p.z) < reach) return 'Too close to another part of the road.';
    }
  }
  return null;
}

/** Straight road behind the start of an open road, metres: room for a grid of four cars in two rows. */
export const RUNUP = 30;

/**
 * An open road with a straight lead-in laid behind its first point, as long as it can be: all of RUNUP if it stays on
 * the map and clear of the rest of the road, less if not. The distances all count from the start of the lead-in, so
 * `runup` is where the start line is. A circuit is returned as it is.
 */
export function withRunup(drawn: DrawnTrack, bounds: number, roadWidth: number): DrawnTrack {
  if (drawn.closed) return drawn;
  const first = drawn.points[0]!;
  const sp = drawn.spacing;
  const clear = (n: number): boolean => {
    for (let j = 1; j <= n; j++) {
      const x = first.x - first.hx * sp * j;
      const z = first.z - first.hz * sp * j;
      if (Math.abs(x) > bounds - 6 || Math.abs(z) > bounds - 6) return false;
      // Not into another part of the road: the lead-in is behind the start, so anything that near beyond it is the road coming back.
      for (const q of drawn.points) if (q.s > 40 && Math.hypot(q.x - x, q.z - z) < roadWidth * 1.5) return false;
    }
    return true;
  };
  let n = Math.floor(RUNUP / sp);
  while (n > 0 && !clear(n)) n--;
  if (n === 0) return drawn;
  const lead: DrawnPoint[] = [];
  for (let j = n; j >= 1; j--) lead.push({ x: first.x - first.hx * sp * j, z: first.z - first.hz * sp * j, s: (n - j) * sp, k: 0, hx: first.hx, hz: first.hz });
  const shift = n * sp;
  return {
    ...drawn,
    points: [...lead, ...drawn.points.map((p) => ({ ...p, s: p.s + shift }))],
    length: drawn.length + shift,
    crossings: drawn.crossings.map((c) => ({ ...c, s1: c.s1 + shift, s2: c.s2 + shift })),
    runup: shift,
  };
}

export type BuildResult =
  | { ok: true; track: TrackDef; drawn: DrawnTrack; warnings: string[] }
  | { ok: false; reason: DrawFailure; message: string };

/** The drawing as a track: the stroke compiled into a road, the stickers laid on it. Stickers that do not fit are left out, with a warning. */
export function buildTrack(doc: Drawing, id = 'custom'): BuildResult {
  const info = THEMES[doc.theme];
  const r = compileStroke(
    doc.stroke.map(([x, z]) => ({ x, z })),
    { width: info.width, minRadius: info.minRadius, bounds: CUSTOM_MAP_SIZE / 2, maxLength: DRAW_DEFAULTS.maxLength },
  );
  if (!r.ok) return r;
  const drawn = withRunup(r.track, CUSTOM_MAP_SIZE / 2, info.width);
  const warnings: string[] = [];

  // Surface stickers, later ones over earlier ones, on the 2 m grid of the road.
  const spacing = drawn.spacing;
  const cells = Math.ceil(drawn.length / spacing) + 1;
  const paint: RoadSurface[] = new Array<RoadSurface>(cells).fill(info.base);
  for (const m of doc.stickers) {
    if (m.kind !== 'surface') continue;
    if (!info.surfaces.includes(m.surface)) {
      warnings.push(`A ${m.surface} stretch is not for this theme and was left out.`);
      continue;
    }
    const from = Math.max(0, Math.floor(m.at / spacing));
    const to = Math.min(cells - 1, Math.ceil((m.at + m.length) / spacing));
    for (let i = from; i <= to; i++) paint[i] = m.surface;
  }
  const surfaces: Array<{ from: number; to: number; surface: RoadSurface }> = [];
  let start = -1;
  for (let i = 0; i <= cells; i++) {
    const cur = i < cells ? paint[i]! : info.base;
    const prev = start >= 0 ? paint[start]! : info.base;
    if (start >= 0 && (i === cells || cur !== prev)) {
      surfaces.push({ from: start * spacing, to: Math.min(drawn.length, i * spacing), surface: prev });
      start = -1;
    }
    if (start < 0 && i < cells && cur !== info.base) start = i;
  }

  // Features, in order along the road, each checked against the ones already accepted.
  const accepted: FeatureMark[] = [];
  const features: TrackFeature[] = [];
  const marks = doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature').sort((a, b) => a.at - b.at);
  for (const m of marks) {
    const why = placementProblem(drawn, doc.theme, accepted, m);
    if (why) {
      warnings.push(`A ${m.feature} at ${Math.round(m.at)} m was left out: ${why}`);
      continue;
    }
    accepted.push(m);
    features.push(featureFor(doc.theme, m.feature, m.at));
  }

  const first = drawn.points[0]!;
  const track: TrackDef = {
    id,
    name: doc.name || 'Your track',
    width: info.width,
    vertices: [],
    start: { x: first.x, z: first.z },
    surface: info.base,
    ...(surfaces.length ? { surfaces } : {}),
    ...(features.length ? { features } : {}),
    drawn: { points: drawn.points.map((p) => ({ x: p.x, z: p.z })), closed: drawn.closed, ...(drawn.runup ? { runup: drawn.runup } : {}) },
  };
  return { ok: true, track, drawn, warnings };
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** A drawing from storage or the network, or null if it is not one. Everything is checked and clamped: it is data from outside. */
export function parseDrawing(raw: unknown): Drawing | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || (o.theme !== 'field' && o.theme !== 'moon')) return null;
  const theme: Theme = o.theme;
  if (!Array.isArray(o.stroke) || o.stroke.length < 2 || o.stroke.length > MAX_STROKE_POINTS) return null;
  const stroke: Array<[number, number]> = [];
  const limit = CUSTOM_MAP_SIZE;
  for (const p of o.stroke) {
    if (!Array.isArray(p) || p.length !== 2 || !finite(p[0]) || !finite(p[1]) || Math.abs(p[0]) > limit || Math.abs(p[1]) > limit) return null;
    stroke.push([round1(p[0]), round1(p[1])]);
  }
  const info = THEMES[theme];
  const stickers: Sticker[] = [];
  const list = Array.isArray(o.stickers) ? o.stickers.slice(0, MAX_STICKERS) : [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const m = s as Record<string, unknown>;
    if (!finite(m.at) || m.at < 0 || m.at > DRAW_DEFAULTS.maxLength * 2) continue;
    if (m.kind === 'surface' && typeof m.surface === 'string' && (info.surfaces as readonly string[]).includes(m.surface) && finite(m.length)) {
      stickers.push({ kind: 'surface', surface: m.surface as RoadSurface, at: round1(m.at), length: Math.min(SURFACE_LENGTH.max, Math.max(SURFACE_LENGTH.min, round1(m.length))) });
    } else if (m.kind === 'feature' && typeof m.feature === 'string' && (info.features as readonly string[]).includes(m.feature)) {
      stickers.push({ kind: 'feature', feature: m.feature as FeatureSticker, at: round1(m.at) });
    }
  }
  const name = typeof o.name === 'string' ? o.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX) : '';
  return { v: 1, name, theme, stroke, stickers };
}

export function serializeDrawing(d: Drawing): string {
  return JSON.stringify({ ...d, stroke: d.stroke.map(([x, z]) => [round1(x), round1(z)]) });
}

/** A new, empty drawing. */
export const emptyDrawing = (theme: Theme = 'field'): Drawing => ({ v: 1, name: '', theme, stroke: [], stickers: [] });

/** Putting the pen down this close to the end of an open road draws the road on from there, metres. */
export const EXTEND_REACH = 14;

/**
 * The drawing with `add` drawn on from the end of its open road, or null if the road is not an open one or `add` does
 * not start at its end. The stickers stay where they are on the road. If the new stretch closes the road into a circuit,
 * the lead-in goes, so they move back by its length; any that would then be before the road starts are dropped.
 */
export function extendDrawing(doc: Drawing, add: ReadonlyArray<readonly [number, number]>): { doc: Drawing; dropped: number } | null {
  if (add.length < 2 || doc.stroke.length < 2) return null;
  const before = buildTrack(doc);
  if (!before.ok || before.drawn.closed) return null;
  const end = doc.stroke[doc.stroke.length - 1]!;
  if (Math.hypot(add[0]![0] - end[0], add[0]![1] - end[1]) > EXTEND_REACH) return null;
  const stroke: Array<[number, number]> = [...doc.stroke.map(([x, z]) => [x, z] as [number, number]), ...add.map(([x, z]) => [x, z] as [number, number])].slice(0, MAX_STROKE_POINTS);
  const next: Drawing = { ...doc, stroke };
  const after = buildTrack(next);
  const shift = after.ok ? (after.drawn.runup ?? 0) - (before.drawn.runup ?? 0) : 0;
  const stickers = doc.stickers.map((s) => ({ ...s, at: s.at + shift })).filter((s) => s.at >= 0);
  return { doc: { ...next, stickers }, dropped: doc.stickers.length - stickers.length };
}
