import { beforeEach, describe, expect, it } from 'vitest';
import { bestTime, saveBest, trackKey } from '../src/client/game/custom-track';

function stubStorage(): Map<string, string> {
  const m = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  } as Storage;
  return m;
}

describe('the best times on drawn tracks', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = stubStorage();
  });

  it('the key is short, stable, and different for a different track', () => {
    expect(trackKey('abc')).toBe(trackKey('abc'));
    expect(trackKey('abc')).not.toBe(trackKey('abd'));
    expect(trackKey('x'.repeat(2800))).toMatch(/^[0-9a-f]{8}$/);
  });

  it('a track that has not been driven has no time', () => {
    expect(bestTime('AQAK')).toBeNull();
  });

  it('keeps a finished time, and only a better one replaces it', () => {
    expect(saveBest('AQAK', 90000)).toBe(true);
    expect(bestTime('AQAK')).toBe(90000);
    expect(saveBest('AQAK', 95000)).toBe(false);
    expect(bestTime('AQAK')).toBe(90000);
    expect(saveBest('AQAK', 88000)).toBe(true);
    expect(bestTime('AQAK')).toBe(88000);
  });

  it('a changed track starts again', () => {
    saveBest('AQAK', 90000);
    expect(bestTime('AQAL')).toBeNull();
  });

  it('keeps the newest sixty and forgets the oldest', () => {
    for (let i = 0; i < 65; i++) saveBest(`track-${i}-code`, 1000 + i);
    expect(bestTime('track-0-code')).toBeNull();
    expect(bestTime('track-4-code')).toBeNull();
    expect(bestTime('track-5-code')).toBe(1005);
    expect(bestTime('track-64-code')).toBe(1064);
  });

  it('ignores damaged storage', () => {
    store.set('blr-records', '[["a","x"],["b",-5],["c",null],"junk",[1,2]]');
    expect(bestTime('anything')).toBeNull();
    store.set('blr-records', 'not json');
    expect(bestTime('anything')).toBeNull();
    expect(saveBest('anything', 1234)).toBe(true);
    expect(bestTime('anything')).toBe(1234);
  });
});
