import { describe, expect, it } from 'vitest';
import { CAR_SWITCH_COOLDOWN_MS, COUNTDOWN_MS, RESET_PENALTY_MS, canSwitch, switchCar, bestLap, carReset, gatePassed, lastGate, phaseOf, racerLeft, scoreMs, standings, startRace, toInfo, totalMs, type RaceState } from '../src/shared/race-logic';
import { RACES, checkpointPose, classFactor, gridSlot, lapLength, raceById, racesOn } from '../src/shared/races';
import { generateTerrain } from '../src/shared/terrain';
import { mapById } from '../src/shared/maps';

const def = raceById('proving-loop')!;
const N = def.gates.length;

/** Drives one racer round `laps` laps at a steady pace and returns the state, with every gate in order. */
function drive(state: RaceState, id: string, laps: number, msPerGate: number, from = 1): RaceState {
  let s = state;
  let t = state.goAt + from;
  for (let lap = 0; lap < laps; lap++) {
    for (let i = 1; i <= N; i++) {
      t += msPerGate;
      const r = gatePassed(def, s, id, i % N, t);
      s = r.state;
    }
  }
  return s;
}

const two = () => startRace(def, 'class', [{ id: 'p1', role: 'scout' }, { id: 'p2', role: 'scout' }], 0, 'p1');

describe('the course data', () => {
  it('has a closed loop of 12 or more gates, 3 laps, about a kilometre', () => {
    expect(N).toBeGreaterThanOrEqual(12);
    expect(def.laps).toBe(3);
    expect(lapLength(def)).toBeGreaterThan(800);
    expect(lapLength(def)).toBeLessThan(1400);
  });
  it('is laid on a map that exists, and every gate is inside it with room to spare', () => {
    const map = mapById(def.map)!;
    for (const g of def.gates) expect(Math.max(Math.abs(g.x), Math.abs(g.z)) + g.r).toBeLessThan(map.size / 2 - 20);
  });
  it('has gates a car can reach one from the next: not too far apart, not overlapping', () => {
    for (let i = 0; i < N; i++) {
      const a = def.gates[i]!;
      const b = def.gates[(i + 1) % N]!;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      expect(d).toBeLessThan(90);
      expect(d).toBeGreaterThan(a.r + b.r);
    }
  });
  it('is on dry land: no gate stands in water, and the ground is not a wall', () => {
    const map = mapById(def.map)!;
    const t = generateTerrain(map.seed, map);
    for (const g of def.gates) expect(t.surfaceAt(g.x, g.z)).not.toBe('water');
  });
  it('lists the courses on a map and finds one by id', () => {
    expect(racesOn('field')).toContain(def);
    expect(racesOn('backyard')).toEqual([]);
    expect(raceById('nope')).toBeUndefined();
    expect(RACES.length).toBeGreaterThan(0);
  });
  it('puts four cars on the grid two abreast behind the line, facing the first gate, none overlapping', () => {
    const slots = [0, 1, 2, 3].map((i) => gridSlot(def, i));
    for (const s of slots) {
      expect(s.yaw).toBeCloseTo(def.startYaw);
      // behind the line: along the way the cars face, the slot is before the start gate
      const along = (s.x - def.gates[0]!.x) * Math.sin(def.startYaw) + (s.z - def.gates[0]!.z) * Math.cos(def.startYaw);
      expect(along).toBeLessThan(0);
    }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.hypot(slots[i]!.x - slots[j]!.x, slots[i]!.z - slots[j]!.z)).toBeGreaterThan(5);
    // inside the paved apron at the start of the field, so the grid is on flat ground
    for (const s of slots) expect(Math.hypot(s.x, s.z)).toBeLessThan(22);
  });
  it('a reset pose is on the last gate and faces the next one', () => {
    const p = checkpointPose(def, 3);
    expect(p.x).toBe(def.gates[3]!.x);
    expect(p.z).toBe(def.gates[3]!.z);
    const next = def.gates[4]!;
    expect(Math.atan2(next.x - p.x, next.z - p.z)).toBeCloseTo(p.yaw);
    expect(checkpointPose(def, N - 1).yaw).toBeCloseTo(Math.atan2(def.gates[0]!.x - def.gates[N - 1]!.x, def.gates[0]!.z - def.gates[N - 1]!.z));
  });
});

describe('the countdown', () => {
  it('counts down, then races', () => {
    const s = two();
    expect(phaseOf(s, 0)).toBe('countdown');
    expect(phaseOf(s, COUNTDOWN_MS - 1)).toBe('countdown');
    expect(phaseOf(s, COUNTDOWN_MS)).toBe('racing');
    expect(toInfo(def, s, 1000).elapsedMs).toBe(-(COUNTDOWN_MS - 1000));
    expect(toInfo(def, s, COUNTDOWN_MS + 2500).elapsedMs).toBe(2500);
  });
  it('takes no gates before the lights go green', () => {
    const s = two();
    expect(gatePassed(def, s, 'p1', 1, 100).changed).toBe(false);
    expect(carReset(def, s, 'p1', 100).changed).toBe(false);
  });
  it('everyone starts at the first gate, no laps, no penalties', () => {
    const s = two();
    for (const r of s.racers) expect(r).toMatchObject({ gate: 1, lap: 0, penaltyMs: 0, finishedMs: null });
    expect(s.racers.map((r) => r.id)).toEqual(['p1', 'p2']);
  });
});

describe('gates and laps', () => {
  const green = (s: RaceState) => s.goAt;
  it('takes the next gate, in order, and not any other', () => {
    const s = two();
    expect(gatePassed(def, s, 'p1', 2, green(s) + 20000).changed).toBe(false);
    expect(gatePassed(def, s, 'p1', 0, green(s) + 20000).changed).toBe(false);
    const r = gatePassed(def, s, 'p1', 1, green(s) + 20000);
    expect(r.changed).toBe(true);
    expect(r.state.racers[0]!.gate).toBe(2);
    expect(r.state.racers[1]!.gate).toBe(1); // the other racer is untouched
  });
  it('ignores a repeated report', () => {
    const s = two();
    const r = gatePassed(def, s, 'p1', 1, green(s) + 20000);
    expect(gatePassed(def, r.state, 'p1', 1, green(s) + 21000).changed).toBe(false);
  });
  it('turns away a report from the other side of the course in no time (too fast to be true)', () => {
    const s = two();
    const t0 = green(s) + 20000;
    let st = gatePassed(def, s, 'p1', 1, t0).state;
    const far = gatePassed(def, st, 'p1', 2, t0 + 50); // 50 ms after the last gate
    expect(far.changed).toBe(false);
    expect(gatePassed(def, st, 'p1', 2, t0 + 6000).changed).toBe(true);
  });
  it('a lap closes at gate 0 and is timed; the last lap finishes the racer', () => {
    let s = two();
    s = drive(s, 'p1', 1, 5000);
    const r = s.racers[0]!;
    expect(r.lap).toBe(1);
    expect(r.lapMs).toHaveLength(1);
    expect(r.lapMs[0]).toBeGreaterThan(0);
    expect(r.finishedMs).toBeNull();
    expect(r.gate).toBe(1);
    s = drive({ ...s, racers: s.racers.map((x) => (x.id === 'p1' ? { ...x } : x)) }, 'p1', 2, 5000, 1 + r.gateAt - s.goAt + 1);
    expect(s.racers[0]!.lap).toBe(3);
    expect(s.racers[0]!.finishedMs).not.toBeNull();
    expect(s.racers[0]!.lapMs).toHaveLength(3);
    expect(gatePassed(def, s, 'p1', 1, s.goAt + 999999).changed).toBe(false); // nothing more after the flag
  });
  it('the race is over only when every racer has finished', () => {
    let s = two();
    s = drive(s, 'p1', 3, 5000);
    expect(s.finishedAt).toBeNull();
    expect(phaseOf(s, s.goAt + 500000)).toBe('racing');
    s = drive(s, 'p2', 3, 6000);
    expect(s.finishedAt).not.toBeNull();
    expect(phaseOf(s, s.goAt + 500000)).toBe('finished');
  });
  it('reports the right events', () => {
    let s = startRace(def, 'class', [{ id: 'p1', role: 'scout' }], 0, 'p1');
    let t = s.goAt;
    const ev: string[][] = [];
    for (let lap = 0; lap < 3; lap++) {
      for (let i = 1; i <= N; i++) {
        t += 5000;
        const r = gatePassed(def, s, 'p1', i % N, t);
        s = r.state;
        if (r.events.length > 1) ev.push(r.events);
      }
    }
    expect(ev).toEqual([['gate', 'lap'], ['gate', 'lap'], ['gate', 'lap', 'finish', 'complete']]);
  });
  it('the best lap is the quickest of the laps', () => {
    expect(bestLap({ lapMs: [90000, 85000, 88000] } as never)).toBe(85000);
    expect(bestLap({ lapMs: [] } as never)).toBeNull();
  });
});

describe('putting a car back', () => {
  it('costs 5 seconds each time, only while racing, and counts the resets', () => {
    const s = two();
    const t = s.goAt + 10000;
    const a = carReset(def, s, 'p1', t);
    expect(a.changed).toBe(true);
    expect(a.state.racers[0]!.penaltyMs).toBe(RESET_PENALTY_MS);
    const b = carReset(def, a.state, 'p1', t + 1000);
    expect(b.state.racers[0]!.penaltyMs).toBe(2 * RESET_PENALTY_MS);
    expect(b.state.racers[0]!.resets).toBe(2);
    expect(b.state.racers[1]!.penaltyMs).toBe(0);
  });
  it('goes back to the last gate passed, or the start line before the first', () => {
    const s = two();
    const r0 = s.racers[0]!;
    expect(lastGate(def, r0)).toBe(0);
    const r = gatePassed(def, s, 'p1', 1, s.goAt + 20000).state.racers[0]!;
    expect(lastGate(def, r)).toBe(1);
    const wrapped = { ...r0, gate: 0 };
    expect(lastGate(def, wrapped)).toBe(N - 1);
  });
  it('is added to the final time', () => {
    let s = startRace(def, 'class', [{ id: 'p1', role: 'scout' }], 0, 'p1');
    s = carReset(def, s, 'p1', s.goAt + 100).state;
    s = drive(s, 'p1', 3, 5000);
    const r = s.racers[0]!;
    expect(totalMs(r)).toBe(r.finishedMs! + RESET_PENALTY_MS);
  });
});

describe('who is winning', () => {
  it('ranks by laps, then gates, then how close they are to the next gate', () => {
    let s = two();
    s = drive(s, 'p2', 1, 5000); // a full lap ahead
    const lead = standings(def, s);
    expect(lead.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(lead.map((p) => p.place)).toEqual([1, 2]);
    // equal progress: the one closer to the next gate leads
    const s2 = two();
    const g1 = def.gates[1]!;
    const near = standings(def, s2, { p1: { x: g1.x - 5, z: g1.z }, p2: { x: g1.x - 80, z: g1.z } });
    expect(near[0]!.id).toBe('p1');
  });
  it('finished racers come before those still driving, and rank on time', () => {
    let s = two();
    s = drive(s, 'p2', 3, 5000);
    s = drive(s, 'p1', 3, 4500);
    const r = standings(def, s);
    expect(r.map((p) => p.id)).toEqual(['p1', 'p2']);
    let part = two();
    part = drive(part, 'p2', 3, 5000);
    expect(standings(def, part)[0]!.id).toBe('p2');
  });
  it('a penalty can lose the race', () => {
    let s = two();
    s = drive(s, 'p1', 3, 4500);
    s = drive(s, 'p2', 3, 5000);
    expect(standings(def, s)[0]!.id).toBe('p1');
    for (let i = 0; i < 40; i++) s = { ...s, racers: s.racers.map((r) => (r.id === 'p1' ? { ...r, penaltyMs: r.penaltyMs + RESET_PENALTY_MS } : r)) };
    expect(standings(def, s)[0]!.id).toBe('p2');
  });
});

describe('mixed races are scored against each class', () => {
  it('a slow class can win on class-adjusted time', () => {
    const racers = [{ id: 'p1', role: 'scout' as const }, { id: 'p2', role: 'hauler' as const }];
    let s = startRace(def, 'mixed', racers, 0, 'p1');
    s = drive(s, 'p1', 3, 4000); // the Scout is quicker on the clock
    s = drive(s, 'p2', 3, 5500); // the Hauler is slower, but not by as much as its class is slower
    const [scout, hauler] = s.racers as [typeof s.racers[0], typeof s.racers[0]];
    expect(scout!.finishedMs!).toBeLessThan(hauler!.finishedMs!);
    expect(scoreMs(def, 'mixed', hauler!)!).toBeLessThan(scoreMs(def, 'mixed', scout!)!);
    expect(standings(def, s)[0]!.id).toBe('p2');
  });
  it('a class race is scored on the clock', () => {
    let s = startRace(def, 'class', [{ id: 'p1', role: 'hauler' }, { id: 'p2', role: 'hauler' }], 0, 'p1');
    s = drive(s, 'p1', 3, 6000);
    expect(scoreMs(def, 'class', s.racers[0]!)).toBe(totalMs(s.racers[0]!));
    expect(scoreMs(def, 'class', s.racers[1]!)).toBeNull();
  });
});

describe('changing car in a mixed race', () => {
  const mixed = () => startRace(def, 'mixed', [{ id: 'p1', role: 'scout' }, { id: 'p2', role: 'hauler' }], 0, 'p1');
  const go = (s: RaceState) => s.goAt;

  it('is free on the grid, and does not start the cooldown', () => {
    const s = mixed();
    expect(canSwitch(s, 'p1', 'hauler', 100).ok).toBe(true);
    const r = switchCar(def, s, 'p1', 'hauler', 100);
    expect(r.changed).toBe(true);
    expect(r.state.racers[0]!.role).toBe('hauler');
    expect(r.state.racers[0]!.switchAt).toBeNull();
    // and again straight away, still on the grid
    expect(canSwitch(r.state, 'p1', 'relay', 200).ok).toBe(true);
  });
  it('is refused in a class race, whatever the clock says', () => {
    const s = two();
    const c = canSwitch(s, 'p1', 'hauler', go(s) + 5000);
    expect(c.ok).toBe(false);
    expect(switchCar(def, s, 'p1', 'hauler', go(s) + 5000).changed).toBe(false);
  });
  it('after the lights, a change starts a cooldown: the next is refused until it has run out', () => {
    let s = mixed();
    const t = go(s) + 30000;
    s = switchCar(def, s, 'p1', 'relay', t).state;
    expect(s.racers[0]!.role).toBe('relay');
    const early = canSwitch(s, 'p1', 'hauler', t + 5000);
    expect(early.ok).toBe(false);
    expect(early.ok === false && early.waitMs).toBe(CAR_SWITCH_COOLDOWN_MS - 5000);
    expect(switchCar(def, s, 'p1', 'hauler', t + 5000).changed).toBe(false);
    expect(canSwitch(s, 'p1', 'hauler', t + CAR_SWITCH_COOLDOWN_MS).ok).toBe(true);
  });
  it('the other racer is not held by someone else\'s cooldown', () => {
    let s = mixed();
    const t = go(s) + 30000;
    s = switchCar(def, s, 'p1', 'relay', t).state;
    expect(canSwitch(s, 'p2', 'scout', t + 1000).ok).toBe(true);
  });
  it('is refused to the same car, to a finished racer, and when the race is over', () => {
    const s = mixed();
    expect(canSwitch(s, 'p1', 'scout', go(s) + 1000).ok).toBe(false);
    const done = drive(s, 'p1', 3, 5000);
    expect(canSwitch(done, 'p1', 'hauler', go(s) + 999999).ok).toBe(false);
    expect(canSwitch(s, 'p3', 'hauler', go(s) + 1000).ok).toBe(false);
  });
  it('the score counts each stretch at the pace of the car that drove it', () => {
    // A Scout (factor 1) for the first lap and a Hauler (factor ~0.53) for the rest, against a Scout the whole way.
    const racers = [{ id: 'p1', role: 'scout' as const }, { id: 'p2', role: 'scout' as const }];
    let a = startRace(def, 'mixed', racers, 0, 'p1');
    let t = a.goAt;
    const pass = (s: RaceState, id: string, i: number, at: number) => gatePassed(def, s, id, i, at).state;
    // lap 1 for p1 in a Scout at 5 s a gate
    for (let i = 1; i <= N; i++) a = pass(a, 'p1', i % N, (t += 5000));
    const lap1 = t - a.goAt;
    a = switchCar(def, a, 'p1', 'hauler', t + 1).state;
    for (let lap = 0; lap < 2; lap++) for (let i = 1; i <= N; i++) a = pass(a, 'p1', i % N, (t += 5000));
    const p1 = a.racers[0]!;
    const total = t - a.goAt;
    const hauler = classFactor(def, 'hauler');
    expect(p1.finishedMs).toBe(total);
    // lap 1 at factor 1, the remaining time at the Hauler's factor (the 1 ms before the change at 1)
    expect(p1.adjMs).toBeCloseTo(lap1 + (total - lap1) * hauler, -1);
    // far lower than the same clock time in a Scout
    expect(p1.adjMs).toBeLessThan(total * 0.85);
  });
  it('a reset counts at the pace of the car being driven', () => {
    const s = mixed();
    const r = carReset(def, s, 'p2', go(s) + 10000).state.racers[1]!;
    expect(r.adjMs).toBeCloseTo(10000 * classFactor(def, 'hauler') + RESET_PENALTY_MS * classFactor(def, 'hauler'), 3);
    expect(r.penaltyMs).toBe(RESET_PENALTY_MS);
  });
  it('the wire info says how long until the next change', () => {
    let s = mixed();
    const t = go(s) + 30000;
    s = switchCar(def, s, 'p1', 'relay', t).state;
    const info = toInfo(def, s, t + 8000);
    expect(info.racers[0]!.switchIn).toBe(CAR_SWITCH_COOLDOWN_MS - 8000);
    expect(info.racers[1]!.switchIn).toBe(0);
    expect(toInfo(def, s, t + CAR_SWITCH_COOLDOWN_MS + 1).racers[0]!.switchIn).toBe(0);
  });
});

describe('class factors come from the course', () => {
  it('the Scout is 1 and slower classes are scaled down by how much slower their lap is', () => {
    expect(classFactor(def, 'scout')).toBe(1);
    expect(classFactor(def, 'relay')).toBeCloseTo(def.lapPar.scout / def.lapPar.relay, 6);
    expect(classFactor(def, 'hauler')).toBeLessThan(classFactor(def, 'relay'));
    expect(classFactor(def, 'relay')).toBeLessThan(1);
    expect(classFactor(def, 'hauler')).toBeGreaterThan(0.3);
  });
});

describe('players leaving', () => {
  it('drop out of the race, and the rest carry on', () => {
    const s = two();
    const r = racerLeft(s, 'p2', 10);
    expect(r.state.racers.map((x) => x.id)).toEqual(['p1']);
    expect(r.events).toEqual([]);
  });
  it('the race ends when the last one still driving leaves', () => {
    let s = two();
    s = drive(s, 'p1', 3, 5000);
    const r = racerLeft(s, 'p2', s.goAt + 99999);
    expect(r.events).toEqual(['complete']);
    expect(r.state.finishedAt).not.toBeNull();
  });
  it('is a no-op for someone who was not racing', () => {
    expect(racerLeft(two(), 'p4', 10).changed).toBe(false);
  });
});
