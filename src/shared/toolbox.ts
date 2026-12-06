/**
 * The crew's tools and the things placed from them. Pure and immutable, like mission-logic.
 *
 * The room shares one stock: a count per kind of tool (two beacons, two stakes). A player drops one of
 * a kind where their car is, and any player can pick a placed item back up, which returns it to the
 * stock. Beacons are for the radio web, stakes are anchors for the winch. A mission may offer only the
 * tools it needs (`MissionDef.tools`); the room and the screen both read `toolsFor`.
 */

export const ITEM_KINDS = ['beacon', 'stake'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export interface ItemSpec {
  label: string;
  /** One letter for the wire and the slot. */
  letter: string;
  color: number;
}

export const ITEMS: Readonly<Record<ItemKind, ItemSpec>> = {
  beacon: { label: 'Beacon', letter: 'b', color: 0x4fe3c1 },
  stake: { label: 'Stake', letter: 's', color: 0xc9964f },
};

/** The keys that choose a kind when two are on offer (1 to 4 are the cars). */
export const TOOL_KEYS: readonly string[] = ['Digit5', 'Digit6'];
export const TOOL_KEY_LABELS: readonly string[] = ['5', '6'];
/** How many of each kind a fresh stock holds. */
export const STOCK_PER_KIND = 2;
/** Most things that can stand in the world at once. Keeps the room's saved state and every frame small. */
export const MAX_PLACED = 24;
/** How close a car must be to a placed item to pick it up (metres). The room allows a little more for lag. */
export const PICKUP_RANGE = 4;
/** How far from a car something can be dropped, as the room checks it (metres). */
export const DROP_REACH = 8;
/** Where a drop lands in front of the car (metres). */
export const DROP_AHEAD = 2.6;


export interface Placed {
  id: string;
  kind: ItemKind;
  x: number;
  z: number;
  yaw: number;
  /** Who dropped it. */
  by: string;
}

export type Stock = Readonly<Record<ItemKind, number>>;

export interface Tools {
  /** How many of each kind are left to drop. */
  stock: Stock;
  placed: Placed[];
  /** Counter for the next id, so ids are never reused. */
  next: number;
}

export function freshStock(): Stock {
  return { beacon: STOCK_PER_KIND, stake: STOCK_PER_KIND };
}

export function newTools(stock: Stock = freshStock()): Tools {
  return { stock: { ...stock }, placed: [], next: 1 };
}

/** The kinds a mission offers, in key order; all of them when it names none. */
export function toolsFor(offered: readonly ItemKind[] | undefined): readonly ItemKind[] {
  const list = (offered ?? ITEM_KINDS).filter((k) => ITEM_KINDS.includes(k));
  return list.length > 0 ? list : ITEM_KINDS;
}

export type ToolError = 'bad-kind' | 'empty' | 'full' | 'unknown' | 'not-offered';

export function dropItem(t: Tools, kind: ItemKind, at: { x: number; z: number; yaw: number }, by: string): { tools: Tools; placed: Placed } | { error: ToolError } {
  if (!ITEM_KINDS.includes(kind)) return { error: 'bad-kind' };
  if ((t.stock[kind] ?? 0) <= 0) return { error: 'empty' };
  if (t.placed.length >= MAX_PLACED) return { error: 'full' };
  const placed: Placed = { id: `o${t.next}`, kind, x: at.x, z: at.z, yaw: at.yaw, by };
  return { tools: { stock: { ...t.stock, [kind]: t.stock[kind] - 1 }, placed: [...t.placed, placed], next: t.next + 1 }, placed };
}

export function pickUp(t: Tools, id: string): { tools: Tools; kind: ItemKind } | { error: ToolError } {
  const item = t.placed.find((p) => p.id === id);
  if (!item) return { error: 'unknown' };
  return { tools: { stock: { ...t.stock, [item.kind]: t.stock[item.kind] + 1 }, placed: t.placed.filter((p) => p.id !== id), next: t.next }, kind: item.kind };
}

/** The placed item nearest to (x, z) within `reach`, or null. */
export function nearestPlaced(t: Tools, x: number, z: number, reach: number = PICKUP_RANGE): Placed | null {
  let best: Placed | null = null;
  let bestD = reach;
  for (const p of t.placed) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Placed items of one kind (for the later systems: beacons feed the radio, stakes anchor the winch). */
export function placedOf(t: Tools, kind: ItemKind): Placed[] {
  return t.placed.filter((p) => p.kind === kind);
}

/** Where a drop lands for a car at (x, z) facing `yaw` (facing +z at 0). */
export function dropSpot(x: number, z: number, yaw: number): { x: number; z: number; yaw: number } {
  return { x: x + Math.sin(yaw) * DROP_AHEAD, z: z + Math.cos(yaw) * DROP_AHEAD, yaw };
}

// The wire form: slots as one short string, positions in centimetres, angles in milliradians.

export interface PlacedWire {
  i: string;
  k: string;
  x: number;
  z: number;
  y: number;
  b: string;
}

export interface ToolsInfo {
  /** Counts by kind letter, for example 'b2s1'. */
  s: string;
  p: PlacedWire[];
  n: number;
}

const byLetter = new Map<string, ItemKind>(ITEM_KINDS.map((k) => [ITEMS[k].letter, k]));

export function toWire(t: Tools): ToolsInfo {
  return {
    s: ITEM_KINDS.map((k) => `${ITEMS[k].letter}${t.stock[k]}`).join(''),
    p: t.placed.map((p) => ({ i: p.id, k: ITEMS[p.kind].letter, x: Math.round(p.x * 100), z: Math.round(p.z * 100), y: Math.round(p.yaw * 1000), b: p.by })),
    n: t.next,
  };
}

/** 'b2s1' to counts. A letter with no number counts once, so the older one-letter-per-slot form still reads. */
export function parseStock(s: string): Stock {
  const out: Record<ItemKind, number> = { beacon: 0, stake: 0 };
  for (const m of s.matchAll(/([a-z])(\d{0,2})/g)) {
    const kind = byLetter.get(m[1]!);
    if (kind) out[kind] = Math.min(9, out[kind] + (m[2] ? Number(m[2]) : 1));
  }
  return out;
}

/** What a saved room may hold: the current shape, or the older slot list (cones are dropped). */
export function restoreTools(saved: unknown): Tools {
  const t = saved as { stock?: Partial<Record<ItemKind, number>>; slots?: unknown[]; placed?: Placed[]; next?: number } | null;
  if (!t || !Array.isArray(t.placed)) return newTools();
  const stock: Record<ItemKind, number> = { beacon: 0, stake: 0 };
  if (t.stock && typeof t.stock === 'object') {
    for (const k of ITEM_KINDS) stock[k] = Number.isInteger(t.stock[k]) ? Math.max(0, Math.min(9, t.stock[k]!)) : 0;
  } else if (Array.isArray(t.slots)) {
    for (const k of t.slots) if (k === 'beacon' || k === 'stake') stock[k]++;
  } else return newTools();
  const placed = t.placed.filter((p) => (ITEM_KINDS as readonly string[]).includes(p.kind)).map((p) => ({ ...p }));
  return { stock, placed, next: Number.isInteger(t.next) && t.next! > 0 ? t.next! : placed.length + 1 };
}

/** Reads a wire form, ignoring anything it does not understand (a bad frame never throws). */
export function fromWire(info: ToolsInfo | null | undefined): Tools {
  if (!info || typeof info.s !== 'string' || !Array.isArray(info.p)) return newTools();
  const stock = parseStock(info.s);
  const placed: Placed[] = [];
  for (const w of info.p.slice(0, MAX_PLACED)) {
    const kind = byLetter.get(w?.k);
    if (!kind || typeof w.i !== 'string' || !Number.isFinite(w.x) || !Number.isFinite(w.z)) continue;
    placed.push({ id: w.i, kind, x: w.x / 100, z: w.z / 100, yaw: (Number.isFinite(w.y) ? w.y : 0) / 1000, by: typeof w.b === 'string' ? w.b : '' });
  }
  return { stock, placed, next: Number.isInteger(info.n) && info.n > 0 ? info.n : placed.length + 1 };
}

export const REFUSALS: Readonly<Record<ToolError, string>> = {
  'bad-kind': 'There is no such tool.',
  empty: 'None of those left. Pick one up first.',
  full: `That is as many things as the yard holds (${MAX_PLACED}). Pick one up first.`,
  unknown: 'That is already gone.',
  'not-offered': 'This mission does not use that tool.',
};
