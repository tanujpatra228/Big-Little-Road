import * as THREE from 'three';
import { DIM, type SceneryKind } from '../../shared/scenery';
import { Kit, bands, seeded, stripes } from './scenery-kit';

/** The toy-box palette. */
const C = {
  bark: 0x6b4a32,
  barkDark: 0x553a27,
  leaf: 0x5f9a3a,
  leafDark: 0x4a8030,
  leafLight: 0x86b84a,
  pine: 0x2f6b3a,
  birchBark: 0xece6da,
  wood: 0xb8834e,
  woodDark: 0x8a5d34,
  woodLight: 0xd1a46c,
  red: 0xd9453b,
  blue: 0x3d7fd6,
  yellow: 0xf2c12e,
  green: 0x45a35a,
  orange: 0xf08a2c,
  white: 0xf3f0e8,
  black: 0x2a2a2e,
  grey: 0x8c9096,
  greyDark: 0x5e6268,
  metal: 0xb9c0c8,
  soil: 0x5a3d28,
  stone: 0xa9a49a,
  skin: 0xf0c7a0,
  sand: 0xe6cf98,
  water: 0x7fc8e8,
  glass: 0x9fd0e6,
  lamp: 0xffd37a,
  gold: 0xd7a53a,
  hay: 0xd9b25a,
} as const;

type Model = { solid: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null };

/** A leafy crown: a cluster of faceted blobs. */
function crown(k: Kit, cx: number, cy: number, cz: number, r: number, seed: number, colours: readonly number[], squash = 0.85): void {
  const rnd = seeded(seed);
  const n = 6;
  k.ball(r * 0.85, colours[0]!, [cx, cy, cz], [1, squash, 1]);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const d = r * (0.5 + rnd() * 0.25);
    const rr = r * (0.48 + rnd() * 0.2);
    k.ball(rr, colours[i % colours.length]!, [cx + Math.cos(a) * d, cy + (rnd() - 0.3) * r * 0.5, cz + Math.sin(a) * d], [1, squash, 1]);
  }
}

function oak(k: Kit, branch: boolean): void {
  k.cyl(0.62, 1.0, 9.5, C.bark, [0, 4.75, 0], [0, 0, 0], 9);
  k.cyl(1.0, 1.35, 0.8, C.barkDark, [0, 0.3, 0], [0, 0, 0], 9); // the flare at the roots
  k.rod([0, 7, 0], [-3.2, 10.5, 1.2], 0.35, C.bark);
  k.rod([0, 7.5, 0], [2.4, 10.8, -2], 0.32, C.bark);
  if (branch) {
    // A long low branch out along +x, for the tyre swing.
    k.rod([0, 8.2, 0], [7.3, 9.6, 0], 0.4, C.bark);
    k.ball(0.45, C.bark, [7.3, 9.6, 0], [1, 1, 1], 0);
  }
  crown(k, 0, 12.5, 0, 6.2, 11, [C.leaf, C.leafDark, C.leafLight]);
}

const MODELS: Partial<Record<SceneryKind, () => Model>> = {
  oak: () => {
    const k = new Kit();
    oak(k, false);
    return k.build();
  },
  tiretree: () => {
    const k = new Kit();
    oak(k, true);
    return k.build();
  },
  apple: () => {
    const k = new Kit();
    k.cyl(0.4, 0.6, 5, C.bark, [0, 2.5, 0], [0, 0, 0], 8);
    k.rod([0, 3.8, 0], [1.8, 5.6, 0.6], 0.22, C.bark);
    crown(k, 0, 6.6, 0, 3.6, 5, [C.leafDark, C.leaf]);
    const rnd = seeded(77);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const y = 5.4 + rnd() * 2.6;
      const r = 3.0 + rnd() * 0.5;
      k.ball(0.22, C.red, [Math.cos(a) * r, y, Math.sin(a) * r], [1, 1, 1], 0);
    }
    return k.build();
  },
  pine: () => {
    const k = new Kit();
    k.cyl(0.4, 0.55, 4, C.barkDark, [0, 2, 0], [0, 0, 0], 8);
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const r = 4.4 - i * 0.95;
      k.cone(r, 4.4 - i * 0.3, i % 2 ? C.pine : 0x2a5f34, [0, 4.3 + i * 2.6, 0], [0, i * 0.4, 0], 9);
    }
    return k.build();
  },
  birch: () => {
    const k = new Kit();
    k.cyl(0.3, 0.42, 11, C.birchBark, [0, 5.5, 0], [0, 0, 0], 8);
    const rnd = seeded(9);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2;
      const y = 0.8 + rnd() * 9.5;
      const r = 0.42 - (y / 11) * 0.12;
      k.box(0.32, 0.1, 0.06, C.black, [Math.cos(a) * r, y, Math.sin(a) * r], [0, -a + Math.PI / 2, 0], 0);
    }
    crown(k, 0, 11.5, 0, 3.4, 3, [C.leafLight, 0x9cc35a, C.leaf], 1.25);
    return k.build();
  },
  bush: () => {
    const k = new Kit();
    crown(k, 0, 1.0, 0, 1.45, 21, [C.leafDark, C.leaf, 0x3f7a2c], 0.8);
    const rnd = seeded(4);
    for (let i = 0; i < 7; i++) {
      const a = rnd() * Math.PI * 2;
      k.ball(0.14, i % 2 ? 0xf2a7c6 : C.white, [Math.cos(a) * 1.35, 0.9 + rnd() * 0.9, Math.sin(a) * 1.35], [1, 1, 1], 0);
    }
    return k.build();
  },
  lamp: () => {
    const k = new Kit();
    k.cyl(0.32, 0.4, 0.5, C.black, [0, 0.25, 0], [0, 0, 0], 8);
    k.cyl(0.13, 0.15, 5.8, C.black, [0, 3.2, 0], [0, 0, 0], 8);
    k.box(0.75, 0.12, 0.75, C.black, [0, 6.1, 0], [0, 0, 0], 0.03);
    for (const [x, z] of [[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]] as const) k.rod([x, 6.1, z], [x, 7.0, z], 0.04, C.black, 4);
    k.box(0.55, 0.75, 0.55, C.lamp, [0, 6.55, 0], [0, 0, 0], 0.03, true);
    k.cone(0.62, 0.45, C.black, [0, 7.22, 0], [0, Math.PI / 4, 0], 4);
    return k.build();
  },
  pathlight: () => {
    const k = new Kit();
    k.cyl(0.09, 0.11, 0.85, C.greyDark, [0, 0.42, 0], [0, 0, 0], 6);
    k.cyl(0.2, 0.2, 0.22, C.lamp, [0, 0.95, 0], [0, 0, 0], 8, true);
    k.cone(0.27, 0.18, C.greyDark, [0, 1.15, 0], [0, 0, 0], 8);
    return k.build();
  },
  stone: () => {
    const k = new Kit();
    k.put(new THREE.CylinderGeometry(0.85, 0.9, 0.16, 7), C.stone, [0, 0.03, 0], [0, 0, 0], [1.15, 1, 0.9]);
    return k.build();
  },
  slide: () => {
    const k = new Kit();
    const d = DIM.slide;
    const a = Math.atan2(d.height, d.run);
    const len = Math.hypot(d.height, d.run);
    const nY = Math.cos(a);
    const nZ = -Math.sin(a);
    k.box(d.half * 2, 0.2, len, C.yellow, [0, d.height / 2 - nY * 0.1, -nZ * 0.1], [-a, 0, 0], 0.08);
    for (const sx of [-1, 1]) k.box(0.22, 0.6, len, C.red, [sx * (d.half + 0.12), d.height / 2 + nY * 0.25, nZ * 0.25], [-a, 0, 0], 0.1);
    const dz = d.run / 2 + d.deck / 2;
    k.box(d.half * 2 + 0.4, 0.3, d.deck, C.blue, [0, d.height - 0.15, dz], [0, 0, 0], 0.08);
    for (const sx of [-1, 1]) {
      k.box(0.2, 0.9, d.deck, C.red, [sx * (d.half + 0.12), d.height + 0.45, dz], [0, 0, 0], 0.08);
      for (const z of [d.run / 2 + 0.15, d.run / 2 + d.deck - 0.15]) k.cyl(0.14, 0.14, d.height - 0.3, C.blue, [sx * (d.half + 0.05), (d.height - 0.3) / 2, z], [0, 0, 0], 8);
    }
    // The ladder.
    const top = d.run / 2 + d.deck;
    for (const sx of [-1, 1]) k.rod([sx * (d.half - 0.1), d.height, top], [sx * (d.half - 0.1), 0, top + 1.4], 0.09, C.green, 6);
    for (let i = 1; i < 7; i++) {
      const t = i / 7;
      k.rod([-(d.half - 0.1), d.height * (1 - t), top + 1.4 * t], [d.half - 0.1, d.height * (1 - t), top + 1.4 * t], 0.06, C.green, 6);
    }
    return k.build();
  },
  swings: () => {
    const k = new Kit();
    const d = DIM.swings;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) k.rod([sx * d.half, 0, sz * d.spread], [sx * d.half, d.height, 0], 0.18, C.blue, 8);
      k.rod([sx * d.half, 2.2, -d.spread * 0.7], [sx * d.half, 2.2, d.spread * 0.7], 0.1, C.blue, 6);
    }
    k.cyl(0.2, 0.2, d.half * 2 + 0.6, C.red, [0, d.height, 0], [0, 0, Math.PI / 2], 10);
    return k.build();
  },
  sandpit: () => {
    const k = new Kit();
    const d = DIM.sandpit;
    for (const s of [-1, 1]) {
      k.box(d.half * 2 + d.beam, d.beamH, d.beam, C.wood, [0, d.beamH / 2 - 0.02, s * d.half], [0, 0, 0], 0.08);
      k.box(d.beam, d.beamH, d.half * 2 + d.beam, C.woodLight, [s * d.half, d.beamH / 2 - 0.02, 0], [0, 0, 0], 0.08);
    }
    // Corner seats.
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      k.box(1.6, 0.12, 0.7, C.woodDark, [x * (d.half - 0.45), d.beamH + 0.04, z * (d.half - 0.45)], [0, Math.PI / 4 * (x * z), 0], 0.04);
    }
    // A spade stuck in the sand, and a little rake.
    k.rod([-3, 0, 2.6], [-3.3, 1.6, 3.1], 0.06, C.yellow);
    k.box(0.5, 0.6, 0.08, C.blue, [-2.95, 0.15, 2.55], [-0.3, 0.3, 0], 0.04);
    k.rod([2.6, 0.12, 2.0], [3.6, 0.12, 3.4], 0.05, C.red);
    k.box(0.7, 0.08, 0.15, C.red, [2.55, 0.12, 1.95], [0, -0.62, 0], 0.03);
    return k.build();
  },
  bucket: () => {
    const k = new Kit();
    k.cyl(0.48, 0.38, 0.62, C.red, [0, 0.31, 0], [0, 0, 0], 12);
    k.torus(0.48, 0.04, C.red, [0, 0.62, 0], [Math.PI / 2, 0, 0], Math.PI * 2, 16);
    k.torus(0.45, 0.025, C.yellow, [0, 0.6, 0], [0, 0, 0], Math.PI, 12);
    return k.build();
  },
  castle: () => {
    const k = new Kit();
    k.cyl(1.2, 1.3, 0.8, C.sand, [0, 0.4, 0], [0, 0, 0], 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(a) * 0.95;
      const z = Math.sin(a) * 0.95;
      k.cyl(0.32, 0.36, 1.25, C.sand, [x, 0.62, z], [0, 0, 0], 8);
      k.cone(0.38, 0.45, 0xd8bd82, [x, 1.47, z], [0, 0, 0], 8);
    }
    k.cyl(0.45, 0.55, 1.4, C.sand, [0, 0.9, 0], [0, 0, 0], 10);
    k.rod([0, 1.6, 0], [0, 2.5, 0], 0.03, C.woodDark, 4);
    k.box(0.4, 0.25, 0.03, C.red, [0.2, 2.35, 0], [0, 0, 0], 0);
    return k.build();
  },
  pool: () => {
    const k = new Kit();
    const d = DIM.pool;
    k.cyl(d.r, d.r, 0.08, 0x9fd8ef, [0, 0.04, 0], [0, 0, 0], 32);
    k.put(new THREE.TorusGeometry(d.r, d.tube, 10, 40), stripes(C.blue, 0x5aa6e8, 16), [0, d.tube, 0], [Math.PI / 2, 0, 0]);
    k.torus(d.r, 0.2, C.yellow, [0, d.tube * 2 + 0.05, 0], [Math.PI / 2, 0, 0], Math.PI * 2, 40);
    return k.build();
  },
  seesawbase: () => {
    const k = new Kit();
    const d = DIM.seesaw;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) k.rod([sx * (d.width / 2 + 0.3), 0, sz * 1.2], [sx * (d.width / 2 + 0.3), d.pivotY, 0], 0.13, C.red, 6);
    }
    k.cyl(0.12, 0.12, d.width + 0.9, C.metal, [0, d.pivotY, 0], [0, 0, Math.PI / 2], 8);
    // Old tyres half-sunk under each end, where the plank lands.
    for (const sz of [-1, 1]) k.torus(0.6, 0.22, C.black, [0, 0.08, sz * (d.half - 0.7)], [Math.PI / 2, 0, 0], Math.PI * 2, 14);
    return k.build();
  },
  washline: () => {
    const k = new Kit();
    k.cyl(0.11, 0.13, DIM.washline.pole, C.metal, [0, DIM.washline.pole / 2, 0], [0, 0, 0], 8);
    k.cyl(0.25, 0.3, 0.3, C.greyDark, [0, 0.15, 0], [0, 0, 0], 8);
    k.box(0.4, 0.5, 0.25, C.blue, [0.3, 1.0, 0], [0, 0, 0], 0.05); // a peg bag
    return k.build();
  },
  picnic: () => {
    const k = new Kit();
    const d = DIM.picnic;
    for (let i = -1; i <= 1; i++) k.box(d.half * 2, 0.22, d.topW * 0.62, i ? C.wood : C.woodLight, [0, d.topY, i * d.topW * 0.66], [0, 0, 0], 0.06);
    for (const sz of [-1, 1]) k.box(d.half * 2, 0.18, d.benchW * 2, C.wood, [0, d.benchY, sz * d.benchZ], [0, 0, 0], 0.06);
    const lean = Math.atan2(d.benchZ + 0.4 - 0.5, d.topY);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) k.box(0.22, d.topY / Math.cos(lean), 0.28, C.woodDark, [sx * d.legX, d.topY / 2, sz * (0.5 + (d.benchZ + 0.4 - 0.5) / 2)], [sz * -lean, 0, 0], 0.05);
      k.box(0.2, 0.2, d.benchZ * 2 + 0.8, C.woodDark, [sx * d.legX, d.benchY - 0.18, 0], [0, 0, 0], 0.05);
    }
    // A chequered cloth and a jug of juice.
    k.put(new THREE.BoxGeometry(2.6, 0.04, 2.4), (x, _y, z, c) => c.setHex((Math.floor(x / 0.4) + Math.floor(z / 0.4)) % 2 ? C.red : C.white), [0.3, d.topY + 0.13, 0]);
    k.cyl(0.2, 0.22, 0.6, 0xf2a03d, [-1.6, d.topY + 0.42, 0.3], [0, 0, 0], 10);
    k.cyl(0.13, 0.13, 0.3, C.white, [0.9, d.topY + 0.27, -0.4], [0, 0, 0], 8);
    k.cyl(0.13, 0.13, 0.3, C.blue, [-0.6, d.topY + 0.27, 0.6], [0, 0, 0], 8);
    return k.build();
  },
  goal: () => {
    const k = new Kit();
    const d = DIM.goal;
    const net = 0xe8ecef;
    for (const sx of [-1, 1]) {
      k.cyl(0.14, 0.14, d.height, C.white, [sx * d.half, d.height / 2, 0], [0, 0, 0], 8);
      k.rod([sx * d.half, d.height, 0], [sx * d.half, 1.8, -d.depth], 0.07, C.white);
      k.rod([sx * d.half, 1.8, -d.depth], [sx * d.half, 0.05, -d.depth], 0.07, C.white);
      k.rod([sx * d.half, 0.05, 0], [sx * d.half, 0.05, -d.depth], 0.07, C.white);
    }
    k.cyl(0.13, 0.13, d.half * 2 + 0.2, C.white, [0, d.height, 0], [0, 0, Math.PI / 2], 8);
    k.rod([-d.half, 1.8, -d.depth], [d.half, 1.8, -d.depth], 0.07, C.white);
    k.rod([-d.half, 0.05, -d.depth], [d.half, 0.05, -d.depth], 0.07, C.white);
    // The net: a lattice of thin cords.
    for (let i = 1; i < 10; i++) {
      const x = -d.half + (i / 10) * d.half * 2;
      k.rod([x, 0.05, -d.depth], [x, 1.8, -d.depth], 0.025, net, 4);
      k.rod([x, 1.8, -d.depth], [x, d.height, 0], 0.025, net, 4);
    }
    for (let j = 1; j < 5; j++) {
      const y = (j / 5) * 1.8;
      k.rod([-d.half, y, -d.depth], [d.half, y, -d.depth], 0.025, net, 4);
      const t = j / 5;
      k.rod([-d.half, 1.8 + (d.height - 1.8) * t, -d.depth * (1 - t)], [d.half, 1.8 + (d.height - 1.8) * t, -d.depth * (1 - t)], 0.025, net, 4);
      for (const sx of [-1, 1]) k.rod([sx * d.half, y, 0], [sx * d.half, y, -d.depth], 0.025, net, 4);
    }
    return k.build();
  },
  shed: () => {
    const k = new Kit();
    const d = DIM.shed;
    k.box(d.hx * 2, d.wall, d.hz * 2, 0x7d9a7a, [0, d.wall / 2, 0], [0, 0, 0], 0.08);
    // Planks: a few darker stripes.
    for (let i = -3; i <= 3; i++) k.box(0.08, d.wall - 0.2, d.hz * 2 + 0.06, 0x6c8a69, [i * 1.4, d.wall / 2, 0], [0, 0, 0], 0);
    k.box(2.2, 3.8, 0.15, 0x56442f, [-1.6, 1.9, d.hz + 0.05], [0, 0, 0], 0.04); // the door
    k.ball(0.12, C.gold, [-0.75, 1.9, d.hz + 0.15], [1, 1, 1], 0);
    k.box(2.0, 1.4, 0.12, C.glass, [2.2, 3.0, d.hz + 0.05], [0, 0, 0], 0.02);
    k.box(2.3, 0.15, 0.2, C.white, [2.2, 2.25, d.hz + 0.1], [0, 0, 0], 0.03);
    k.box(0.12, 1.4, 0.16, C.white, [2.2, 3.0, d.hz + 0.1], [0, 0, 0], 0);
    k.box(1.8, 0.4, 0.5, 0x9b5a3a, [2.2, 2.0, d.hz + 0.35], [0, 0, 0], 0.05); // a window box
    for (let i = 0; i < 5; i++) k.ball(0.18, i % 2 ? 0xf2a7c6 : C.yellow, [1.5 + i * 0.35, 2.3, d.hz + 0.4], [1, 1, 1], 0);
    roof(k, d.hx, d.hz, d.wall, d.ridge, 0.6, 0x7a3b2e, 0x7d9a7a);
    return k.build();
  },
  barn: () => {
    const k = new Kit();
    const d = DIM.barn;
    k.box(d.hx * 2, d.wall, d.hz * 2, 0xb23a2e, [0, d.wall / 2, 0], [0, 0, 0], 0.1);
    k.box(6, 5.5, 0.2, 0x8d2b22, [0, 2.75, d.hz + 0.06], [0, 0, 0], 0.04);
    k.rod([-2.9, 0.1, d.hz + 0.2], [2.9, 5.4, d.hz + 0.2], 0.14, C.white, 4);
    k.rod([2.9, 0.1, d.hz + 0.2], [-2.9, 5.4, d.hz + 0.2], 0.14, C.white, 4);
    k.box(6.2, 0.3, 0.3, C.white, [0, 5.55, d.hz + 0.15], [0, 0, 0], 0.05);
    k.box(2.2, 2, 0.2, 0x5c1e18, [0, 8.6, d.hz + 0.1], [0, 0, 0], 0.04); // the hay loft door
    roof(k, d.hx, d.hz, d.wall, d.ridge, 0.6, 0x4b4f55, 0xb23a2e);
    return k.build();
  },
  kennel: () => {
    const k = new Kit();
    const d = DIM.kennel;
    k.box(d.hx * 2, d.wall, d.hz * 2, 0xc0533f, [0, d.wall / 2, 0], [0, 0, 0], 0.06);
    k.put(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 14, 1, false, -Math.PI / 2, Math.PI), C.black, [0, 0.9, d.hz + 0.02], [Math.PI / 2, 0, 0]);
    k.box(1.2, 0.9, 0.2, C.black, [0, 0.45, d.hz + 0.02], [0, 0, 0], 0);
    roof(k, d.hx, d.hz, d.wall, d.ridge, 0.3, 0x3f5d8a, 0xc0533f);
    // The bowl, a bone, and the dog asleep in front.
    k.cyl(0.38, 0.3, 0.22, C.red, [1.6, 0.11, d.hz + 1.2], [0, 0, 0], 12);
    k.rod([-1.4, 0.08, d.hz + 1.7], [-0.9, 0.08, d.hz + 1.9], 0.07, C.white);
    for (const [x, z] of [[-1.4, d.hz + 1.7], [-0.9, d.hz + 1.9]] as const) k.ball(0.1, C.white, [x, 0.1, z], [1, 1, 1], 0);
    const dog = 0xa56b3a;
    k.put(new THREE.CapsuleGeometry(0.42, 1.2, 4, 10), dog, [0.2, 0.42, d.hz + 1.1], [Math.PI / 2, 0.3, 0]);
    k.ball(0.38, dog, [-0.1, 0.45, d.hz + 1.95], [1, 0.9, 1.1], 1);
    k.ball(0.2, 0xd7b08a, [-0.15, 0.36, d.hz + 2.3], [1, 0.8, 1], 1);
    k.ball(0.07, C.black, [-0.17, 0.42, d.hz + 2.48], [1, 1, 1], 0);
    for (const sx of [-1, 1]) k.box(0.18, 0.4, 0.3, 0x6b4223, [-0.1 + sx * 0.3, 0.55, d.hz + 1.85], [0, 0, sx * 0.5], 0.05);
    k.rod([0.45, 0.35, d.hz + 0.35], [1.0, 0.25, d.hz - 0.2], 0.07, dog);
    return k.build();
  },
  bed: () => {
    const k = new Kit();
    const d = DIM.bed;
    for (const s of [-1, 1]) {
      k.box(d.hx * 2 + 0.3, d.h, 0.3, C.woodDark, [0, d.h / 2, s * d.hz], [0, 0, 0], 0.05);
      k.box(0.3, d.h, d.hz * 2, C.woodDark, [s * d.hx, d.h / 2, 0], [0, 0, 0], 0.05);
    }
    k.box(d.hx * 2 - 0.1, 0.1, d.hz * 2 - 0.1, C.soil, [0, d.h - 0.12, 0], [0, 0, 0], 0);
    for (let i = 0; i < 6; i++) k.ball(0.4, i % 2 ? 0x6fae4a : 0x8cc35e, [-3.6 + i * 0.85, d.h + 0.2, -0.65], [1, 0.75, 1], 1);
    for (let i = 0; i < 4; i++) {
      const x = -3.2 + i * 2.1;
      k.rod([x, d.h, 0.6], [x, d.h + 2.2, 0.6], 0.04, C.woodLight, 4);
      k.ball(0.4, C.leafDark, [x, d.h + 1.2, 0.6], [0.8, 1.6, 0.8], 1);
      k.ball(0.14, C.red, [x + 0.25, d.h + 1.0, 0.85], [1, 1, 1], 0);
      k.ball(0.12, C.red, [x - 0.2, d.h + 1.5, 0.8], [1, 1, 1], 0);
    }
    return k.build();
  },
  gnome: () => {
    const k = new Kit();
    k.box(0.3, 0.16, 0.42, C.black, [-0.15, 0.08, 0.06], [0, 0, 0], 0.05);
    k.box(0.3, 0.16, 0.42, C.black, [0.15, 0.08, 0.06], [0, 0, 0], 0.05);
    k.cone(0.45, 1.0, C.blue, [0, 0.66, 0], [0, 0, 0], 10);
    k.torus(0.32, 0.06, C.black, [0, 0.55, 0], [Math.PI / 2, 0, 0], Math.PI * 2, 12);
    k.ball(0.27, C.skin, [0, 1.25, 0], [1, 1, 1], 1);
    k.ball(0.08, 0xe58a7a, [0, 1.25, 0.27], [1, 1, 1], 0);
    k.cone(0.24, 0.55, C.white, [0, 0.95, 0.12], [Math.PI, 0, 0], 8);
    k.cone(0.3, 0.8, C.red, [0, 1.75, -0.04], [-0.15, 0, 0], 10);
    return k.build();
  },
  birdbath: () => {
    const k = new Kit();
    k.cyl(0.55, 0.65, 0.25, C.stone, [0, 0.12, 0], [0, 0, 0], 10);
    k.cyl(0.25, 0.4, 1.8, C.stone, [0, 1.1, 0], [0, 0, 0], 10);
    k.cyl(1.3, 0.55, 0.38, C.stone, [0, 2.15, 0], [0, 0, 0], 16);
    k.cyl(1.12, 1.12, 0.04, C.water, [0, 2.32, 0], [0, 0, 0], 16);
    // A robin on the rim.
    k.ball(0.17, 0x6b5442, [1.05, 2.48, 0], [1.3, 1, 1], 1);
    k.ball(0.12, 0xe2633a, [1.12, 2.47, 0.0], [0.9, 1, 1.05], 1);
    k.ball(0.11, 0x6b5442, [0.86, 2.62, 0], [1, 1, 1], 1);
    k.cone(0.04, 0.12, C.orange, [0.74, 2.62, 0], [0, 0, Math.PI / 2], 4);
    return k.build();
  },
  reel: () => {
    const k = new Kit();
    for (const sx of [-1, 1]) {
      k.torus(0.5, 0.12, C.black, [sx * 0.85, 0.55, 0], [0, Math.PI / 2, 0], Math.PI * 2, 16);
      k.rod([sx * 0.75, 0.55, 0], [sx * 0.6, 1.9, -0.55], 0.06, C.metal);
    }
    k.cyl(0.6, 0.6, 1.3, C.green, [0, 0.75, 0], [0, 0, Math.PI / 2], 14);
    for (let i = 0; i < 5; i++) k.torus(0.62, 0.06, 0x3a8a4c, [-0.5 + i * 0.25, 0.75, 0], [0, Math.PI / 2, 0], Math.PI * 2, 16);
    k.rod([-0.6, 1.9, -0.55], [0.6, 1.9, -0.55], 0.07, C.yellow);
    return k.build();
  },
  sprinkler: () => {
    const k = new Kit();
    k.box(0.9, 0.16, 0.4, C.yellow, [0, 0.08, 0], [0, 0, 0], 0.05);
    k.cyl(0.08, 0.08, 0.4, C.metal, [0, 0.25, 0], [0, 0, 0], 6);
    return k.build();
  },
  wheelbarrow: () => {
    const k = new Kit();
    k.box(1.5, 0.6, 1.9, C.green, [0, 0.95, 0.1], [0, 0, 0], 0.15);
    k.box(1.3, 0.2, 1.7, C.soil, [0, 1.2, 0.1], [0, 0, 0], 0.08);
    k.torus(0.42, 0.13, C.black, [0, 0.45, 1.4], [0, Math.PI / 2, 0], Math.PI * 2, 14);
    for (const sx of [-1, 1]) {
      k.rod([sx * 0.55, 0.7, 1.4], [sx * 0.7, 1.0, -1.7], 0.06, C.greyDark);
      k.rod([sx * 0.55, 0.7, -0.7], [sx * 0.55, 0, -0.8], 0.06, C.greyDark);
    }
    return k.build();
  },
  trike: () => {
    const k = new Kit();
    k.torus(0.5, 0.1, C.black, [0, 0.55, 0.75], [0, Math.PI / 2, 0], Math.PI * 2, 14);
    for (const sx of [-1, 1]) k.torus(0.32, 0.09, C.black, [sx * 0.55, 0.36, -0.6], [0, Math.PI / 2, 0], Math.PI * 2, 12);
    k.rod([0, 0.55, 0.75], [0, 1.2, 0.45], 0.06, C.red);
    k.rod([0, 1.0, 0.5], [0, 0.6, -0.6], 0.08, C.red);
    k.rod([-0.55, 0.36, -0.6], [0.55, 0.36, -0.6], 0.06, C.red);
    k.rod([-0.45, 1.25, 0.45], [0.45, 1.25, 0.45], 0.05, C.metal);
    k.box(0.45, 0.12, 0.55, C.black, [0, 0.85, -0.35], [0, 0, 0], 0.05);
    for (const sx of [-1, 1]) k.ball(0.08, C.white, [sx * 0.5, 1.25, 0.45], [1, 1, 1], 0);
    return k.build();
  },
  can: () => {
    const k = new Kit();
    k.cyl(0.35, 0.38, 0.62, C.green, [0, 0.31, 0], [0, 0, 0], 12);
    k.rod([0, 0.25, 0.3], [0, 0.75, 0.95], 0.05, C.green);
    k.cone(0.12, 0.16, C.green, [0, 0.79, 1.0], [-0.9, 0, 0], 8);
    k.torus(0.28, 0.04, C.green, [0, 0.62, -0.05], [0, Math.PI / 2, 0], Math.PI, 10);
    return k.build();
  },
  haybale: () => {
    const k = new Kit();
    k.cyl(1.5, 1.5, 2.4, C.hay, [0, 1.5, 0], [Math.PI / 2, 0, 0], 16);
    for (const s of [-1, 1]) for (const r of [0.5, 1.0]) k.torus(r, 0.06, 0xb89040, [0, 1.5, s * 1.2], [0, 0, 0], Math.PI * 2, 16);
    return k.build();
  },
  tyres: () => {
    const k = new Kit();
    for (let i = 0; i < 3; i++) k.torus(0.78, 0.34, i === 2 ? C.white : C.black, [0, 0.3 + i * 0.5, 0], [Math.PI / 2, 0, 0], Math.PI * 2, 18);
    return k.build();
  },
  grandstand: () => {
    const k = new Kit();
    const d = DIM.grandstand;
    const rnd = seeded(31);
    const shirts = [C.red, C.blue, C.yellow, C.green, C.white, C.orange, 0x9b59b6, 0x2c3e50];
    for (let i = 0; i < d.tiers; i++) {
      const h = (i + 1) * d.step;
      k.box(d.half * 2, h, d.tread, 0xb9b4aa, [0, h / 2, -i * d.tread - d.tread / 2], [0, 0, 0], 0.04);
      k.box(d.half * 2 - 0.4, 0.25, 0.5, i % 2 ? C.blue : 0x2f63ad, [0, h + 0.12, -i * d.tread - d.tread * 0.6], [0, 0, 0], 0.05);
      // Fans.
      for (let x = -d.half + 1; x < d.half - 0.5; x += 1.1) {
        if (rnd() < 0.3) continue;
        const px = x + (rnd() - 0.5) * 0.3;
        const pz = -i * d.tread - d.tread * 0.55;
        k.box(0.55, 0.7, 0.4, shirts[Math.floor(rnd() * shirts.length)]!, [px, h + 0.6, pz], [0, 0, 0], 0.1);
        k.ball(0.22, C.skin, [px, h + 1.15, pz], [1, 1, 1], 0);
      }
    }
    const back = -d.tiers * d.tread;
    k.box(d.half * 2, d.tiers * d.step + 1.2, 0.3, 0x8f8a80, [0, (d.tiers * d.step + 1.2) / 2, back - 0.1], [0, 0, 0], 0.04);
    k.box(d.half * 2, 1, 0.15, C.white, [0, 0.5, 0.05], [0, 0, 0], 0.03);
    for (const sx of [-1, 1]) for (const z of [0.3, back + 0.3]) k.cyl(0.22, 0.25, d.roof, C.white, [sx * d.half, d.roof / 2, z], [0, 0, 0], 8);
    k.box(d.half * 2 + 1, 0.3, -back + 2, C.red, [0, d.roof + 0.2, back / 2 + 0.6], [0.06, 0, 0], 0.08);
    return k.build();
  },
  floodlight: () => {
    const k = new Kit();
    const H = 22;
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.rod([x * 0.9, 0, z * 0.9], [x * 0.35, H, z * 0.35], 0.09, C.metal, 5);
    for (let i = 0; i < 7; i++) {
      const y = 1.5 + i * 3;
      const r = 0.9 - (y / H) * 0.55;
      k.rod([-r, y, -r], [r, y + 3, r], 0.04, C.metal, 4);
      k.rod([r, y, -r], [-r, y + 3, r], 0.04, C.metal, 4);
    }
    k.box(4, 2.4, 0.5, C.greyDark, [0, H + 1, 0], [0.3, 0, 0], 0.05);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) k.box(1.05, 0.9, 0.12, 0xfff4d6, [-1.3 + i * 1.3, H + 0.55 + j * 1.0, 0.3 - j * 0.3], [0.3, 0, 0], 0.02, true);
    return k.build();
  },
  tent: () => {
    const k = new Kit();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.1, 0.1, 3.4, C.white, [sx * 3.1, 1.7, sz * 3.1], [0, 0, 0], 6);
    k.put(new THREE.ConeGeometry(4.6, 2.4, 8, 1, true), stripes(C.red, C.white, 8), [0, 4.6, 0]);
    k.put(new THREE.CylinderGeometry(4.6, 4.6, 0.6, 8, 1, true), stripes(C.red, C.white, 8), [0, 3.2, 0]);
    k.box(3, 0.9, 1.2, C.white, [0, 0.45, 0], [0, 0, 0], 0.05);
    return k.build();
  },
  windsock: () => {
    const k = new Kit();
    k.cyl(0.1, 0.13, 7, C.white, [0, 3.5, 0], [0, 0, 0], 6);
    k.torus(0.5, 0.05, C.metal, [0, 6.8, 0.5], [0, 0, 0], Math.PI * 2, 12);
    k.put(new THREE.CylinderGeometry(0.5, 0.22, 3, 12, 5, true), bands(C.orange, C.white, 0.6, -1.5), [0, 6.5, 1.95], [Math.PI / 2 + 0.25, 0, 0]);
    return k.build();
  },
  lander: () => {
    const k = new Kit();
    k.put(new THREE.CylinderGeometry(2.3, 2.3, 2.2, 8), (x, y, z, c) => c.setHex(Math.abs(Math.atan2(z, x) * 4 / Math.PI % 1) < 0.5 ? C.gold : 0xb98a2e), [0, 2.6, 0], [0, Math.PI / 8, 0]);
    k.box(3.2, 0.25, 3.2, C.greyDark, [0, 3.75, 0], [0, Math.PI / 4, 0], 0.05);
    k.cone(1.0, 1.1, C.greyDark, [0, 1.15, 0], [0, 0, 0], 12);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const fx = Math.cos(a) * 3.6;
      const fz = Math.sin(a) * 3.6;
      k.rod([Math.cos(a) * 1.9, 3.2, Math.sin(a) * 1.9], [fx, 0.35, fz], 0.14, C.gold, 6);
      k.rod([Math.cos(a) * 2.0, 1.7, Math.sin(a) * 2.0], [fx * 0.85, 0.9, fz * 0.85], 0.07, C.metal, 5);
      k.cyl(0.65, 0.7, 0.18, C.metal, [fx, 0.15, fz], [0, 0, 0], 12);
    }
    // The ladder down the front leg.
    const a = Math.PI / 4;
    for (let i = 0; i < 7; i++) {
      const t = i / 7;
      const r = 2.1 + t * 1.3;
      const y = 3.1 - t * 2.6;
      k.rod([Math.cos(a) * r - 0.35, y, Math.sin(a) * r + 0.35], [Math.cos(a) * r + 0.35, y, Math.sin(a) * r - 0.35], 0.04, C.metal, 4);
    }
    return k.build();
  },
  flag: () => {
    const k = new Kit();
    k.cyl(0.05, 0.06, 6, C.metal, [0, 3, 0], [0, 0, 0], 6);
    k.rod([0, 5.9, 0], [2.4, 5.9, 0], 0.035, C.metal, 4);
    k.put(new THREE.BoxGeometry(2.4, 1.5, 0.03), (x, y, _z, c) => {
      if (Math.hypot(x - 1.2, y - 5.15) < 0.45) c.setHex(C.orange);
      else c.setHex(C.white);
    }, [1.2, 5.15, 0]);
    return k.build();
  },
  dish: () => {
    const k = new Kit();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.rod([Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8], [0, 3.2, 0], 0.09, C.metal, 5);
    }
    k.cyl(0.25, 0.3, 4, C.white, [0, 2, 0], [0, 0, 0], 8);
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const r = (i / 8) * 3.2;
      pts.push(new THREE.Vector2(r, r * r * 0.12));
    }
    k.put(new THREE.LatheGeometry(pts, 20), C.white, [0, 4.4, 0.4], [-0.75, 0, 0]);
    k.rod([0, 4.6, 0.6], [0, 6.6, 2.4], 0.05, C.metal, 4);
    k.cone(0.2, 0.4, C.greyDark, [0, 6.65, 2.45], [-0.75, 0, 0], 8);
    return k.build();
  },
  solar: () => {
    const k = new Kit();
    for (const sx of [-1, 1]) k.cyl(0.12, 0.15, 1.7, C.metal, [sx * 3, 0.85, 0], [0, 0, 0], 6);
    k.box(8.1, 0.12, 2.9, C.metal, [0, 1.9, 0], [-0.45, 0, 0], 0.03);
    k.put(new THREE.BoxGeometry(7.9, 0.05, 2.7), (x, _y, z, c) => c.setHex((Math.abs((x / 0.66) % 1) < 0.08 || Math.abs((z / 0.68) % 1) < 0.08) ? 0x9aa6b8 : 0x223a6b), [0, 1.98, 0.04], [-0.45, 0, 0]);
    return k.build();
  },
  habitat: () => {
    const k = new Kit();
    k.put(new THREE.CylinderGeometry(2.6, 2.6, 10, 18), bands(0xe9e9e4, 0xd6d6cf, 2.5, -5), [0, 3, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) k.put(new THREE.SphereGeometry(2.6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xd6d6cf, [0, 3, s * 5], [s * Math.PI / 2, 0, 0], [1, 0.45, 1]);
    for (const s of [-1, 1]) for (const z of [-3, 3]) k.box(0.3, 1.2, 0.3, C.greyDark, [s * 1.6, 0.6, z], [0, 0, 0], 0.03);
    for (let i = -1; i <= 1; i++) k.box(0.15, 0.6, 0.9, 0xffd98a, [2.58, 3.5, i * 2.5], [0, 0, 0], 0.03, true);
    k.box(0.2, 1.8, 1.2, C.greyDark, [-2.6, 2.7, 0], [0, 0, 0], 0.05);
    k.rod([0, 5.5, -2], [0, 7.2, -2], 0.05, C.metal, 4);
    k.ball(0.12, C.red, [0, 7.25, -2], [1, 1, 1], 0, true);
    return k.build();
  },
  moonrock: () => {
    const k = new Kit();
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const p = geo.attributes.position!;
    const rnd = seeded(5);
    const bumps = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      let f = bumps.get(key);
      if (f === undefined) {
        f = 0.78 + rnd() * 0.4;
        bumps.set(key, f);
      }
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.75, p.getZ(i) * f);
    }
    geo.computeVertexNormals();
    k.put(geo, 0x8a8781, [0, 0.35, 0]);
    return k.build();
  },
};

/** A gable roof: two pitched slabs and the triangles at each end. */
function roof(k: Kit, hx: number, hz: number, wall: number, ridge: number, over: number, colour: number, gableColour: number): void {
  const run = hz + over;
  const rise = ridge - wall;
  const a = Math.atan2(rise, run);
  const len = Math.hypot(run, rise);
  for (const s of [-1, 1]) k.box(hx * 2 + over * 2, 0.28, len, colour, [0, wall + rise / 2 + 0.1, (s * run) / 2], [s * a, 0, 0], 0.06);
  for (const s of [-1, 1]) k.gable(hz * 2, rise, 0.2, gableColour, [s * (hx - 0.1), wall, 0], [0, Math.PI / 2, 0]);
}

const cache = new Map<SceneryKind, Model>();

/** The model for a kind, built once. */
export function modelFor(kind: SceneryKind): Model {
  let m = cache.get(kind);
  if (!m) {
    m = MODELS[kind]?.() ?? { solid: null, glow: null };
    cache.set(kind, m);
  }
  return m;
}
