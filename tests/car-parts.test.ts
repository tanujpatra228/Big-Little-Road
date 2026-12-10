import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CARS, CAR_ORDER, type CarRole } from '../src/shared/cars';
import { LUNAR_CARS } from '../src/shared/lunar-cars';
import { MONSTER_CARS } from '../src/shared/monster-cars';
import { FRAME_IDS, REGION_IDS } from '../src/shared/transform-anim';
import { buildCar } from '../src/client/render/car-builder';

// buildCar draws door badges on a canvas; node has none, so give it a do-nothing one.
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => undefined), set: () => true }),
  }),
};

/** Recorded from the models before the parts were tagged. If these change, a car looks different. */
const BEFORE: Record<CarRole, { meshes: number; verts: number; min: string; max: string }> = {
  scout: { meshes: 6, verts: 12612, min: '-0.441,-0.242,-1.065', max: '0.441,0.901,0.964' },
  hauler: { meshes: 7, verts: 18600, min: '-0.727,-0.414,-1.410', max: '0.727,1.006,1.540' },
  relay: { meshes: 9, verts: 18108, min: '-0.570,-0.299,-1.016', max: '0.570,1.635,0.940' },
  f1: { meshes: 6, verts: 18432, min: '-0.622,-0.180,-1.357', max: '0.622,0.448,1.321' },
};

describe.each(CAR_ORDER)('%s model parts', (role) => {
  const model = buildCar(CARS[role]);

  it('draws exactly what it drew before the parts were tagged', () => {
    let verts = 0;
    for (const c of model.bodyGroup.children) verts += ((c as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute).count;
    const box = new THREE.Box3().setFromObject(model.bodyGroup);
    const f = (v: THREE.Vector3): string => v.toArray().map((n) => n.toFixed(3)).join(',');
    expect(model.bodyGroup.children.length).toBe(BEFORE[role].meshes);
    expect(verts).toBe(BEFORE[role].verts);
    expect(f(box.min)).toBe(BEFORE[role].min);
    expect(f(box.max)).toBe(BEFORE[role].max);
  });

  it('has all five big boxes, with real sizes', () => {
    for (const id of FRAME_IDS) {
      const fr = model.parts.frames.get(id);
      expect(fr, `${role} frame ${id}`).toBeDefined();
      for (const n of fr!.size) expect(n).toBeGreaterThan(0.01);
    }
    expect(model.parts.frames.size).toBe(FRAME_IDS.length);
  });

  it('keeps every other shape as a detail, sorted into a region', () => {
    let pieces = 0;
    for (const r of REGION_IDS) pieces += model.parts.details[r].length;
    expect(pieces).toBeGreaterThan(10);
    // Details are non-indexed copies ready to merge, each with a material.
    for (const r of REGION_IDS) for (const d of model.parts.details[r]) expect(d.geo.getAttribute('position').count).toBeGreaterThan(0);
  });

  it('puts the roll cage, rack or mast on top and the lights at the ends', () => {
    expect(model.parts.details.top.length).toBeGreaterThan(2);
    expect(model.parts.details.front.length).toBeGreaterThan(0);
    expect(model.parts.details.rear.length).toBeGreaterThan(0);
  });

  it('exposes the body group, badges and leaves wheels outside the body', () => {
    expect(model.badges.length).toBe(2);
    expect(model.group.children).toContain(model.bodyGroup);
    expect(model.wheels.length).toBe(4);
  });
});

describe.each(CAR_ORDER)('%s lunar rover model', (role) => {
  const spec = LUNAR_CARS[role];
  const model = buildCar(spec);

  it('is a different model from the Earth car, painted white with the role colour as the accent', () => {
    const earth = buildCar(CARS[role]);
    const count = (m: typeof model): number => m.bodyGroup.children.reduce((n, c) => n + ((c as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute).count, 0);
    expect(count(model)).not.toBe(count(earth));
    expect(model.materials.paint.color.getHex()).toBe(0xe9e9ec);
    expect(model.materials.accent.color.getHex()).toBe(spec.color);
  });

  it('has all five big boxes, a top, a front and a rear, and four wheels', () => {
    expect(model.parts.frames.size).toBe(FRAME_IDS.length);
    for (const id of FRAME_IDS) for (const n of model.parts.frames.get(id)!.size) expect(n).toBeGreaterThan(0.01);
    expect(model.parts.details.top.length).toBeGreaterThan(0);
    expect(model.parts.details.front.length).toBeGreaterThan(0);
    expect(model.parts.details.rear.length).toBeGreaterThan(0);
    expect(model.wheels.length).toBe(4);
  });

  it('fits inside the car it replaces (so the wheels, the camera and the hit boxes stay right)', () => {
    const box = new THREE.Box3().setFromObject(model.bodyGroup);
    expect(box.max.x).toBeLessThan(spec.half.x * 1.9);
    expect(box.min.z).toBeGreaterThan(-spec.half.z * 1.3);
    expect(box.max.z).toBeLessThan(spec.half.z * 1.3);
  });
});

describe.each(CAR_ORDER)('%s monster truck model', (role) => {
  const spec = MONSTER_CARS[role];
  const model = buildCar(spec);
  const earth = buildCar(CARS[role]);

  it('is its own RC car lifted onto a monster chassis: the same five big boxes, plus rails, shocks and bumpers', () => {
    expect(model.parts.frames.size).toBe(FRAME_IDS.length);
    for (const id of FRAME_IDS) expect(model.parts.frames.get(id)!.size).toEqual(earth.parts.frames.get(id)!.size);
    const count = (m: typeof model): number => m.bodyGroup.children.reduce((n, c) => n + ((c as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute).count, 0);
    expect(count(model)).toBeGreaterThan(count(earth));
    expect(model.wheels.length).toBe(4);
  });

  it('stands on giant tyres, set wide of the body', () => {
    expect(spec.wheelRadius).toBeGreaterThan(CARS[role].wheelRadius * 1.6);
    expect(spec.trackHalf).toBeGreaterThan(spec.half.x + spec.wheelRadius * 0.5);
    const wheel = new THREE.Box3().setFromObject(model.wheels[0]!.spin);
    expect(wheel.max.y - wheel.min.y).toBeGreaterThan(spec.wheelRadius * 1.9);
  });

  it('keeps its chassis inside the car it replaces, front to back', () => {
    const box = new THREE.Box3().setFromObject(model.bodyGroup);
    expect(box.min.z).toBeGreaterThan(-spec.half.z * 1.3);
    expect(box.max.z).toBeLessThan(spec.half.z * 1.3);
  });
});
