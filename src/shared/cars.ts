import { Surface, type SurfaceAffinity, type SurfaceSpeed } from './surfaces';

export type CarRole = 'scout' | 'hauler' | 'relay' | 'f1';

export interface CarSpec {
  role: CarRole;
  label: string;
  /** How the car is drawn: the ordinary cars, the lunar rovers of the Moon, or the monster trucks of the arena. */
  skin?: 'lunar' | 'monster';
  /**
   * Lunar handling assist. At a sixth of Earth's weight tyres cannot turn a car at game speeds, so a rover is also turned
   * by its steering directly: the yaw rate follows the front wheels up to `yawMax` (rad/s), and sideways speed is
   * damped at `grip` per second, whatever the tyres can hold. Neither pushes through the tyres, so neither rolls the car.
   */
  lunar?: { yawMax: number; grip: number };
  color: number;
  /** Chassis half extents, world units. */
  half: { x: number; y: number; z: number };
  mass: number;
  /** How far below the chassis centre the centre of mass sits. Lower = harder to flip. */
  comDrop: number;
  /** Multiplies the body's inertia (1 if left out). A monster truck's giant tyres sit far from its body. */
  inertiaScale?: number;
  wheelRadius: number;
  wheelBaseHalf: number; // z offset of axles
  trackHalf: number; // x offset of wheels
  suspensionRest: number;
  suspensionTravel: number;
  /** Holds the nose down under nitro (see Vehicle.keepNoseDown). For the light cars that rear up; the long, heavy ones never do. */
  noseGuard?: boolean;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionForce: number;
  frictionSlip: number;
  sideFriction: number;
  /** Total engine force over all wheels at standstill. */
  enginePower: number;
  topSpeed: number;
  reverseTopSpeed: number;
  /** Total brake force. Tyre grip is high, so too much pitches the car over: keep stops above 1 s. */
  brakeForce: number;
  maxSteer: number; // radians
  /** Speed at which steering authority has halved. */
  steerFalloffSpeed: number;
  angularDamping: number;
  surfaces: SurfaceAffinity;
  /** Top-speed fraction per surface. This is the main "how much does this terrain slow me" knob. */
  surfaceSpeed: SurfaceSpeed;
  /** Hop height on flat ground, metres. Never above MAX_JUMP_APEX (tested). */
  jumpApex: number;
  /** Seconds after landing before the next hop. */
  jumpCooldown: number;
  /** Engine force multiplier at full boost. */
  nitroForce: number;
  /** Top-speed multiplier at full boost. Never above MAX_NITRO_TOP (tested). */
  nitroTop: number;
}

export const CARS: Record<CarRole, CarSpec> = {
  scout: {
    role: 'scout',
    label: 'Scout (desert buggy)',
    color: 0xf2a33a,
    half: { x: 0.45, y: 0.22, z: 0.85 },
    mass: 6,
    comDrop: 0.25,
    wheelRadius: 0.32,
    wheelBaseHalf: 0.62,
    trackHalf: 0.55,
    suspensionRest: 0.32,
    suspensionTravel: 0.33,
    noseGuard: true,
    suspensionStiffness: 14,
    suspensionCompression: 2.6,
    suspensionRelaxation: 3.4,
    maxSuspensionForce: 900,
    frictionSlip: 3.2,
    sideFriction: 1.2,
    enginePower: 74.4,
    topSpeed: 28.8,
    reverseTopSpeed: 8,
    brakeForce: 1.8,
    maxSteer: 0.58,
    steerFalloffSpeed: 20,
    angularDamping: 1.2,
    surfaces: {
      [Surface.Sand]: { grip: 1.0, drag: 0.1 }, // light: skims the top
      [Surface.Mud]: { grip: 0.8, drag: 1.4 }, // sinks
      [Surface.Water]: { drag: 1.3 },
      [Surface.Rock]: { grip: 0.85 },
      [Surface.Gravel]: { grip: 1.0, drag: 0.4 }, // skims the stones
    },
    surfaceSpeed: {
      [Surface.Grass]: 1,
      [Surface.Patio]: 1,
      [Surface.Tarmac]: 1,
      [Surface.Dirt]: 1,
      [Surface.Regolith]: 1,
      [Surface.Sand]: 0.8,
      [Surface.Mud]: 1,
      [Surface.Rock]: 1,
      [Surface.Gravel]: 0.9,
      [Surface.Water]: 1,
    },
    jumpApex: 0.55,
    jumpCooldown: 0.8,
    nitroForce: 1.6,
    nitroTop: 1.35,
  },
  hauler: {
    role: 'hauler',
    label: 'Hauler (rock crawler)',
    color: 0x4d8fd1,
    // The biggest of the four: long, wide and tall, on big tyres, so it steps over what stops the others.
    half: { x: 0.72, y: 0.36, z: 1.3 },
    mass: 30,
    comDrop: 0.38,
    wheelRadius: 0.5,
    wheelBaseHalf: 0.92,
    trackHalf: 0.92,
    suspensionRest: 0.44,
    suspensionTravel: 0.44,
    suspensionStiffness: 18,
    suspensionCompression: 3.2,
    suspensionRelaxation: 4.0,
    maxSuspensionForce: 5600,
    frictionSlip: 3.4,
    sideFriction: 1.3,
    enginePower: 509,
    topSpeed: 15,
    reverseTopSpeed: 6,
    brakeForce: 3.3,
    maxSteer: 0.58,
    steerFalloffSpeed: 12,
    angularDamping: 2.0,
    surfaces: {
      [Surface.Sand]: { grip: 0.9, drag: 1.0 }, // heavy: digs in
      [Surface.Mud]: { grip: 1.35, drag: 0.55, traction: 1.35 },
      [Surface.Rock]: { grip: 1.3 },
      [Surface.Water]: { drag: 0.8, traction: 1.3 },
    },
    surfaceSpeed: {
      [Surface.Grass]: 1,
      [Surface.Patio]: 1,
      [Surface.Tarmac]: 1,
      [Surface.Dirt]: 1,
      [Surface.Regolith]: 1,
      [Surface.Sand]: 0.4,
      [Surface.Mud]: 1,
      [Surface.Rock]: 1,
      [Surface.Gravel]: 0.6,
      [Surface.Water]: 1,
    },
    jumpApex: 0.2, // a heavy crawler barely hops: it steps over things instead
    jumpCooldown: 1.2,
    nitroForce: 1.5, // the boost force (power x this) stays where it was: more tips the Hauler's nose up and it loses the drive
    nitroTop: 1.12,
  },
  relay: {
    role: 'relay',
    label: 'Relay (trophy truck)',
    color: 0x5fbf6a,
    half: { x: 0.52, y: 0.26, z: 0.95 },
    mass: 10,
    comDrop: 0.18, // tall mast, so a higher centre of mass
    wheelRadius: 0.36,
    wheelBaseHalf: 0.68,
    trackHalf: 0.62,
    suspensionRest: 0.42,
    suspensionTravel: 0.40,
    noseGuard: true,
    suspensionStiffness: 12,
    suspensionCompression: 2.4,
    suspensionRelaxation: 3.2,
    maxSuspensionForce: 1600,
    frictionSlip: 3.2,
    sideFriction: 1.1,
    enginePower: 120,
    topSpeed: 25,
    reverseTopSpeed: 7,
    brakeForce: 2.4,
    maxSteer: 0.5,
    steerFalloffSpeed: 14, // the Relay's tall cab rolled over at full lock above 13 m/s with more: grip and steering were trimmed
    angularDamping: 1.6,
    surfaces: {
      [Surface.Rock]: { grip: 0.8 },
      [Surface.Sand]: { grip: 1.0 },
    },
    surfaceSpeed: {
      [Surface.Grass]: 1,
      [Surface.Patio]: 1,
      [Surface.Tarmac]: 1,
      [Surface.Dirt]: 1,
      [Surface.Regolith]: 1,
      [Surface.Sand]: 0.5,
      [Surface.Mud]: 1,
      [Surface.Rock]: 1,
      [Surface.Gravel]: 0.65,
      [Surface.Water]: 1,
    },
    jumpApex: 0.45,
    jumpCooldown: 1.2,
    nitroForce: 1.65,
    nitroTop: 1.25,
  },
  f1: {
    role: 'f1',
    label: 'F1 (open-wheel racer)',
    color: 0xd7262e,
    half: { x: 0.34, y: 0.16, z: 1.15 },
    mass: 5,
    comDrop: 0.3,
    wheelRadius: 0.31,
    wheelBaseHalf: 0.85,
    trackHalf: 0.64,
    suspensionRest: 0.24,
    suspensionTravel: 0.24,
    suspensionStiffness: 34,
    suspensionCompression: 4.4,
    suspensionRelaxation: 5.2,
    maxSuspensionForce: 1100,
    frictionSlip: 4.4,
    sideFriction: 1.6,
    enginePower: 125,
    topSpeed: 47.5,
    reverseTopSpeed: 6,
    brakeForce: 2.8,
    maxSteer: 0.46,
    steerFalloffSpeed: 28,
    angularDamping: 1.5,
    // Slicks and a flat floor: the best car on tarmac there is, still fast on grass and dirt, and clumsy in anything soft.
    surfaces: {
      [Surface.Tarmac]: { grip: 1.15 },
      [Surface.Patio]: { grip: 1.05 },
      [Surface.Dirt]: { grip: 0.8, drag: 0.5 },
      [Surface.Grass]: { grip: 0.8, drag: 0.5 },
      [Surface.Rock]: { drag: 0.5 },
      [Surface.Sand]: { grip: 0.6, drag: 1.1 },
      [Surface.Mud]: { grip: 0.55, drag: 1.5 },
      [Surface.Water]: { grip: 0.8, drag: 1.2 },
      [Surface.Gravel]: { grip: 0.65, drag: 0.8 },
    },
    surfaceSpeed: {
      [Surface.Grass]: 1,
      [Surface.Patio]: 1,
      [Surface.Tarmac]: 1,
      [Surface.Dirt]: 0.9,
      [Surface.Regolith]: 0.9,
      [Surface.Sand]: 0.45,
      [Surface.Mud]: 0.35,
      [Surface.Rock]: 1,
      [Surface.Gravel]: 0.6,
      [Surface.Water]: 0.5,
    },
    jumpApex: 0.38, // clear of its own 0.24 m of suspension travel (or one side stays down and it only tips), under the platform wall
    jumpCooldown: 1.2,
    nitroForce: 1.3,
    nitroTop: 1.25,
  },
};

/** Fraction of rest length the suspension is compressed to under the car's own weight, for visuals. */
export const REST_SAG = 0.85;

/** Wheel centre height in chassis space at rest. Visuals and the showcase both use this. */
export function wheelRestY(spec: CarSpec): number {
  return -spec.half.y * 0.4 - spec.suspensionRest * REST_SAG;
}

/**
 * Highest the wheel centre can rise above its rest position: the bump stop. Fender flares and
 * wheel arches are placed above this, so a compressed wheel can never clip through bodywork.
 */
export function maxWheelRise(spec: CarSpec): number {
  return spec.suspensionTravel - (1 - REST_SAG) * spec.suspensionRest;
}

export const CAR_ORDER: CarRole[] = ['scout', 'hauler', 'relay', 'f1'];

export function cloneSpec(spec: CarSpec): CarSpec {
  return JSON.parse(JSON.stringify(spec)) as CarSpec;
}
