import { describe, expect, it } from 'vitest';
import {
  DROP_AHEAD, ITEM_KINDS, MAX_PLACED, PICKUP_RANGE, STOCK_PER_KIND, dropItem, dropSpot, fromWire, nearestPlaced, newTools, parseStock, pickUp, placedOf, restoreTools, toWire, toolsFor,
  type Tools,
} from '../src/shared/toolbox';

const at = { x: 3, z: -4, yaw: 0.5 };
function ok<T>(r: T): Exclude<T, { error: string }> {
  if (typeof r === 'object' && r !== null && 'error' in r) throw new Error(`unexpected ${(r as { error: string }).error}`);
  return r as Exclude<T, { error: string }>;
}
/** A stock with plenty of both, to test the yard limit. */
const plenty = (t: Tools): Tools => ({ ...t, stock: { beacon: 9, stake: 9 } });

describe('the tools', () => {
  it('start with a few of each kind and nothing in the yard', () => {
    const t = newTools();
    expect(t.stock).toEqual({ beacon: STOCK_PER_KIND, stake: STOCK_PER_KIND });
    expect(t.placed).toEqual([]);
  });

  it('dropping takes one of the kind out of the stock and puts it in the world', () => {
    const r = ok(dropItem(newTools(), 'beacon', at, 'p1'));
    expect(r.tools.stock).toEqual({ beacon: 1, stake: 2 });
    expect(r.placed).toMatchObject({ kind: 'beacon', x: 3, z: -4, yaw: 0.5, by: 'p1' });
    expect(r.tools.placed).toHaveLength(1);
  });

  it('does not change the stock it was given (immutable)', () => {
    const t = newTools();
    dropItem(t, 'beacon', at, 'p1');
    expect(t.stock.beacon).toBe(2);
    expect(t.placed).toHaveLength(0);
  });

  it('refuses a kind that has run out and a kind that does not exist', () => {
    let t = newTools();
    t = ok(dropItem(t, 'stake', at, 'p1')).tools;
    t = ok(dropItem(t, 'stake', at, 'p1')).tools;
    expect(dropItem(t, 'stake', at, 'p1')).toEqual({ error: 'empty' });
    expect(dropItem(t, 'beacon', at, 'p1')).toMatchObject({ placed: { kind: 'beacon' } });
    expect(dropItem(t, 'cone' as never, at, 'p1')).toEqual({ error: 'bad-kind' });
  });

  it('ids are never reused, even after a pick up', () => {
    const a = ok(dropItem(newTools(), 'beacon', at, 'p1'));
    const t = ok(pickUp(a.tools, a.placed.id)).tools;
    const b = ok(dropItem(t, 'beacon', at, 'p1'));
    expect(b.placed.id).not.toBe(a.placed.id);
  });

  it('picking up gives the kind back to the stock, from any player', () => {
    let t = newTools();
    t = ok(dropItem(t, 'stake', at, 'p1')).tools;
    t = ok(dropItem(t, 'beacon', at, 'p1')).tools;
    const r = ok(pickUp(t, t.placed[1]!.id));
    expect(r.kind).toBe('beacon');
    expect(r.tools.stock).toEqual({ beacon: 2, stake: 1 });
    expect(r.tools.placed.map((p) => p.kind)).toEqual(['stake']);
  });

  it('refuses to pick up something that is gone', () => {
    expect(pickUp(newTools(), 'o99')).toEqual({ error: 'unknown' });
  });

  it('holds at most MAX_PLACED things in the world', () => {
    let t: Tools = newTools();
    for (let i = 0; i < MAX_PLACED; i++) t = ok(dropItem(plenty(t), 'beacon', { x: i, z: 0, yaw: 0 }, 'p1')).tools;
    expect(t.placed).toHaveLength(MAX_PLACED);
    expect(dropItem(plenty(t), 'beacon', at, 'p1')).toEqual({ error: 'full' });
  });

  it('finds the nearest placed item in reach, and nothing beyond it', () => {
    let t = newTools();
    t = ok(dropItem(t, 'beacon', { x: 10, z: 0, yaw: 0 }, 'p1')).tools;
    t = ok(dropItem(t, 'stake', { x: 12, z: 0, yaw: 0 }, 'p1')).tools;
    expect(nearestPlaced(t, 11.5, 0)?.kind).toBe('stake');
    expect(nearestPlaced(t, 10.2, 0)?.kind).toBe('beacon');
    expect(nearestPlaced(t, 10 + PICKUP_RANGE + 0.5, 0)?.kind).toBe('stake');
    expect(nearestPlaced(t, 40, 0)).toBeNull();
  });

  it('lists placed items by kind', () => {
    let t = newTools();
    t = ok(dropItem(t, 'beacon', at, 'p1')).tools;
    t = ok(dropItem(t, 'beacon', at, 'p1')).tools;
    expect(placedOf(t, 'beacon')).toHaveLength(2);
    expect(placedOf(t, 'stake')).toHaveLength(0);
  });

  it('a drop lands in front of the car', () => {
    const s = dropSpot(0, 0, 0);
    expect(s.z).toBeCloseTo(DROP_AHEAD);
    expect(s.x).toBeCloseTo(0);
    expect(dropSpot(0, 0, Math.PI / 2).x).toBeCloseTo(DROP_AHEAD);
  });

  it('a mission offers its own tools, or all of them when it names none', () => {
    expect(toolsFor(undefined)).toEqual([...ITEM_KINDS]);
    expect(toolsFor([])).toEqual([...ITEM_KINDS]);
    expect(toolsFor(['stake'])).toEqual(['stake']);
  });
});

describe('the wire form', () => {
  it('round trips to the centimetre and milliradian', () => {
    let t = newTools();
    t = ok(dropItem(t, 'beacon', { x: 12.345, z: -6.789, yaw: 1.2345 }, 'p2')).tools;
    t = ok(dropItem(t, 'stake', { x: -3, z: 7.5, yaw: -0.5 }, 'p1')).tools;
    const wire = toWire(t);
    expect(wire.s).toBe('b1s1');
    const back = fromWire(JSON.parse(JSON.stringify(wire)));
    expect(back.stock).toEqual(t.stock);
    expect(back.next).toBe(t.next);
    expect(back.placed).toHaveLength(2);
    expect(back.placed[0]!.x).toBeCloseTo(12.35, 2);
    expect(back.placed[0]!.z).toBeCloseTo(-6.79, 2);
    expect(back.placed[0]!.yaw).toBeCloseTo(1.235, 3);
    expect(back.placed[0]!.by).toBe('p2');
    expect(back.placed[1]!.kind).toBe('stake');
  });

  it('is small: a full yard fits in a frame', () => {
    let t: Tools = newTools();
    for (let i = 0; i < MAX_PLACED; i++) t = ok(dropItem(plenty(t), 'beacon', { x: 150.55 + i, z: -150.55, yaw: 3.1 }, 'p4')).tools;
    expect(JSON.stringify(toWire(t)).length).toBeLessThan(3000);
  });

  it('reads the older one-letter-per-slot form by counting', () => {
    expect(parseStock('bbss--')).toEqual({ beacon: 2, stake: 2 });
    expect(parseStock('b2s1')).toEqual({ beacon: 2, stake: 1 });
    expect(parseStock('')).toEqual({ beacon: 0, stake: 0 });
  });

  it('ignores junk instead of throwing', () => {
    expect(fromWire(null).placed).toEqual([]);
    expect(fromWire({ s: 5, p: 'x', n: 1 } as never).stock).toEqual({ beacon: 2, stake: 2 });
    const t = fromWire({ s: 'b?zs', p: [{ i: 'a', k: 'q', x: 1, z: 1, y: 0, b: '' }, { i: 'b', k: 's', x: 100, z: 200, y: 0, b: 'p1' }, null as never], n: -3 });
    expect(t.stock).toEqual({ beacon: 1, stake: 1 });
    expect(t.placed.map((p) => p.id)).toEqual(['b']);
    expect(t.next).toBeGreaterThan(0);
  });
});

describe('saved rooms', () => {
  it('reads the current shape', () => {
    const t = restoreTools({ stock: { beacon: 1, stake: 0 }, placed: [{ id: 'o1', kind: 'beacon', x: 1, z: 2, yaw: 0, by: 'p1' }], next: 5 });
    expect(t.stock).toEqual({ beacon: 1, stake: 0 });
    expect(t.next).toBe(5);
  });

  it('reads the older slot list and drops cones', () => {
    const t = restoreTools({ slots: ['beacon', null, 'stake', 'stake', 'cone', 'cone'], placed: [{ id: 'o1', kind: 'cone', x: 1, z: 1, yaw: 0, by: 'p1' }, { id: 'o2', kind: 'stake', x: 1, z: 1, yaw: 0, by: 'p1' }], next: 3 });
    expect(t.stock).toEqual({ beacon: 1, stake: 2 });
    expect(t.placed.map((p) => p.id)).toEqual(['o2']);
  });

  it('falls back to a fresh stock for nonsense', () => {
    expect(restoreTools(null).stock).toEqual({ beacon: 2, stake: 2 });
    expect(restoreTools({ placed: 3 }).stock).toEqual({ beacon: 2, stake: 2 });
  });
});
