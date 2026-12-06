import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = readonly [number, number, number];

/**
 * Builds one model out of simple chunky parts, each with its own colour baked into the vertices, so a whole
 * model is one geometry and one material: one draw call however many parts it has.
 */
export class Kit {
  private readonly solid: THREE.BufferGeometry[] = [];
  private readonly glowing: THREE.BufferGeometry[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');

  /** Adds a geometry, placed by position, rotation (YXZ, radians) and scale, all one colour (or a per-vertex painter). */
  put(geo: THREE.BufferGeometry, color: number | ((x: number, y: number, z: number, c: THREE.Color) => void), pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], glow = false): void {
    this.e.set(rot[0], rot[1], rot[2], 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(...pos), this.q, new THREE.Vector3(...scale));
    this.putMatrix(geo, color, this.m, glow);
  }

  putMatrix(geo: THREE.BufferGeometry, color: number | ((x: number, y: number, z: number, c: THREE.Color) => void), m: THREE.Matrix4, glow = false): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(m);
    const pos = g.attributes.position!;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    if (typeof color === 'number') c.setHex(color);
    // A painter colours whole triangles, by each one's centre, so stripes and checks have crisp edges.
    for (let i = 0; i < pos.count; i++) {
      if (typeof color !== 'number' && i % 3 === 0) {
        const n = Math.min(3, pos.count - i);
        let x = 0;
        let y = 0;
        let z = 0;
        for (let j = 0; j < n; j++) {
          x += pos.getX(i + j) / n;
          y += pos.getY(i + j) / n;
          z += pos.getZ(i + j) / n;
        }
        color(x, y, z, c);
      }
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (glow ? this.glowing : this.solid).push(g);
    geo.dispose();
  }

  box(w: number, h: number, d: number, color: number, pos: V3, rot: V3 = [0, 0, 0], bevel = 0.06, glow = false): void {
    const r = Math.min(bevel, Math.min(w, h, d) / 2 - 0.005);
    const geo = r > 0.01 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
    this.put(geo, color, pos, rot, [1, 1, 1], glow);
  }

  cyl(rTop: number, rBottom: number, h: number, color: number, pos: V3, rot: V3 = [0, 0, 0], seg = 10, glow = false): void {
    this.put(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, pos, rot, [1, 1, 1], glow);
  }

  ball(r: number, color: number, pos: V3, scale: V3 = [1, 1, 1], detail = 1, glow = false): void {
    this.put(new THREE.IcosahedronGeometry(r, detail), color, pos, [0, 0, 0], scale, glow);
  }

  cone(r: number, h: number, color: number, pos: V3, rot: V3 = [0, 0, 0], seg = 10): void {
    this.put(new THREE.ConeGeometry(r, h, seg), color, pos, rot);
  }

  torus(R: number, r: number, color: number, pos: V3, rot: V3 = [0, 0, 0], arc = Math.PI * 2, seg = 24): void {
    this.put(new THREE.TorusGeometry(R, r, 8, seg, arc), color, pos, rot);
  }

  /** A round bar from a to b. */
  rod(a: V3, b: V3, r: number, color: number, seg = 6, glow = false): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 1e-4) return;
    const geo = new THREE.CylinderGeometry(r, r, len, seg);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    this.putMatrix(geo, color, m, glow);
  }

  /** A triangle gable: base `w` wide at y=0, apex `h` up, `d` thick (along z). */
  gable(w: number, h: number, d: number, color: number, pos: V3, rot: V3 = [0, 0, 0]): void {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    this.put(geo, color, pos, rot);
  }

  build(): { solid: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null } {
    const merge = (list: THREE.BufferGeometry[]): THREE.BufferGeometry | null => {
      if (!list.length) return null;
      const g = mergeGeometries(list, false);
      for (const x of list) x.dispose();
      g.computeBoundingSphere();
      return g;
    };
    return { solid: merge(this.solid), glow: merge(this.glowing) };
  }
}

/** Colours by angle round the Y axis: alternate stripes, as on a marquee roof or a beach ball. */
export const stripes =
  (a: number, b: number, n: number, offset = 0) =>
  (x: number, _y: number, z: number, c: THREE.Color): void => {
    const t = ((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * n + offset;
    c.setHex(Math.floor(t) % 2 ? a : b);
  };

/** Colours in bands along Y. */
export const bands =
  (a: number, b: number, size: number, from = 0) =>
  (_x: number, y: number, _z: number, c: THREE.Color): void => {
    c.setHex(Math.floor((y - from) / size) % 2 ? a : b);
  };

/** Small seeded random numbers for a model's own details (so every copy is the same). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
}
