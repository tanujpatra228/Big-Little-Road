import RAPIER from '@dimforge/rapier3d-compat';
import { PLATFORM_WALL, type Terrain } from '../../shared/terrain';
import type { Boulder } from '../../shared/boulders';
import type { Shape } from '../../shared/scenery';
import { separateCars } from './car-contact';

export const FIXED_DT = 1 / 60;

export interface PhysicsWorld {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  terrain: Terrain;
  /** The heightfield, so a mission's scenario can swap it after digging the terrain. */
  ground: RAPIER.Collider;
}

let initPromise: Promise<void> | null = null;
export function initRapier(): Promise<void> {
  initPromise ??= RAPIER.init();
  return initPromise;
}

/**
 * Rapier heightfields take a column-major matrix (rows along z, columns along x),
 * centred on the origin. Our terrain is row-major, so transpose.
 */
export function heightfieldMatrix(terrain: Terrain): Float32Array {
  const n = terrain.points;
  const out = new Float32Array(n * n);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      out[col * n + row] = terrain.heights[row * n + col] ?? 0;
    }
  }
  return out;
}

/** Yaw about Y, then pitch about the shape's own X. */
function shapeRotation(s: Shape): { x: number; y: number; z: number; w: number } {
  const cy = Math.cos(s.yaw / 2);
  const sy = Math.sin(s.yaw / 2);
  const cx = Math.cos(s.pitch / 2);
  const sx = Math.sin(s.pitch / 2);
  return { x: cy * sx, y: sy * cx, z: -sy * sx, w: cy * cx };
}

export function createPhysicsWorld(terrain: Terrain, boulders: readonly Boulder[] = [], scenery: readonly Shape[] = []): PhysicsWorld {
  const world = new RAPIER.World({ x: 0, y: -(terrain.gravity ?? 9.81), z: 0 });
  world.timestep = FIXED_DT;
  // Every step also keeps cars from sliding into each other at the tyres (car-contact.ts).
  const step = world.step.bind(world);
  world.step = (events?: RAPIER.EventQueue, hooks?: RAPIER.PhysicsHooks): void => {
    step(events, hooks);
    separateCars(world);
  };
  const ground = world.createCollider(groundDesc(terrain));
  // An invisible wall just inside the fence, where its slope starts to rise. The slope alone is a ramp: a very fast car
  // (the F1) would launch up it and over. The wall stops it at the foot instead.
  if (terrain.fenced) {
    const half = terrain.size / 2;
    const face = half - 5.5; // the inner face, where the fence begins to rise
    const t = 3;
    const wall = (cx: number, cz: number, hx: number, hz: number): void => {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 40, hz).setTranslation(cx, 20, cz).setFriction(0.3));
    };
    wall(face + t, 0, t, half + 10);
    wall(-face - t, 0, t, half + 10);
    wall(0, face + t, half + 10, t);
    wall(0, -face - t, half + 10, t);
  }
  // A vertical wall ring round each platform. The heightfield edge is a bevel, which would launch a
  // fast car up and over like a ramp; this makes it a wall.
  for (const pf of terrain.platforms ?? []) {
    const segments = 56;
    const radius = PLATFORM_WALL.face + PLATFORM_WALL.thickness / 2;
    const arc = (2 * Math.PI * radius) / segments;
    const hh = (PLATFORM_WALL.top - PLATFORM_WALL.bottom) / 2;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const q = Math.sin((Math.PI / 2 - a) / 2); // rotate about Y so the long side is tangent to the circle
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(arc / 2 + 0.06, hh, PLATFORM_WALL.thickness / 2)
          .setTranslation(pf.x + Math.cos(a) * radius, (PLATFORM_WALL.top + PLATFORM_WALL.bottom) / 2, pf.z + Math.sin(a) * radius)
          .setRotation({ x: 0, y: q, z: 0, w: Math.cos((Math.PI / 2 - a) / 2) })
          .setFriction(0.6),
      );
    }
  }

  // Slick on purpose: a car that lands belly-first on a rock should slide off, not stick.
  for (const b of boulders) {
    for (const p of b.parts) {
      world.createCollider(
        RAPIER.ColliderDesc.ball(p.r).setTranslation(p.x, p.y, p.z).setFriction(0.2).setRestitution(0.3),
      );
    }
  }
  // Trees, toys, sheds and grandstands (shared/scenery.ts), from the same numbers as their models.
  for (const s of scenery) {
    const desc =
      s.t === 'box' ? RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz)
      : s.t === 'cyl' ? RAPIER.ColliderDesc.cylinder(s.hh, s.r)
      : s.t === 'capsule' ? RAPIER.ColliderDesc.capsule(s.hh, s.r)
      : RAPIER.ColliderDesc.ball(s.r);
    world.createCollider(desc.setTranslation(s.x, s.y, s.z).setRotation(shapeRotation(s)).setFriction(s.friction).setRestitution(s.restitution));
  }
  return { rapier: RAPIER, world, terrain, ground };
}

function groundDesc(terrain: Terrain): RAPIER.ColliderDesc {
  const n = terrain.points;
  return RAPIER.ColliderDesc.heightfield(n - 1, n - 1, heightfieldMatrix(terrain), { x: terrain.size, y: 1, z: terrain.size }).setFriction(1);
}

/** The terrain's heights changed in place: give the physics the new ground. */
export function replaceGround(pw: PhysicsWorld): void {
  pw.world.removeCollider(pw.ground, true);
  pw.ground = pw.world.createCollider(groundDesc(pw.terrain));
}

/** Adds static colliders (a scenario's bridges and bales) and returns them, so they can be taken away again. */
export function addShapes(pw: PhysicsWorld, shapes: readonly Shape[]): RAPIER.Collider[] {
  return shapes.map((s) => {
    const desc =
      s.t === 'box' ? RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz)
      : s.t === 'cyl' ? RAPIER.ColliderDesc.cylinder(s.hh, s.r)
      : s.t === 'capsule' ? RAPIER.ColliderDesc.capsule(s.hh, s.r)
      : RAPIER.ColliderDesc.ball(s.r);
    return pw.world.createCollider(desc.setTranslation(s.x, s.y, s.z).setRotation(shapeRotation(s)).setFriction(s.friction).setRestitution(s.restitution));
  });
}
