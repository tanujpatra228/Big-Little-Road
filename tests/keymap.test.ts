import { describe, expect, it } from 'vitest';
import { ACTIONS, DEFAULT_KEYMAP, actionOfKey, bindKey, clearKey, defaultKeymap, keyName, keyOf, parseKeymap, unbound } from '../src/shared/keymap';
import { hintOfKey, pickHints } from '../src/client/ui/key-hints';

describe('keymap', () => {
  it('starts on the keys the game always had, each used once', () => {
    const m = defaultKeymap();
    expect(m.forward).toEqual(['KeyW', 'ArrowUp']);
    expect(m.nitro).toEqual(['ShiftLeft', 'ShiftRight']);
    expect(m.jump).toEqual(['Space', null]);
    const all = ACTIONS.flatMap((a) => m[a.id]).filter(Boolean);
    expect(new Set(all).size).toBe(all.length);
    expect(unbound(m)).toEqual([]);
  });

  it('binds a free key', () => {
    const { map, took } = bindKey(DEFAULT_KEYMAP, 'jump', 1, 'KeyJ');
    expect(map.jump).toEqual(['Space', 'KeyJ']);
    expect(took).toBeNull();
    expect(DEFAULT_KEYMAP.jump).toEqual(['Space', null]); // the old map is untouched
  });

  it('swaps a key that another action had', () => {
    const { map, took } = bindKey(DEFAULT_KEYMAP, 'handbrake', 0, 'Space');
    expect(map.handbrake[0]).toBe('Space');
    expect(map.jump[0]).toBe('KeyC'); // jump got the handbrake's old key
    expect(took).toBe('jump');
    expect(actionOfKey(map, 'Space')).toBe('handbrake');
  });

  it('swaps an action\'s own two keys', () => {
    const { map, took } = bindKey(DEFAULT_KEYMAP, 'forward', 0, 'ArrowUp');
    expect(map.forward).toEqual(['ArrowUp', 'KeyW']);
    expect(took).toBeNull();
  });

  it('can leave an action with no key, and says so', () => {
    let m = clearKey(DEFAULT_KEYMAP, 'mute', 0);
    expect(unbound(m)).toEqual(['mute']);
    // A key put on an empty spare slot takes it from an action with nothing to give back.
    m = bindKey(DEFAULT_KEYMAP, 'jump', 1, 'KeyM').map;
    expect(m.jump).toEqual(['Space', 'KeyM']);
    expect(unbound(m)).toEqual(['mute']);
    expect(keyOf(m, 'mute')).toBe('none');
  });

  it('mends a stored map: junk, reserved keys and repeats go, missing actions get defaults', () => {
    expect(parseKeymap(null)).toEqual(defaultKeymap());
    expect(parseKeymap('nope')).toEqual(defaultKeymap());
    const m = parseKeymap(JSON.stringify({ jump: ['KeyJ', 'Escape'], nitro: ['KeyJ', 'not a key!'], bogus: ['KeyQ'] }));
    expect(m.jump).toEqual(['KeyJ', null]);
    expect(m.nitro).toEqual([null, null]); // KeyJ was taken by jump first
    expect(m.forward).toEqual(['KeyW', 'ArrowUp']);
    expect(parseKeymap(JSON.stringify(defaultKeymap()))).toEqual(defaultKeymap());
  });

  it('names keys as they are printed', () => {
    expect(keyName('KeyW')).toBe('W');
    expect(keyName('Digit7')).toBe('7');
    expect(keyName('ShiftLeft')).toBe('Shift');
    expect(keyName('ArrowUp')).toBe('↑');
    expect(keyName('Numpad2')).toBe('Num 2');
    expect(keyName('F5')).toBe('F5');
  });

  it('the hints follow the player\'s keys', () => {
    const m = bindKey(bindKey(DEFAULT_KEYMAP, 'nitro', 0, 'KeyN').map, 'forward', 0, 'KeyI').map;
    const ctx = { role: 'scout' as const, online: false, racing: false, lowRange: false, flipped: false };
    const hints = pickHints(ctx, {}, m);
    expect(hints.find((h) => h.id === 'nitro')?.key).toBe('N');
    expect(hints.find((h) => h.id === 'drive')?.key).toBe('I A S D');
    expect(hintOfKey('KeyN', m)).toBe('nitro');
    expect(hintOfKey('KeyI', m)).toBe('drive');
    expect(hintOfKey('KeyW', m)).toBeNull();
  });
});
