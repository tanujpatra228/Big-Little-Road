import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wheelRestY, type CarSpec } from '../../shared/cars';
import type { FrameId, RegionId } from '../../shared/transform-anim';

export type CarVariant = 'standard' | 'rescue';

/** One of the five big boxes every car is built around, kept as numbers so it can morph into another car's. */
export interface FrameSpec {
  id: FrameId;
  size: [number, number, number];
  pos: [number, number, number];
  rot: [number, number, number];
  mat: THREE.Material;
}

/** A small shape that is not one of the big boxes: roll cage, rack, lights, glass and so on. */
export interface DetailPiece {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
}

/** What the transformation needs to take a car apart: its big boxes and its details sorted by where they sit. */
export interface ModelParts {
  frames: Map<FrameId, FrameSpec>;
  details: Record<RegionId, DetailPiece[]>;
}

/** Collects shapes and merges everything that shares a material into one mesh. */
export class Parts {
  private groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly frames = new Map<FrameId, FrameSpec>();
  private readonly details: Record<RegionId, DetailPiece[]> = { top: [], front: [], rear: [], side: [] };
  private inFrame = false;

  /** `half` is the chassis half extents, used to sort details into regions. */
  constructor(private readonly half: { x: number; y: number; z: number } = { x: 0.5, y: 0.25, z: 1 }) {}

  /** Which part of the car a detail belongs to, from where its centre sits. */
  private region(cx: number, cy: number, cz: number): RegionId {
    if (cy > this.half.y * 0.9) return 'top';
    if (cz > this.half.z * 0.55) return 'front';
    if (cz < -this.half.z * 0.55) return 'rear';
    return 'side';
  }

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(this.m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv1');
    const list = this.groups.get(mat) ?? [];
    list.push(g);
    this.groups.set(mat, list);
    if (!this.inFrame) {
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3());
      this.details[this.region(c.x, c.y, c.z)].push({ geo: g, mat });
    }
  }

  /** A big structural box. Drawn like any box, but its numbers are kept for the transformation. */
  frame(id: FrameId, w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    this.inFrame = true;
    this.box(w, h, d, r, mat, x, y, z, rx, ry, rz);
    this.inFrame = false;
    this.frames.set(id, { id, size: [w, h, d], pos: [x, y, z], rot: [rx, ry, rz], mat });
  }

  /** Everything the transformation needs. */
  parts(): ModelParts {
    return { frames: this.frames, details: this.details };
  }

  box(w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    const radius = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    this.add(new RoundedBoxGeometry(w, h, d, 2, Math.max(0.002, radius)), mat, x, y, z, rx, ry, rz);
  }

  cyl(rTop: number, rBot: number, len: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 10): void {
    this.add(new THREE.CylinderGeometry(rTop, rBot, len, seg), mat, x, y, z, rx, ry, rz);
  }

  sphere(r: number, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): void {
    const g = new THREE.SphereGeometry(r, 14, 10);
    g.scale(sx, sy, sz);
    this.add(g, mat, x, y, z);
  }

  /** Thin rod between two points. */
  tube(a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(r, r, len, 6);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const e = new THREE.Euler().setFromQuaternion(quat);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    this.add(g, mat, mid.x, mid.y, mid.z, e.x, e.y, e.z);
  }

  build(castShadow = true): THREE.Group {
    const group = new THREE.Group();
    for (const [mat, geos] of this.groups) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

export interface CarMaterials {
  paint: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshPhysicalMaterial;
  dark: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  beacon: THREE.MeshStandardMaterial;
}

const ACCENTS: Record<string, number> = { scout: 0xfff4e0, hauler: 0xf5c542, relay: 0xffffff, f1: 0xf4f4f0 };

function makeMaterials(spec: CarSpec, color: number): CarMaterials {
  const plastic = (c: number): THREE.MeshPhysicalMaterial =>
    new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.22 });
  const glow = (c: number): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color: 0x222222, emissive: c, emissiveIntensity: 0, roughness: 0.4 });
  const lunar = spec.skin === 'lunar';
  return {
    paint: plastic(lunar ? 0xe9e9ec : color),
    accent: plastic(lunar ? color : (ACCENTS[spec.role] ?? 0xffffff)),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c2e35, roughness: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1c2733, roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc2c6cf, metalness: 0.85, roughness: 0.32 }),
    rubber: lunar ? new THREE.MeshStandardMaterial({ color: 0x5a5d66, metalness: 0.7, roughness: 0.55 }) : new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.92 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.5 }),
    headlight: glow(0xfff1c9),
    taillight: glow(0xff3b30),
    beacon: glow(0xff4d4d),
  };
}

type TyreKind = 'paddle' | 'chunky' | 'trophy' | 'slick' | 'mesh' | 'monster';
const TYRES: Record<string, TyreKind> = { scout: 'paddle', hauler: 'chunky', relay: 'trophy', f1: 'slick' };

/** One wheel, axis along X, outer face toward +X. Rubber and rim are merged into two meshes. */
function buildWheel(spec: CarSpec, mats: CarMaterials, rimMat: THREE.Material): THREE.Group {
  const kind: TyreKind = spec.skin === 'lunar' ? 'mesh' : spec.skin === 'monster' ? 'monster' : (TYRES[spec.role] ?? 'trophy');
  const R = spec.wheelRadius;
  const w = R * (kind === 'monster' ? 0.92 : kind === 'chunky' ? 0.82 : kind === 'slick' ? 1.05 : 0.78);
  const lugH = R * (kind === 'monster' ? 0.13 : kind === 'chunky' ? 0.16 : kind === 'paddle' ? 0.12 : kind === 'slick' ? 0.02 : kind === 'mesh' ? 0.07 : 0.1);
  const Rt = R - lugH * 0.8;
  const ri = Rt * (kind === 'monster' ? 0.52 : 0.6);
  const p = new Parts();

  const profile = [
    new THREE.Vector2(ri, -w / 2),
    new THREE.Vector2(Rt * 0.9, -w / 2),
    new THREE.Vector2(Rt * 0.99, -w * 0.38),
    new THREE.Vector2(Rt, -w * 0.15),
    new THREE.Vector2(Rt, w * 0.15),
    new THREE.Vector2(Rt * 0.99, w * 0.38),
    new THREE.Vector2(Rt * 0.9, w / 2),
    new THREE.Vector2(ri, w / 2),
  ];
  const lathe = new THREE.LatheGeometry(profile, 22);
  p.add(lathe, mats.rubber, 0, 0, 0, 0, 0, Math.PI / 2);

  const lugs = kind === 'slick' || kind === 'monster' ? 0 : kind === 'mesh' ? 24 : kind === 'chunky' ? 12 : kind === 'paddle' ? 16 : 14;
  const lugT = ((2 * Math.PI * Rt) / Math.max(1, lugs)) * (kind === 'chunky' ? 0.58 : 0.46);
  if (kind === 'monster') {
    // Big chevrons: two angled paddles per lug meeting in a V, the shape that throws mud out and bites in.
    const n = 18;
    const t = ((2 * Math.PI * Rt) / n) * 0.32;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rad = Rt + lugH * 0.3;
      for (const side of [-1, 1]) {
        const g = new THREE.BoxGeometry(w * 0.5, lugH * 1.4, t);
        g.rotateY(side * 0.45);
        g.translate(side * w * 0.22, 0, side * t * 0.6);
        p.add(g, mats.rubber, 0, Math.cos(a) * rad, Math.sin(a) * rad, a);
      }
    }
  }
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    const rad = Rt + lugH * 0.3;
    p.box(w * 0.88, lugH * 1.4, lugT, 0.012, mats.rubber, 0, Math.cos(a) * rad, Math.sin(a) * rad, a);
  }

  const rim = new Parts();
  rim.cyl(ri * 1.05, ri * 1.05, w * 0.92, rimMat, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  rim.cyl(ri * 0.5, ri * 0.55, 0.05, mats.metal, w * 0.46, 0, 0, 0, 0, Math.PI / 2, 12);
  const bolts = kind === 'chunky' || kind === 'monster' ? 10 : 5;
  const boltR = kind === 'chunky' || kind === 'monster' ? ri * 0.92 : ri * 0.72;
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2;
    rim.cyl(0.018, 0.018, 0.04, mats.metal, w * 0.47, Math.cos(a) * boltR, Math.sin(a) * boltR, 0, 0, Math.PI / 2, 6);
  }

  const g = new THREE.Group();
  g.add(p.build(), rim.build());
  return g;
}

export interface CarModel {
  group: THREE.Group;
  /** The merged body shapes, the only part of the group the transformation takes apart. */
  bodyGroup: THREE.Group;
  /** Number decals on the doors. */
  badges: THREE.Mesh[];
  /** The big boxes and details, for the transformation. */
  parts: ModelParts;
  /** Wheel pivots in vehicle wheel order. `flip` is true for wheels on the -x side. */
  wheels: Array<{ pivot: THREE.Group; spin: THREE.Group; flip: boolean }>;
  /** Swing arms from the body to each wheel, re-aimed every frame so the suspension reads. */
  arms: Array<{ mesh: THREE.Mesh; anchor: THREE.Vector3 }>;
  materials: CarMaterials;
  battery: THREE.Object3D | null;
}

/** Decals are tiny canvas textures: a rounded number badge. */
function badge(text: string, bg: string, fg: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = 'bold 78px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6 }));
  m.receiveShadow = true;
  return m;
}

/**
 * The car body as shapes, before it is merged: the five big boxes (kept as numbers) and the details.
 * Pure geometry and materials, no DOM, so tests can build it in node.
 */
export function buildBody(spec: CarSpec, mats: CarMaterials, variant: CarVariant = 'standard'): Parts {
  const { x: hx, y: hy, z: hz } = spec.half;
  const body = new Parts(spec.half);
  const rescue = variant === 'rescue';

  if (spec.skin === 'lunar' && !rescue) {
    lunarBody(body, spec, mats);
    return body;
  }
  if (spec.skin === 'monster' && !rescue) {
    // The RC car's own body, lifted onto the monster chassis: so each truck is still recognisably its car.
    // The spare tyre on the back stays RC-sized: a giant one would hang out past the tail.
    const own = buildBody({ ...spec, skin: undefined, wheelRadius: Math.min(spec.wheelRadius, spec.half.y * 1.4) }, mats, variant);
    monsterChassis(own, spec, mats);
    return own;
  }

  if (spec.role === 'scout' || rescue) {
    // Desert buggy: low tub, open cage, empty seat (cars are the characters), rear engine, light bar.
    body.frame('lower', hx * 1.96, hy * 1.2, hz * 1.84, rescue ? 0.12 : 0.07, mats.paint, 0, -hy * 0.1, 0);
    body.frame('hood', hx * 1.6, hy * 0.8, hz * 0.55, 0.07, mats.paint, 0, -hy * 0.02, hz * 0.86, -0.2);
    body.frame('under', hx * 1.6, hy * 0.5, hz * 1.6, 0.05, mats.dark, 0, -hy * 0.85, 0);
    body.box(hx * 0.5, 0.012, hz * 1.2, 0.005, mats.accent, hx * 0.2, hy * 0.5 + 0.004, 0.05);
    body.box(hx * 0.5, 0.012, hz * 1.2, 0.005, mats.accent, -hx * 0.2, hy * 0.5 + 0.004, 0.05);
    if (!rescue) {
      body.frame('tail', hx * 1.4, hy * 1.0, hz * 0.5, 0.05, mats.dark, 0, hy * 0.55, -hz * 0.62);
      body.cyl(0.035, 0.045, 0.42, mats.metal, hx * 0.5, hy * 0.5, -hz * 1.0, Math.PI / 2 - 0.2, 0, 0, 8);
      body.cyl(0.035, 0.045, 0.42, mats.metal, -hx * 0.5, hy * 0.5, -hz * 1.0, Math.PI / 2 - 0.2, 0, 0, 8);
      body.frame('cab', 0.3, 0.2, 0.3, 0.05, mats.dark, 0, hy * 0.75, -hz * 0.05);
      body.box(0.3, 0.3, 0.07, 0.04, mats.dark, 0, hy * 1.0 + 0.1, -hz * 0.2);
      const cage = (ax: number): void => {
        body.tube([ax, hy * 0.4, -hz * 0.08], [ax, hy + 0.66, -hz * 0.08], 0.024, mats.metal);
        body.tube([ax * 0.86, hy * 0.5, hz * 0.36], [ax * 0.7, hy + 0.4, hz * 0.2], 0.024, mats.metal);
        body.tube([ax * 0.7, hy + 0.4, hz * 0.2], [ax, hy + 0.66, -hz * 0.08], 0.024, mats.metal);
        body.tube([ax, hy + 0.62, -hz * 0.1], [ax * 0.85, hy * 0.7, -hz * 0.8], 0.022, mats.metal);
      };
      cage(hx * 0.82);
      cage(-hx * 0.82);
      body.tube([hx * 0.82, hy + 0.66, -hz * 0.08], [-hx * 0.82, hy + 0.66, -hz * 0.08], 0.024, mats.metal);
      body.tube([hx * 0.7, hy + 0.4, hz * 0.2], [-hx * 0.7, hy + 0.4, hz * 0.2], 0.022, mats.metal);
      body.box(hx * 1.2, 0.05, 0.05, 0.02, mats.headlight, 0, hy + 0.45, hz * 0.22);
    } else {
      // Rescue car: bubble cabin, open battery bay on the rear deck.
      body.box(hx * 1.96, hy * 0.7, hz * 1.5, 0.16, mats.paint, 0, hy * 0.45, 0);
      body.sphere(hx * 0.85, mats.glass, 0, hy * 1.15, hz * 0.08, 1, 0.95, 1.2);
      body.sphere(hx * 0.6, mats.paint, 0, hy * 2.05, hz * 0.08, 1, 0.3, 1.0);
      body.box(hx * 0.9, 0.05, hz * 0.5, 0.02, mats.dark, 0, hy * 0.52, -hz * 0.62);
      body.box(hx * 0.2, 0.18, 0.05, 0.02, mats.dark, hx * 0.52, hy * 0.7, -hz * 0.95, 0, 0, 0.2);
    }
    body.box(hx * 0.5, 0.06, 0.04, 0.02, mats.headlight, hx * 0.5, hy * 0.2, hz * 1.08);
    body.box(hx * 0.5, 0.06, 0.04, 0.02, mats.headlight, -hx * 0.5, hy * 0.2, hz * 1.08);
    body.box(hx * 0.4, 0.05, 0.04, 0.02, mats.taillight, hx * 0.55, hy * 0.2, -hz * 0.93);
    body.box(hx * 0.4, 0.05, 0.04, 0.02, mats.taillight, -hx * 0.55, hy * 0.2, -hz * 0.93);
  } else if (spec.role === 'f1') {
    f1Body(body, spec, mats);
  } else if (spec.role === 'hauler') {
    // Rock crawler: tall boxy cab, winch bumper, roof rack, snorkel.
    body.frame('lower', hx * 1.96, hy * 1.5, hz * 1.9, 0.08, mats.paint, 0, -hy * 0.05, 0);
    body.frame('cab', hx * 1.8, hy * 1.7, hz * 1.0, 0.09, mats.paint, 0, hy * 1.25, -hz * 0.2);
    body.frame('hood', hx * 1.72, hy * 0.7, hz * 0.55, 0.07, mats.paint, 0, hy * 0.55, hz * 0.62);
    body.frame('under', hx * 1.6, hy * 0.5, hz * 1.7, 0.05, mats.dark, 0, -hy * 0.9, 0);
    body.box(hx * 1.4, hy * 0.85, 0.02, 0.01, mats.glass, 0, hy * 1.4, hz * 0.3 + 0.006);
    body.box(hx * 1.4, hy * 0.7, 0.02, 0.01, mats.glass, 0, hy * 1.4, -hz * 0.7 - 0.006);
    for (const s of [1, -1]) {
      body.box(0.02, hy * 0.85, hz * 0.62, 0.01, mats.glass, s * (hx * 0.9 + 0.006), hy * 1.4, -hz * 0.2);
      body.box(0.012, 0.06, hz * 1.6, 0.005, mats.accent, s * (hx * 0.98 + 0.002), -hy * 0.45, 0);
    }
    body.box(hx * 2.02, hy * 0.5, 0.14, 0.04, mats.dark, 0, -hy * 0.15, hz + 0.08);
    body.cyl(0.07, 0.07, hx * 1.2, mats.metal, 0, -hy * 0.05, hz + 0.17, 0, 0, Math.PI / 2, 12);
    body.box(0.06, 0.1, 0.03, 0.01, mats.accent, hx * 0.5, -hy * 0.15, hz + 0.19);
    body.frame('tail', hx * 1.9, hy * 0.4, 0.1, 0.04, mats.dark, 0, -hy * 0.2, -hz - 0.06);
    const roofY = hy * 2.1 + 0.05;
    body.tube([hx * 0.7, roofY, -hz * 0.6], [hx * 0.7, roofY, hz * 0.2], 0.018, mats.metal);
    body.tube([-hx * 0.7, roofY, -hz * 0.6], [-hx * 0.7, roofY, hz * 0.2], 0.018, mats.metal);
    body.tube([hx * 0.7, roofY, -hz * 0.6], [-hx * 0.7, roofY, -hz * 0.6], 0.018, mats.metal);
    body.tube([hx * 0.7, roofY, hz * 0.2], [-hx * 0.7, roofY, hz * 0.2], 0.018, mats.metal);
    body.box(0.15, 0.2, 0.1, 0.03, mats.taillight, hx * 0.3, roofY + 0.1, -hz * 0.3);
    body.box(0.3, 0.14, 0.2, 0.03, mats.accent, -hx * 0.2, roofY + 0.08, -hz * 0.25);
    body.box(hx * 1.2, 0.05, 0.05, 0.02, mats.headlight, 0, roofY + 0.04, hz * 0.28);
    body.tube([hx * 0.9, hy * 0.9, hz * 0.3], [hx * 0.9, hy * 2.5, hz * 0.26], 0.025, mats.dark);
    body.cyl(0.04, 0.025, 0.06, mats.dark, hx * 0.9, hy * 2.55, hz * 0.26, 0.15, 0, 0, 8);
    body.box(0.14, 0.14, 0.05, 0.03, mats.headlight, hx * 0.62, hy * 0.5, hz * 0.9 + 0.06);
    body.box(0.14, 0.14, 0.05, 0.03, mats.headlight, -hx * 0.62, hy * 0.5, hz * 0.9 + 0.06);
    body.box(0.12, 0.1, 0.04, 0.02, mats.taillight, hx * 0.8, hy * 0.2, -hz * 0.96);
    body.box(0.12, 0.1, 0.04, 0.02, mats.taillight, -hx * 0.8, hy * 0.2, -hz * 0.96);
  } else {
    // Trophy truck: long hood, cab, spare tyre, signal mast with beacon.
    body.frame('lower', hx * 1.96, hy * 1.3, hz * 1.9, 0.08, mats.paint, 0, -hy * 0.1, 0);
    body.frame('hood', hx * 1.6, hy * 0.7, hz * 0.7, 0.09, mats.paint, 0, hy * 0.4, hz * 0.55);
    body.frame('cab', hx * 1.72, hy * 1.5, hz * 0.7, 0.1, mats.paint, 0, hy * 1.05, -hz * 0.15);
    body.frame('under', hx * 1.6, hy * 0.5, hz * 1.7, 0.05, mats.dark, 0, -hy * 0.9, 0);
    body.box(hx * 0.36, 0.06, hz * 0.2, 0.02, mats.dark, 0, hy * 0.82, hz * 0.55);
    body.box(hx * 1.3, hy * 0.8, 0.02, 0.01, mats.glass, 0, hy * 1.2, hz * 0.2 + 0.006, -0.25);
    body.box(hx * 1.3, hy * 0.7, 0.02, 0.01, mats.glass, 0, hy * 1.2, -hz * 0.5 - 0.006);
    for (const s of [1, -1]) {
      body.box(0.02, hy * 0.8, hz * 0.45, 0.01, mats.glass, s * (hx * 0.86 + 0.006), hy * 1.2, -hz * 0.15);
      body.box(0.012, 0.07, hz * 1.7, 0.005, mats.accent, s * (hx * 0.98 + 0.002), -hy * 0.35, 0);
      body.cyl(0.03, 0.03, hz * 0.8, mats.metal, s * (hx + 0.02), -hy * 0.7, -hz * 0.1, Math.PI / 2, 0, 0, 8);
    }
    body.box(hx * 0.3, 0.012, hz * 1.1, 0.005, mats.accent, 0, hy * 0.78 + 0.004, hz * 0.4);
    body.frame('tail', hx * 1.5, hy * 0.5, hz * 0.55, 0.05, mats.dark, 0, hy * 0.35, -hz * 0.72);
    const rimW = new THREE.Mesh(new THREE.TorusGeometry(spec.wheelRadius * 0.62, spec.wheelRadius * 0.26, 8, 16), mats.rubber);
    body.add(rimW.geometry, mats.rubber, 0, hy * 1.05, -hz * 0.74, Math.PI / 2 - 0.15, 0, 0);
    body.cyl(0.1, 0.1, 0.06, mats.metal, 0, hy * 1.12, -hz * 0.74, -0.15, 0, 0, 10);
    body.tube([hx * 0.7, hy * 0.9, -hz * 0.55], [hx * 0.7, hy + 1.25, -hz * 0.55], 0.018, mats.dark);
    body.sphere(0.075, mats.beacon, hx * 0.7, hy + 1.3, -hz * 0.55);
    body.box(hx * 1.5, 0.05, 0.05, 0.02, mats.headlight, 0, hy * 1.85 + 0.02, hz * 0.12);
    body.box(0.2, 0.1, 0.05, 0.03, mats.headlight, hx * 0.6, hy * 0.35, hz * 0.9 + 0.06);
    body.box(0.2, 0.1, 0.05, 0.03, mats.headlight, -hx * 0.6, hy * 0.35, hz * 0.9 + 0.06);
    body.box(0.14, 0.1, 0.04, 0.02, mats.taillight, hx * 0.75, hy * 0.2, -hz * 0.96);
    body.box(hx * 0.3, 0.1, 0.04, 0.02, mats.taillight, -hx * 0.75, hy * 0.2, -hz * 0.96);
  }

  return body;
}

/**
 * What makes a car a monster truck, under and around its own body: frame rails, a long-travel shock at every corner
 * reaching down toward the hub, tube bumpers front and back, and a whip flag. The giant tyres are the wheels themselves
 * (the spec's radius), and the swing arms are re-aimed every frame like any car's.
 */
function monsterChassis(body: Parts, spec: CarSpec, mats: CarMaterials): void {
  const { x: hx, y: hy, z: hz } = spec.half;
  const hub = wheelRestY(spec);
  const shock = new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.4, roughness: 0.35 });
  const chrome = mats.metal;
  const railY = -hy * 1.05;
  const rail = Math.max(0.025, hx * 0.06);
  for (const s of [1, -1]) {
    // Frame rails under the body, front to back, kicked up at the ends.
    body.tube([s * hx * 0.6, railY, -hz * 0.9], [s * hx * 0.6, railY, hz * 0.9], rail, mats.dark);
    body.tube([s * hx * 0.6, railY, hz * 0.9], [s * hx * 0.6, -hy * 0.4, hz * 1.04], rail, mats.dark);
    body.tube([s * hx * 0.6, railY, -hz * 0.9], [s * hx * 0.6, -hy * 0.4, -hz * 1.04], rail, mats.dark);
    for (const e of [1, -1]) {
      // A coil-over at each corner: the shock body from the frame toward the hub, a spring round its upper half.
      const top: [number, number, number] = [s * hx * 0.78, hy * 0.15, e * spec.wheelBaseHalf * 0.78];
      const low: [number, number, number] = [s * (spec.trackHalf - spec.wheelRadius * 0.55), hub + spec.wheelRadius * 0.25, e * spec.wheelBaseHalf * 0.92];
      body.tube(top, low, rail * 1.3, chrome);
      const mid: [number, number, number] = [(top[0] + low[0]) / 2, (top[1] + low[1]) / 2, (top[2] + low[2]) / 2];
      body.tube(top, mid, rail * 2.1, shock);
    }
  }
  // Tube bumpers and a cross bar under the nose and tail.
  for (const e of [1, -1]) {
    const z = e * (hz + 0.06);
    body.tube([-hx * 1.05, -hy * 0.45, z], [hx * 1.05, -hy * 0.45, z], rail * 1.2, chrome);
    for (const s of [1, -1]) body.tube([s * hx * 1.05, -hy * 0.45, z], [s * hx * 0.6, railY, e * hz * 0.92], rail, chrome);
  }
  // A whip flag off the back, in the accent colour.
  const whipBase: [number, number, number] = [-hx * 0.75, hy * 0.6, -hz * 0.85];
  const whipTop: [number, number, number] = [-hx * 0.8, hy + 0.95, -hz * 0.95];
  body.tube(whipBase, whipTop, 0.008, mats.dark);
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.16, 0, 0, -0.08, -0.26], 3));
  flag.computeVertexNormals();
  body.add(flag, new THREE.MeshStandardMaterial({ color: 0xff5a1f, side: THREE.DoubleSide, roughness: 0.6 }), whipTop[0], whipTop[1], whipTop[2]);
}

/**
 * The rovers of the Moon: white painted frames with the role colour as the accent, no glass (there is no wind), antennas
 * and solar cells instead. Each is built from the same five big boxes as the Earth cars, so a rover transforms and the
 * parts tests hold for it too. A Lunar Buggy is an open frame with a dish, the Cargo Rover carries crates on a flat
 * deck, the Comms Rover has the big dish and a beacon mast, the Sprint Rover is a low wedge with solar fins.
 */
function lunarBody(body: Parts, spec: CarSpec, mats: CarMaterials): void {
  const { x: hx, y: hy, z: hz } = spec.half;
  const panel = new THREE.MeshStandardMaterial({ color: 0x1b2a55, metalness: 0.5, roughness: 0.3, emissive: 0x0b1633, emissiveIntensity: 0.4 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.3 });
  const dish = (x: number, y: number, z: number, r: number, tilt: number): void => {
    const g = new THREE.SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2.4);
    body.add(g, mats.metal, x, y, z, Math.PI + tilt, 0, 0);
    body.tube([x, y - r * 0.1, z], [x, y - r * 0.9, z], 0.015, mats.dark);
  };
  if (spec.role === 'scout') {
    body.frame('lower', hx * 1.8, hy * 0.9, hz * 1.7, 0.05, mats.paint, 0, -hy * 0.15, 0);
    body.frame('hood', hx * 1.3, hy * 0.5, hz * 0.45, 0.05, mats.paint, 0, -hy * 0.1, hz * 0.8);
    body.frame('under', hx * 1.5, hy * 0.4, hz * 1.5, 0.04, mats.dark, 0, -hy * 0.8, 0);
    body.frame('tail', hx * 1.3, hy * 0.9, hz * 0.45, 0.05, mats.dark, 0, hy * 0.3, -hz * 0.7);
    body.frame('cab', 0.3, 0.12, 0.3, 0.04, mats.accent, 0, hy * 0.55, -hz * 0.05);
    for (const s of [1, -1]) {
      body.tube([s * hx * 0.85, hy * 0.3, hz * 0.3], [s * hx * 0.85, hy + 0.5, hz * 0.05], 0.022, mats.metal);
      body.tube([s * hx * 0.85, hy + 0.5, hz * 0.05], [s * hx * 0.85, hy * 0.3, -hz * 0.5], 0.022, mats.metal);
    }
    body.tube([hx * 0.85, hy + 0.5, hz * 0.05], [-hx * 0.85, hy + 0.5, hz * 0.05], 0.022, mats.metal);
    dish(0, hy + 0.62, -hz * 0.45, 0.2, -0.5);
    body.tube([hx * 0.3, hy * 0.6, -hz * 0.7], [hx * 0.3, hy + 0.9, -hz * 0.7], 0.012, mats.metal);
  } else if (spec.role === 'hauler') {
    body.frame('lower', hx * 1.96, hy * 1.2, hz * 1.9, 0.06, mats.paint, 0, -hy * 0.1, 0);
    body.frame('cab', hx * 1.6, hy * 1.4, hz * 0.55, 0.07, mats.paint, 0, hy * 1.0, hz * 0.4);
    body.frame('hood', hx * 1.5, hy * 0.5, hz * 0.4, 0.05, mats.paint, 0, hy * 0.3, hz * 0.85);
    body.frame('under', hx * 1.6, hy * 0.5, hz * 1.7, 0.04, mats.dark, 0, -hy * 0.9, 0);
    body.frame('tail', hx * 1.9, hy * 0.35, 0.1, 0.03, mats.dark, 0, -hy * 0.2, -hz - 0.06);
    // The flat deck behind the cab with three crates strapped on.
    body.box(hx * 1.8, 0.05, hz * 0.95, 0.02, mats.dark, 0, hy * 0.55, -hz * 0.45);
    body.box(hx * 0.8, hy * 0.9, hz * 0.4, 0.03, mats.accent, hx * 0.45, hy * 1.05, -hz * 0.3);
    body.box(hx * 0.8, hy * 0.7, hz * 0.4, 0.03, mats.metal, -hx * 0.45, hy * 0.95, -hz * 0.3);
    body.box(hx * 1.2, hy * 0.6, hz * 0.3, 0.03, mats.accent, 0, hy * 0.9, -hz * 0.75);
    // Floodlights on the cab and a bumper winch.
    body.box(hx * 1.3, 0.05, 0.05, 0.02, mats.headlight, 0, hy * 1.85, hz * 0.62);
    body.box(hx * 2.02, hy * 0.4, 0.12, 0.04, mats.dark, 0, -hy * 0.15, hz + 0.07);
    body.cyl(0.06, 0.06, hx * 1.2, mats.metal, 0, -hy * 0.05, hz + 0.15, 0, 0, Math.PI / 2, 12);
    dish(hx * 0.6, hy * 1.95, hz * 0.4, 0.12, -0.6);
  } else if (spec.role === 'relay') {
    body.frame('lower', hx * 1.9, hy * 1.2, hz * 1.85, 0.06, mats.paint, 0, -hy * 0.1, 0);
    body.frame('hood', hx * 1.5, hy * 0.6, hz * 0.55, 0.06, mats.paint, 0, hy * 0.3, hz * 0.65);
    body.frame('cab', hx * 1.5, hy * 1.2, hz * 0.6, 0.07, mats.paint, 0, hy * 0.95, -hz * 0.15);
    body.frame('under', hx * 1.6, hy * 0.5, hz * 1.7, 0.04, mats.dark, 0, -hy * 0.9, 0);
    body.frame('tail', hx * 1.5, hy * 0.5, hz * 0.55, 0.05, mats.dark, 0, hy * 0.3, -hz * 0.72);
    // A mast with the big dish and a beacon on its tip.
    body.tube([0, hy * 0.5, -hz * 0.55], [0, hy + 1.1, -hz * 0.55], 0.03, mats.metal);
    dish(0, hy + 1.2, -hz * 0.55, 0.38, -0.7);
    body.tube([0, hy + 1.05, -hz * 0.55], [0, hy + 1.62, -hz * 0.55], 0.012, mats.dark);
    body.sphere(0.07, mats.beacon, 0, hy + 1.66, -hz * 0.55);
    for (const s of [1, -1]) body.tube([s * hx * 0.7, hy * 0.5, -hz * 0.4], [s * hx * 0.1, hy + 0.8, -hz * 0.55], 0.012, mats.metal);
    body.box(hx * 1.2, 0.05, 0.05, 0.02, mats.headlight, 0, hy * 1.5, hz * 0.17);
  } else {
    // Sprint Rover: a low wedge with a solar wing on each side and a small antenna.
    body.frame('lower', hx * 1.7, hy * 1.2, hz * 1.4, 0.05, mats.paint, 0, -hy * 0.05, -hz * 0.1);
    body.frame('hood', hx * 1.0, hy * 0.7, hz * 0.7, 0.06, mats.paint, 0, -hy * 0.15, hz * 0.8, 0.1);
    body.frame('under', hx * 1.9, hy * 0.35, hz * 1.9, 0.03, mats.dark, 0, -hy * 0.95, 0);
    body.frame('tail', hx * 1.1, hy * 1.0, hz * 0.55, 0.05, mats.paint, 0, hy * 0.2, -hz * 0.78);
    body.frame('cab', hx * 0.5, hy * 0.6, hz * 0.34, 0.05, mats.accent, 0, hy * 0.7, -hz * 0.28);
    for (const s of [1, -1]) {
      body.box(hx * 0.9, 0.03, hz * 0.8, 0.01, panel, s * hx * 1.1, hy * 0.7, -hz * 0.25, 0, 0, -s * 0.12);
      body.tube([s * hx * 0.5, hy * 0.45, -hz * 0.25], [s * hx * 0.9, hy * 0.62, -hz * 0.25], 0.014, mats.metal);
    }
    body.tube([hx * 0.3, hy * 0.8, -hz * 0.85], [hx * 0.3, hy + 0.8, -hz * 0.85], 0.011, mats.metal);
    body.box(hx * 3.2, 0.03, hz * 0.18, 0.01, mats.accent, 0, -hy * 0.5, hz * 1.02);
  }
  // Gold foil on the underside, and lights, on every rover.
  body.box(hx * 1.4, 0.02, hz * 1.2, 0.01, gold, 0, -hy * 0.72, 0);
  body.box(0.14, 0.05, 0.03, 0.015, mats.headlight, hx * 0.4, hy * 0.1, hz * 1.04);
  body.box(0.14, 0.05, 0.03, 0.015, mats.headlight, -hx * 0.4, hy * 0.1, hz * 1.04);
  body.box(0.1, 0.05, 0.03, 0.015, mats.taillight, hx * 0.4, hy * 0.1, -hz * 1.02);
  body.box(0.1, 0.05, 0.03, 0.015, mats.taillight, -hx * 0.4, hy * 0.1, -hz * 1.02);
}

/**
 * The open-wheel racer: a long thin monocoque, a low nose cone, sidepods, an airbox over an empty cockpit with a halo,
 * a front wing wider than the nose and a tall rear wing on two struts. Built from the same five big boxes as every car
 * so it transforms like the others.
 */
function f1Body(body: Parts, spec: CarSpec, mats: CarMaterials): void {
  const { x: hx, y: hy, z: hz } = spec.half;
  body.frame('lower', hx * 1.7, hy * 1.5, hz * 1.35, 0.05, mats.paint, 0, -hy * 0.05, -hz * 0.1);
  body.frame('hood', hx * 0.95, hy * 0.85, hz * 0.7, 0.07, mats.paint, 0, -hy * 0.2, hz * 0.8, 0.08);
  body.frame('under', hx * 1.9, hy * 0.35, hz * 1.9, 0.03, mats.dark, 0, -hy * 0.95, 0);
  body.frame('tail', hx * 1.1, hy * 1.2, hz * 0.55, 0.06, mats.paint, 0, hy * 0.25, -hz * 0.78);
  body.frame('cab', hx * 0.55, hy * 0.9, hz * 0.34, 0.06, mats.dark, 0, hy * 0.95, -hz * 0.28);
  // Sidepods and the white stripe down the middle.
  for (const s of [1, -1]) {
    body.box(hx * 0.55, hy * 1.0, hz * 0.7, 0.05, mats.paint, s * hx * 1.08, -hy * 0.1, -hz * 0.15);
    body.box(0.012, 0.05, hz * 0.55, 0.005, mats.accent, s * (hx * 1.36 + 0.002), -hy * 0.1, -hz * 0.15);
  }
  body.box(hx * 0.22, 0.012, hz * 1.9, 0.005, mats.accent, 0, hy * 0.78 + 0.004, 0);
  // Halo over the empty cockpit.
  body.tube([-hx * 0.42, hy * 0.7, -hz * 0.05], [-hx * 0.2, hy * 1.7, -hz * 0.28], 0.016, mats.metal);
  body.tube([hx * 0.42, hy * 0.7, -hz * 0.05], [hx * 0.2, hy * 1.7, -hz * 0.28], 0.016, mats.metal);
  body.tube([-hx * 0.2, hy * 1.7, -hz * 0.28], [hx * 0.2, hy * 1.7, -hz * 0.28], 0.016, mats.metal);
  body.tube([0, hy * 1.2, hz * 0.18], [0, hy * 1.7, -hz * 0.28], 0.016, mats.metal);
  // Front wing: a wide thin plane and end plates.
  body.box(hx * 3.6, 0.03, hz * 0.2, 0.01, mats.accent, 0, -hy * 0.55, hz * 1.02);
  for (const s of [1, -1]) body.box(0.02, hy * 0.9, hz * 0.22, 0.008, mats.paint, s * hx * 1.8, -hy * 0.35, hz * 1.02);
  // Rear wing: two struts, the main plane, a flap and end plates.
  for (const s of [1, -1]) body.tube([s * hx * 0.28, hy * 0.5, -hz * 0.95], [s * hx * 0.28, hy * 2.0, -hz * 1.02], 0.014, mats.dark);
  body.box(hx * 2.6, 0.035, hz * 0.2, 0.01, mats.accent, 0, hy * 2.0, -hz * 1.02);
  body.box(hx * 2.6, 0.03, hz * 0.14, 0.01, mats.paint, 0, hy * 2.35, -hz * 1.04);
  for (const s of [1, -1]) body.box(0.02, hy * 1.6, hz * 0.3, 0.008, mats.paint, s * hx * 1.3, hy * 2.0, -hz * 1.03);
  // Lights.
  body.box(0.14, 0.05, 0.03, 0.015, mats.headlight, hx * 0.22, -hy * 0.2, hz * 1.12);
  body.box(0.14, 0.05, 0.03, 0.015, mats.headlight, -hx * 0.22, -hy * 0.2, hz * 1.12);
  body.box(0.1, 0.12, 0.03, 0.01, mats.taillight, 0, hy * 0.85, -hz * 1.08);
}

export function buildCar(spec: CarSpec, variant: CarVariant = 'standard', colorOverride?: number): CarModel {
  const color = colorOverride ?? spec.color;
  const mats = makeMaterials(spec, color);
  const { x: hx, y: hy, z: hz } = spec.half;
  const wheelY = wheelRestY(spec);
  const rescue = variant === 'rescue';
  const body = buildBody(spec, mats, variant);

  const group = new THREE.Group();
  const bodyGroup = body.build();
  group.add(bodyGroup);

  // Number badges on both doors.
  const tag = rescue ? '?' : ({ scout: '1', hauler: '2', relay: '3', f1: '0' } as Record<string, string>)[spec.role] ?? '';
  const badgeBg = rescue ? '#ffffff' : spec.role === 'hauler' ? '#f5c542' : '#ffffff';
  const badges: THREE.Mesh[] = [];
  for (const s of [1, -1]) {
    const b = badge(tag, badgeBg, '#2c2e35');
    b.position.set(s * (hx * 0.99 + 0.008), hy * (spec.role === 'hauler' ? 0.1 : 0.15), hz * 0.15);
    b.rotation.y = s * Math.PI / 2;
    b.scale.setScalar(spec.role === 'hauler' ? 1.15 : 0.95);
    group.add(b);
    badges.push(b);
  }

  let battery: THREE.Object3D | null = null;
  if (rescue) {
    const bp = new Parts();
    const cell = new THREE.MeshStandardMaterial({ color: 0x57d36b, roughness: 0.4, emissive: 0x57d36b, emissiveIntensity: 0.25 });
    bp.box(hx * 0.8, 0.07, hz * 0.4, 0.02, cell, 0, 0, 0);
    bp.box(0.07, 0.04, 0.05, 0.01, mats.metal, hx * 0.2, 0.05, hz * 0.12);
    battery = bp.build();
    battery.position.set(0, hy * 0.58, -hz * 0.62);
    battery.visible = false;
    group.add(battery);
  }

  const rimMat = spec.role === 'hauler' ? mats.dark : spec.role === 'relay' || spec.role === 'f1' ? mats.metal : mats.accent;
  const proto = buildWheel(spec, mats, rimMat);
  const wheels: CarModel['wheels'] = [];
  const corners: Array<[number, number]> = [
    [spec.trackHalf, spec.wheelBaseHalf],
    [-spec.trackHalf, spec.wheelBaseHalf],
    [spec.trackHalf, -spec.wheelBaseHalf],
    [-spec.trackHalf, -spec.wheelBaseHalf],
  ];
  for (const [cx, cz] of corners) {
    const pivot = new THREE.Group();
    const flipGroup = new THREE.Group();
    const spin = new THREE.Group();
    const flip = cx < 0;
    flipGroup.rotation.y = flip ? Math.PI : 0;
    const wheel = proto.clone(true);
    spin.add(wheel);
    flipGroup.add(spin);
    pivot.add(flipGroup);
    pivot.position.set(cx, wheelY, cz);
    group.add(pivot);
    wheels.push({ pivot, spin, flip });
  }

  const armMat = mats.dark;
  const arms: CarModel['arms'] = corners.map(([cx, cz]) => {
    const g = spec.skin === 'monster' ? new THREE.CylinderGeometry(0.05, 0.05, 1, 6) : new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    const mesh = new THREE.Mesh(g, armMat);
    mesh.castShadow = true;
    group.add(mesh);
    return { mesh, anchor: new THREE.Vector3(Math.sign(cx) * hx * 0.55, -hy * 0.75, cz * 0.92) };
  });

  return { group, bodyGroup, badges, parts: body.parts(), wheels, arms, materials: mats, battery };
}
