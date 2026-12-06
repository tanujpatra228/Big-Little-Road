import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIM, isTree, type Scenery, type SceneryItem, type SceneryKind } from '../../shared/scenery';
import type { Terrain } from '../../shared/terrain';
import { POOL_WATER_R, YARD } from '../../shared/yard-layout';
import { modelFor } from './scenery-models';
import { Kit, seeded } from './scenery-kit';

/** Where a moving body is, for the parts the physics drives (the seesaw's plank, the football). */
export interface BodyPose {
  translation(): { x: number; y: number; z: number };
  rotation(): { x: number; y: number; z: number; w: number };
}

export interface SceneryBodies {
  plank: BodyPose;
  ball: BodyPose;
}

/** A car near the swings, so it can give them a push. */
export interface Mover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

const solidMat = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
const glowMat = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** A swinging thing: a pendulum about a pivot, pushed by cars that pass under it. */
class Pendulum {
  angle = 0;
  vel = 0;
  readonly pivot = new THREE.Group();
  constructor(
    private readonly length: number,
    /** Which local axis it swings about: 'x' swings along z. */
    private readonly axis: 'x' | 'z',
    private readonly swayPhase: number,
  ) {}

  step(dt: number, time: number, push: number): void {
    const g = 9.81 / this.length;
    const wind = Math.sin(time * 0.7 + this.swayPhase) * 0.04;
    this.vel = Math.max(-3, Math.min(3, this.vel + (-g * Math.sin(this.angle - wind) - this.vel * 0.18) * dt + push));
    this.angle = Math.max(-1.2, Math.min(1.2, this.angle + this.vel * dt));
    if (this.axis === 'x') this.pivot.rotation.x = this.angle;
    else this.pivot.rotation.z = this.angle;
  }
}

/**
 * Draws a map's scenery. Kinds with many copies are instanced, the rest are merged into one mesh, so the whole
 * map costs a couple of dozen draw calls. The backyard's moving parts (swings, seesaw, ball, sprinkler, washing
 * line, the paddling pool's duck) are animated in `update`.
 */
export class SceneryView {
  readonly group = new THREE.Group();
  private readonly pendulums: Array<{ p: Pendulum; seat: THREE.Object3D; axis: 'x' | 'z'; yaw: number }> = [];
  private plank: THREE.Object3D | null = null;
  private ballMesh: THREE.Object3D | null = null;
  private washTop: THREE.Object3D | null = null;
  private duck: THREE.Object3D | null = null;
  private duckY = 0;
  private readonly hidden = new THREE.Vector3(0.001, 0.001, 0.001);
  private readonly unit = new THREE.Vector3(1, 1, 1);
  private readonly noTurn = new THREE.Quaternion();
  private spray: { mesh: THREE.InstancedMesh; bar: THREE.Object3D; base: THREE.Vector3; u: Float32Array; phase: Float32Array } | null = null;
  private readonly tmp = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();
  private time = 0;

  constructor(
    sc: Scenery,
    private readonly terrain: Terrain,
    private readonly bodies: SceneryBodies | null = null,
  ) {
    this.group.name = 'scenery';
    const solid = solidMat();
    const glow = glowMat();
    const byKind = new Map<SceneryKind, SceneryItem[]>();
    for (const it of sc.items) {
      const list = byKind.get(it.kind);
      if (list) list.push(it);
      else byKind.set(it.kind, [it]);
    }
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const matrixOf = (it: SceneryItem, m: THREE.Matrix4): THREE.Matrix4 => m.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.yaw), new THREE.Vector3(it.s, it.s, it.s));
    const tint = new THREE.Color();
    for (const [kind, list] of byKind) {
      const model = modelFor(kind);
      const tinted = isTree(kind) || kind === 'bush' || kind === 'moonrock' || kind === 'haybale';
      if (list.length < 3 && !tinted) continue; // merged below
      for (const [geo, mat, isGlow] of [[model.solid, solid, false], [model.glow, glow, true]] as const) {
        if (!geo) continue;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((it, i) => {
          mesh.setMatrixAt(i, matrixOf(it, this.tmp));
          if (tinted && !isGlow) {
            const t = it.tone;
            if (kind === 'moonrock') tint.setRGB(0.85 + t * 0.25, 0.85 + t * 0.25, 0.86 + t * 0.22);
            else tint.setRGB(0.86 + t * 0.26, 0.9 + (1 - t) * 0.16, 0.84 + t * 0.12);
            mesh.setColorAt(i, tint);
          }
        });
        mesh.castShadow = !isGlow;
        mesh.receiveShadow = !isGlow;
        mesh.computeBoundingSphere();
        mesh.name = `scenery:${kind}${isGlow ? ':glow' : ''}`;
        this.group.add(mesh);
      }
    }
    this.addSingles(sc.items.filter((it) => (byKind.get(it.kind)?.length ?? 0) < 3 && !(isTree(it.kind) || it.kind === 'bush' || it.kind === 'moonrock' || it.kind === 'haybale')), solid, glow);

    if (sc.hose.length) this.buildHose(sc, solid);
    const lamps = sc.items.filter((i) => i.kind === 'lamp');
    if (lamps.length >= 2) this.buildFairyLights(lamps, solid, glow);
    const trees = sc.items.filter((i) => isTree(i.kind));
    if (sc.hose.length) this.buildLeaves(trees);
    for (const it of sc.items) {
      if (it.kind === 'swings') this.buildSwings(it, solid);
      else if (it.kind === 'tiretree') this.buildTireSwing(it, solid);
      else if (it.kind === 'seesawbase') this.buildPlank(it, solid);
      else if (it.kind === 'washline') this.buildWashTop(it, solid);
      else if (it.kind === 'pool') this.buildPoolWater(it, solid);
      else if (it.kind === 'sprinkler') this.buildSpray(it, solid);
    }
    if (bodies) this.buildBall(solid);
  }

  /** The few one-off models, merged into one mesh with their own colours. */
  private addSingles(items: SceneryItem[], solid: THREE.Material, glow: THREE.Material): void {
    const parts: { s: THREE.BufferGeometry[]; g: THREE.BufferGeometry[] } = { s: [], g: [] };
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const it of items) {
      const model = modelFor(it.kind);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.yaw), new THREE.Vector3(it.s, it.s, it.s));
      if (model.solid) parts.s.push(model.solid.clone().applyMatrix4(m));
      if (model.glow) parts.g.push(model.glow.clone().applyMatrix4(m));
    }
    for (const [list, mat, isGlow] of [[parts.s, solid, false], [parts.g, glow, true]] as const) {
      if (!list.length) continue;
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !isGlow;
      mesh.receiveShadow = !isGlow;
      mesh.name = isGlow ? 'scenery:singles:glow' : 'scenery:singles';
      this.group.add(mesh);
    }
  }

  private buildHose(sc: Scenery, solid: THREE.Material): void {
    const pts = sc.hose.map((p) => new THREE.Vector3(p.x, p.y + 0.16, p.z));
    const curve = new THREE.CatmullRomCurve3(pts);
    // Drape it on the ground: resample and follow the terrain closely.
    const fine = curve.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x, this.terrain.heightAt(p.x, p.z) + 0.15, p.z));
    const k = new Kit();
    k.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fine), 160, 0.16, 7, false), 0x3f9a4a);
    const end = fine[fine.length - 1]!;
    k.cyl(0.2, 0.2, 0.5, 0xf2c12e, [end.x, end.y, end.z], [0, 0, Math.PI / 2]);
    const mesh = new THREE.Mesh(k.build().solid!, solid);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'scenery:hose';
    this.group.add(mesh);
  }

  /** Strings of bulbs from lamp to lamp round the patio. */
  private buildFairyLights(lamps: SceneryItem[], solid: THREE.Material, glow: THREE.Material): void {
    const sorted = [...lamps].sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
    const k = new Kit();
    const colours = [0xffd37a, 0xff9e6b, 0xfff1c2, 0x9fe0ff, 0xffb3d1];
    let n = 0;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]!;
      const b = sorted[(i + 1) % sorted.length]!;
      const ya = a.y + 6.95;
      const yb = b.y + 6.95;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const at = (t: number): [number, number, number] => [a.x + (b.x - a.x) * t, ya + (yb - ya) * t - Math.sin(t * Math.PI) * len * 0.07, a.z + (b.z - a.z) * t];
      const steps = 16;
      for (let s = 0; s < steps; s++) k.rod(at(s / steps), at((s + 1) / steps), 0.025, 0x2a2a2e, 4);
      const bulbs = Math.round(len / 1.1);
      for (let s = 1; s < bulbs; s++) {
        const p = at(s / bulbs);
        k.ball(0.11, colours[n++ % colours.length]!, [p[0], p[1] - 0.15, p[2]], [1, 1.3, 1], 0, true);
      }
    }
    const built = k.build();
    if (built.solid) this.group.add(Object.assign(new THREE.Mesh(built.solid, solid), { name: 'scenery:wire' }));
    if (built.glow) this.group.add(Object.assign(new THREE.Mesh(built.glow, glow), { name: 'scenery:bulbs' }));
  }

  /** Fallen leaves under the trees. */
  private buildLeaves(trees: SceneryItem[]): void {
    const per = 70;
    const geo = new THREE.PlaneGeometry(0.34, 0.24).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, mat, trees.length * per);
    const rnd = seeded(41);
    const colours = [0xc8742e, 0xd9a13a, 0xa4482c, 0x8f9a3a, 0xe0b54a].map((c) => new THREE.Color(c));
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let i = 0;
    for (const t of trees) {
      for (let j = 0; j < per; j++) {
        const a = rnd() * Math.PI * 2;
        const d = 1.3 + Math.sqrt(rnd()) * 6.5 * t.s;
        const x = t.x + Math.cos(a) * d;
        const z = t.z + Math.sin(a) * d;
        e.set((rnd() - 0.5) * 0.3, rnd() * 6.3, (rnd() - 0.5) * 0.3);
        this.tmp.compose(new THREE.Vector3(x, this.terrain.heightAt(x, z) + 0.05, z), q.setFromEuler(e), new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(i, this.tmp);
        mesh.setColorAt(i, colours[Math.floor(rnd() * colours.length)]!);
        i++;
      }
    }
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = 'scenery:leaves';
    this.group.add(mesh);
  }

  /** An item's frame as a group, for parts that move. */
  private frameOf(it: SceneryItem): THREE.Group {
    const g = new THREE.Group();
    g.position.set(it.x, it.y, it.z);
    g.rotation.y = it.yaw;
    g.scale.setScalar(it.s);
    this.group.add(g);
    return g;
  }

  private buildSwings(it: SceneryItem, solid: THREE.Material): void {
    const d = DIM.swings;
    const root = this.frameOf(it);
    const len = d.height - d.seatY;
    [-1, 1].forEach((sx, i) => {
      const k = new Kit();
      for (const cx of [-0.55, 0.55]) k.rod([cx, 0, 0], [cx, -len, 0], 0.035, 0x9aa3ad, 4);
      k.box(1.3, 0.14, 0.55, i ? 0xf2c12e : 0x45a35a, [0, -len, 0], [0, 0, 0], 0.06);
      const seat = new THREE.Mesh(k.build().solid!, solid);
      seat.castShadow = true;
      const p = new Pendulum(len, 'x', i * 1.7);
      p.pivot.position.set(sx * d.seatX, d.height, 0);
      p.pivot.add(seat);
      root.add(p.pivot);
      const seatAt = new THREE.Object3D();
      seatAt.position.set(sx * d.seatX, d.seatY, 0);
      root.add(seatAt);
      this.pendulums.push({ p, seat: seatAt, axis: 'x', yaw: it.yaw });
    });
  }

  private buildTireSwing(it: SceneryItem, solid: THREE.Material): void {
    const root = this.frameOf(it);
    const len = 7.2;
    const k = new Kit();
    k.rod([0, 0, 0], [0, -len + 0.8, 0], 0.05, 0xc9b48a, 5);
    k.torus(0.8, 0.3, 0x2a2a2e, [0, -len, 0], [0, 0, 0], Math.PI * 2, 18);
    const tyre = new THREE.Mesh(k.build().solid!, solid);
    tyre.castShadow = true;
    const p = new Pendulum(len, 'z', 0.5);
    p.pivot.position.set(7.3, 9.15, 0);
    p.pivot.add(tyre);
    root.add(p.pivot);
    const seat = new THREE.Object3D();
    seat.position.set(7.3, 9.15 - len, 0);
    root.add(seat);
    this.pendulums.push({ p, seat, axis: 'z', yaw: it.yaw });
  }

  private buildPlank(it: SceneryItem, solid: THREE.Material): void {
    const d = DIM.seesaw;
    const k = new Kit();
    k.box(d.width, d.thick, d.half * 2, 0xd1a46c, [0, d.thick / 2 + 0.13, 0], [0, 0, 0], 0.06);
    for (const s of [-1, 1]) {
      k.box(d.width + 0.02, d.thick + 0.02, 1.2, s > 0 ? 0xd9453b : 0x3d7fd6, [0, d.thick / 2 + 0.13, s * (d.half - 0.6)], [0, 0, 0], 0.06);
      // Handles.
      k.rod([-0.5, d.thick + 0.13, s * (d.half - 1.6)], [-0.5, d.thick + 1.0, s * (d.half - 1.6)], 0.06, 0xf2c12e, 6);
      k.rod([0.5, d.thick + 0.13, s * (d.half - 1.6)], [0.5, d.thick + 1.0, s * (d.half - 1.6)], 0.06, 0xf2c12e, 6);
      k.rod([-0.5, d.thick + 1.0, s * (d.half - 1.6)], [0.5, d.thick + 1.0, s * (d.half - 1.6)], 0.06, 0xf2c12e, 6);
    }
    const mesh = new THREE.Mesh(k.build().solid!, solid);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'scenery:plank';
    // Without physics (the Title), it rests on one end.
    mesh.position.set(it.x, it.y + d.pivotY, it.z);
    mesh.quaternion.setFromEuler(new THREE.Euler(-d.tilt, it.yaw, 0, 'YXZ'));
    this.group.add(mesh);
    this.plank = mesh;
  }

  private buildWashTop(it: SceneryItem, solid: THREE.Material): void {
    const root = this.frameOf(it);
    const top = new THREE.Group();
    top.position.y = DIM.washline.pole - 0.5;
    root.add(top);
    const k = new Kit();
    const arm = DIM.washline.arm;
    const ring = [2.2, 3.6, 5.0];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      k.rod([0, 0, 0], [Math.cos(a) * arm, 0.5, Math.sin(a) * arm], 0.05, 0xb9c0c8, 5);
    }
    const rnd = seeded(12);
    const clothes = [0xd9453b, 0x3d7fd6, 0xf3f0e8, 0xf2c12e, 0x45a35a, 0xf2a7c6, 0x7a5cc4];
    for (const r of ring) {
      const y = (r / arm) * 0.5;
      for (let i = 0; i < 4; i++) {
        const a0 = (i / 4) * Math.PI * 2;
        const a1 = ((i + 1) / 4) * Math.PI * 2;
        const p0: [number, number, number] = [Math.cos(a0) * r, y, Math.sin(a0) * r];
        const p1: [number, number, number] = [Math.cos(a1) * r, y, Math.sin(a1) * r];
        k.rod(p0, p1, 0.015, 0xe8e8e8, 3);
        // Washing pegged along this line.
        if (rnd() < 0.35) continue;
        const t = 0.25 + rnd() * 0.5;
        const cx = p0[0] + (p1[0] - p0[0]) * t;
        const cz = p0[2] + (p1[2] - p0[2]) * t;
        const yaw = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]) + Math.PI / 2;
        const big = rnd() < 0.4;
        const w = big ? 1.6 : 0.9 + rnd() * 0.4;
        const h = big ? 1.9 : 1.0 + rnd() * 0.5;
        k.box(w, h, 0.05, clothes[Math.floor(rnd() * clothes.length)]!, [cx, y - h / 2, cz], [0, yaw, 0], 0.02);
      }
    }
    const mesh = new THREE.Mesh(k.build().solid!, solid);
    mesh.castShadow = true;
    top.add(mesh);
    this.washTop = top;
  }

  private buildPoolWater(it: SceneryItem, solid: THREE.Material): void {
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(POOL_WATER_R + 0.1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6fd0f0, transparent: true, opacity: 0.72, roughness: 0.08 }),
    );
    water.position.set(it.x, it.y + 0.55, it.z);
    water.name = 'scenery:pool-water';
    this.group.add(water);
    const k = new Kit();
    k.ball(0.45, 0xf7d43a, [0, 0, 0], [1.3, 0.8, 1], 1);
    k.ball(0.28, 0xf7d43a, [0, 0.42, 0.35], [1, 1, 1], 1);
    k.cone(0.12, 0.3, 0xf08a2c, [0, 0.38, 0.7], [Math.PI / 2, 0, 0], 6);
    k.ball(0.05, 0x2a2a2e, [0.16, 0.5, 0.5], [1, 1, 1], 0);
    k.ball(0.05, 0x2a2a2e, [-0.16, 0.5, 0.5], [1, 1, 1], 0);
    const duck = new THREE.Mesh(k.build().solid!, solid);
    duck.castShadow = true;
    duck.position.set(it.x + 1.2, it.y + 0.62, it.z - 0.8);
    this.duckY = duck.position.y;
    this.group.add(duck);
    this.duck = duck;
    // A beach ball floating too.
    const ball = new THREE.Mesh(
      (() => {
        const kb = new Kit();
        kb.put(new THREE.SphereGeometry(0.55, 16, 10), (x, _y, z, c) => c.setHex([0xd9453b, 0xf3f0e8, 0x3d7fd6, 0xf3f0e8, 0xf2c12e, 0xf3f0e8][Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 6) % 6]!));
        return kb.build().solid!;
      })(),
      solid,
    );
    ball.position.set(it.x - 1.6, it.y + 0.75, it.z + 1.1);
    ball.castShadow = true;
    this.group.add(ball);
  }

  private buildSpray(it: SceneryItem, solid: THREE.Material): void {
    const root = this.frameOf(it);
    const k = new Kit();
    k.cyl(0.07, 0.07, 1.6, 0xb9c0c8, [0, 0, 0], [0, 0, Math.PI / 2], 6);
    const bar = new THREE.Mesh(k.build().solid!, solid);
    bar.position.y = 0.45;
    root.add(bar);
    const n = 220;
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.06, 5, 4),
      new THREE.MeshBasicMaterial({ color: 0xcdefff, transparent: true, opacity: 0.75, depthWrite: false }),
      n,
    );
    mesh.frustumCulled = false;
    mesh.name = 'scenery:spray';
    const rnd = seeded(3);
    const u = new Float32Array(n);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      u[i] = rnd() * 2 - 1;
      phase[i] = rnd();
    }
    this.group.add(mesh);
    this.spray = { mesh, bar, base: new THREE.Vector3(it.x, it.y + 0.5, it.z), u, phase };
  }

  private buildBall(solid: THREE.Material): void {
    const k = new Kit();
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const p = ico.attributes.position!;
    const centres: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      if (!centres.some((c) => c.distanceTo(v) < 0.01)) centres.push(v);
    }
    const dir = new THREE.Vector3();
    k.put(new THREE.IcosahedronGeometry(BALL_R, 2), (x, y, z, c) => {
      dir.set(x, y, z).normalize();
      c.setHex(centres.some((v) => v.dot(dir) > 0.93) ? 0x2a2a2e : 0xf6f6f2);
    });
    const mesh = new THREE.Mesh(k.build().solid!, solid);
    mesh.castShadow = true;
    mesh.name = 'scenery:ball';
    this.group.add(mesh);
    this.ballMesh = mesh;
  }

  /** `movers` are the cars nearby (the local one at least), so the swings can be pushed. */
  update(dt: number, movers: readonly Mover[] = []): void {
    dt = Math.min(0.05, dt);
    this.time += dt;
    const t = this.time;
    for (const { p, seat, axis, yaw } of this.pendulums) {
      let push = 0;
      seat.getWorldPosition(this.tmpV);
      for (const m of movers) {
        const dx = m.x - this.tmpV.x;
        const dz = m.z - this.tmpV.z;
        if (dx * dx + dz * dz > 2.6 || Math.abs(m.y - this.tmpV.y) > 2.5) continue;
        // A car driving through shoves the seat the way it is going. Swings travel along their own z (a positive
        // angle about x swings toward -z); the tyre travels along its own x (a positive angle about z goes to +x).
        push += axis === 'x' ? -(m.vx * Math.sin(yaw) + m.vz * Math.cos(yaw)) * 0.012 : (m.vx * Math.cos(yaw) - m.vz * Math.sin(yaw)) * 0.012;
      }
      p.step(dt, t, push);
    }
    if (this.plank && this.bodies) {
      const tr = this.bodies.plank.translation();
      const r = this.bodies.plank.rotation();
      this.plank.position.set(tr.x, tr.y, tr.z);
      this.plank.quaternion.set(r.x, r.y, r.z, r.w);
    }
    if (this.ballMesh && this.bodies) {
      const tr = this.bodies.ball.translation();
      const r = this.bodies.ball.rotation();
      this.ballMesh.position.set(tr.x, tr.y, tr.z);
      this.ballMesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    if (this.washTop) this.washTop.rotation.y = t * 0.12 + Math.sin(t * 0.5) * 0.15;
    if (this.duck) {
      this.duck.position.y = this.duckY + Math.sin(t * 2.1) * 0.03;
      this.duck.rotation.y = Math.sin(t * 0.3) * 1.2;
      this.duck.rotation.z = Math.sin(t * 1.7) * 0.06;
    }
    if (this.spray) this.updateSpray(t);
  }

  /** An oscillating sprinkler: a curtain of water that sweeps from side to side. */
  private updateSpray(t: number): void {
    const s = this.spray!;
    const life = 1.5;
    const sweep = (time: number): number => Math.sin(time * 0.9) * 1.05;
    s.bar.rotation.x = sweep(t);
    const g = -9.81;
    for (let i = 0; i < s.u.length; i++) {
      const age = (t + s.phase[i]! * life) % life;
      const a = sweep(t - age);
      const v = 6.2;
      const vy = Math.cos(a) * v;
      const vz = Math.sin(a) * v;
      const x = s.base.x + s.u[i]! * (0.7 + age * 1.1);
      const y = s.base.y + vy * age + 0.5 * g * age * age;
      const z = s.base.z + vz * age;
      const ground = this.terrain.heightAt(x, z);
      this.tmpV.set(x, Math.max(ground + 0.02, y), z);
      this.tmp.compose(this.tmpV, this.noTurn, y < ground ? this.hidden : this.unit);
      s.mesh.setMatrixAt(i, this.tmp);
    }
    s.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const BALL_R = 0.85;

/** The yard's football starts here. */
export const BALL_HOME = YARD.ball;
