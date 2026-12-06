import * as THREE from 'three';
import { CARS, CAR_ORDER, wheelRestY } from '../../shared/cars';
import { generateTerrain } from '../../shared/terrain';
import { CarMesh } from '../render/car-mesh';
import type { WheelState } from '../physics/vehicle';
import type { Stage } from '../render/stage';
import { buildTerrainMesh } from '../render/terrain-mesh';
import { buildGrass } from '../render/grass';

/**
 * The world behind the Title: the four cars parked in an arc on the backyard patio and the camera drifting round
 * them. No physics and no network, so it is quick to build and light to draw on any machine.
 */
export function runTitleScene(stage: Stage): () => void {
  const terrain = generateTerrain(20260);
  stage.scene.add(buildTerrainMesh(terrain));
  const grass = buildGrass(terrain);
  stage.scene.add(grass.group);
  const groundY = terrain.heightAt(0, 0);

  CAR_ORDER.forEach((role, i) => {
    const spec = CARS[role];
    const car = new CarMesh(spec, 'standard');
    const wheels: WheelState[] = [];
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      wheels.push({ x: sx * spec.trackHalf, y: wheelRestY(spec), z: sz * spec.wheelBaseHalf, steer: i === 0 ? 0.25 : 0, spin: 0, contact: true });
    }
    car.setWheels(wheels);
    car.setLights(true);
    // An arc, noses in, like cars lined up for the start of something.
    const a = ((i - (CAR_ORDER.length - 1) / 2) * 0.55);
    const x = Math.sin(a) * 6;
    const z = -Math.cos(a) * 6 + 6;
    const yaw = a + Math.PI;
    const y = terrain.heightAt(x, z) + spec.wheelRadius - wheels[0]!.y;
    car.setPose({ x, y, z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2) });
    stage.scene.add(car.group);
  });

  const centre = new THREE.Vector3(0, groundY + 0.4, 1.2);
  stage.followSun(centre);
  let angle = 0.5;
  let last = performance.now();
  stage.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    angle += dt * 0.05;
    const d = 10.5 + Math.sin(now / 9000) * 1.2;
    stage.camera.position.set(centre.x + Math.sin(angle) * d, groundY + 2.6 + Math.sin(now / 7000) * 0.4, centre.z + Math.cos(angle) * d);
    stage.camera.lookAt(centre);
    grass.update(now / 1000, stage.camera);
    stage.render(dt);
  });
  const onResize = (): void => stage.resize();
  addEventListener('resize', onResize);
  return () => {
    stage.renderer.setAnimationLoop(null);
    removeEventListener('resize', onResize);
  };
}
