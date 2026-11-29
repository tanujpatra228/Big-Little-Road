import { CARS, cloneSpec, type CarRole, type CarSpec } from './cars';

/**
 * The rovers of the Moon. Lunar gravity is 1.62 m/s squared, 1/6.05 of Earth's. A car tuned for Earth is wrong there
 * in three ways: tyre grip and acceleration scale with weight, so everything is slow to start, to stop and to turn;
 * its springs, set for Earth, are far too hard for a car that weighs a sixth as much; and it has no air to push
 * against. So each role has a rover with its own tuning, made from the Earth car by the numbers below, and its own
 * name. The same four roles, so every system (pings, battery, winch, the mixed race) keeps working.
 */
export const LUNAR_GRAVITY = 1.62;
const EARTH_GRAVITY = 9.81;
export const GRAVITY_RATIO = LUNAR_GRAVITY / EARTH_GRAVITY;

export const LUNAR_NAMES: Record<CarRole, string> = {
  scout: 'Lunar Buggy',
  hauler: 'Cargo Rover',
  relay: 'Comms Rover',
  f1: 'Sprint Rover',
};

/** How the Earth spec becomes the rover spec. Every number is a multiplier on the Earth car's. */
export interface LunarTune {
  /** Spring stiffness and the most force a spring may give: they scale with the weight they carry. */
  spring: number;
  /** Damping (compression and relaxation). */
  damping: number;
  /** Tyre grip, along and across: more, to make up for a sixth of the weight pressing the tyre down. */
  grip: number;
  sideGrip: number;
  /** Engine power and brakes. */
  power: number;
  brake: number;
  /** How far the weight sits below the chassis centre: lower is steadier. */
  comDrop: number;
  /** Resistance to spinning. */
  angularDamping: number;
  /** The handling assist: the most a rover can turn per second at full lock, per role, and how hard sideways speed is damped. */
  yawMax: Record<CarRole, number>;
  assistGrip: number;
  /** Per-role changes to the multipliers above (brake, comDrop, power), for the rover that needs them. */
  role?: Partial<Record<CarRole, Partial<Pick<LunarTune, 'brake' | 'comDrop' | 'power' | 'sideGrip'>>>>;
}

export const LUNAR_TUNE: LunarTune = {
  spring: GRAVITY_RATIO,
  damping: 0.5,
  grip: 2,
  sideGrip: 1.4,
  power: 0.6,
  brake: 0.5,
  comDrop: 1.5,
  angularDamping: 1.5,
  yawMax: { scout: 1.0, hauler: 0.75, relay: 0.85, f1: 0.8 },
  assistGrip: 2.5,
  role: {
    scout: { brake: 0.55 },
    hauler: { brake: 0.5, comDrop: 1.8 },
    // The Comms Rover's mast and dish put the weight high: its weight is held low and its brakes are gentle, or it tips.
    relay: { comDrop: 3.2, brake: 0.35 },
  },
};

/** A rover is the Earth car with its tuning changed for the Moon. */
export function lunarSpec(base: CarSpec, tune: LunarTune = LUNAR_TUNE): CarSpec {
  const t = { ...tune, ...(tune.role?.[base.role] ?? {}) };
  const s = cloneSpec(base);
  s.skin = 'lunar';
  s.label = `${LUNAR_NAMES[base.role]} (${base.role === 'f1' ? 'sprint' : base.role === 'scout' ? 'light buggy' : base.role === 'hauler' ? 'cargo' : 'comms'})`;
  s.suspensionStiffness = base.suspensionStiffness * t.spring;
  s.maxSuspensionForce = base.maxSuspensionForce * t.spring;
  s.suspensionCompression = base.suspensionCompression * t.damping;
  s.suspensionRelaxation = base.suspensionRelaxation * t.damping;
  s.frictionSlip = base.frictionSlip * t.grip;
  s.sideFriction = base.sideFriction * t.sideGrip;
  s.enginePower = base.enginePower * t.power;
  s.brakeForce = base.brakeForce * t.brake;
  s.comDrop = base.comDrop * t.comDrop;
  s.angularDamping = base.angularDamping * t.angularDamping;
  s.lunar = { yawMax: tune.yawMax[base.role], grip: tune.assistGrip };
  return s;
}

export const LUNAR_CARS: Record<CarRole, CarSpec> = {
  scout: lunarSpec(CARS.scout),
  hauler: lunarSpec(CARS.hauler),
  relay: lunarSpec(CARS.relay),
  f1: lunarSpec(CARS.f1),
};
