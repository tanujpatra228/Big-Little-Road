import { describe, expect, it } from 'vitest';
import { BAKE_SIZE, bakeBytes, bakeSizeFor, bakeUV, metresPerPixel } from '../src/shared/terrain-bake';

describe('the baked terrain picture', () => {
  it('maps the corners of the yard to the corners of the picture, with the far edge at the top', () => {
    expect(bakeUV(-80, 80, 160)).toEqual({ u: 0, v: 0 }); // near-left is bottom-left
    expect(bakeUV(80, -80, 160)).toEqual({ u: 1, v: 1 }); // far-right is top-right
    expect(bakeUV(0, 0, 160)).toEqual({ u: 0.5, v: 0.5 });
    expect(bakeUV(-80, -80, 160)).toEqual({ u: 0, v: 1 });
  });

  it('x runs left to right and z runs from the top down', () => {
    expect(bakeUV(10, 0, 160).u).toBeGreaterThan(bakeUV(-10, 0, 160).u);
    expect(bakeUV(0, 10, 160).v).toBeLessThan(bakeUV(0, -10, 160).v);
  });

  it('is fine enough for the patio pavers and mud, and small enough to afford', () => {
    expect(metresPerPixel(160)).toBeLessThan(0.1); // under 10 cm a pixel
    expect(bakeBytes(BAKE_SIZE, false)).toBe(16 * 1024 * 1024);
    expect(bakeBytes()).toBeLessThan(24 * 1024 * 1024);
  });

  it('picks a power of two the card can hold, never above 4096 or below 512', () => {
    expect(bakeSizeFor(16384)).toBe(2048);
    expect(bakeSizeFor(16384, 4096)).toBe(4096);
    expect(bakeSizeFor(16384, 8192)).toBe(4096);
    expect(bakeSizeFor(1024)).toBe(1024);
    expect(bakeSizeFor(300)).toBe(512);
    expect(bakeSizeFor(2048, 3000)).toBe(2048);
  });
});
