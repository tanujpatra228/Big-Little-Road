import * as THREE from 'three';
import { CARS, CAR_ORDER, wheelRestY, type CarRole } from '../../shared/cars';
import { generateTerrain } from '../../shared/terrain';
import { CarMesh } from '../render/car-mesh';
import type { WheelState } from '../physics/vehicle';
import type { Stage } from '../render/stage';
import { buildTerrainMesh } from '../render/terrain-mesh';
import { buildGrass } from '../render/grass';
import { sceneryFor } from '../../shared/scenery';
import { BACKYARD } from '../../shared/maps';
import { SceneryView } from '../render/scenery';

/**
 * The world behind the Title: the four cars parked in an arc on the backyard patio and the camera drifting round
 * them. No physics and no network, so it is quick to build and light to draw on any machine.
 */
export interface TitleScene {
  /** Turn the camera to one car (the car select screen), or back to all four with null. */
  focus(role: CarRole | null): void;
}

export function runTitleScene(stage: Stage): TitleScene {
  const terrain = generateTerrain(20260);
  stage.scene.add(buildTerrainMesh(terrain));
  const scenery = sceneryFor(BACKYARD, terrain);
  const view = new SceneryView(scenery, terrain);
  stage.scene.add(view.group);
  const grass = buildGrass(terrain, scenery.clearings);
  stage.scene.add(grass.group);
  const groundY = terrain.heightAt(0, 0);
  const spots = new Map<CarRole, { at: THREE.Vector3; a: number }>();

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
    spots.set(role, { at: new THREE.Vector3(x, y + 0.2, z), a });
    car.setPose({ x, y, z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2) });
    stage.scene.add(car.group);
  });

  const home = new THREE.Vector3(0, groundY + 0.4, 1.2);
  const centre = home.clone();
  let target = home;
  let dist = 10.5;
  let wantDist = 10.5;
  /** How far below the car the camera aims, so a chosen car sits in the top of the screen, above the menu. */
  let drop = 0;
  let wantDrop = 0;
  const aim = new THREE.Vector3();
  stage.followSun(centre);
  let angle = 0.5;
  /** Where the camera should come round to, or null to keep drifting. */
  let wantAngle: number | null = null;
  let last = performance.now();
  stage.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (wantAngle === null) angle += dt * 0.05;
    else {
      wantAngle += dt * 0.03;
      const diff = Math.atan2(Math.sin(wantAngle - angle), Math.cos(wantAngle - angle));
      angle += diff * (1 - Math.exp(-dt * 2.5));
    }
    // Ease towards the chosen car (or back to the line-up): a quick turn, not a cut.
    const k = 1 - Math.exp(-dt * 2.5);
    centre.lerp(target, k);
    dist += (wantDist - dist) * k;
    drop += (wantDrop - drop) * k;
    const d = dist + Math.sin(now / 9000) * dist * 0.11;
    stage.camera.position.set(centre.x + Math.sin(angle) * d, groundY + 0.6 + d * 0.19 + Math.sin(now / 7000) * 0.4, centre.z + Math.cos(angle) * d);
    stage.camera.lookAt(aim.set(centre.x, centre.y - drop, centre.z));
    grass.update(now / 1000, stage.camera);
    view.update(dt);
    stage.render(dt);
  });
  addEventListener('resize', () => stage.resize());
  return {
    focus(role) {
      const spot = role ? spots.get(role) : undefined;
      target = spot?.at ?? home;
      wantDist = spot ? 4.6 : 10.5;
      wantDrop = spot ? 1.1 : 0;
      // From outside the arc, so no other car is in the way, out past the end of the line-up for the outer cars.
      wantAngle = spot ? Math.PI - 1.5 * spot.a : null;
    },
  };
}
