import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import { isSprint, type RaceDef } from '../../shared/races';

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
/**
 * The turn (about the plane's own axis, applied before it is laid flat) that puts a line's width across the road, for a
 * road heading (dx, dz). Laid flat by a quarter turn about X, a plane's width follows (cos t, 0, -sin t).
 */
export const lineTurn = (dx: number, dz: number): number => Math.atan2(dx, dz);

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
      // On an open road the ends have nothing before or after them: they face along the road from themselves.
      const sprint = isSprint(def);
      const prev = sprint && i === 0 ? g : def.gates[(i + n - 1) % n]!;
      const next = sprint && i === n - 1 ? g : def.gates[(i + 1) % n]!;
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
      // The start line, and in a sprint the finish too, carry the chequered banner.
      const chequered = i === 0 || (sprint && i === n - 1);
      const bannerMat = chequered ? new THREE.MeshBasicMaterial({ map: this.checker, side: THREE.DoubleSide }) : mat;
      if (chequered) mats.push(bannerMat);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2, chequered ? 1.1 : 0.35, 0.15), bannerMat);
      banner.position.set(g.x, yTop, g.z);
      banner.rotation.y = Math.atan2(px, pz) + Math.PI / 2;
      if (chequered && bannerMat.map) bannerMat.map.repeat.set(half / 2, 1);
      group.add(banner);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(g.r * 0.5, g.r * 0.5, 60, 20, 1, true), this.beamMat);
      beam.position.set(g.x, this.terrain.heightAt(g.x, g.z) + 30, g.z);
      beam.visible = false;
      group.add(beam);
      this.group.add(group);
      this.marks.push({ group, mats, beam });
    }
    postGeo.dispose();
    // The start line itself, across the road, and in a sprint the finish line too.
    const lineAt = (at: { x: number; z: number; r: number }, from: { x: number; z: number }, to: { x: number; z: number }): THREE.Mesh => {
      const ldx = to.x - from.x;
      const ldz = to.z - from.z;
      const ll = Math.hypot(ldx, ldz) || 1;
      const lineMat = new THREE.MeshBasicMaterial({ map: this.checker, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      lineMat.map!.repeat.set(at.r * 0.9, 1);
      const line = new THREE.Mesh(new THREE.PlaneGeometry((at.r - 2) * 2, 2.4), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.rotation.z = lineTurn(ldx / ll, ldz / ll);
      line.position.set(at.x, this.terrain.heightAt(at.x, at.z) + 0.06, at.z);
      this.group.add(line);
      return line;
    };
    const s0 = def.gates[0]!;
    this.line = lineAt(s0, isSprint(def) ? s0 : def.gates[n - 1]!, def.gates[1 % n]!);
    if (isSprint(def) && n > 1) lineAt(def.gates[n - 1]!, def.gates[n - 2]!, def.gates[n - 1]!);
  }

  /** Lights the gate to drive through next (null: none, for a finished racer or a watcher). */
  update(nextGate: number | null): void {
    if (!this.def || nextGate === this.lit) return;
    this.lit = nextGate ?? -1;
    const n = this.marks.length;
    this.marks.forEach((m, i) => {
      const isNext = i === nextGate;
      const isAfter = nextGate !== null && i === (nextGate + 1) % n && !(this.def && isSprint(this.def) && nextGate === n - 1);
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
