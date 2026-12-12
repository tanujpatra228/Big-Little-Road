import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LocalRoom, LocalSocket } from '../src/client/net/local-room';
import { encode, type ServerMsg } from '../src/shared/net/protocol';
import { initRapier } from '../src/client/physics/world';
import { racingLine, rng, signedCurvature, speedPlan, rivalRoute, steerClear, advance, type Persona, type RivalPath } from '../src/shared/rival-driver';
import { raceById } from '../src/shared/races';
import { playQuery, parseLast, continueLabel } from '../src/client/app-route';
import { MODES, mapsFor } from '../src/client/play-setup';
import { raceSim } from './rival-sim';

beforeAll(initRapier);

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
let open: LocalRoom | null = null;
afterEach(() => open?.close());

const P = (name: string, skill: number, consistency: number, aggression: number, nitro: Persona['nitro'] = 'straights'): Persona => ({ name, skill, consistency, aggression, reaction: 0.3, nitro });

/** A left-hand quarter circle of radius 40 between two straights, heading +z then turning toward +x. */
function leftBend(): RivalPath {
  const pts = [];
  let x = 0;
  let z = 0;
  let h = 0;
  let s = 0;
  for (let i = 0; i < 160; i++) {
    pts.push({ x, z, s, hx: Math.sin(h), hz: Math.cos(h) });
    if (i >= 50 && i < 50 + Math.round((Math.PI / 2) * 40 / 2)) h += 2 / 40;
    x += Math.sin(h) * 2;
    z += Math.cos(h) * 2;
    s += 2;
  }
  return { pts, length: s, spacing: 2, closed: false };
}

describe('the rival driver: line and plan', () => {
  it('turning toward +x is a left bend, and the racing line moves to its inside', () => {
    const p = leftBend();
    const k = signedCurvature(p);
    expect(k[65]!).toBeGreaterThan(0.02);
    const line = racingLine(p, k, 6);
    expect(line[65]!).toBeGreaterThan(1.5); // the inside of a left bend is the left: positive
    expect(Math.abs(line[5]!)).toBeLessThan(0.2); // the middle of the road on the straight before
  });

  it('brakes in time for the bend: slow at it, fast long before it', () => {
    const p = leftBend();
    const k = signedCurvature(p);
    const v = speedPlan(p, k, 40, k.map(() => 20), 9);
    expect(v[65]!).toBeLessThan(30);
    expect(v[5]!).toBeGreaterThan(v[45]!);
  });

  it('every rival is the same driver from the same seed', () => {
    const a = rng(42);
    const b = rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('drives the Proving Loop with no road: a smooth loop through the gates', () => {
    const r = rivalRoute(raceById('proving-loop')!);
    expect(r.path.closed).toBe(true);
    expect(r.path.length).toBeGreaterThan(900);
  });

  it('bends the open-field loop round anything solid standing on it', () => {
    const line = Array.from({ length: 60 }, (_, i) => ({ x: Math.cos((i / 60) * Math.PI * 2) * 50, z: Math.sin((i / 60) * Math.PI * 2) * 50 }));
    const bush = { x: 50, z: 0, r: 3 };
    const clear = steerClear(line, [bush]);
    for (const p of clear) expect(Math.hypot(p.x - bush.x, p.z - bush.z)).toBeGreaterThan(bush.r + 4);
    // Away from the bush the line is where it was.
    expect(Math.hypot(clear[30]!.x - line[30]!.x, clear[30]!.z - line[30]!.z)).toBeLessThan(0.5);
  });

  it('counts ground gained round a closed path, across the start', () => {
    expect(advance(98, 2, 100)).toBe(4);
    expect(advance(2, 98, 100)).toBe(-4);
    expect(advance(10, 10, 100)).toBe(0);
  });
});

describe('rivals on the real physics', () => {
  it('a rival laps the Speedway near par, on the road, with no reset', () => {
    const r = raceSim('speedway', [{ role: 'scout', persona: P('A', 0.92, 1, 0.5) }], 1, 200);
    const par = raceById('speedway')!.lapPar.scout;
    expect(r.times[0]).not.toBeNull();
    expect(r.times[0]!).toBeGreaterThan(par * 0.85);
    expect(r.times[0]!).toBeLessThan(par * 1.15);
    expect(r.resets[0]).toBe(0);
  }, 60000);

  it('a pack of four races a lap of the Dirt Circuit: everyone finishes, close together', () => {
    const r = raceSim('dirt', [
      { role: 'scout', persona: P('A', 0.95, 0.85, 0.8) },
      { role: 'scout', persona: P('B', 0.9, 0.95, 0.4, 'saver') },
      { role: 'scout', persona: P('C', 0.86, 0.6, 0.6) },
      { role: 'scout', persona: P('D', 0.92, 0.8, 0.3) },
    ], 1, 300);
    expect(r.times.every((t) => t !== null)).toBe(true);
    const t = r.times as number[];
    expect(Math.max(...t) - Math.min(...t)).toBeLessThan(20);
  }, 120000);

  it('an F1 pack laps the Proving Loop among the field\'s bushes: nobody snags for good', () => {
    const r = raceSim('proving-loop', [
      { role: 'f1', persona: P('A', 0.95, 0.85, 0.8) },
      { role: 'f1', persona: P('B', 0.9, 0.95, 0.4, 'saver') },
      { role: 'f1', persona: P('C', 0.86, 0.6, 0.6) },
    ], 1, 200);
    expect(r.times.every((t) => t !== null && t < 80)).toBe(true);
    expect(r.resets.every((n) => n <= 2)).toBe(true);
  }, 120000);
});

describe('a solo race room', () => {
  it('three rivals join as racers, the race is a class race, and the player starts at the back', async () => {
    const room = (open = new LocalRoom());
    room.logic.map = 'speedway';
    const sock: LocalSocket = room.open();
    const got: ServerMsg[] = [];
    sock.onmessage = (e) => got.push(JSON.parse(String(e.data)) as ServerMsg);
    await flush();
    sock.send(encode({ type: 'hello', name: 'Ada', role: 'scout', key: 'abcdefghijklmnopqrstuvwx' }));
    await flush();
    const ids = ['Tess', 'Pip', 'Skid'].map((n) => room.addRival(n, 'scout'));
    expect(ids.every(Boolean)).toBe(true);
    expect(room.isRival(ids[0]!)).toBe(true);
    expect(room.isCrew(ids[0]!)).toBe(false);
    room.logic.backOfGrid = room.selfId;
    sock.send(encode({ type: 'race', op: 'start', id: 'speedway', mode: 'class' }));
    await flush();
    const start = got.find((m) => m.type === 'race' && m.event === 'start');
    expect(start && start.type === 'race' && start.race?.racers.map((r) => r.id)).toEqual([...ids, room.selfId]);
  });
});

describe('Race as a solo mode', () => {
  it('is offered on every map with a course, and round-trips through the address and Continue', () => {
    expect(MODES.map((m) => m.id)).toContain('race');
    expect(mapsFor('race').map((m) => m.id)).toEqual(mapsFor('trial').map((m) => m.id));
    expect(playQuery('dirt', { mode: 'race', car: 'hauler' })).toBe('?map=dirt&mode=race&car=hauler');
    const last = parseLast(JSON.stringify({ map: 'dirt', name: 'Dirt Circuit', mode: 'race', car: 'hauler' }))!;
    expect(last.mode).toBe('race');
    expect(continueLabel(last, (r) => r)).toBe('Dirt Circuit, race, hauler');
  });
});
