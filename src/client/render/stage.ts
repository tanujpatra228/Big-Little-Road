import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { supportsCompactTarget } from './gl-support';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createSky, SKY_COLORS, SUN_DIR } from './sky';
import { settings } from '../settings';

export type Quality = 'low' | 'high';

/** Most pixels per CSS pixel the high tier draws. A 2x retina screen at 2 is four times the pixels of 1 and the grass and post effects pay for every one of them; 1.5 looks nearly as sharp for 56% of the cost. */
export const HIGH_MAX_PIXEL_RATIO = 1.5;

const SHADOW_HALF = 38;

/** Warm grade, gentle contrast and a soft vignette. Runs in linear space before tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSat: { value: 1.1 },
    uTint: { value: new THREE.Vector3(1.04, 1.0, 0.94) },
    uContrast: { value: 1.05 },
    uVignette: { value: 0.3 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSat;
    uniform vec3 uTint;
    uniform float uContrast;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat) * uTint;
      col = max((col - 0.18) * uContrast + 0.18, 0.0);
      vec2 q = vUv - 0.5;
      col *= clamp(1.0 - dot(q, q) * uVignette * 2.4, 0.0, 1.0);
      gl_FragColor = vec4(col, c.a);
    }
  `,
};

/** The knobs of the high tier's post-processing, so each part's cost can be measured on its own. */
export interface PostOptions {
  /** Multisampling of the scene buffer: 0 (none), 2 or 4. */
  samples: 0 | 2 | 4;
  /** The glow around bright things. */
  bloom: boolean;
  /** Keep the scene buffer in an 11 bit colour format (half the memory and bandwidth of the usual 16 bit one, no alpha). */
  compact: boolean;
}

/**
 * As shipped: 4x multisampling, bloom, and the compact scene buffer. On the owner's laptop the usual 16 bit
 * buffer cost about 15 ms a frame in memory bandwidth alone, and the compact one kept the same look at 57 fps
 * instead of 31. A card that cannot do it (checked once at start) falls back to the 16 bit buffer.
 */
export const DEFAULT_POST: Readonly<PostOptions> = { samples: 4, bloom: true, compact: true };

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  quality(): Quality;
  setQuality(q: Quality): void;
  /** Set the tier and a pixel ratio override (null for the tier's own) in one step, rebuilding the buffers once. */
  configure(q: Quality, pixelRatio: number | null): void;
  /** The tier's own pixel ratio, before any override. */
  tierPixelRatio(q: Quality): number;
  /** True when ?quality= fixed the tier, so nothing should change it automatically. */
  pinned(): boolean;
  /** Pixels per CSS pixel right now. */
  pixelRatio(): number;
  /** Override the pixel ratio (null goes back to the tier's own). */
  setPixelRatio(r: number | null): void;
  /** Turn the post-processing (MSAA, bloom, grade) on or off without changing anything else. */
  setPost(on: boolean): void;
  post(): boolean;
  /** The post-processing options in use, and a way to change some of them (this also turns post on). */
  postOptions(): PostOptions;
  /** Whether this card can use the compact scene buffer at all. */
  compactSupported(): boolean;
  setPostOptions(o: Partial<PostOptions>): void;
  resize(): void;
  /** Keep the shadow window centred on `target`, snapped to shadow texels so shadows do not shimmer. */
  followSun(target: THREE.Vector3): void;
  /** The look of the place: Earth's warm sky and haze, or the Moon's black sky, white sun and no air to see through. */
  setAtmosphere(kind: 'earth' | 'moon'): void;
  render(dt: number): void;
}

export function createStage(params: URLSearchParams): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.info.autoReset = false; // the panel counts a whole frame, not just the last pass
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps pastel colours honest, unlike ACES
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(SKY_COLORS.horizon);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(SKY_COLORS.fog, 0.0042);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 400);

  // Sky dome follows the camera; its lighting is baked into an environment map for reflections.
  const sky = createSky();
  scene.add(sky.mesh);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.envMesh);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8d7550, 0.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffd6a0, 3.0);
  sun.castShadow = true;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -SHADOW_HALF;
  sun.shadow.camera.right = sun.shadow.camera.top = SHADOW_HALF;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  // Quality tiers. An explicit ?quality= pins it, then Settings (Low or High); otherwise (Auto) we start high and drop if frames are slow.
  const saved = settings().quality;
  const forced = params.get('quality') ?? (saved === 'auto' ? null : saved);
  let quality: Quality = forced === 'low' ? 'low' : 'high';
  const pinned = forced === 'low' || forced === 'high';

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  let compactOk = supportsCompactTarget(renderer.getContext() as unknown as Parameters<typeof supportsCompactTarget>[0]);
  let postOpts: PostOptions = { ...DEFAULT_POST, compact: DEFAULT_POST.compact && compactOk };

  const buildComposer = (): EffectComposer => {
    const size = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    // The compact buffer is three.js's own RGB + 10/11/11 bit float type, which it maps to R11F_G11F_B10F.
    const compact = postOpts.compact && compactOk;
    const target = new THREE.WebGLRenderTarget(
      size.x * pr,
      size.y * pr,
      compact ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, samples: postOpts.samples } : { type: THREE.HalfFloatType, samples: postOpts.samples },
    );
    const c = new EffectComposer(renderer, target);
    c.setPixelRatio(pr);
    c.setSize(size.x, size.y);
    c.addPass(new RenderPass(scene, camera));
    bloom = null;
    if (postOpts.bloom) {
      bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.55, 0.92);
      c.addPass(bloom);
    }
    c.addPass(new ShaderPass(GradeShader));
    c.addPass(new OutputPass());
    return c;
  };

  let ratioOverride: number | null = null;
  let postOverride: boolean | null = null;
  /** After building a composer with the compact buffer, the first frame is checked for graphics errors; one means fall back. */
  let checkCompact = false;

  const applyQuality = (): void => {
    const high = quality === 'high';
    renderer.setPixelRatio(ratioOverride ?? (high ? Math.min(devicePixelRatio, HIGH_MAX_PIXEL_RATIO) : 1));
    renderer.setSize(innerWidth, innerHeight);
    sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    composer?.dispose();
    composer = (postOverride ?? high) ? buildComposer() : null;
    checkCompact = composer !== null && postOpts.compact && compactOk;
    if (checkCompact) {
      const gl = renderer.getContext();
      while (gl.getError() !== gl.NO_ERROR) { /* clear whatever happened before, so only this buffer is judged */ }
    }
  };
  applyQuality();

  let clock = 0;

  const stage: Stage = {
    renderer,
    scene,
    camera,
    sun,
    quality: () => quality,
    pixelRatio: () => renderer.getPixelRatio(),
    pinned: () => pinned,
    tierPixelRatio: (q) => (q === 'high' ? Math.min(devicePixelRatio, HIGH_MAX_PIXEL_RATIO) : 1),
    configure(q, ratio) {
      quality = q;
      ratioOverride = ratio;
      postOverride = null;
      applyQuality();
    },
    setPixelRatio(r) {
      ratioOverride = r;
      applyQuality();
    },
    setPost(on) {
      postOverride = on;
      applyQuality();
    },
    post: () => composer !== null,
    postOptions: () => ({ ...postOpts }),
    compactSupported: () => compactOk,
    setPostOptions(o) {
      postOpts = { ...postOpts, ...o };
      postOverride = true;
      applyQuality();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      ratioOverride = null;
      postOverride = null;
      applyQuality();
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
      composer?.setSize(innerWidth, innerHeight);
    },
    setAtmosphere(kind) {
      const moon = kind === 'moon';
      sky.material.uniforms.uLunar!.value = moon ? 1 : 0;
      scene.fog = moon ? null : new THREE.FogExp2(SKY_COLORS.fog, 0.0042); // no air to see through on the Moon
      renderer.setClearColor(moon ? 0x000000 : SKY_COLORS.horizon);
      // Earthshine and a hard white sun: the shadows are black and sharp.
      hemi.color.set(moon ? 0x8fb4ff : 0xcfe0ff);
      hemi.groundColor.set(moon ? 0x1c1c1e : 0x8d7550);
      hemi.intensity = moon ? 0.07 : 0.5;
      sun.color.set(moon ? 0xffffff : 0xffd6a0);
      sun.intensity = moon ? 3.6 : 3.0;
      sun.shadow.radius = moon ? 1 : 3;
      scene.environmentIntensity = moon ? 0.03 : 0.55;
    },
    followSun(target) {
      const texel = (SHADOW_HALF * 2) / sun.shadow.mapSize.x;
      const lz = SUN_DIR;
      const lx = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), lz).normalize();
      const ly = new THREE.Vector3().crossVectors(lz, lx);
      const sx = Math.round(target.dot(lx) / texel) * texel;
      const sy = Math.round(target.dot(ly) / texel) * texel;
      const snapped = lx.multiplyScalar(sx).addScaledVector(ly, sy).addScaledVector(lz, target.dot(lz));
      sun.target.position.copy(snapped);
      sun.position.copy(snapped).addScaledVector(SUN_DIR, 110);
    },
    render(dt) {
      clock += dt;
      sky.material.uniforms.uTime!.value = clock;
      sky.mesh.position.copy(camera.position);

      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
      if (checkCompact) {
        checkCompact = false;
        const gl = renderer.getContext();
        if (gl.getError() !== gl.NO_ERROR) {
          // The compact buffer did not work on this card after all: go back to the usual one, once and for good.
          console.warn('Compact scene buffer failed on this graphics card; using the 16 bit buffer.');
          postOpts = { ...postOpts, compact: false };
          compactOk = false;
          applyQuality();
        }
      }
    },
  };
  void bloom;
  return stage;
}
