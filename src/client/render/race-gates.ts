import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import type { RaceDef } from '../../shared/races';

const POST_H = 5;
const NEXT = 0xffd23f;
const AFTER = 0xffffff;
const FAR = 0xff8a3d;

function checkerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
    g.fillRect(x * 4, y * 4, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

interface GateMarks {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  beam: THREE.Mesh;
}

/**
 * The course on the ground: a pair of posts and a banner at each gate (the start line is chequered), a
 * tall light over the gate you are to drive through next, and the one after it brighter than the rest.
 * Everything is procedural and built from the course data, so every browser draws the same course.
 */
export class RaceGates {
  readonly group = new THREE.Group();
  private marks: GateMarks[] = [];
  private beamMat = new THREE.MeshBasicMaterial({ color: NEXT, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  private line: THREE.Mesh | null = null;
  private checker: THREE.CanvasTexture | null = null;
  private def: RaceDef | null = null;
  private lit = -1;

  constructor(private readonly scene: THREE.Scene, private readonly terrain: Terrain) {
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Shows the course (null hides it). Rebuilds only when the course changes. */
  set(def: RaceDef | null): void {
    if (def?.id === this.def?.id) {
      this.group.visible = !!def;
      return;
    }
    this.clear();
    this.def = def;
    this.group.visible = !!def;
    if (def) this.build(def);
  }

  private clear(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (o !== null && (o.material as THREE.Material) !== this.beamMat) (o.material as THREE.Material).dispose();
      }
    });
    this.group.clear();
    this.marks = [];
    this.line = null;
    this.lit = -1;
  }

  private build(def: RaceDef): void {
    const n = def.gates.length;
    const postGeo = new THREE.CylinderGeometry(0.25, 0.3, POST_H, 8);
    this.checker = checkerTexture();
    for (let i = 0; i < n; i++) {
      const g = def.gates[i]!;
      const prev = def.gates[(i + n - 1) % n]!;
      const next = def.gates[(i + 1) % n]!;
      // The way the course runs through the gate, and the line across it.
      let dx = next.x - prev.x;
      let dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      const px = -dz;
      const pz = dx;
      const half = g.r - 2;
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: FAR });
      const mats = [mat];
      for (const s of [-1, 1]) {
        const x = g.x + px * half * s;
        const z = g.z + pz * half * s;
        const post = new THREE.Mesh(postGeo.clone(), mat);
        post.position.set(x, this.terrain.heightAt(x, z) + POST_H / 2, z);
        group.add(post);
      }
      const yTop = Math.max(this.terrain.heightAt(g.x + px * half, g.z + pz * half), this.terrain.heightAt(g.x - px * half, g.z - pz * half)) + POST_H - 0.4;
      const bannerMat = i === 0 ? new THREE.MeshBasicMaterial({ map: this.checker, side: THREE.DoubleSide }) : mat;
      if (i === 0) mats.push(bannerMat);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2, i === 0 ? 1.1 : 0.35, 0.15), bannerMat);
      banner.position.set(g.x, yTop, g.z);
      banner.rotation.y = Math.atan2(px, pz) + Math.PI / 2;
      if (i === 0 && bannerMat.map) bannerMat.map.repeat.set(half / 2, 1);
      group.add(banner);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(g.r * 0.5, g.r * 0.5, 60, 20, 1, true), this.beamMat);
      beam.position.set(g.x, this.terrain.heightAt(g.x, g.z) + 30, g.z);
      beam.visible = false;
      group.add(beam);
      this.group.add(group);
      this.marks.push({ group, mats, beam });
    }
    postGeo.dispose();
    // The start line itself, across the road.
    const s0 = def.gates[0]!;
    const n1 = def.gates[1 % n]!;
    const nl = def.gates[n - 1]!;
    const ldx = n1.x - nl.x;
    const ldz = n1.z - nl.z;
    const ll = Math.hypot(ldx, ldz) || 1;
    const lineMat = new THREE.MeshBasicMaterial({ map: this.checker, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    lineMat.map!.repeat.set(s0.r * 0.9, 1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry((s0.r - 2) * 2, 2.4), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -Math.atan2(-ldz / ll, ldx / ll) - Math.PI / 2 + Math.PI;
    line.position.set(s0.x, this.terrain.heightAt(s0.x, s0.z) + 0.06, s0.z);
    this.group.add(line);
    this.line = line;
  }

  /** Lights the gate to drive through next (null: none, for a finished racer or a watcher). */
  update(nextGate: number | null): void {
    if (!this.def || nextGate === this.lit) return;
    this.lit = nextGate ?? -1;
    const n = this.marks.length;
    this.marks.forEach((m, i) => {
      const isNext = i === nextGate;
      const isAfter = nextGate !== null && i === (nextGate + 1) % n;
      m.beam.visible = isNext;
      const color = isNext ? NEXT : isAfter ? AFTER : FAR;
      m.mats[0]!.color.setHex(color);
    });
  }

  dispose(): void {
    this.clear();
    this.beamMat.dispose();
    this.checker?.dispose();
    this.scene.remove(this.group);
    void this.line;
  }
}
