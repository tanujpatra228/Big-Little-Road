import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, speedText, CAM_DISTANCE } from '../src/client/settings';

describe('settings', () => {
  it('a first visit, or anything broken, gets the defaults', () => {
    for (const raw of [null, '', 'nope', '[]', '42', 'null', '{"quality":'])
      expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps a saved car order only if it is a real one', () => {
    expect(parseSettings(JSON.stringify({ carOrder: ['f1', 'relay', 'hauler', 'scout'] })).carOrder).toEqual(['f1', 'relay', 'hauler', 'scout']);
    expect(parseSettings(JSON.stringify({ carOrder: ['f1', 'f1', 'hauler', 'scout'] })).carOrder).toEqual(DEFAULT_SETTINGS.carOrder);
  });
  it('keeps what is valid and drops what is not', () => {
    const s = parseSettings(JSON.stringify({ quality: 'low', fps: true, units: 'mph', hints: 'yes', camDistance: 'miles', speedFx: false, largeText: true, extra: 1 }));
    expect(s).toEqual({ ...DEFAULT_SETTINGS, quality: 'low', fps: true, units: 'mph', speedFx: false, largeText: true });
  });
  it('reads speed in either unit', () => {
    expect(speedText(10, 'kmh')).toEqual({ value: '36', unit: 'km/h' });
    expect(speedText(-10, 'mph')).toEqual({ value: '22', unit: 'mph' });
  });
  it('the normal camera is where it has always been', () => {
    expect(CAM_DISTANCE.normal).toBe(7.5);
    expect(CAM_DISTANCE.near).toBeLessThan(CAM_DISTANCE.normal);
    expect(CAM_DISTANCE.far).toBeGreaterThan(CAM_DISTANCE.normal);
  });
});
