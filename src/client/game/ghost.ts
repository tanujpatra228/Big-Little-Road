import * as THREE from 'three';
import { wheelRestY, type CarSpec } from '../../shared/cars';
import { decodeGhost, encodeGhost, sampleGhost, type GhostRun } from '../../shared/ghost';
import { clock } from '../../shared/test-run';
import { makeLabel } from '../net/remote-car';
import { CarMesh } from '../render/car-mesh';
import type { WheelState } from '../physics/vehicle';

const PREFIX = 'blr-ghost:';
/** The ghost's tint: pale blue glass, so it never reads as a real car. */
const GHOST_TINT = 0x9fd4ff;
const OPACITY = 0.42;

/** The ghost kept for a time trial (a track and car), if this browser has one. */
export function loadGhost(key: string): GhostRun | null {
  try {
    return decodeGhost(localStorage.getItem(PREFIX + key));
  } catch {
    return null;
  }
}

export function hasGhost(key: string): boolean {
  return loadGhost(key) !== null;
}

/** Keep a run as the ghost for this trial. When storage is full, older ghosts make room. Returns whether it was kept. */
export function saveGhost(key: string, run: GhostRun): boolean {
  const text = encodeGhost(run);
  try {
    localStorage.setItem(PREFIX + key, text);
    return true;
  } catch {
    try {
      const others: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX) && k !== PREFIX + key) others.push(k);
      }
      for (const k of others) localStorage.removeItem(k);
      localStorage.setItem(PREFIX + key, text);
      return true;
    } catch {
      return false;
    }
  }
}

/** A see-through replay of a kept lap: no body, nothing to hit, it only shows the line and the pace. */
export class GhostCar {
  private readonly mesh: CarMesh;
  private readonly label: THREE.Sprite;
  private readonly materials: THREE.Material[] = [];
  private spin = 0;
  private boost = 0;
  private opacity = OPACITY;

  constructor(private readonly scene: THREE.Scene, private readonly spec: CarSpec, readonly run: GhostRun) {
    this.mesh = new CarMesh(spec, 'standard', GHOST_TINT);
    this.mesh.setLights(false);
    this.mesh.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      const list = Array.isArray(m.material) ? m.material : [m.material];
      const ghosted = list.map((mat) => {
        if (mat.blending === THREE.AdditiveBlending) return mat; // the nitro flames stay bright
        const c = mat.clone();
        c.transparent = true;
        c.opacity = OPACITY;
        c.depthWrite = false;
        this.materials.push(c);
        return c;
      });
      m.material = Array.isArray(m.material) ? ghosted : ghosted[0]!;
    });
    this.mesh.group.visible = false;
    scene.add(this.mesh.group);
    this.label = makeLabel(`Best ${clock(run.ms)}`);
    this.label.visible = false;
    scene.add(this.label);
  }

  /** Draw the ghost `t` ms into its run, or hide it (null, or past its finish). `near` is the player's car, to fade when close. */
  show(t: number | null, dt: number, near: { x: number; z: number }): void {
    const p = t === null ? null : sampleGhost(this.run, t);
    this.mesh.group.visible = this.label.visible = !!p;
    if (!p) return;
    this.mesh.setPose(p);
    this.spin += (p.v / this.spec.wheelRadius) * dt;
    const y = wheelRestY(this.spec);
    const wheels: WheelState[] = [];
    for (const [sx, sz, front] of [[1, 1, true], [-1, 1, true], [1, -1, false], [-1, -1, false]] as const) {
      wheels.push({ x: sx * this.spec.trackHalf, y, z: sz * this.spec.wheelBaseHalf, steer: front ? p.steer : 0, spin: this.spin, contact: true });
    }
    this.mesh.setWheels(wheels);
    this.boost += ((p.boost ? 1 : 0) - this.boost) * (1 - Math.exp(-9 * dt));
    this.mesh.setBoost(this.boost < 0.03 ? 0 : this.boost);
    // Right on top of the player's car it would only get in the way: it thins out inside a few metres.
    const d = Math.hypot(p.x - near.x, p.z - near.z);
    const want = OPACITY * Math.min(1, Math.max(0.25, (d - 1) / 4));
    if (Math.abs(want - this.opacity) > 0.01) {
      this.opacity = want;
      for (const m of this.materials) m.opacity = want;
    }
    this.label.position.set(p.x, p.y + 1.5, p.z);
  }

  dispose(): void {
    this.scene.remove(this.mesh.group);
    this.scene.remove(this.label);
    for (const m of this.materials) m.dispose();
    (this.label.material as THREE.SpriteMaterial).map?.dispose();
    this.label.material.dispose();
  }
}
