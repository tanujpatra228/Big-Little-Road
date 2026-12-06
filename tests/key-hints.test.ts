import { describe, expect, it } from 'vitest';
import { MAX_HINTS, hintOfKey, parseUsed, pickHints, type HintContext } from '../src/client/ui/key-hints';

const ctx = (over: Partial<HintContext> = {}): HintContext => ({ role: 'scout', online: false, racing: false, lowRange: false, flipped: false, ...over });
const ids = (c: HintContext, used: Record<string, number> = {}): string[] => pickHints(c, used).map((h) => h.id);

describe('which keys the HUD shows', () => {
  it('teaches a new player to drive, jump and boost first, and never more than three', () => {
    expect(ids(ctx())).toEqual(['drive', 'jump', 'nitro']);
    expect(ids(ctx({ role: 'hauler', online: true, lowRange: true })).length).toBe(MAX_HINTS);
  });

  it('drops a hint once its key has been used enough, and the next one moves up', () => {
    expect(ids(ctx(), { drive: 2, jump: 3 })).toEqual(['nitro', 'drift', 'cars']);
    expect(ids(ctx(), { drive: 1 })[0]).toBe('drive');
  });

  it('shows a car\'s own keys only for that car, and team keys only in a room', () => {
    const learned = { drive: 9, jump: 9, nitro: 9 };
    expect(ids(ctx({ role: 'relay', online: true, lowRange: true }), learned)).toEqual(['charge', 'low', 'drift']);
    expect(ids(ctx({ role: 'relay', online: false, lowRange: true }), learned)).toEqual(['low', 'drift', 'cars']);
    expect(ids(ctx({ role: 'hauler', online: true, lowRange: true }), learned)).toEqual(['winch', 'low', 'drift']);
    expect(ids(ctx({ role: 'scout', online: true }), { ...learned, drift: 9, cars: 9 })).toEqual(['ping', 'camera']);
  });

  it('in a race puts the gate reset first and hides the car change', () => {
    const r = ids(ctx({ racing: true }), { jump: 9, nitro: 9, drift: 9 });
    expect(r[0]).toBe('reset');
    expect(r).not.toContain('cars');
  });

  it('shows nothing but Esc to a player who knows every key', () => {
    const all: Record<string, number> = {};
    for (const id of ['reset', 'drive', 'jump', 'nitro', 'charge', 'winch', 'low', 'drift', 'cars', 'ping', 'camera']) all[id] = 99;
    expect(ids(ctx({ role: 'hauler', online: true, lowRange: true, racing: true }), all)).toEqual([]);
  });
});

describe('the reset hint', () => {
  it('shows only while racing or flipped, and says what R does there', () => {
    const learned = { drive: 9, jump: 9, nitro: 9 };
    expect(ids(ctx(), learned)).not.toContain('reset');
    const flipped = pickHints(ctx({ flipped: true }), learned)[0]!;
    expect(flipped).toMatchObject({ id: 'reset', key: 'R', label: 'repair (hold: back to start)' });
    expect(pickHints(ctx({ drowned: true }), learned)[0]).toMatchObject({ id: 'reset', label: 'hold: back to the start' });
    expect(pickHints(ctx({ racing: true }), learned)[0]).toMatchObject({ id: 'reset', label: 'back to the last gate' });
  });
});

describe('counting key uses', () => {
  it('maps keys to hints', () => {
    expect(hintOfKey('KeyW')).toBe('drive');
    expect(hintOfKey('ArrowUp')).toBe('drive');
    expect(hintOfKey('ShiftRight')).toBe('nitro');
    expect(hintOfKey('Digit3')).toBe('cars');
    expect(hintOfKey('KeyR')).toBe('reset');
    expect(hintOfKey('KeyL')).toBeNull();
  });

  it('reads stored counts and ignores junk', () => {
    expect(parseUsed('{"jump":2,"drive":"x","nope":4,"nitro":-1,"cars":1e9}')).toEqual({ jump: 2, cars: 99 });
    for (const bad of [null, '', '{', '[1]', 'null', '3']) expect(parseUsed(bad)).toEqual({});
  });
});
