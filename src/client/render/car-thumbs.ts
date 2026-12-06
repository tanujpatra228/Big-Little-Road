import * as THREE from 'three';
import { CAR_ORDER, wheelRestY, type CarRole, type CarSpec } from '../../shared/cars';
import type { WheelState } from '../physics/vehicle';
import { CarMesh } from './car-mesh';

/** Picture size in pixels. The car bar shows them small, so this is sharp on a high-density screen. */
export const THUMB = { w: 132, h: 96 } as const;

/** Looking at the car from the front-right and above, like a toy on a shelf. */
const VIEW = new THREE.Vector3(0.95, 0.55, 1.25).normalize();
const FOV = 26;

/**
 * One small picture of each car, drawn from the same 3D model that is driven, on a see-through background.
 * Made once at load with a short-lived renderer of its own (so the game's renderer and its settings are never
 * touched), and returned as image addresses. Returns nothing for a car it could not draw (no WebGL): the car bar
 * then shows a plain colour.
 */
export function renderCarThumbs(specs: Readonly<Record<CarRole, CarSpec>>): Partial<Record<CarRole, string>> {
  const out: Partial<Record<CarRole, string>> = {};
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB.w, THUMB.h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x8d7550, 1.4));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(FOV, THUMB.w / THUMB.h, 0.1, 100);

    for (const role of CAR_ORDER) {
      const spec = specs[role];
      const car = new CarMesh(spec, 'standard');
      const wheels: WheelState[] = [];
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        wheels.push({ x: sx * spec.trackHalf, y: wheelRestY(spec), z: sz * spec.wheelBaseHalf, steer: 0, spin: 0, contact: true });
      }
      car.setWheels(wheels);
      car.setPose({ x: 0, y: spec.wheelRadius - wheels[0]!.y, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
      scene.add(car.group);
      // Frame the whole car: far enough that its bounding sphere fits the narrower side of the picture.
      const sphere = new THREE.Box3().setFromObject(car.group).getBoundingSphere(new THREE.Sphere());
      const half = (THREE.MathUtils.degToRad(FOV) / 2) * Math.min(1, THUMB.w / THUMB.h);
      camera.position.copy(sphere.center).addScaledVector(VIEW, (sphere.radius / Math.sin(half)) * 1.02);
      camera.lookAt(sphere.center);
      renderer.render(scene, camera);
      out[role] = canvas.toDataURL('image/png');
      scene.remove(car.group);
      car.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
      });
    }
  } catch {
    /* no WebGL for a second context: the bar falls back to colours */
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  return out;
}
