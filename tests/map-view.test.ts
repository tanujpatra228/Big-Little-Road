import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MapView } from '../src/client/ui/map-view';

const view = () => {
  const v = new MapView(560);
  v.resize(1200, 800, 12);
  return v;
};

describe('the editor map view', () => {
  it('at zoom 1 the whole map fits the shorter side, centred', () => {
    const v = view();
    expect(v.sx(-280)).toBeCloseTo(600 - 388, 6);
    expect(v.sy(-280)).toBeCloseTo(12, 6);
    expect(v.sy(280)).toBeCloseTo(788, 6);
  });

  it('a canvas position and the map point under it agree both ways', () => {
    const v = view();
    v.zoomAt(3, 300, 200);
    const [x, z] = v.toWorld(431, 517);
    expect(v.sx(x)).toBeCloseTo(431, 6);
    expect(v.sy(z)).toBeCloseTo(517, 6);
  });

  it('zooming keeps the point under the cursor still', () => {
    const v = view();
    const before = v.toWorld(800, 300);
    v.zoomAt(2.5, 800, 300);
    const after = v.toWorld(800, 300);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
  });

  it('zoom stays between the whole map and the closest view', () => {
    const v = view();
    v.zoomAt(0.2, 600, 400);
    expect(v.zoom).toBe(1);
    for (let i = 0; i < 20; i++) v.zoomAt(2, 600, 400);
    expect(v.zoom).toBe(MAX_ZOOM);
  });

  it('a drag moves the map with the pointer, but never past the edge of the map', () => {
    const v = view();
    v.zoomAt(4, 600, 400);
    const [x0] = v.toWorld(600, 400);
    v.pan(100, 0);
    expect(v.toWorld(600, 400)[0]).toBeCloseTo(x0 - 100 / v.scale, 6);
    v.pan(-1e6, -1e6);
    expect(v.sx(280)).toBeCloseTo(1200, 6); // the far corner of the map is at the far corner of the canvas
    expect(v.sy(280)).toBeCloseTo(800, 6);
    v.fit();
    expect([v.zoom, v.cx, v.cz]).toEqual([1, 0, 0]);
  });

  it('at zoom 1 the map cannot be dragged away', () => {
    const v = view();
    v.pan(300, 200);
    expect([v.cx, v.cz]).toEqual([0, 0]);
  });
});
