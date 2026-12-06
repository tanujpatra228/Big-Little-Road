import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import { pitBox, roadSurfaceAt, startPath, type TrackDef, type TrackPath } from '../../shared/tracks';

/**
 * The paint on a track, built from its data: white edge lines, red and white kerbs on the corners, a
 * chequered start line across the road and a yellow pit box. Flat ribbons just above the ground (the
 * road is flat, so they lie right on it), one mesh, vertex colours, no textures.
 */

const WHITE = new THREE.Color(0xf4f4f0);
const RED = new THREE.Color(0xd8262c);
const BLACK = new THREE.Color(0x15171a);
const YELLOW = new THREE.Color(0xf3c316);

interface Builder {
  pos: number[];
  col: number[];
  idx: number[];
}

/** A quad on the ground with its corners at height from the terrain. */
function quad(b: Builder, terrain: Terrain, a: [number, number], bb: [number, number], c: [number, number], d: [number, number], color: THREE.Color, lift: number): void {
  const base = b.pos.length / 3;
  for (const [x, z] of [a, bb, c, d]) {
    b.pos.push(x, terrain.heightAt(x, z) + lift, z);
    b.col.push(color.r, color.g, color.b);
  }
  b.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
}

/** A band along the path between two sideways offsets (positive is the left of the way of travel), over a range of points. */
function band(b: Builder, terrain: Terrain, path: TrackPath, i0: number, i1: number, o0: number, o1: number, color: (i: number) => THREE.Color): void {
  const n = path.pts.length;
  for (let i = i0; i < i1; i++) {
    const p = path.pts[((i % n) + n) % n]!;
    const q = path.pts[(((i + 1) % n) + n) % n]!;
    const at = (pt: typeof p, o: number): [number, number] => [pt.x + pt.hz * o, pt.z - pt.hx * o];
    quad(b, terrain, at(p, o0), at(p, o1), at(q, o0), at(q, o1), color(i), 0.045);
  }
}

export function buildTrackDecor(def: TrackDef, terrain: Terrain): THREE.Group {
  const path = startPath(def, 1.5);
  const n = path.pts.length;
  const half = def.width / 2;
  const b: Builder = { pos: [], col: [], idx: [] };

  // A dirt road has no painted lines or kerbs: a race track's tarmac and the Moon's marked course do.
  // An open road has no stretch from its last point back to its first: the loops stop one short.
  const segs = path.closed ? n : n - 1;
  const pavedAt = (i: number): boolean => ['tarmac', 'regolith'].includes(roadSurfaceAt(def, path.pts[((i % n) + n) % n]!.s));

  // Edge lines, a little inside the road edge on both sides, where the road is tarmac.
  for (let i = 0; i < segs; i++) {
    if (!pavedAt(i)) continue;
    band(b, terrain, path, i, i + 1, half - 0.6, half - 0.25, () => WHITE);
    band(b, terrain, path, i, i + 1, -(half - 0.25), -(half - 0.6), () => WHITE);
  }

  // Kerbs on the corners: red and white blocks, a little beyond the edge so they are seen and felt.
  const hot = path.pts.map((p) => p.k > 0.012);
  const near = (i: number): boolean => {
    for (let j = -5; j <= 5; j++) if (hot[(((i + j) % n) + n) % n]) return true;
    return false;
  };
  const kerbColor = (i: number): THREE.Color => (Math.floor(path.pts[i % n]!.s / 1.6) % 2 === 0 ? RED : WHITE);
  for (let i = 0; i < segs; i++) {
    if (!pavedAt(i) || !near(i)) continue;
    band(b, terrain, path, i, i + 1, half, half + 1.2, kerbColor);
    band(b, terrain, path, i, i + 1, -(half + 1.2), -half, kerbColor);
  }

  // The start line: two rows of squares across the road, from the first point of the path (the line). An open road has a
  // finish line the same way, ending at its last point.
  const chequer = (p: (typeof path.pts)[number], dir: 1 | -1): void => {
    const sq = 1;
    const squares = Math.round(def.width / sq);
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < squares; c++) {
        const o0 = half - c * sq;
        const o1 = o0 - sq;
        const a = dir * row * sq;
        const at = (along: number, o: number): [number, number] => [p.x + p.hx * along + p.hz * o, p.z + p.hz * along - p.hx * o];
        quad(b, terrain, at(a, o0), at(a, o1), at(a + dir * sq, o0), at(a + dir * sq, o1), (c + row) % 2 === 0 ? WHITE : BLACK, 0.05);
      }
    }
  };
  chequer(path.pts[Math.min(n - 1, Math.round((def.drawn?.runup ?? 0) / path.spacing))]!, 1); // an open drawn road has a lead-in before its line
  if (!path.closed) chequer(path.pts[n - 1]!, -1);

  // The pit box: a yellow outline on the verge with a darker fill, so it reads as a place to stop.
  const pit = pitBox(def);
  if (pit) {
    const fx = Math.sin(pit.yaw);
    const fz = Math.cos(pit.yaw);
    const rx = -fz;
    const rz = fx;
    const at = (along: number, side: number): [number, number] => [pit.x + fx * along + rx * side, pit.z + fz * along + rz * side];
    const L = pit.length / 2;
    const W = pit.width / 2;
    const t = 0.35;
    quad(b, terrain, at(-L, -W), at(-L, W), at(L, -W), at(L, W), new THREE.Color(0x2b2d31), 0.04);
    // Four sides.
    quad(b, terrain, at(-L, -W), at(-L, W), at(-L + t, -W), at(-L + t, W), YELLOW, 0.05);
    quad(b, terrain, at(L - t, -W), at(L - t, W), at(L, -W), at(L, W), YELLOW, 0.05);
    quad(b, terrain, at(-L, -W), at(-L, -W + t), at(L, -W), at(L, -W + t), YELLOW, 0.05);
    quad(b, terrain, at(-L, W - t), at(-L, W), at(L, W - t), at(L, W), YELLOW, 0.05);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  geo.setIndex(b.idx);
  // Everything lies flat: the normal is up whichever way a quad was wound, and both faces draw.
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: b.pos.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
