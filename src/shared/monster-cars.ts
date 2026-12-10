import { CARS, cloneSpec, type CarRole, type CarSpec } from './cars';
import { REST_SAG } from './cars';
import { MAX_JUMP_APEX } from './jump';
import { Surface, type SurfaceAffinity } from './surfaces';

/**
 * The monster trucks of the Monster Arena. The same four roles as the RC cars, so pings, battery, winch, the mixed race
 * and the car bar keep working, each rebuilt as a monster truck: the body on giant tyres, long-travel shocks, a wider
 * stance, and paddle tyres that bite into mud. Every number comes from the Earth car by the table below; Earth specs
 * are never changed.
 *
 * Why it does not roll: lifting a body onto tall wheels lifts its weight, and a high weight rolls a car in a turn. The
 * stance widens by `track`, and the centre of mass is held down by exactly the height the wheels and shocks added, so it
 * sits where the RC car's did: the truck looks tall and drives planted.
 */
export const MONSTER_NAMES: Record<CarRole, string> = {
  scout: 'Mud Pup',
  hauler: 'Big Rumble',
  relay: 'Sky Mast',
  f1: 'Redline',
};

const KINDS: Record<CarRole, string> = {
  scout: 'monster buggy',
  hauler: 'monster crawler',
  relay: 'monster truck',
  f1: 'monster racer',
};

/** How the Earth spec becomes the monster truck. Every number is a multiplier on the Earth car's. */
export interface MonsterTune {
  wheel: number;
  track: number;
  wheelBase: number;
  rest: number;
  travel: number;
  spring: number;
  damping: number;
  mass: number;
  power: number;
  brake: number;
  top: number;
  jump: number;
  angularDamping: number;
  /** Body inertia: the giant tyres sit far out, and without it the wide stance on a light body shook itself over. */
  inertia: number;
}

export const MONSTER_TUNE: MonsterTune = {
  wheel: 1.75,
  track: 1.4,
  wheelBase: 1.2,
  rest: 1.5,
  travel: 1.7,
  spring: 0.85,
  damping: 1.15,
  mass: 1.4,
  power: 1.55,
  brake: 1.4,
  top: 0.92,
  jump: 1.35,
  angularDamping: 1.15,
  inertia: 2.5,
};

/**
 * Paddle tyres: mud and water barely slow a monster truck, and it keeps most of its drive in them. Sand and gravel are
 * kinder too. Grass and dirt hold a little better than an RC car's tyres. The F1's slicks are gone: a monster racer is
 * still quickest on tarmac, but it no longer drowns in mud.
 */
const PADDLES: SurfaceAffinity = {
  [Surface.Mud]: { grip: 1.55, drag: 0.22, traction: 1.55 },
  [Surface.Water]: { grip: 1.4, drag: 0.45, traction: 1.6 },
  [Surface.Sand]: { grip: 1.3, drag: 0.5, traction: 1.2 },
  [Surface.Gravel]: { grip: 1.2, drag: 0.6 },
  [Surface.Dirt]: { grip: 1.1 },
  [Surface.Grass]: { grip: 1.05 },
};

/** A monster truck is the Earth car on giant tyres and long shocks, with the weight held low and paddles for the mud. */
export function monsterSpec(base: CarSpec, t: MonsterTune = MONSTER_TUNE): CarSpec {
  const s = cloneSpec(base);
  s.skin = 'monster';
  s.label = `${MONSTER_NAMES[base.role]} (${KINDS[base.role]})`;
  s.wheelRadius = base.wheelRadius * t.wheel;
  // The tyres must clear each other front to back and stand outside the body.
  s.wheelBaseHalf = Math.max(base.wheelBaseHalf * t.wheelBase, s.wheelRadius * 1.12);
  s.trackHalf = Math.max(base.trackHalf * t.track, base.half.x + s.wheelRadius * 0.55);
  s.suspensionRest = base.suspensionRest * t.rest;
  s.suspensionTravel = base.suspensionTravel * t.travel;
  s.suspensionStiffness = base.suspensionStiffness * t.spring;
  s.suspensionCompression = base.suspensionCompression * t.damping;
  s.suspensionRelaxation = base.suspensionRelaxation * t.damping;
  s.mass = base.mass * t.mass;
  s.maxSuspensionForce = base.maxSuspensionForce * t.mass * 2;
  s.enginePower = base.enginePower * t.power;
  s.brakeForce = base.brakeForce * t.brake;
  s.topSpeed = base.topSpeed * t.top;
  s.angularDamping = base.angularDamping * t.angularDamping;
  s.inertiaScale = (base.inertiaScale ?? 1) * t.inertia;
  // The weight stays where the RC car's was above the ground, however tall the truck now stands.
  const lift = s.wheelRadius - base.wheelRadius + (s.suspensionRest - base.suspensionRest) * REST_SAG;
  s.comDrop = base.comDrop + lift;
  s.surfaces = { ...base.surfaces, ...PADDLES };
  if (base.role === 'f1') {
    // The racer is far quicker than the rest: with full paddle grip on dirt it rolled in a hard turn at speed.
    s.surfaces[Surface.Tarmac] = { grip: 1.1 };
    s.surfaces[Surface.Dirt] = { grip: 0.85, drag: 0.3 };
    s.surfaces[Surface.Grass] = { grip: 0.85, drag: 0.3 };
  }
  s.surfaceSpeed = {
    ...base.surfaceSpeed,
    // Mud still costs a little: it should feel like mud, not like tarmac.
    [Surface.Mud]: base.role === 'f1' ? 0.7 : 0.9,
    [Surface.Water]: 1,
    [Surface.Dirt]: base.role === 'f1' ? 0.9 : 1,
    [Surface.Regolith]: 1,
    [Surface.Sand]: Math.max(base.surfaceSpeed[Surface.Sand], 0.8),
    [Surface.Gravel]: Math.max(base.surfaceSpeed[Surface.Gravel], 0.85),
  };
  s.jumpApex = Math.min(MAX_JUMP_APEX, base.jumpApex * t.jump);
  return s;
}

export const MONSTER_CARS: Record<CarRole, CarSpec> = {
  scout: monsterSpec(CARS.scout),
  hauler: monsterSpec(CARS.hauler),
  relay: monsterSpec(CARS.relay),
  f1: monsterSpec(CARS.f1),
};
