import * as THREE from 'three';
import { CARS } from '../../shared/cars';
import type { Terrain } from '../../shared/terrain';
import { buildCar, type CarModel } from './car-builder';

export interface StrandedCarLook {
  /** Body colour. */
  body: number;
  /** The blinking lamp and beam while it needs help. */
  alarm: number;
  /** Once it is helped. */
  ok: number;
}

/** Dead Signal's lost car: grey, with a red alarm until the Relay charges it. */
export const LOST_CAR: StrandedCarLook = { body: 0x7a7f89, alarm: 0xff3b30, ok: 0x57d36b };
/** Mud Bog Rescue's bot: muddy yellow, with an amber hazard light. */
export const MUD_BOT: StrandedCarLook = { body: 0xc9a23a, alarm: 0xffa21a, ok: 0x57d36b };

/** How tall the beam over a stranded car stands, so a crew can spot it across the yard. */
const BEAM = 7;

/**
 * A small car in trouble, sitting in the yard: the lost car for Dead Signal, the stuck bot for Mud Bog Rescue. A
 * tall beam and a blinking lamp show where it is; both turn green once it is helped. It can be moved (the bot is
 * towed) and sunk into mud.
 */
export class DeadCar {
  private readonly model: CarModel;
  private readonly lamp: THREE.Mesh;
  private readonly lampMat: THREE.MeshBasicMaterial;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private alive = false;
  private time = 0;
  readonly group = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    private readonly terrain: Terrain,
    at: { x: number; z: number },
    private readonly look: StrandedCarLook = LOST_CAR,
  ) {
    this.lampMat = new THREE.MeshBasicMaterial({ color: look.alarm, toneMapped: false, fog: false });
    this.ringMat = new THREE.MeshBasicMaterial({ color: look.alarm, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.model = buildCar(CARS.scout, 'rescue', look.body);
    this.group.add(this.model.group);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), this.lampMat);
    this.lamp.position.y = BEAM + 0.3;
    this.group.add(this.lamp);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, BEAM, 8, 1, true).translate(0, BEAM / 2, 0), this.ringMat);
    beam.position.y = 0.4;
    this.group.add(beam);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.9, 40).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.15;
    this.group.add(this.ring);
    this.group.visible = false;
    scene.add(this.group);
    this.moveTo(at.x, at.z, 2.2);
    this.setAlive(false);
  }

  /** Puts it at (x, z) on the ground as it is now, facing `yaw`, sunk `sink` metres into mud. */
  moveTo(x: number, z: number, yaw: number, sink = 0, tilt = 0): void {
    this.group.position.set(x, this.terrain.heightAt(x, z), z);
    this.model.group.position.set(0, 0.5 - sink, 0);
    this.model.group.rotation.set(tilt, yaw, tilt * 0.6, 'YXZ');
  }

  get visible(): boolean {
    return this.group.visible;
  }

  show(on: boolean): void {
    this.group.visible = on;
  }

  setAlive(alive: boolean): void {
    this.alive = alive;
    const color = alive ? this.look.ok : this.look.alarm;
    this.lampMat.color.setHex(color);
    this.ringMat.color.setHex(color);
    this.model.battery?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'emissive' in m) {
        m.color.setHex(alive ? this.look.ok : 0x3a3d44);
        m.emissive.setHex(alive ? this.look.ok : 0x000000);
        m.emissiveIntensity = alive ? 1.2 : 0;
      }
    });
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.time += dt;
    const blink = this.alive ? 0.6 + 0.4 * Math.sin(this.time * 8) : Math.sin(this.time * 2.2) > 0.2 ? 1 : 0.15;
    this.lamp.scale.setScalar(0.6 + blink * 0.6);
    this.ringMat.opacity = 0.2 + 0.3 * blink;
  }
}
