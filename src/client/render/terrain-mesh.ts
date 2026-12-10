import * as THREE from 'three';
import { Surface } from '../../shared/surfaces';
import { mulberry32 } from '../../shared/rng';
import { WATER_LEVEL, type Terrain } from '../../shared/terrain';
import { BAKE_SIZE, bakeBytes, bakeSizeFor, metresPerPixel } from '../../shared/terrain-bake';
import type { Boulder } from '../../shared/boulders';

/**
 * Terrain colour is procedural, so surfaces get real detail and crisp, organic borders even though
 * the mesh is coarse. Each vertex carries one-hot surface weights; the fragment shader jitters them
 * with noise, sharpens them, then paints each surface from its own pattern.
 * Vertex colour is only baked ambient occlusion: dips darken, rises brighten a touch.
 */
const HEDGE = 7; // weight slot for the hedge at the fence

const terrainHelpers = /* glsl */ `
  float t_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float t_noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(t_hash(i), t_hash(i + vec2(1.0, 0.0)), f.x), mix(t_hash(i + vec2(0.0, 1.0)), t_hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float t_fbm(vec2 p) { return t_noise(p) * 0.55 + t_noise(p * 2.1) * 0.3 + t_noise(p * 4.3) * 0.15; }

`;

const terrainAlbedo = /* glsl */ `
  float nLow = t_fbm(p * 0.09);
  float nMid = t_fbm(p * 0.45);
  float nHi = t_noise(p * 5.0);

  // Wiggle the borders, then sharpen.
  float wig = (t_noise(p * 1.3) - 0.5) * 0.5 + (t_noise(p * 4.0) - 0.5) * 0.18;
  vec4 wa = smoothstep(0.4, 0.6, vW0 + wig);
  vec4 wb = smoothstep(0.4, 0.6, vW1 + wig);
  vec3 wc = smoothstep(0.4, 0.6, vW2 + wig); // Tarmac, Dirt and Regolith have weight channels of their own: the eight above are full
  float tot = dot(wa, vec4(1.0)) + dot(wb, vec4(1.0)) + wc.x + wc.y + wc.z;
  if (tot < 0.05) { wa = vW0; wb = vW1; wc = vW2; tot = dot(wa, vec4(1.0)) + dot(wb, vec4(1.0)) + wc.x + wc.y + wc.z; } // never go black
  wa /= max(tot, 1e-4); wb /= max(tot, 1e-4); wc /= max(tot, 1e-4);

  // Each pixel is almost always one surface, so only the patterns it actually has are worked out.
  // A surface under a fraction of a percent of weight would change the colour by less than a shade.
  const float MIN_W = 0.004;

  // Grass: mottled, with soft mowing stripes.
  vec3 grass = vec3(0.0);
  if (wa.x > MIN_W) {
    grass = mix(uGrassA, uGrassB, nLow * 0.8 + nMid * 0.35);
    grass *= 1.0 + 0.06 * sin(p.x * 0.55 + nLow * 2.0) + (nHi - 0.5) * 0.06;
  }

  // Patio: pavers with grout.
  vec3 patio = vec3(0.0);
  if (wa.y > MIN_W) {
    vec2 cellId = floor(p / 1.5);
    vec2 g = fract(p / 1.5);
    patio = uPatio * (0.94 + t_hash(cellId) * 0.1 + (nHi - 0.5) * 0.06);
#ifndef BAKE
    float grout = 1.0 - smoothstep(0.0, 0.035, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
    patio = mix(patio, patio * 0.62, grout);
#endif
  }

  // Tarmac: dark asphalt, a fine grain, faint polished lines where the tyres run.
  vec3 tarmac = vec3(0.0);
  if (wc.x > MIN_W) {
    tarmac = uTarmac * (0.9 + (nHi - 0.5) * 0.2 + (t_noise(p * 14.0) - 0.5) * 0.12 + (nMid - 0.5) * 0.08);
  }

  // Dirt: packed earth with ruts along the way of travel, pale dust and stones.
  vec3 dirt = vec3(0.0);
  if (wc.y > MIN_W) {
    float rut = sin(p.x * 0.9 + nLow * 6.0) * 0.5 + 0.5;
    float stones = t_noise(p * 9.0) * 0.6 + t_noise(p * 21.0) * 0.4;
    dirt = uDirt * (0.86 + nMid * 0.2 + stones * 0.14 - 0.06 * rut) * (0.95 + (nHi - 0.5) * 0.1);
  }

  // Regolith: fine grey-brown dust, pale where it has been disturbed, with scattered pits and pebbles.
  vec3 regolith = vec3(0.0);
  if (wc.z > MIN_W) {
    float pits = smoothstep(0.55, 0.75, t_noise(p * 2.3)) * 0.12;
    float peb = step(0.93, t_noise(p * 17.0)) * 0.12;
    regolith = uRegolith * (0.84 + nMid * 0.26 + (nHi - 0.5) * 0.1 - pits + peb);
  }

  // Sand: ripples and speckle.
  vec3 sand = vec3(0.0);
  if (wa.z > MIN_W) {
    float ripple = sin((p.x * 0.8 + p.y * 0.45) * 3.0 + nLow * 9.0) * 0.5 + 0.5;
    sand = uSand * (0.93 + ripple * 0.09 + (nHi - 0.5) * 0.08);
  }

  // Mud: wet dark clay with drier lighter crusts, churned ruts and a glossy sheen in the wettest patches.
  float mudWet = 0.0;
  vec3 mud = vec3(0.0);
  if (wa.w > MIN_W) {
    mudWet = smoothstep(0.45, 0.65, t_fbm(p * 0.32 + 7.0));
    float rut = abs(sin((p.x * 0.35 - p.y * 0.2) * 2.4 + nLow * 14.0));
    float clump = t_noise(p * 6.0) * 0.5 + t_noise(p * 15.0) * 0.5;
    vec3 mudDry = uMud * vec3(1.35, 1.22, 1.05) * (0.86 + clump * 0.34);
    vec3 mudWetCol = uMud * vec3(0.78, 0.64, 0.52) * (0.88 + clump * 0.24);
    mud = mix(mudDry, mudWetCol, mudWet);
    mud *= 0.86 + 0.14 * smoothstep(0.0, 0.5, rut);
  }

  // Rock: patchy with cracks.
  vec3 rock = vec3(0.0);
  if (wb.x > MIN_W) {
    float crack = smoothstep(0.0, 0.035, abs(t_fbm(p * 0.7) - 0.5));
    rock = mix(uRock * 0.78, uRock * 1.08, nMid) * (0.82 + 0.18 * crack);
  }

  // Gravel: lots of small stones.
  vec3 gravel = vec3(0.0);
  if (wb.z > MIN_W) {
    float stones = t_noise(p * 11.0) * 0.6 + t_noise(p * 27.0) * 0.4;
    gravel = uGravel * (0.78 + stones * 0.42) * (0.94 + nMid * 0.1);
  }

  vec3 bed = mix(uMud, uSand, 0.35) * (0.8 + nMid * 0.2);
  vec3 hedge = vec3(0.0);
  if (wb.w > MIN_W) {
    vec2 wall = vec2(vWP.x + vWP.z, vWP.y * 1.3);
    float leaf = t_noise(wall * 2.2) * 0.6 + t_noise(wall * 7.0) * 0.4;
    float height = clamp(vWP.y / 9.0, 0.0, 1.0);
    hedge = mix(uGrassA * 0.55, uGrassB * 0.9, leaf) * (1.0 - 0.25 * height);
  }

  col = grass * wa.x + patio * wa.y + sand * wa.z + mud * wa.w
      + rock * wb.x + bed * wb.y + gravel * wb.z + hedge * wb.w + tarmac * wc.x + dirt * wc.y + regolith * wc.z;
  gloss = mudWet * wa.w;
`;


/** What the terrain does each frame once the colour is baked: one texture read, a little fine grain up close, the patio grout and the hedge. */
const terrainBakedColor = /* glsl */ `
  vec2 buv = vec2((p.x + uHalf) / (2.0 * uHalf), (uHalf - p.y) / (2.0 * uHalf));
  vec4 bk = texture2D(uBake, buv);
  col = pow(bk.rgb, vec3(2.2));
  // A fine grain that fades with distance, so it never shimmers.
  col *= 1.0 + (t_noise(p * 12.0) - 0.5) * 0.1 * (1.0 - smoothstep(8.0, 35.0, length(vViewPosition)));
  // The pavers' grout is too fine for the picture, so it is drawn live, only on the patio.
  if (bk.a > 0.02) {
    vec2 g = fract(p / 1.5);
    float grout = 1.0 - smoothstep(0.0, 0.035, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
    col = mix(col, col * 0.62, grout * bk.a);
  }
  // The hedge climbs the fence, which a picture from above cannot hold, so it stays live.
  float hedgeW = smoothstep(0.35, 0.65, vW1.w);
  if (hedgeW > 0.01) {
    vec2 wall = vec2(vWP.x + vWP.z, vWP.y * 1.3);
    float leaf = t_noise(wall * 2.2) * 0.6 + t_noise(wall * 7.0) * 0.4;
    float height = clamp(vWP.y / 9.0, 0.0, 1.0);
    col = mix(col, mix(uGrassA * 0.55, uGrassB * 0.9, leaf) * (1.0 - 0.25 * height), hedgeW);
  }
  gloss = vW0.w > 0.01 ? vW0.w * smoothstep(0.45, 0.65, t_noise(p * 0.32 + 7.0)) : 0.0;
`;

const surfaceUniforms = 'uniform vec3 uGrassA; uniform vec3 uGrassB; uniform vec3 uPatio; uniform vec3 uSand; uniform vec3 uMud; uniform vec3 uRock; uniform vec3 uGravel; uniform vec3 uTarmac; uniform vec3 uDirt; uniform vec3 uRegolith;\nvarying vec4 vW0;\nvarying vec4 vW1;\nvarying vec3 vW2;\nvarying vec3 vWP;\n';

const surfaceColours = (forest = false): Record<string, { value: THREE.Color }> => {
  const colour = (hex: number): { value: THREE.Color } => ({ value: new THREE.Color(hex) });
  // The forest floor: darker, mossier grass under the trees.
  return { uGrassA: colour(forest ? 0x3b6a2b : 0x5d9235), uGrassB: colour(forest ? 0x5d8a3a : 0x86b648), uPatio: colour(0xcfc6b2), uSand: colour(0xe9cf8e), uMud: colour(0x5a3b24), uRock: colour(0xa3a39f), uGravel: colour(0xb8ae98), uTarmac: colour(0x3a3c41), uDirt: colour(0x9a6e45), uRegolith: colour(0x8c867d) };
};

/** Whether the terrain colour is baked, and what the bake cost. Read and switched from the F3 panel. */
export interface TerrainBake {
  enabled: boolean;
  setEnabled(on: boolean): void;
  /** Pixels along one side of the picture, and its memory in bytes. */
  size: number;
  bytes: number;
  /** Metres of yard per pixel. */
  metresPerPixel: number;
}

function makeTerrainMaterial(bake: THREE.Texture | null, half: number, forest = false): { material: THREE.MeshStandardMaterial; uniforms: { uBakeOn: { value: number } } } {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const uBakeOn = { value: bake ? 1 : 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceColours(forest), { uBake: { value: bake }, uHalf: { value: half }, uBakeOn });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aW0;\nattribute vec4 aW1;\nattribute vec3 aW2;\nvarying vec4 vW0;\nvarying vec4 vW1;\nvarying vec3 vW2;\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW0 = aW0; vW1 = aW1; vW2 = aW2; vWP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBake; uniform float uHalf; uniform float uBakeOn;\n' + surfaceUniforms + terrainHelpers)
      .replace(
        '#include <color_fragment>',
        `vec2 p = vWP.xz;
  vec3 col = vec3(0.0);
  float gloss = 0.0;
  if (uBakeOn > 0.5) {
  ${terrainBakedColor}
  } else {
  ${terrainAlbedo}
  }
  diffuseColor.rgb = col * vColor.rgb;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, gloss);');
  };
  return { material, uniforms: { uBakeOn } };
}

/**
 * Renders the terrain's colour once, from straight above, into a texture. It draws the very same mesh with the
 * very same colour code as the live shader, so the baked picture is what the live shader would have drawn.
 */
function bakeTerrainColour(renderer: THREE.WebGLRenderer, geo: THREE.BufferGeometry, terrain: Terrain): THREE.WebGLRenderTarget {
  const size = bakeSizeFor(renderer.capabilities.maxTextureSize, BAKE_SIZE);
  const half = terrain.size / 2;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    depthBuffer: true,
  });
  rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const material = new THREE.ShaderMaterial({
    defines: { BAKE: '' },
    uniforms: surfaceColours(terrain.forest),
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: `attribute vec4 aW0; attribute vec4 aW1; attribute vec3 aW2; varying vec4 vW0; varying vec4 vW1; varying vec3 vW2; varying vec3 vWP;
      void main() { vW0 = aW0; vW1 = aW1; vW2 = aW2; vWP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
      ${surfaceUniforms.replace(/\\n/g, '\n')}
      ${terrainHelpers}
      void main() {
        vec2 p = vWP.xz;
        vec3 col = vec3(0.0);
        float gloss = 0.0;
        ${terrainAlbedo}
        gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), wa.y);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  // Looking straight down, up toward -z: screen-right is +x and the top of the picture is the far edge (see shared/terrain-bake.ts).
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 600);
  cam.position.set(0, 300, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  const prevTarget = renderer.getRenderTarget();
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevAuto = renderer.autoClear;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  renderer.autoClear = prevAuto;
  material.dispose();
  return rt;
}

export function buildTerrainMesh(terrain: Terrain, renderer?: THREE.WebGLRenderer, bakeOn = true): THREE.Group {
  const n = terrain.points;
  const half = terrain.size / 2;
  const cell = terrain.size / (n - 1);
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const w0 = new Float32Array(n * n * 4);
  const w1 = new Float32Array(n * n * 4);
  const w2 = new Float32Array(n * n * 3); // Tarmac, Dirt, Regolith
  const rand = mulberry32(terrain.seed ^ 0x9e3779b9);

  const h = (row: number, col: number): number =>
    terrain.heights[Math.min(n - 1, Math.max(0, row)) * n + Math.min(n - 1, Math.max(0, col))] ?? 0;

  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const i = row * n + col;
      const x = -half + col * cell;
      const z = -half + row * cell;
      positions[i * 3] = x;
      positions[i * 3 + 1] = terrain.heights[i] ?? 0;
      positions[i * 3 + 2] = z;

      // One-hot surface weights; the hedge replaces whatever is at the fence.
      const isHedge = Math.max(Math.abs(x), Math.abs(z)) > half - 7;
      const surface = terrain.surfaces[i] ?? 0;
      // Tarmac and Dirt have channels of their own (slot 7 of the other eight is the hedge, so they cannot share it).
      if (isHedge && !terrain.lunar && !terrain.arena) w1[i * 4 + (HEDGE % 4)] = 1; // the Moon has no hedge: its fence is crater wall
      else if (surface === Surface.Tarmac) w2[i * 3] = 1;
      else if (surface === Surface.Dirt) w2[i * 3 + 1] = 1;
      else if (surface === Surface.Regolith) w2[i * 3 + 2] = 1;
      else (surface < 4 ? w0 : w1)[i * 4 + (surface % 4)] = 1;

      // Baked occlusion: dips are darker, bumps a little brighter.
      const avg = (h(row - 1, col) + h(row + 1, col) + h(row, col - 1) + h(row, col + 1)) / 4;
      const curve = (terrain.heights[i] ?? 0) - avg;
      const ao = Math.min(1.06, Math.max(0.78, 1 + curve * 0.45)) * (0.97 + rand() * 0.03);
      colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = ao;
    }
  }

  const indices: number[] = [];
  for (let row = 0; row < n - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col;
      const b = a + 1;
      const d = a + n;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aW0', new THREE.BufferAttribute(w0, 4));
  geo.setAttribute('aW1', new THREE.BufferAttribute(w1, 4));
  geo.setAttribute('aW2', new THREE.BufferAttribute(w2, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Bake the colour once, unless there is no renderer to do it with or it was asked not to (?terrain=live).
  const rt = renderer && bakeOn ? bakeTerrainColour(renderer, geo, terrain) : null;
  const { material, uniforms } = makeTerrainMaterial(rt ? rt.texture : null, terrain.size / 2, terrain.forest);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  const px = rt ? rt.width : 0;
  const bake: TerrainBake = {
    enabled: !!rt,
    size: px,
    bytes: rt ? bakeBytes(px) : 0,
    metresPerPixel: rt ? metresPerPixel(terrain.size, px) : 0,
    setEnabled(on) {
      if (!rt) return;
      bake.enabled = on;
      uniforms.uBakeOn.value = on ? 1 : 0;
    },
  };

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(terrain.size, terrain.size).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x4aa7c9, transparent: true, opacity: 0.7, roughness: 0.15, metalness: 0.05 }),
  );
  water.position.y = WATER_LEVEL;
  water.visible = !terrain.lunar; // the Moon is dry: its crater floors are dust, not ponds

  const group = new THREE.Group();
  group.add(mesh, water, buildScatter(terrain));
  group.userData.bake = bake;
  group.userData.rt = rt;
  return group;
}

/** Frees a terrain group's GPU memory (its geometry, materials and baked colour), when it is rebuilt. */
export function disposeTerrainMesh(group: THREE.Group): void {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
  (group.userData.rt as THREE.WebGLRenderTarget | null)?.dispose();
}

/** Pebbles on sand and gravel. Grass, flowers and boulders are built elsewhere. */
function buildScatter(terrain: Terrain): THREE.Group {
  const rand = mulberry32(terrain.seed + 7);
  const group = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(0.5, 0);
  const pebbles: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const half = terrain.size / 2 - 10;

  for (let i = 0; i < 40000 && pebbles.length < 900; i++) {
    const x = (rand() * 2 - 1) * half;
    const z = (rand() * 2 - 1) * half;
    const s = terrain.surfaceAt(x, z);
    if (s !== Surface.Gravel && s !== Surface.Sand) continue;
    if (s === Surface.Sand && rand() < 0.6) continue; // gravel is pebblier than sand
    const k = 0.1 + rand() * 0.2;
    m.compose(
      new THREE.Vector3(x, terrain.heightAt(x, z) + k * 0.2, z),
      q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3)),
      new THREE.Vector3(k, k * 0.7, k),
    );
    pebbles.push(m.clone());
  }

  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x9a968c, flatShading: true, roughness: 1 }), pebbles.length);
  pebbles.forEach((t, i) => mesh.setMatrixAt(i, t));
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/** Visual boulders. One mesh per jointed sphere, from the same list the physics uses. */
export function buildBoulderMesh(boulders: readonly Boulder[]): THREE.InstancedMesh {
  const parts = boulders.flatMap((b) => b.parts.map((p) => ({ p, kind: b.kind })));
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 }),
    parts.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  parts.forEach(({ p, kind }, i) => {
    // A touch under the collider radius so the mesh never floats above what you hit.
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromEuler(e.set(p.rx, p.ry, p.rz)), new THREE.Vector3(p.r * 0.97, p.r * 0.9, p.r * 0.97));
    mesh.setMatrixAt(i, m);
    const tone = 0.34 + ((p.rx * 7.3 + p.rz * 3.1) % 1) * 0.12;
    mesh.setColorAt(i, c.setRGB(tone * 0.97, tone, tone * (kind === 'rubble' ? 1.0 : 1.07)));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
