import { CAR_ORDER, type CarRole } from './cars';

/**
 * Which car sits in which slot of the car bar. Slot 1 is the key 1, slot 2 the key 2, and so on; the player can
 * arrange them. Pure, so the settings, the bar and the key handling share one set of rules.
 */
export const DEFAULT_CAR_ORDER: readonly CarRole[] = CAR_ORDER;

/** The key code of a slot (0 is Digit1). */
export const slotKey = (slot: number): string => `Digit${slot + 1}`;

/** What the key of a slot is called on screen. */
export const slotLabel = (slot: number): string => String(slot + 1);

/** A saved order if it holds each car exactly once, otherwise the default. Anything else (old, edited, broken) is ignored. */
export function parseCarOrder(v: unknown): CarRole[] {
  if (!Array.isArray(v) || v.length !== CAR_ORDER.length) return [...DEFAULT_CAR_ORDER];
  const seen = new Set<unknown>(v);
  return seen.size === CAR_ORDER.length && CAR_ORDER.every((r) => seen.has(r)) ? (v as CarRole[]) : [...DEFAULT_CAR_ORDER];
}

/** The order with two slots swapped. Out-of-range slots change nothing. */
export function swapSlots(order: readonly CarRole[], a: number, b: number): CarRole[] {
  const out = [...order];
  if (a === b || !(a in out) || !(b in out)) return out;
  [out[a], out[b]] = [out[b]!, out[a]!];
  return out;
}

/** The car a key code asks for, or null if it is not a car slot key. */
export function carForKey(order: readonly CarRole[], code: string): CarRole | null {
  const i = order.findIndex((_, slot) => slotKey(slot) === code);
  return i < 0 ? null : order[i]!;
}
