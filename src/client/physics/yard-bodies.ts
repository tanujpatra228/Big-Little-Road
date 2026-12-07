import RAPIER from '@dimforge/rapier3d-compat';
import { DIM } from '../../shared/scenery';
import type { Terrain } from '../../shared/terrain';
import { YARD } from '../../shared/yard-layout';
import type { PhysicsWorld } from './world';
import { BALL_R, type SceneryBodies } from '../render/scenery';

/**
 * The backyard's two loose things: the seesaw's plank on its pivot, and a football. Each player's browser runs
 * its own; other players' cars are kinematic bodies here, so they still tip the plank and kick the ball.
 */
export interface YardBodies extends SceneryBodies {
  /** Put the ball back if it has left the yard. Call once a frame. */
  keep(): void;
  /** Everything back where it began: the ball at its spot, the plank level and still. */
  reset(): void;
}

export function createYardBodies(pw: PhysicsWorld, terrain: Terrain): YardBodies {
  const { world } = pw;
  const d = DIM.seesaw;
  const S = YARD.seesaw;
  const pivotY = terrain.heightAt(S.x, S.z) + d.pivotY;
  const yawQ = { x: 0, y: Math.sin(S.yaw / 2), z: 0, w: Math.cos(S.yaw / 2) };
  const anchor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(S.x, pivotY, S.z).setRotation(yawQ));
  // The plank's weight sits a little toward one end, so it rests with that end down: a ramp to drive up.
  const mass = 5;
  const plankDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(S.x, pivotY, S.z)
    .setRotation(yawQ)
    .setCcdEnabled(true)
    .setAngularDamping(0.6)
    .setAdditionalMassProperties(mass, { x: 0, y: 0.2, z: 0.7 }, { x: (mass * 4 * d.half * d.half) / 12, y: (mass * 4 * d.half * d.half) / 12, z: (mass * d.width * d.width) / 12 }, { x: 0, y: 0, z: 0, w: 1 });
  const plank = world.createRigidBody(plankDesc);
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(d.width / 2, d.thick / 2, d.half).setTranslation(0, d.thick / 2 + 0.13, 0).setDensity(0).setFriction(0.9),
    plank,
  );
  const joint = world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), anchor, plank, true) as RAPIER.RevoluteImpulseJoint;
  joint.setLimits(-d.tilt, d.tilt);

  const B = YARD.ball;
  const home = { x: B.x, y: terrain.heightAt(B.x, B.z) + BALL_R + 0.05, z: B.z };
  const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setLinearDamping(0.25).setAngularDamping(0.5).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setMass(1.4).setRestitution(0.62).setFriction(0.6), ball);

  const plankHome = { x: S.x, y: pivotY, z: S.z };
  const stop = (b: RAPIER.RigidBody): void => {
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };
  const putBall = (): void => {
    ball.setTranslation(home, true);
    stop(ball);
  };

  return {
    plank,
    ball,
    reset() {
      putBall();
      plank.setTranslation(plankHome, true);
      plank.setRotation(yawQ, true);
      stop(plank);
    },
    keep() {
      const p = ball.translation();
      const lost = Math.abs(p.x) > 76 || Math.abs(p.z) > 76 || p.y < terrain.heightAt(p.x, p.z) - 3;
      if (!lost) return;
      putBall();
    },
  };
}
