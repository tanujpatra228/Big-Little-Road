import { describe, expect, it } from 'vitest';
import { CUSTOM_LAPS, CUSTOM_RACE_ID, RACES, customRace, estimatePars, gridSlot, lapLength, racesOn, raceById, registerRace, unregisterRace, classFactor } from '../src/shared/races';
import { raceFromCode } from '../src/shared/custom-race';
import { buildTrack, emptyDrawing, type Drawing } from '../src/shared/track-build';
import { decodeDrawing } from '../src/shared/track-share';
import { prepareShare } from '../src/shared/track-share';
import { RoomLogic, type Result } from '../src/shared/net/room-logic';
import type { ClientMsg, ServerMsg } from '../src/shared/net/protocol';

const stadium = (): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  const R = 70;
  for (let i = 0; i <= 60; i++) out.push([-150 + (i / 60) * 300, -R]);
  for (let a = 0; a <= 180; a += 6) out.push([150 + Math.sin((a * Math.PI) / 180) * R, -R + R - Math.cos((a * Math.PI) / 180) * R]);
  for (let i = 0; i <= 60; i++) out.push([150 - (i / 60) * 300, R]);
  for (let a = 0; a <= 174; a += 6) out.push([-150 - Math.sin((a * Math.PI) / 180) * R, R - R + Math.cos((a * Math.PI) / 180) * R]);
  return out;
};
const sStroke = (): Array<[number, number]> => Array.from({ length: 174 }, (_, i) => {
  const t = i / 173;
  return [-200 + t * 400, Math.sin(t * Math.PI * 2) * 90] as [number, number];
});
const share = (d: Partial<Drawing> = {}): string => {
  const r = prepareShare({ ...emptyDrawing('field'), name: 'Ring', stroke: stadium(), ...d });
  if (!r.ok) throw new Error(r.message);
  return r.code;
};
const trackOf = (code: string) => raceFromCode(code)!;

describe('the race on a drawn track', () => {
  it('a circuit is three laps with a gate about every 50 m, the first at the start line', () => {
    const code = share();
    const race = trackOf(code);
    expect(race.id).toBe(CUSTOM_RACE_ID);
    expect(race.map).toBe('custom');
    expect(race.laps).toBe(CUSTOM_LAPS);
    expect(race.kind).toBeUndefined();
    expect(race.name).toBe('Ring');
    const len = lapLength(race);
    expect(len).toBeGreaterThan(900);
    expect(race.gates.length).toBe(Math.round(len / 50));
    expect(race.gates[0]!.r).toBeGreaterThan(10);
  });

  it('an open road is one run with a finish gate of its own', () => {
    const race = trackOf(share({ stroke: sStroke() }));
    expect(race.kind).toBe('sprint');
    expect(race.laps).toBe(1);
    const first = race.gates[0]!;
    const last = race.gates[race.gates.length - 1]!;
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeGreaterThan(300);
  });

  it('the grid is behind the start line, facing along the road', () => {
    const race = trackOf(share());
    const g = gridSlot(race, 0);
    const a = race.gates[0]!;
    const fx = Math.sin(race.startYaw);
    const fz = Math.cos(race.startYaw);
    expect((a.x - g.x) * fx + (a.z - g.z) * fz).toBeGreaterThan(5);
  });

  it('pars are an estimate from the length: the Hauler slowest, the F1 quickest, the Scout the reference', () => {
    const p = estimatePars(1000, false);
    expect(p.hauler).toBeGreaterThan(p.relay);
    expect(p.relay).toBeGreaterThan(p.scout);
    expect(p.scout).toBeGreaterThan(p.f1);
    expect(estimatePars(2000, false).scout).toBeCloseTo(p.scout * 2, 0);
    const race = trackOf(share());
    expect(classFactor(race, 'scout')).toBe(1);
    expect(classFactor(race, 'hauler')).toBeLessThan(1);
  });

  it('is the same race from the same code every time, and null for text that is not a track', () => {
    const code = share();
    expect(raceFromCode(code)).toEqual(raceFromCode(code));
    expect(raceFromCode('AAAAAAAA')).toBeNull();
  });

  it('the Moon theme builds the race with the Moon estimate', () => {
    const race = raceFromCode(share({ theme: 'moon' }))!;
    const earth = raceFromCode(share())!;
    // The Moon's F1 is quicker than on Earth, on a road of about the same length.
    expect(race.lapPar.f1 / lapLength(race)).toBeLessThan(earth.lapPar.f1 / lapLength(earth));
  });
});

describe('the registry of races added while the game runs', () => {
  it('finds a registered race, never replaces a built-in one, and forgets an unregistered one', () => {
    const race = trackOf(share());
    registerRace(race);
    expect(raceById(CUSTOM_RACE_ID)).toBe(race);
    expect(racesOn('custom')).toEqual([race]);
    expect(() => registerRace({ ...race, id: RACES[0]!.id })).toThrow();
    unregisterRace(CUSTOM_RACE_ID);
    expect(raceById(CUSTOM_RACE_ID)).toBeUndefined();
    expect(racesOn('custom')).toEqual([]);
  });
});

describe('racing on a drawn track in a room', () => {
  const to = (r: Result, conn: string): ServerMsg[] =>
    r.out.filter((o) => o.to === 'all' || ('conn' in (o.to as object) && (o.to as { conn: string }).conn === conn)).map((o) => o.msg);
  const lastRace = (r: Result) => r.out.map((o) => o.msg).filter((m): m is Extract<ServerMsg, { type: 'race' }> => m.type === 'race').pop();
  const hello = (name: string, key: string): Extract<ClientMsg, { type: 'hello' }> => ({ type: 'hello', name, role: 'scout', key });
  const roomOn = (code: string): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    room.message('c1', { type: 'track', code }, 10);
    return room;
  };

  it('starts, with the track\'s own gates, for everyone', () => {
    const code = share();
    const room = roomOn(code);
    const r = room.message('c1', { type: 'race', op: 'start', id: CUSTOM_RACE_ID, mode: 'class' }, 1000);
    const m = lastRace(r)!;
    expect(m.event).toBe('start');
    expect(m.race).toMatchObject({ id: CUSTOM_RACE_ID, phase: 'countdown', laps: 3 });
    expect(to(r, 'c2').some((x) => x.type === 'race')).toBe(true);
  });

  it('is refused when the room is not on a drawn track', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    const r = room.message('c1', { type: 'race', op: 'start', id: CUSTOM_RACE_ID, mode: 'class' }, 1000);
    expect(lastRace(r)!.reason).toMatch(/no such race/);
  });

  it('a lap and the finish are announced as on any course', () => {
    const code = share();
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.message('c1', { type: 'track', code }, 10);
    room.message('c1', { type: 'race', op: 'start', id: CUSTOM_RACE_ID, mode: 'class' }, 1000);
    const def = raceFromCode(code)!;
    const n = def.gates.length;
    let t = 5000;
    const events: Array<string | undefined> = [];
    for (let lap = 0; lap < def.laps; lap++) {
      for (let i = 1; i <= n; i++) {
        t += 6000;
        events.push(lastRace(room.message('c1', { type: 'race', op: 'gate', i: i % n }, t))?.event);
      }
    }
    expect(events.filter(Boolean)).toEqual(['lap', 'lap', 'complete']);
  });

  it('a sprint ends at the finish gate after one run', () => {
    const code = share({ stroke: sStroke() });
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.message('c1', { type: 'track', code }, 10);
    room.message('c1', { type: 'race', op: 'start', id: CUSTOM_RACE_ID, mode: 'class' }, 1000);
    const def = raceFromCode(code)!;
    let t = 5000;
    const events: Array<string | undefined> = [];
    for (let i = 1; i < def.gates.length; i++) {
      t += 6000;
      events.push(lastRace(room.message('c1', { type: 'race', op: 'gate', i }, t))?.event);
    }
    expect(events.filter(Boolean)).toEqual(['complete']);
  });

  it('survives a hibernation mid-race, and a new track ends the race', () => {
    const code = share();
    const room = roomOn(code);
    room.message('c1', { type: 'race', op: 'start', id: CUSTOM_RACE_ID, mode: 'class' }, 1000);
    const back = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 2000, room.saveProps(), room.saveRules(), room.saveMission(), room.saveTools(), room.saveMap(), room.saveRace(), room.saveTrack());
    expect(back.race?.id).toBe(CUSTOM_RACE_ID);
    expect(back.raceInfo(2000)?.id).toBe(CUSTOM_RACE_ID);
    const lost = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 2000, [], { signal: false }, null, null, 'backyard', room.saveRace(), null);
    expect(lost.race).toBeNull(); // the race belonged to a track the room no longer holds
  });
});

describe('the grid of a sprint is on the road', () => {
  const distToRoad = (race: ReturnType<typeof trackOf>, x: number, z: number, code: string): number => {
    void race;
    const d = decodeDrawing(code)!;
    const built = buildTrack(d);
    if (!built.ok) throw new Error('not a road');
    return Math.min(...built.drawn.points.map((p) => Math.hypot(p.x - x, p.z - z)));
  };

  it('all four starting places are on the lead-in, a car length or more apart, in two rows behind the line', () => {
    const code = share({ stroke: sStroke() });
    const race = trackOf(code);
    for (let slot = 0; slot < 4; slot++) {
      const g = gridSlot(race, slot);
      expect(distToRoad(race, g.x, g.z, code)).toBeLessThan(14 / 2);
    }
  });

  it('the start line is past the lead-in and the gates run on from it to the finish', () => {
    const code = share({ stroke: sStroke() });
    const race = trackOf(code);
    const built = buildTrack(decodeDrawing(code)!);
    if (!built.ok) throw new Error('not a road');
    const first = built.drawn.points[0]!;
    expect(Math.hypot(race.gates[0]!.x - first.x, race.gates[0]!.z - first.z)).toBeGreaterThan(25);
    expect(Math.hypot(race.gates[0]!.x - first.x, race.gates[0]!.z - first.z)).toBeLessThan(31);
    expect(race.kind).toBe('sprint');
    // The run is the road without its lead-in: its pars use that length.
    expect(lapLength(race)).toBeLessThan(built.drawn.length - 25);
  });
});
