/**
 * Rivals on the real physics, off screen: a race of driven cars round a built track, for the tests and for tuning.
 * The same loop the game runs (read the car, ask the driver, step the car), with the room's reset to the last gate
 * stood in for by a reset onto the path.
 */
import { CARS, type CarRole, type CarSpec } from '../src/shared/cars';
import { generateTerrain } from '../src/shared/terrain';
import { mapById } from '../src/shared/maps';
import { startPath, trackById } from '../src/shared/tracks';
import { LUNAR_CARS } from '../src/shared/lunar-cars';
import { createPhysicsWorld, FIXED_DT } from '../src/client/physics/world';
import { Vehicle } from '../src/client/physics/vehicle';
import { BRAVE_A_LAT, RivalDriver, type Persona } from '../src/shared/rival-driver';
import { gridSlot, raceById } from '../src/shared/races';

export interface SimCar {
  role: CarRole;
  persona: Persona;
}

export interface SimResult {
  /** Seconds for the laps, per car, or null when it did not finish in time. */
  times: Array<number | null>;
  resets: number[];
  /** Worst distance from the centreline, per car, metres. */
  maxOff: number[];
  /** Lap times (s) per car. */
  laps: number[][];
}

export function raceSim(raceId: string, cars: readonly SimCar[], laps = 1, maxSeconds = 600, seed = 7): SimResult {
  const def = raceById(raceId)!;
  const track = trackById(def.map)!;
  const map = mapById(def.map)!;
  const terrain = generateTerrain(map.seed, map);
  const pw = createPhysicsWorld(terrain);
  const path = startPath(track, 2);
  const fleet: Readonly<Record<CarRole, CarSpec>> = map.lunar ? LUNAR_CARS : CARS;
  const total = path.length * laps;
  const st = cars.map((c, i) => {
    const g = gridSlot(def, i);
    const spec = fleet[c.role];
    const v = new Vehicle(pw, spec, g.x, g.z, g.yaw);
    const d = new RivalDriver(path, spec, c.persona, track.width / 2, BRAVE_A_LAT[c.role], seed + i * 101);
    d.locate(g.x, g.z);
    return { v, d, travelled: 0, idx: d.index, done: null as number | null, resets: 0, maxOff: 0, lostFor: 0, lapAt: 0, laps: [] as number[], start: d.index };
  });
  let time = 0;
  const n = path.pts.length;
  for (let step = 0; step < maxSeconds / FIXED_DT && st.some((s) => s.done === null); step++) {
    const sinceGreen = Math.max(0, time - 1);
    for (const s of st) {
      if (s.done !== null) {
        s.v.step({ throttle: 0, steer: 0, handbrake: true, nitro: false }, FIXED_DT);
        continue;
      }
      const t = s.v.body.translation();
      const q = s.v.body.rotation();
      const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
      const others = st.filter((o) => o !== s).map((o) => {
        const p = o.v.body.translation();
        const lv = o.v.body.linvel();
        return { x: p.x, z: p.z, vx: lv.x, vz: lv.z };
      });
      const out = s.d.drive({ x: t.x, z: t.z, yaw, speed: s.v.forwardSpeed(), tank: s.v.nitro.level, grounded: s.v.grounded }, others, FIXED_DT, {
        hold: time < 1,
        sinceGreen,
        pace: 1,
        lastLap: s.travelled > total - path.length,
      });
      s.maxOff = Math.max(s.maxOff, out.off);
      let adv = s.d.index - s.idx;
      if (adv < -n / 2) adv += n;
      if (adv > n / 2) adv -= n;
      if (sinceGreen > 0) s.travelled += adv * path.spacing;
      s.idx = s.d.index;
      if (s.travelled - s.lapAt >= path.length) {
        s.laps.push(sinceGreen - (s.laps.reduce((a, b) => a + b, 0)));
        s.lapAt += path.length;
      }
      if (s.travelled >= total) {
        s.done = sinceGreen;
        continue;
      }
      // The room's reset: flipped, or lost far from the road for a while.
      s.lostFor = out.off > track.width * 1.5 || s.v.flippedFor > 1.5 ? s.lostFor + FIXED_DT : 0;
      if (s.lostFor > 2) {
        const back = path.pts[((s.d.index - 5) % n + n) % n]!;
        s.v.placeAt(back.x, back.z, Math.atan2(back.hx, back.hz));
        s.d.locate(back.x, back.z);
        s.resets++;
        s.lostFor = 0;
        continue;
      }
      s.v.step(out, FIXED_DT);
    }
    pw.world.step();
    for (const s of st) s.v.afterPhysics();
    time += FIXED_DT;
  }
  const res: SimResult = { times: st.map((s) => s.done), resets: st.map((s) => s.resets), maxOff: st.map((s) => s.maxOff), laps: st.map((s) => s.laps) };
  for (const s of st) s.v.dispose();
  return res;
}
