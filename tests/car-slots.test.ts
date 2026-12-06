import { describe, expect, it } from 'vitest';
import { CAR_ORDER } from '../src/shared/cars';
import { DEFAULT_CAR_ORDER, carForKey, parseCarOrder, slotKey, slotLabel, swapSlots } from '../src/shared/car-slots';

describe('car slots', () => {
  it('start in the usual order, with keys 1 to 4', () => {
    expect(DEFAULT_CAR_ORDER).toEqual(CAR_ORDER);
    expect([0, 1, 2, 3].map(slotKey)).toEqual(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
    expect([0, 3].map(slotLabel)).toEqual(['1', '4']);
  });

  it('keep a saved order that holds every car once, and ignore anything else', () => {
    const mine = ['f1', 'relay', 'hauler', 'scout'];
    expect(parseCarOrder(mine)).toEqual(mine);
    for (const bad of [null, undefined, 'scout', [], ['scout'], ['scout', 'scout', 'relay', 'f1'], ['scout', 'hauler', 'relay', 'x'], ['scout', 'hauler', 'relay', 'f1', 'f1']])
      expect(parseCarOrder(bad)).toEqual(CAR_ORDER);
  });

  it('swaps two slots without changing the original', () => {
    const o = ['scout', 'hauler', 'relay', 'f1'] as const;
    expect(swapSlots(o, 0, 3)).toEqual(['f1', 'hauler', 'relay', 'scout']);
    expect(o[0]).toBe('scout');
    expect(swapSlots(o, 1, 1)).toEqual(o);
    expect(swapSlots(o, 1, 9)).toEqual(o);
    expect(swapSlots(o, -1, 2)).toEqual(o);
  });

  it('turns a key into the car in that slot', () => {
    const o = swapSlots(DEFAULT_CAR_ORDER, 0, 3);
    expect(carForKey(o, 'Digit1')).toBe('f1');
    expect(carForKey(o, 'Digit4')).toBe('scout');
    expect(carForKey(o, 'Digit5')).toBeNull();
    expect(carForKey(o, 'KeyW')).toBeNull();
  });
});
