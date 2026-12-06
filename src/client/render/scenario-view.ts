import * as THREE from 'three';
import { BRIDGE, type Scenario } from '../../shared/scenario';
import type { Terrain } from '../../shared/terrain';
import { Kit } from './scenery-kit';
import { SceneryView } from './scenery';

const WOOD = 0xb07a45;
const WOOD_DARK = 0x7d5330;
const WOOD_LIGHT = 0xc99559;

/**
 * What a mission's scenario adds to the yard, drawn: wooden bridges over the new ponds, hay bales, and for Mud Bog
 * Rescue a green flag on the firm ground the bot is towed to. One merged mesh plus the hay bales' own instances.
 */
export class ScenarioView {
  readonly group = new THREE.Group();
  private readonly items: SceneryView;
  private flag: THREE.Object3D | null = null;
  private time = 0;

  constructor(sc: Scenario, terrain: Terrain) {
    this.group.name = 'scenario';
    this.items = new SceneryView({ items: sc.items, shapes: [], clearings: [], hose: [] }, terrain);
    this.group.add(this.items.group);
    if (sc.bridges.length) this.group.add(...this.placeBridges(sc));
    if (sc.shore) this.group.add((this.flag = this.shoreFlag(sc.shore, terrain)));
  }

  private placeBridges(sc: Scenario): THREE.Mesh[] {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    return sc.bridges.map((b) => {
      const k = new Kit();
      this.bridge(k, b.len, b.y);
      const geo = k.build().solid!;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(b.x, 0, b.z);
      mesh.rotation.y = b.yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    });
  }

  /** A plank footbridge along z, `len` long, deck top at `y`. */
  private bridge(k: Kit, len: number, y: number): void {
    const w = BRIDGE.width;
    const deck = BRIDGE.deck;
    const planks = Math.max(4, Math.round((len + 1.2) / 0.42));
    const step = (len + 1.2) / planks;
    for (let i = 0; i < planks; i++) {
      const z = -(len + 1.2) / 2 + (i + 0.5) * step;
      k.box(w, deck, step * 0.9, i % 3 === 0 ? WOOD_LIGHT : i % 3 === 1 ? WOOD : 0xa66f3e, [0, y - deck / 2, z], [0, 0, 0], 0.02);
    }
    // Two beams under the deck, and posts down into the water.
    for (const s of [-1, 1]) {
      k.box(0.22, 0.3, len + 1.2, WOOD_DARK, [s * (w / 2 - 0.3), y - deck - 0.15, 0], [0, 0, 0], 0.03);
      const posts = Math.max(2, Math.round(len / 2.6) + 1);
      for (let i = 0; i < posts; i++) {
        const z = -len / 2 + 0.4 + (i * (len - 0.8)) / (posts - 1);
        k.box(0.16, BRIDGE.rail + 0.25, 0.16, WOOD_DARK, [s * (w / 2 + 0.06), y + (BRIDGE.rail + 0.25) / 2 - 0.1, z], [0, 0, 0], 0.02);
        k.box(0.2, 2.6, 0.2, WOOD_DARK, [s * (w / 2 - 0.3), y - deck - 1.6, z], [0, 0, 0], 0.02);
      }
      k.box(0.12, 0.12, len - 0.6, WOOD, [s * (w / 2 + 0.06), y + BRIDGE.rail, 0], [0, 0, 0], 0.03);
    }
  }

  private shoreFlag(at: { x: number; z: number }, terrain: Terrain): THREE.Object3D {
    const g = new THREE.Group();
    const y = terrain.heightAt(at.x, at.z);
    const k = new Kit();
    k.cyl(0.05, 0.06, 3.2, 0xf2f2f2, [0, 1.6, 0], [0, 0, 0], 8);
    k.ball(0.09, 0xf2f2f2, [0, 3.25, 0]);
    const pole = new THREE.Mesh(k.build().solid!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    pole.castShadow = true;
    g.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.75, 6, 1).translate(0.6, 0, 0), new THREE.MeshStandardMaterial({ color: 0x3ddc84, side: THREE.DoubleSide, roughness: 0.7 }));
    cloth.position.y = 2.75;
    cloth.name = 'cloth';
    g.add(cloth);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }),
    );
    ring.position.y = 0.12;
    g.add(ring);
    g.position.set(at.x, y, at.z);
    return g;
  }

  update(dt: number): void {
    this.time += dt;
    this.items.update(dt);
    const cloth = this.flag?.getObjectByName('cloth') as THREE.Mesh | undefined;
    if (cloth) {
      const pos = cloth.geometry.attributes.position!;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        pos.setZ(i, Math.sin(this.time * 4 + x * 3) * 0.12 * (x / 1.2));
      }
      pos.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    this.group.removeFromParent();
  }
}
