/**
 * Where the backyard's play things stand. Plain numbers with no imports, because the terrain reads them too:
 * the ground is levelled under each one (a pad), the sandpit is sand and the paddling pool is water.
 *
 * Yaw follows the rest of the game: 0 faces +z, and an item's own +z is its front.
 */

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

const s = (x: number, z: number, yaw = 0): Spot => ({ x, z, yaw });

export const YARD = {
  /** Climbs toward -x, so a car runs up it from the open lawn and flies off the top toward the fence. */
  slide: s(-44, -4, -Math.PI / 2),
  swings: s(-60, 11, 0),
  tireTree: s(-67, -19),
  sandpit: s(-11, 27, 0.15),
  pool: s(11, 23),
  /** The plank lies along x. */
  seesaw: s(-6, -46, Math.PI / 2),
  washLine: s(5, -58),
  picnic: s(56, -20, 0.3),
  /** The mouth faces -x, back toward the patio. */
  goal: s(67, 4, -Math.PI / 2),
  ball: s(55, 4),
  /** The door faces the middle of the yard. */
  shed: s(-63, 63, (3 * Math.PI) / 4),
  kennel: s(-30, 52, 2.62),
  hoseReel: s(-13, -8, 0.9),
  sprinkler: s(-30, -6),
  birdBath: s(-31, 4),
} as const;

export const SANDPIT_HALF = 5.5;
export const POOL_R = 4.2;
/** The water inside the pool's ring. */
export const POOL_WATER_R = POOL_R - 0.4;

export interface Pad {
  x: number;
  z: number;
  /** Fully level inside this radius, blending back to the lawn over `feather`. */
  r: number;
  /** Raised (or lowered) this much from the lawn's own height at the centre. */
  h: number;
  feather: number;
}

const pad = (p: Spot, r: number, h: number, feather = 3.5): Pad => ({ x: p.x, z: p.z, r, h, feather });

/** Level ground under the things that need it. Kept clear of every mission spot (see the scenery tests). */
export const YARD_PADS: readonly Pad[] = [
  pad({ x: -47, z: -4, yaw: 0 }, 7, 0, 4),
  pad(YARD.swings, 6.5, 0),
  pad(YARD.sandpit, 7, 0),
  pad(YARD.pool, 5, 0),
  pad(YARD.seesaw, 7, 0),
  pad(YARD.picnic, 4, 0),
  pad(YARD.goal, 4, 0),
  pad(YARD.shed, 7, 0),
  pad(YARD.kennel, 2.8, 0),
];

/** True inside the sandpit's frame (sand to drive in). */
export function inSandpit(x: number, z: number, inset = 0.3): boolean {
  const p = YARD.sandpit;
  const dx = x - p.x;
  const dz = z - p.z;
  const c = Math.cos(p.yaw);
  const sn = Math.sin(p.yaw);
  const lx = dx * c - dz * sn;
  const lz = dx * sn + dz * c;
  const h = SANDPIT_HALF - inset;
  return Math.abs(lx) < h && Math.abs(lz) < h;
}

export function inPool(x: number, z: number): boolean {
  return Math.hypot(x - YARD.pool.x, z - YARD.pool.z) < POOL_WATER_R;
}

/** The garden hose, from the reel at the patio's edge across the lawn to the sprinkler. */
export const HOSE: ReadonlyArray<{ x: number; z: number }> = [
  { x: -13.6, z: -7.4 },
  { x: -15.5, z: -4.8 },
  { x: -18.5, z: -3.2 },
  { x: -21.5, z: -5.6 },
  { x: -23.2, z: -9.4 },
  { x: -25.8, z: -10.6 },
  { x: -28.3, z: -8.6 },
  { x: -29.6, z: -6.4 },
];
