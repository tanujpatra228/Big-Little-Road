/**
 * Keeping the nose down under nitro. A fast car that boosts at speed squats on its rear springs and lifts its front
 * wheels: a wheelie nobody asked for. While the nitro is running, at speed, with all four wheels on the ground, the
 * nose-up pitch past `WHEELIE_FREE` is pulled back down, hard enough to hold the nose near that angle without
 * touching the speed. Everything else (a standing start, a ramp, an obstacle, a landing, a car crawling over a rock)
 * is left to the physics. Pure, so the numbers are tested without a browser.
 */
/** The pull only works above this fraction of the car's top speed. */
export const WHEELIE_FROM = 0.3;
/** Nose-up pitch left alone, radians (3 degrees). */
export const WHEELIE_FREE = (3 * Math.PI) / 180;
/** Pull back per radian of pitch past the free angle, rad/s^2. */
export const WHEELIE_GAIN = 600;
/** Extra pull per rad/s of nose-up rotation, 1/s. */
export const WHEELIE_DAMP = 30;
/** The most it pulls, rad/s^2: a stabiliser, not a catapult. */
export const WHEELIE_MAX = 300;

/**
 * The angular acceleration to apply to the nose-up pitch rate (rad/s^2, zero or negative), given the nose-up pitch
 * angle (radians) and rate (rad/s).
 */
export function wheelieBrake(pitch: number, rate: number): number {
  if (pitch <= WHEELIE_FREE) return 0;
  return -Math.min(WHEELIE_MAX, WHEELIE_GAIN * (pitch - WHEELIE_FREE) + WHEELIE_DAMP * Math.max(0, rate));
}
