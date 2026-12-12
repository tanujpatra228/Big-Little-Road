import type RAPIER from '@dimforge/rapier3d-compat';
import type { CarSpec } from '../../shared/cars';

/**
 * Cars meet at their tyres, not only at their bodies. A car's wheels are suspension rays, so its collider is just the
 * body, and an open-wheel F1 (body narrower than its tyres) could slide its wheels into a neighbour and through it.
 * Adding solid colliders round the wheels changes how a car drives on its own (Rapier's vehicle controller is touchy
 * about extra colliders on the chassis), so instead every car registers a footprint: the box over its tyres seen from
 * above, with its height span. After each physics step, overlapping footprints are pushed apart and their closing speed
 * taken out, weighted by mass. A kinematic stand-in (another player's car) pushes but is never pushed.
 */
export interface Footprint {
  body: RAPIER.RigidBody;
  /** Half width and half length over the tyres, metres. */
  hx: number;
  hz: number;
  /** Height span relative to the body's origin, metres. */
  y0: number;
  y1: number;
}

export function footprintOf(body: RAPIER.RigidBody, spec: CarSpec): Footprint {
  const r = spec.wheelRadius;
  const wheelY = -spec.half.y * 0.4 - spec.suspensionRest;
  return {
    body,
    hx: Math.max(spec.half.x, spec.trackHalf + r * 0.45),
    hz: Math.max(spec.half.z, spec.wheelBaseHalf + r),
    y0: Math.min(-spec.half.y, wheelY - r * 0.5),
    y1: spec.half.y,
  };
}

const registry = new WeakMap<RAPIER.World, Set<Footprint>>();

/** Adds a car to its world's contact pass. Returns the call that takes it out again (before its body is removed). */
export function registerCar(world: RAPIER.World, fp: Footprint): () => void {
  let set = registry.get(world);
  if (!set) registry.set(world, (set = new Set()));
  set.add(fp);
  return () => set.delete(fp);
}

export interface Box2 {
  x: number;
  z: number;
  /** Heading: the box's local +z in world XZ. */
  fx: number;
  fz: number;
  hx: number;
  hz: number;
}

/**
 * Separating-axis test for two boxes on the ground plane. Returns the push that moves B off A (unit normal from A to B,
 * and depth), or null when they do not overlap.
 */
export function overlap2(a: Box2, b: Box2): { nx: number; nz: number; depth: number } | null {
  const axes = [
    [a.fz, -a.fx], // A's right (local +x)
    [a.fx, a.fz],
    [b.fz, -b.fx],
    [b.fx, b.fz],
  ] as const;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let best: { nx: number; nz: number; depth: number } | null = null;
  for (const [ux, uz] of axes) {
    const ra = a.hx * Math.abs(ux * a.fz - uz * a.fx) + a.hz * Math.abs(ux * a.fx + uz * a.fz);
    const rb = b.hx * Math.abs(ux * b.fz - uz * b.fx) + b.hz * Math.abs(ux * b.fx + uz * b.fz);
    const d = dx * ux + dz * uz;
    const depth = ra + rb - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d < 0 ? -ux : ux, nz: d < 0 ? -uz : uz, depth };
  }
  return best;
}

function box(fp: Footprint): Box2 {
  const t = fp.body.translation();
  const q = fp.body.rotation();
  // The body's local +z, flattened onto the ground.
  let fx = 2 * (q.x * q.z + q.w * q.y);
  let fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  const len = Math.hypot(fx, fz) || 1;
  fx /= len;
  fz /= len;
  return { x: t.x, z: t.z, fx, fz, hx: fp.hx, hz: fp.hz };
}

const SLOP = 0.01;
const BOUNCE = 0.2;

/** Runs after every world step (createPhysicsWorld wires it in). */
export function separateCars(world: RAPIER.World): void {
  const set = registry.get(world);
  if (!set || set.size < 2) return;
  const cars = [...set];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const A = cars[i]!;
      const B = cars[j]!;
      const ia = A.body.isDynamic() ? 1 / Math.max(A.body.mass(), 1e-3) : 0;
      const ib = B.body.isDynamic() ? 1 / Math.max(B.body.mass(), 1e-3) : 0;
      if (ia + ib === 0) continue;
      const ta = A.body.translation();
      const tb = B.body.translation();
      if (ta.y + A.y1 < tb.y + B.y0 || tb.y + B.y1 < ta.y + A.y0) continue; // one passes over the other
      const hit = overlap2(box(A), box(B));
      if (!hit || hit.depth <= SLOP) continue;
      const { nx, nz } = hit;
      const push = (hit.depth - SLOP) / (ia + ib);
      if (ia) A.body.setTranslation({ x: ta.x - nx * push * ia, y: ta.y, z: ta.z - nz * push * ia }, true);
      if (ib) B.body.setTranslation({ x: tb.x + nx * push * ib, y: tb.y, z: tb.z + nz * push * ib }, true);
      const va = A.body.linvel();
      const vb = B.body.linvel();
      const closing = (vb.x - va.x) * nx + (vb.z - va.z) * nz;
      if (closing >= 0) continue;
      const jn = (-(1 + BOUNCE) * closing) / (ia + ib);
      if (ia) A.body.setLinvel({ x: va.x - nx * jn * ia, y: va.y, z: va.z - nz * jn * ia }, true);
      if (ib) B.body.setLinvel({ x: vb.x + nx * jn * ib, y: vb.y, z: vb.z + nz * jn * ib }, true);
    }
  }
}
