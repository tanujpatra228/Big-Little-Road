import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lineTurn } from '../src/client/render/race-gates';

/** The way a start line's width points on the ground, built the way race-gates.ts builds the mesh. */
function widthOnGround(dx: number, dz: number): THREE.Vector3 {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.4));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = lineTurn(dx, dz);
  line.updateMatrixWorld(true);
  return new THREE.Vector3(1, 0, 0).transformDirection(line.matrixWorld);
}

describe('the start line lies across the road, whichever way the road runs', () => {
  for (let deg = 0; deg < 360; deg += 15) {
    it(`a road heading ${deg} degrees`, () => {
      const a = (deg * Math.PI) / 180;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const w = widthOnGround(dx, dz);
      expect(Math.abs(w.x * dx + w.z * dz)).toBeLessThan(1e-9); // across, not along
      expect(Math.abs(w.y)).toBeLessThan(1e-9); // flat on the ground
    });
  }
});
