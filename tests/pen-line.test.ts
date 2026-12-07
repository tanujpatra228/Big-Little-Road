import { describe, expect, it } from 'vitest';
import { keepInside, snapAngle, straightPoints } from '../src/shared/pen-line';

describe('the Shift line', () => {
  it('runs straight from the anchor to the cursor, about a step apart, ending exactly on the cursor', () => {
    const pts = straightPoints([0, 0], [30, 40], 3, 1000);
    expect(pts.length).toBe(17); // 50 m in steps of at most 3 m
    expect(pts[pts.length - 1]).toEqual([30, 40]);
    for (const [x, z] of pts) expect(Math.abs(x * 40 - z * 30)).toBeLessThan(1e-6); // every point is on the line
    let prev: [number, number] = [0, 0];
    for (const p of pts) {
      expect(Math.hypot(p[0] - prev[0], p[1] - prev[1])).toBeLessThanOrEqual(3 + 1e-9);
      prev = p;
    }
  });

  it('gives one point for a short move, and none when the cursor has not moved', () => {
    expect(straightPoints([5, 5], [6, 5], 3, 10)).toEqual([[6, 5]]);
    expect(straightPoints([5, 5], [5, 5], 3, 10)).toEqual([]);
  });

  it('stops on the line when there is no room left for more points', () => {
    const pts = straightPoints([0, 0], [300, 0], 3, 10);
    expect(pts).toHaveLength(10);
    expect(pts[9]![1]).toBe(0);
    expect(pts[9]![0]).toBeLessThan(300);
    expect(straightPoints([0, 0], [30, 0], 3, 0)).toEqual([]);
  });
});

describe('snapping the Shift line to 15 degrees', () => {
  const deg = (from: [number, number], to: [number, number]): number => (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;

  it('turns the cursor to the nearest 15 degrees and keeps the distance', () => {
    const from: [number, number] = [10, -20];
    for (const [target, want] of [[[110, -17], 0], [[110, 4], 15], [[110, 100], 45], [[10, 90], 90], [[-90, -20], 180]] as const) {
      const out = snapAngle(from, target as [number, number]);
      expect(Math.abs(Math.abs(deg(from, out)) - Math.abs(want))).toBeLessThan(1e-6);
      expect(Math.hypot(out[0] - from[0], out[1] - from[1])).toBeCloseTo(Math.hypot(target[0] - from[0], target[1] - from[1]), 6);
    }
  });

  it('is dead horizontal for a nearly horizontal drag', () => {
    expect(snapAngle([0, 0], [200, 6])[1]).toBeCloseTo(0, 9);
  });

  it('leaves a cursor that has not moved alone', () => {
    expect(snapAngle([3, 4], [3, 4])).toEqual([3, 4]);
  });

  it('shortens a line that would leave the map without changing its angle', () => {
    const from: [number, number] = [0, 0];
    const to = snapAngle(from, [400, 400]);
    const end = keepInside(from, to, 276);
    expect(Math.abs(end[0])).toBeLessThanOrEqual(276 + 1e-9);
    expect(Math.abs(end[1])).toBeLessThanOrEqual(276 + 1e-9);
    expect(deg(from, end)).toBeCloseTo(45, 6);
    expect(keepInside(from, [10, 20], 276)).toEqual([10, 20]); // inside: untouched
  });
});
