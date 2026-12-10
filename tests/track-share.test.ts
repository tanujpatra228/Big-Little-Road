import { describe, expect, it } from 'vitest';
import { MAX_CODE, decodeDrawing, encodeDrawing, prepareShare, thin } from '../src/shared/track-share';
import { buildTrack, emptyDrawing, type Drawing } from '../src/shared/track-build';

const stadium = (): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  const R = 70;
  for (let i = 0; i <= 60; i++) out.push([-150 + (i / 60) * 300, -R]);
  for (let a = 0; a <= 180; a += 6) out.push([150 + Math.sin((a * Math.PI) / 180) * R, -R + R - Math.cos((a * Math.PI) / 180) * R]);
  for (let i = 0; i <= 60; i++) out.push([150 - (i / 60) * 300, R]);
  for (let a = 0; a <= 174; a += 6) out.push([-150 - Math.sin((a * Math.PI) / 180) * R, R - R + Math.cos((a * Math.PI) / 180) * R]);
  return out;
};
const sStroke = (): Array<[number, number]> => Array.from({ length: 174 }, (_, i) => {
  const t = i / 173;
  return [-200 + t * 400, Math.sin(t * Math.PI * 2) * 90] as [number, number];
});
const doc = (over: Partial<Drawing> = {}): Drawing => ({ ...emptyDrawing('field'), name: 'Test', stroke: stadium(), ...over });

describe('thinning a stroke', () => {
  it('keeps the ends, drops points on a straight, and stays within the tolerance', () => {
    const line: Array<[number, number]> = Array.from({ length: 50 }, (_, i) => [i * 3, 0]);
    expect(thin(line, 1)).toEqual([[0, 0], [147, 0]]);
    const bent: Array<[number, number]> = [[0, 0], [50, 0], [100, 40], [150, 40]];
    expect(thin(bent, 1).length).toBe(4);
  });

  it('never moves a kept point and is deterministic', () => {
    const s = sStroke();
    const a = thin(s, 1.2);
    expect(a).toEqual(thin(s, 1.2));
    for (const p of a) expect(s.some((q) => q[0] === p[0] && q[1] === p[1])).toBe(true);
    expect(a.length).toBeLessThan(s.length);
  });
});

describe('the code', () => {
  it('round-trips a drawing to the half metre, with its name, theme and stickers', () => {
    const d = doc({
      name: 'Night run',
      stickers: [
        { kind: 'surface', surface: 'dirt', at: 120.5, length: 80 },
        { kind: 'feature', feature: 'jump', at: 60 },
      ],
    });
    const back = decodeDrawing(encodeDrawing(d))!;
    expect(back.name).toBe('Night run');
    expect(back.theme).toBe('field');
    expect(back.stickers).toEqual(d.stickers);
    expect(back.stroke.length).toBe(d.stroke.length);
    back.stroke.forEach((p, i) => {
      expect(Math.abs(p[0] - d.stroke[i]![0])).toBeLessThanOrEqual(0.25);
      expect(Math.abs(p[1] - d.stroke[i]![1])).toBeLessThanOrEqual(0.25);
    });
  });

  it('carries the Moon theme and its own stickers', () => {
    const d = doc({ theme: 'moon', stickers: [{ kind: 'feature', feature: 'dip', at: 90 }, { kind: 'surface', surface: 'tarmac', at: 200, length: 60 }] });
    const back = decodeDrawing(encodeDrawing(d))!;
    expect(back.theme).toBe('moon');
    expect(back.stickers).toEqual(d.stickers);
  });

  it('is URL-safe text', () => {
    expect(encodeDrawing(doc())).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('keeps a non-ASCII name', () => {
    expect(decodeDrawing(encodeDrawing(doc({ name: 'Café ring' })))!.name).toBe('Café ring');
  });

  it('refuses text that is not a drawing', () => {
    for (const bad of ['', 'abc', '!!!!', 'AAAA', 'A'.repeat(MAX_CODE + 1), 42, null, undefined, {}]) expect(decodeDrawing(bad)).toBeNull();
  });

  it('refuses a truncated code and one with extra bytes', () => {
    const code = encodeDrawing(doc());
    expect(decodeDrawing(code.slice(0, code.length - 6))).toBeNull();
    expect(decodeDrawing(code + 'AAAA')).toBeNull();
  });

  it('refuses another version and a point count that is too big', () => {
    const bytes = (b: number[]): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeDrawing(bytes([2, 0, 0, 2, 0, 0, 0, 0, 0]))).toBeNull();
    expect(decodeDrawing(bytes([1, 0, 0, 0xff, 0xff, 0x7f]))).toBeNull();
  });

  it('survives random garbage without throwing', () => {
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (let k = 0; k < 300; k++) {
      let s = '';
      const n = 4 + Math.floor(rnd() * 200);
      for (let i = 0; i < n; i++) s += alphabet[Math.floor(rnd() * alphabet.length)];
      expect(() => decodeDrawing(s)).not.toThrow();
    }
  });
});

describe('preparing a drawing to share', () => {
  it('gives a short code for a circuit that builds into a road of about the same length', () => {
    const d = doc();
    const raw = buildTrack(d);
    const r = prepareShare(d);
    if (!r.ok || !raw.ok) throw new Error('expected a road');
    expect(r.code.length).toBeLessThan(1200);
    expect(r.built.drawn.closed).toBe(true);
    expect(Math.abs(r.built.drawn.length - raw.drawn.length)).toBeLessThan(raw.drawn.length * 0.03);
    // What the author drives is what the code gives everyone else.
    expect(decodeDrawing(r.code)).toEqual(r.drawing);
  });

  it('works for an open run', () => {
    const r = prepareShare(doc({ stroke: sStroke() }));
    if (!r.ok) throw new Error(r.message);
    expect(r.built.drawn.closed).toBe(false);
    expect(r.code.length).toBeLessThan(900);
  });

  it('the same drawing always gives the same code', () => {
    const a = prepareShare(doc());
    const b = prepareShare(doc());
    expect(a.ok && b.ok && a.code === b.code).toBe(true);
  });

  it('builds the same road from the code every time', () => {
    const r = prepareShare(doc({ stickers: [{ kind: 'surface', surface: 'sand', at: 100, length: 60 }, { kind: 'feature', feature: 'jump', at: 60 }] }));
    if (!r.ok) throw new Error(r.message);
    const a = buildTrack(decodeDrawing(r.code)!);
    const b = buildTrack(decodeDrawing(r.code)!);
    if (!a.ok || !b.ok) throw new Error('expected roads');
    expect(a.track).toEqual(b.track);
    expect(a.track.features?.length).toBe(1);
    expect(a.track.surfaces?.length).toBe(1);
  });

  it('says why when the drawing is not a road', () => {
    const r = prepareShare(doc({ stroke: [[0, 0], [5, 0]] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.length).toBeGreaterThan(5);
  });
});

describe('jumps and ramps in a shared code', () => {
  const raw = (bytes: number[]): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  it('the four first features keep their numbers, so links made before the new ramps still open', () => {
    // version 1, field, no name, a two-point stroke (0,0) to (30,0), one sticker: feature 5 (mud) at 20 m.
    const d = decodeDrawing(raw([1, 0, 0, 2, 0, 0, 120, 0, 1, 5, 40]))!;
    expect(d.stickers).toEqual([{ kind: 'feature', feature: 'mud', at: 20 }]);
    const dip = decodeDrawing(raw([1, 1, 0, 2, 0, 0, 120, 0, 1, 7, 40]))!;
    expect(dip.stickers).toEqual([{ kind: 'feature', feature: 'dip', at: 20 }]);
  });

  it('every new ramp goes through a code and comes back as the same sticker', () => {
    for (const feature of ['table', 'mega', 'kicker', 'launch', 'stepup', 'whoops', 'double', 'gap'] as const) {
      const d = doc({ stickers: [{ kind: 'feature', feature, at: 40 }] });
      expect(decodeDrawing(encodeDrawing(d))!.stickers, feature).toEqual([{ kind: 'feature', feature, at: 40 }]);
    }
  });

  it('a code with a feature number past the list is not a drawing', () => {
    expect(decodeDrawing(raw([1, 0, 0, 2, 0, 0, 120, 0, 1, 4 + 40, 40]))).toBeNull();
  });
});
