import { describe, expect, it } from 'vitest';
import { carCards, mapTags, mapsFor, MODES } from '../src/client/play-setup';
import { MAPS, mapById } from '../src/shared/maps';
import { racesOn } from '../src/shared/races';

describe('solo setup', () => {
  it('offers free drive everywhere and time trials only where there is a course', () => {
    expect(mapsFor('free').length).toBe(MAPS.length);
    const trial = mapsFor('trial');
    expect(trial.length).toBeGreaterThan(3);
    for (const m of trial) expect(racesOn(m.id).length).toBeGreaterThan(0);
    expect(trial.map((m) => m.id)).not.toContain('backyard');
    expect(trial.map((m) => m.id)).toContain('speedway');
  });

  it('has the four modes, race second, missions last', () => {
    expect(MODES.map((m) => m.id)).toEqual(['free', 'race', 'trial', 'missions']);
  });

  it('tags a map with where it is and what it has', () => {
    expect(mapTags(mapById('speedway')!)).toEqual(['Earth', expect.stringMatching(/^1\.\d km lap$/), 'Race']);
    expect(mapTags(mapById('crater-run')!)[0]).toBe('Moon');
    expect(mapTags(mapById('backyard')!)).toContain('Missions');
  });

  it('compares the cars: the F1 fastest, the Hauler heaviest and best off the road', () => {
    for (const fleet of ['earth', 'lunar', 'monster'] as const) {
      const cards = carCards(fleet);
      expect(cards.map((c) => c.role)).toEqual(['scout', 'hauler', 'relay', 'f1']);
      const by = Object.fromEntries(cards.map((c) => [c.role, c]));
      expect(by.f1!.speed).toBe(1);
      expect(by.hauler!.weight).toBe(1);
      expect(by.hauler!.offroad).toBeGreaterThan(by.f1!.offroad);
      for (const c of cards) {
        expect(c.name.length).toBeGreaterThan(1);
        expect(c.name).not.toContain('(');
        for (const v of [c.speed, c.offroad, c.weight]) expect(v).toBeGreaterThan(0), expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(carCards('earth')[0]!.name).toBe('Scout');
    expect(carCards('lunar')[0]!.name).not.toBe('Scout');
    expect(carCards('monster')[0]!.name).toBe('Mud Pup');
  });
});
