import { describe, expect, it } from 'vitest';
import { RESET_COOLDOWN, resetAction } from '../src/shared/reset';

describe('what R does', () => {
  it('puts the car back on its wheels at once, with no wait for being flipped', () => {
    expect(resetAction({ racing: false, sinceLast: Infinity })).toBe('upright');
    expect(resetAction({ racing: false, sinceLast: RESET_COOLDOWN })).toBe('upright');
  });

  it('ignores a second press right after the first, so one mistake costs one reset', () => {
    expect(resetAction({ racing: false, sinceLast: 0.2 })).toBeNull();
    expect(resetAction({ racing: false, sinceLast: RESET_COOLDOWN - 0.01 })).toBeNull();
  });

  it('goes back to the last gate in a race, whatever the cooldown', () => {
    expect(resetAction({ racing: true, sinceLast: 0 })).toBe('gate');
    expect(resetAction({ racing: true, sinceLast: Infinity })).toBe('gate');
  });
});
