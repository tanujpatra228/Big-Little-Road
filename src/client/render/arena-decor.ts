import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../shared/rng';
import { BOWL_REACH, BOWL_TOP, FLOOR, FLOOR_Y, STANDS, WALKWAY_Y, WALL, floorRing } from '../../shared/arena';

/**
 * The look of the Monster Arena's bowl: the padded wall with sponsor boards, coloured seat sections on every tier, the
 * crowd (instanced, bobbing in the vertex shader, so thousands of people cost one draw call each for bodies and heads),
 * and a big screen over the west end. The ground, the wall's collider and the light towers come from the shared layout.
 */

/** Made-up sponsors, painted on the wall boards. */
const BOARDS: ReadonlyArray<{ text: string; bg: string; fg: string }> = [
  { text: 'BIG LITTLE ROAD', bg: '#f5c542', fg: '#1d1e22' },
  { text: 'MUD BOWL', bg: '#5a3b24', fg: '#f4e3c4' },
  { text: 'TURBO TYRES', bg: '#d7262e', fg: '#ffffff' },
  { text: 'CRUSH ZONE', bg: '#1d1e22', fg: '#f5c542' },
  { text: 'RC NATION', bg: '#2f6fd1', fg: '#ffffff' },
  { text: 'GO BIG', bg: '#5fbf6a', fg: '#10331a' },
];

/** The boards as one texture: a row each. */
function boardAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96 * BOARDS.length;
  const ctx = c.getContext('2d')!;
  BOARDS.forEach((b, i) => {
    ctx.fillStyle = b.bg;
    ctx.fillRect(0, i * 96, 512, 96);
    ctx.fillStyle = b.fg;
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, 256, i * 96 + 51, 490);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A quad from four corners, with uv. */
function pushQuad(pos: number[], uv: number[], col: number[] | null, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uvs: [number, number, number, number], color?: THREE.Color): void {
  // a b on top, c d below; a and c on the left seen from the front.
  const [u0, v0, u1, v1] = uvs;
  for (const [p, u, v] of [[a, u0, v1], [c, u0, v0], [b, u1, v1], [b, u1, v1], [c, u0, v0], [d, u1, v0]] as const) {
    pos.push(p.x, p.y, p.z);
    uv.push(u, v);
    if (col && color) col.push(color.r, color.g, color.b);
  }
}

function geometry(pos: number[], uv: number[], col?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** The padded wall: dark padding, a yellow rail on top, and a sponsor board every few metres on the floor side. */
function buildWall(): THREE.Group {
  const group = new THREE.Group();
  const step = 2;
  const ring = floorRing(step, 0);
  const n = ring.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const bpos: number[] = [];
  const buv: number[] = [];
  const pad = new THREE.Color(0x1f2a44);
  const rail = new THREE.Color(0xf5c542);
  const top = FLOOR_Y + WALL.height;
  const v = (p: { x: number; z: number; nx: number; nz: number }, out: number, y: number): THREE.Vector3 => new THREE.Vector3(p.x + p.nx * out, y, p.z + p.nz * out);
  for (let i = 0; i < n; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % n]!;
    // The face toward the floor, its top and a rail. Seen from the floor, p is on the left.
    pushQuad(pos, uv, col, v(q, 0, top), v(p, 0, top), v(q, 0, FLOOR_Y - 0.4), v(p, 0, FLOOR_Y - 0.4), [0, 0, 1, 1], pad);
    pushQuad(pos, uv, col, v(q, WALL.thick, top), v(p, WALL.thick, top), v(q, 0, top), v(p, 0, top), [0, 0, 1, 1], pad);
    pushQuad(pos, uv, col, v(q, -0.06, top + 0.12), v(p, -0.06, top + 0.12), v(q, -0.06, top - 0.18), v(p, -0.06, top - 0.18), [0, 0, 1, 1], rail);
    // A board on every third panel, a little proud of the padding.
    if (i % 3 === 0 && i + 3 <= n) {
      const row = Math.floor(mulberry32(i * 7919)() * BOARDS.length);
      const v0 = 1 - (row + 1) / BOARDS.length;
      const v1 = 1 - row / BOARDS.length;
      const b = ring[(i + 3) % n]!;
      pushQuad(bpos, buv, null, v(p, -0.03, top - 0.35), v(b, -0.03, top - 0.35), v(p, -0.03, FLOOR_Y + 0.75), v(b, -0.03, FLOOR_Y + 0.75), [0, v0, 1, v1]);
    }
  }
  const wall = new THREE.Mesh(geometry(pos, uv, col), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
  wall.receiveShadow = true;
  wall.castShadow = true;
  const boards = new THREE.Mesh(geometry(bpos, buv), new THREE.MeshStandardMaterial({ map: boardAtlas(), roughness: 0.55, side: THREE.DoubleSide }));
  boards.receiveShadow = true;
  group.add(wall, boards);
  return group;
}

/** Height of the tread of tier `i` (0 is the first tier above the walkway). */
const tierY = (i: number): number => FLOOR_Y + WALKWAY_Y + i * STANDS.rise;
/** Distance of tier `i`'s front edge from the floor's edge. */
const tierOut = (i: number): number => STANDS.walk + i * STANDS.tread;

/** Seat sections: a coloured bench along the front of every tier, the colour changing every section. */
function buildSeats(): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const colours = [0xd7262e, 0x2f6fd1, 0xf5c542, 0x2f6fd1].map((c) => new THREE.Color(c));
  for (let i = 0; i < STANDS.tiers; i++) {
    const out = tierOut(i) + STANDS.tread * 0.45;
    const ring = floorRing(2.5, out);
    const y = tierY(i);
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k]!;
      const q = ring[(k + 1) % ring.length]!;
      const c = colours[Math.floor(k / 12) % colours.length]!;
      const at = (r: typeof p, o: number, h: number): THREE.Vector3 => new THREE.Vector3(r.x + r.nx * o, y + h, r.z + r.nz * o);
      // The seat's front face and its top.
      pushQuad(pos, uv, col, at(q, 0, 0.42), at(p, 0, 0.42), at(q, 0, 0), at(p, 0, 0), [0, 0, 1, 1], c);
      pushQuad(pos, uv, col, at(q, 0.5, 0.42), at(p, 0.5, 0.42), at(q, 0, 0.42), at(p, 0, 0.42), [0, 0, 1, 1], c);
      // The seat back.
      pushQuad(pos, uv, col, at(q, 0.5, 0.95), at(p, 0.5, 0.95), at(q, 0.5, 0.42), at(p, 0.5, 0.42), [0, 0, 1, 1], c.clone().multiplyScalar(0.8));
    }
  }
  const mesh = new THREE.Mesh(geometry(pos, uv, col), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

/** The crowd's two instanced meshes, and how loud it is right now (0 calm, 1 on its feet). */
export interface Crowd {
  group: THREE.Group;
  /** Advance the bobbing, and set how excited the crowd is. */
  update(time: number, cheer: number): void;
  count: number;
}

/** People on every tier, most seats taken. Shirts in many colours; each bobs on its own phase, harder when it cheers. */
function buildCrowd(seed: number): Crowd {
  const rand = mulberry32(seed ^ 0xc40d);
  const spots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  for (let i = 0; i < STANDS.tiers; i++) {
    const ring = floorRing(1.15, tierOut(i) + STANDS.tread * 0.62);
    for (const p of ring) {
      if (rand() > 0.72) continue;
      spots.push({ x: p.x + (rand() - 0.5) * 0.3, y: tierY(i), z: p.z + (rand() - 0.5) * 0.2, yaw: Math.atan2(-p.nx, -p.nz) + (rand() - 0.5) * 0.5 });
    }
  }
  const body = mergeGeometries([
    new THREE.BoxGeometry(0.46, 0.62, 0.3).translate(0, 0.62, 0),
    new THREE.BoxGeometry(0.16, 0.42, 0.16).translate(-0.31, 0.78, 0).rotateZ(0),
    new THREE.BoxGeometry(0.16, 0.42, 0.16).translate(0.31, 0.78, 0),
  ])!;
  const head = new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.1, 0);
  const uniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  const bob = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uCheer;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
          float jump = abs(sin(uTime * (6.0 + fract(ph) * 3.0) + ph));
          transformed.y += (0.03 + 0.32 * uCheer) * jump;
          // Arms go up when the crowd cheers.
          if (position.y > 0.6 && abs(position.x) > 0.25) transformed.y += uCheer * 0.35 * (position.y - 0.6) * 4.0;`,
        );
    };
    return m;
  };
  const bodies = new THREE.InstancedMesh(body, bob(new THREE.MeshStandardMaterial({ roughness: 0.8 })), spots.length);
  const heads = new THREE.InstancedMesh(head, bob(new THREE.MeshStandardMaterial({ roughness: 0.7 })), spots.length);
  const shirts = [0xd7262e, 0x2f6fd1, 0xf5c542, 0xffffff, 0x1d1e22, 0x5fbf6a, 0xf2a33a, 0x8e44ad, 0x7a8796].map((c) => new THREE.Color(c));
  const skins = [0xf1c9a5, 0xd9a47a, 0xa86f48, 0x6b4630, 0xe8b894].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => {
    const k = 0.9 + rand() * 0.25;
    m.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), new THREE.Vector3(k, k, k));
    bodies.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    bodies.setColorAt(i, shirts[Math.floor(rand() * shirts.length)]!);
    heads.setColorAt(i, skins[Math.floor(rand() * skins.length)]!);
  });
  for (const mesh of [bodies, heads]) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // one mesh round the whole bowl: never all out of view
  }
  const group = new THREE.Group();
  group.add(bodies, heads);
  return {
    group,
    count: spots.length,
    update(time, cheer) {
      uniforms.uTime.value = time;
      uniforms.uCheer.value = cheer;
    },
  };
}

/** The big screen over the west end, on two legs, facing the floor. */
function buildScreen(): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, '#1b2a55');
  grad.addColorStop(1, '#0b1020');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 384);
  ctx.fillStyle = '#f5c542';
  ctx.font = 'bold 120px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MONSTER ARENA', 512, 160);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText('GO BIG. GET MUDDY.', 512, 290);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const W = 26;
  const H = 9.75;
  const frame = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.6 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.4 }));
  const box = new THREE.Mesh(new THREE.BoxGeometry(W + 1, H + 1, 1.2), frame);
  screen.position.z = 0.61;
  const y = BOWL_TOP + 8 + H / 2;
  box.position.y = screen.position.y = y;
  g.add(box, screen);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1, y - BOWL_TOP + 1, 1), frame);
    leg.position.set(s * W * 0.35, BOWL_TOP + (y - BOWL_TOP) / 2 - 1, -0.6);
    g.add(leg);
  }
  for (const m of g.children) m.castShadow = true;
  // Over the west end's top rim, facing east across the floor.
  g.position.set(-FLOOR.hx - BOWL_REACH + 2, 0, 0);
  g.rotation.y = Math.PI / 2;
  return g;
}

export interface ArenaDecor {
  group: THREE.Group;
  crowd: Crowd;
}

export function buildArenaDecor(seed: number): ArenaDecor {
  const group = new THREE.Group();
  const crowd = buildCrowd(seed);
  group.add(buildWall(), buildSeats(), crowd.group, buildScreen());
  return { group, crowd };
}
