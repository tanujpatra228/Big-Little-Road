import { describe, expect, it } from 'vitest';
import { RESET_COOLDOWN, RESPAWN_HOLD, RESPAWN_RING_AFTER, RespawnHold, canRespawn, resetAction } from '../src/shared/reset';

const base = { racing: false, sinceLast: Infinity, flipped: false };

describe('tapping R', () => {
  it('repairs a flipped car and counts as a reset', () => {
    expect(resetAction({ ...base, flipped: true })).toEqual({ action: 'repair', costs: true });
  });

  it('is a free "face the camera" on a car that is fine', () => {
    expect(resetAction(base)).toEqual({ action: 'repair', costs: false });
  });

  it('does not charge a second paid reset inside the cooldown, but still repairs', () => {
    expect(resetAction({ ...base, flipped: true, sinceLast: RESET_COOLDOWN - 0.01 })).toEqual({ action: 'repair', costs: false });
    expect(resetAction({ ...base, flipped: true, sinceLast: RESET_COOLDOWN })).toEqual({ action: 'repair', costs: true });
  });

  it('goes back to the last gate in a race, with no mission cost', () => {
    expect(resetAction({ ...base, racing: true, flipped: true })).toEqual({ action: 'gate', costs: false });
  });
});

describe('holding R', () => {
  it('is never allowed in a race or while the plank is held', () => {
    expect(canRespawn({ racing: false, plankHeld: false })).toBe(true);
    expect(canRespawn({ racing: true, plankHeld: false })).toBe(false);
    expect(canRespawn({ racing: false, plankHeld: true })).toBe(false);
  });

  it('respawns once after the hold time, and needs a new press to fire again', () => {
    const h = new RespawnHold();
    let fires = 0;
    for (let t = 0; t < RESPAWN_HOLD + 1; t += 0.1) if (h.update(true, 0.1, true) === 'respawn') fires++;
    expect(fires).toBe(1);
    expect(h.update(false, 0.1, true)).toBe('none'); // letting go after a hold is not also a tap
    for (let t = 0; t < RESPAWN_HOLD + 0.2; t += 0.1) if (h.update(true, 0.1, true) === 'respawn') fires++;
    expect(fires).toBe(2);
  });

  it('taps on release, not on press', () => {
    const h = new RespawnHold();
    expect(h.update(true, 0.1, true)).toBe('none');
    expect(h.update(true, 0.1, true)).toBe('none');
    expect(h.update(false, 0.1, true)).toBe('tap');
    expect(h.update(false, 0.1, true)).toBe('none');
  });

  it('shows no ring on a short press, and a press let go before the hold is a tap', () => {
    const h = new RespawnHold();
    expect(h.update(true, RESPAWN_RING_AFTER - 0.05, true)).toBe('none');
    expect(h.progress).toBe(0);
    h.update(true, 0.4, true);
    expect(h.progress).toBeGreaterThan(0.5);
    expect(h.update(false, 0.1, true)).toBe('tap');
    expect(h.progress).toBe(0);
    expect(h.update(true, 0.5, true)).toBe('none'); // starts over
  });

  it('where a hold is not allowed, a long press is just a tap on release and shows no ring', () => {
    const h = new RespawnHold();
    expect(h.update(true, 5, false)).toBe('none');
    expect(h.progress).toBe(0);
    expect(h.update(false, 0.1, false)).toBe('tap');
  });
});
