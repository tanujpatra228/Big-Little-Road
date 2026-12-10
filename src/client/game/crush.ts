import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { FLOOR_Y, JUNK_CAR, junkCars } from '../../shared/arena';
import { crushedBy, type CrushCar } from '../../shared/crush';
import { mulberry32 } from '../../shared/rng';
import type { Shape } from '../../shared/scenery';
import { addShapes, type PhysicsWorld } from '../physics/world';

/**
 * The junk cars on the Monster Arena's north straight. Each is a real collider a truck rolls over. When a truck's wheels
 * are on one it is crushed: the model flattens and its collider drops to the crushed height, with a crunch and a burst
 * of dust. Once nobody is near it, it pops back up a while later so the row can be crushed again.
 *
 * Every browser works this out from the cars it can see, so everyone sees the same row without any messages.
 */

/** Seconds a crushed car stays flat before it can come back. */
export const RESTORE_AFTER = 35;

interface Junk {
  x: number;
  z: number;
  mesh: THREE.Group;
  collider: RAPIER.Collider;
  crushedAt: number | null;
}

export interface CrushDeps {
  scene: THREE.Scene;
  pw: PhysicsWorld;
  /** Where every car is (the player's and the others'). */
  cars: () => CrushCar[];
  /** A car was crushed by the player's own truck (`mine`) or another. */
  onCrush: (x: number, z: number, mine: boolean) => void;
}

const shape = (x: number, z: number, height: number): Shape => ({
  t: 'box',
  x,
  y: FLOOR_Y + height / 2,
  z,
  yaw: 0,
  pitch: 0,
  hx: JUNK_CAR.width / 2,
  hy: height / 2,
  hz: JUNK_CAR.length / 2,
  r: 0,
  hh: 0,
  friction: 0.9,
  restitution: 0,
});

/** An old sedan, long along z, in faded paint. Pure shapes, so it can be squashed by scaling. */
function junkModel(rand: () => number): THREE.Group {
  const paints = [0x8a3b2e, 0x3d5c7a, 0x6b6f45, 0xb59a5a, 0x5d4d6e, 0x9aa0a6, 0x2f4f3f];
  const paint = new THREE.MeshStandardMaterial({ color: paints[Math.floor(rand() * paints.length)]!, roughness: 0.85, metalness: 0.2 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x7a4428, roughness: 0.95 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.3, metalness: 0.4 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.9 });
  const { width: W, length: L, height: H } = JUNK_CAR;
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  add(new THREE.BoxGeometry(W, H * 0.45, L), paint, 0, H * 0.4, 0);
  add(new THREE.BoxGeometry(W * 0.9, H * 0.34, L * 0.5), paint, 0, H * 0.8, -L * 0.04);
  add(new THREE.BoxGeometry(W * 0.92, H * 0.24, L * 0.46), glass, 0, H * 0.79, -L * 0.04);
  add(new THREE.BoxGeometry(W * 0.5, 0.02, L * 0.2), rust, (rand() - 0.5) * W * 0.3, H * 0.63, L * 0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10), tyre);
    w.rotation.z = Math.PI / 2;
    w.position.set(sx * (W / 2 - 0.05), 0.2, sz * L * 0.32);
    g.add(w);
  }
  return g;
}

export class CrushController {
  private readonly junk: Junk[] = [];
  private readonly group = new THREE.Group();

  constructor(private readonly d: CrushDeps) {
    const rand = mulberry32(0x7c3a);
    for (const j of junkCars()) {
      const mesh = junkModel(rand);
      mesh.position.set(j.x, FLOOR_Y, j.z);
      mesh.rotation.y = (rand() - 0.5) * 0.06;
      this.group.add(mesh);
      const [collider] = addShapes(d.pw, [shape(j.x, j.z, JUNK_CAR.height)]);
      this.junk.push({ x: j.x, z: j.z, mesh, collider: collider!, crushedAt: null });
    }
    d.scene.add(this.group);
  }

  /** How many are flat right now (for tests and the HUD). */
  get crushed(): number {
    return this.junk.filter((j) => j.crushedAt !== null).length;
  }

  update(now: number): void {
    const cars = this.d.cars();
    for (const j of this.junk) {
      const by = crushedBy(j, cars);
      if (j.crushedAt === null) {
        if (by) this.crush(j, now, by.mine);
      } else if (!by && now - j.crushedAt > RESTORE_AFTER * 1000 && !cars.some((c) => Math.hypot(c.x - j.x, c.z - j.z) < 7)) {
        this.restore(j);
      }
    }
  }

  private setHeight(j: Junk, height: number): void {
    this.d.pw.world.removeCollider(j.collider, false);
    j.collider = addShapes(this.d.pw, [shape(j.x, j.z, height)])[0]!;
  }

  private crush(j: Junk, now: number, mine: boolean): void {
    j.crushedAt = now;
    this.setHeight(j, JUNK_CAR.crushed);
    // Squashed, splayed a little and tipped, so no two look the same.
    j.mesh.scale.set(1.08, JUNK_CAR.crushed / JUNK_CAR.height, 1.04);
    j.mesh.rotation.z = (Math.random() - 0.5) * 0.12;
    this.d.onCrush(j.x, j.z, mine);
  }

  private restore(j: Junk): void {
    j.crushedAt = null;
    this.setHeight(j, JUNK_CAR.height);
    j.mesh.scale.set(1, 1, 1);
    j.mesh.rotation.z = 0;
  }

  dispose(): void {
    for (const j of this.junk) this.d.pw.world.removeCollider(j.collider, false);
    this.d.scene.remove(this.group);
  }
}
