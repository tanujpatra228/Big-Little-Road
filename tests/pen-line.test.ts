import { describe, expect, it } from 'vitest';
import { straightPoints } from '../src/shared/pen-line';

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
