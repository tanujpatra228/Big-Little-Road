import { describe, expect, it } from 'vitest';
import { RoomLogic, type Result } from '../src/shared/net/room-logic';
import type { ClientMsg, ServerMsg } from '../src/shared/net/protocol';
import { encodeDrawing, prepareShare } from '../src/shared/track-share';
import { emptyDrawing, type Drawing } from '../src/shared/track-build';

const hello = (name: string, key: string, role: 'scout' | 'hauler' | 'relay' = 'scout'): Extract<ClientMsg, { type: 'hello' }> => ({ type: 'hello', name, role, key });
const pose: ClientMsg = { type: 'pose', s: 1, t: 1, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 10000, v: 0, st: 0 };
const to = (r: Result, conn: string): ServerMsg[] =>
  r.out.filter((o) => o.to === 'all' || ('conn' in (o.to as object) && (o.to as { conn: string }).conn === conn) || ('except' in (o.to as object) && (o.to as { except: string }).except !== conn)).map((o) => o.msg);

describe('joining', () => {
  it('first player gets welcomed with themselves in the list', () => {
    const room = new RoomLogic('ABCD');
    const r = room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    const w = to(r, 'c1').find((m) => m.type === 'welcome');
    expect(w).toMatchObject({ type: 'welcome', id: 'p1', code: 'ABCD', max: 4 });
    expect((w as Extract<ServerMsg, { type: 'welcome' }>).players).toHaveLength(1);
  });

  it('tells the others when someone joins, not the joiner', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    const r = room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    expect(to(r, 'c1').some((m) => m.type === 'join')).toBe(true);
    expect(to(r, 'c2').some((m) => m.type === 'join')).toBe(false);
    const w = to(r, 'c2').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.players.map((p) => p.name).sort()).toEqual(['Ada', 'Bo']);
  });

  it('a fifth player is turned away, and closed', () => {
    const room = new RoomLogic('ABCD');
    for (let i = 1; i <= 4; i++) room.hello(`c${i}`, hello(`P${i}`, `key-${i}${i}${i}${i}${i}${i}${i}${i}`), 0);
    const r = room.hello('c5', hello('Late', 'key-99999999'), 0);
    expect(to(r, 'c5')).toContainEqual({ type: 'full' });
    expect(r.close).toEqual([{ conn: 'c5', reason: 'room full' }]);
    expect(room.players.size).toBe(4);
  });

  it('a reload with the same key takes the old slot and drops the stale socket', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    const r = room.hello('c9', hello('Ada', 'key-aaaaaaaa', 'relay'), 5);
    expect(room.players.size).toBe(2);
    expect(room.players.get('p1')?.conn).toBe('c9');
    expect(room.players.get('p1')?.role).toBe('relay');
    expect(r.close).toEqual([{ conn: 'c1', reason: 'replaced' }]);
    // The replaced socket closing later must not announce a departure.
    expect(room.close('c1').out).toEqual([]);
  });

  it('slots free up and are reused', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('A', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('B', 'key-bbbbbbbb'), 0);
    room.close('c1');
    room.hello('c3', hello('C', 'key-cccccccc'), 0);
    expect(room.players.get('p1')?.name).toBe('C');
  });

  it('a second hello on the same socket is a protocol error', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('A', 'key-aaaaaaaa'), 0);
    expect(room.hello('c1', hello('A', 'key-zzzzzzzz'), 0).close).toHaveLength(1);
  });
});

describe('relaying', () => {
  const setup = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    return room;
  };

  it('poses go to everyone except the sender, tagged with the sender id', () => {
    const room = setup();
    const r = room.message('c1', pose, 100);
    expect(r.out).toHaveLength(1);
    expect(r.out[0]!.to).toEqual({ except: 'c1' });
    expect(r.out[0]!.msg).toMatchObject({ type: 'pose', id: 'p1', x: 0 });
    expect('type' in (r.out[0]!.msg as object) && JSON.stringify(r.out[0]!.msg).includes('"type":"pose"')).toBe(true);
  });

  it('a car change updates the room and tells everyone, including the sender', () => {
    const room = setup();
    const r = room.message('c2', { type: 'car', role: 'relay' }, 100);
    expect(room.players.get('p2')?.role).toBe('relay');
    expect(r.out[0]!.to).toBe('all');
  });

  it('nitro start and stop reach the others only, tagged with the sender', () => {
    const room = setup();
    const r = room.message('c1', { type: 'nitro', on: true }, 100);
    expect(r.out[0]!.to).toEqual({ except: 'c1' });
    expect(r.out[0]!.msg).toEqual({ type: 'nitro', id: 'p1', on: true });
  });

  it('horn and ping reach the others only', () => {
    const room = setup();
    expect(room.message('c1', { type: 'horn', on: true }, 100).out[0]!.to).toEqual({ except: 'c1' });
    expect(room.message('c1', { type: 'ping', kind: 'go', x: 100, z: 100 }, 100).out[0]!.msg).toMatchObject({ type: 'ping', id: 'p1', kind: 'go' });
  });

  it('frames from a socket that never said hello close it', () => {
    expect(setup().message('ghost', pose, 0).close).toEqual([{ conn: 'ghost', reason: 'no hello' }]);
  });

  it('leaving is announced to everyone, and a host who leaves hands the room on', () => {
    const room = setup();
    expect(room.host).toBe('p1');
    const r = room.close('c1');
    expect(r.out[0]).toEqual({ to: 'all', msg: { type: 'leave', id: 'p1' } });
    expect(room.players.has('p1')).toBe(false);
    expect(room.host).toBe('p2');
    expect(r.out[1]!.msg).toMatchObject({ type: 'lobby', event: 'host', lobby: { host: 'p2' } });
    // Someone else leaving is only a leave. (The newcomer takes the free first slot, p1, but not the host's job.)
    room.hello('c3', hello('Cy', 'key-cccccccc'), 0);
    expect(room.host).toBe('p2');
    expect(room.close('c3').out).toEqual([{ to: 'all', msg: { type: 'leave', id: 'p1' } }]);
    expect(room.host).toBe('p2');
  });
});

describe('rate limiting', () => {
  it('drops a flood, lets steady 10 Hz traffic through, and closes persistent flooders', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    let relayed = 0;
    for (let i = 0; i < 20; i++) relayed += room.message('c1', pose, 1000 + i * 100).out.length; // 10 Hz for 2 s
    expect(relayed).toBe(20);

    let dropped = 0;
    let closed = false;
    for (let i = 0; i < 2000; i++) {
      const r = room.message('c1', pose, 5000); // 2000 frames in the same millisecond
      if (r.out.length === 0 && r.close.length === 0) dropped++;
      if (r.close.length) closed = true;
    }
    expect(dropped).toBeGreaterThan(200);
    expect(closed).toBe(true);
  });
});

describe('hibernation', () => {
  it('saves and restores players, and drops those whose socket is gone', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    const saved = room.save();
    const woke = RoomLogic.restore('ABCD', saved, ['c2'], 50);
    expect([...woke.players.keys()]).toEqual(['p2']);
    expect(woke.players.get('p2')?.name).toBe('Bo');
    // A reconnect still reclaims by key.
    const r = woke.hello('c7', hello('Ada', 'key-aaaaaaaa'), 60);
    expect(to(r, 'c7').find((m) => m.type === 'welcome')).toMatchObject({ id: 'p1' });
  });
});

describe('the team battery in the room', () => {
  const batteryMsgs = (r: Result, conn: string): Array<Extract<ServerMsg, { type: 'battery' }>> =>
    to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'battery' }> => m.type === 'battery');
  const twoPlayers = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    return room;
  };

  it('a newcomer is told the battery level in their welcome', () => {
    const room = twoPlayers();
    room.message('c1', { type: 'nitro', on: true }, 1000);
    const r = room.hello('c3', hello('Cy', 'key-cccccccc'), 3000);
    const w = to(r, 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.battery).toBeDefined();
    expect(w.battery!.boosters).toBe(1);
    expect(w.battery!.level).toBe(800); // two seconds of one car: a fifth of ten
  });

  it('boosting tells everyone the battery, and tells the others about the flame as before', () => {
    const room = twoPlayers();
    const r = room.message('c1', { type: 'nitro', on: true }, 1000);
    expect(batteryMsgs(r, 'c1')[0]!.battery).toMatchObject({ boosters: 1, locked: false, level: 1000 });
    expect(batteryMsgs(r, 'c2')).toHaveLength(1);
    expect(to(r, 'c2')).toContainEqual({ type: 'nitro', id: 'p1', on: true });
    expect(to(r, 'c1').some((m) => m.type === 'nitro')).toBe(false); // not echoed to the sender
  });

  it('a second boosting car doubles the drain; stopping one halves it again', () => {
    const room = twoPlayers();
    room.message('c1', { type: 'nitro', on: true }, 0);
    const r2 = room.message('c2', { type: 'nitro', on: true }, 1000);
    expect(batteryMsgs(r2, 'c1')[0]!.battery).toMatchObject({ boosters: 2, level: 900 });
    const r3 = room.message('c2', { type: 'nitro', on: false }, 2000);
    expect(batteryMsgs(r3, 'c1')[0]!.battery).toMatchObject({ boosters: 1, level: 700 });
  });

  it('stopping when you were not boosting changes nothing for the battery, but the flame still goes out', () => {
    const room = twoPlayers();
    const r = room.message('c1', { type: 'nitro', on: false }, 500);
    expect(batteryMsgs(r, 'c1')).toHaveLength(0);
    expect(to(r, 'c2')).toContainEqual({ type: 'nitro', id: 'p1', on: false });
  });

  it('when it runs dry nobody can start: the asker is told, and no flame is shown', () => {
    const room = twoPlayers();
    room.message('c1', { type: 'nitro', on: true }, 0);
    room.message('c2', { type: 'nitro', on: true }, 0); // two cars: dry in 5 s
    const r = room.message('c1', { type: 'nitro', on: true }, 6000);
    expect(r.out).toHaveLength(1);
    expect(r.out[0]!.to).toEqual({ conn: 'c1' });
    expect(batteryMsgs(r, 'c1')[0]!.battery).toMatchObject({ locked: true, boosters: 0 });
    expect(to(r, 'c2').some((m) => m.type === 'nitro')).toBe(false);
  });

  it('a player who leaves while boosting stops draining, and everyone is told', () => {
    const room = twoPlayers();
    room.message('c1', { type: 'nitro', on: true }, 0);
    const r = room.close('c1', 1000);
    expect(r.out.some((o) => o.msg.type === 'leave')).toBe(true);
    expect(batteryMsgs(r, 'c2')[0]!.battery).toMatchObject({ boosters: 0, level: 900 });
  });

  it('a car that leaves while not boosting sends no battery message', () => {
    const room = twoPlayers();
    expect(batteryMsgs(room.close('c1', 100), 'c2')).toHaveLength(0);
  });

  it('works off the clock it is given, never its own: the same events at different times give different levels', () => {
    const a = twoPlayers();
    const b = twoPlayers();
    a.message('c1', { type: 'nitro', on: true }, 0);
    b.message('c1', { type: 'nitro', on: true }, 0);
    const ra = a.message('c1', { type: 'nitro', on: false }, 2000);
    const rb = b.message('c1', { type: 'nitro', on: false }, 6000);
    expect(batteryMsgs(ra, 'c2')[0]!.battery.level).toBe(800);
    expect(batteryMsgs(rb, 'c2')[0]!.battery.level).toBe(400);
  });
});

describe('the room rule for radio range (signal)', () => {
  const rulesMsgs = (r: Result, conn: string): Array<Extract<ServerMsg, { type: 'rules' }>> =>
    to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'rules' }> => m.type === 'rules');
  const two = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    return room;
  };

  it('starts off, and the welcome says so', () => {
    const room = new RoomLogic('ABCD');
    const r = room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    const w = to(r, 'c1').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.rules).toEqual({ signal: false });
  });

  it('anyone can switch it on, and everyone is told, the one who switched it included, with who did it', () => {
    const room = two();
    const r = room.message('c1', { type: 'rules', signal: true }, 100);
    expect(rulesMsgs(r, 'c1')).toEqual([{ type: 'rules', signal: true, by: 'p1' }]);
    expect(rulesMsgs(r, 'c2')).toEqual([{ type: 'rules', signal: true, by: 'p1' }]);
    expect(room.rules.signal).toBe(true);
  });

  it('switching it to what it already is says nothing', () => {
    const room = two();
    expect(room.message('c1', { type: 'rules', signal: false }, 100).out).toHaveLength(0);
    room.message('c1', { type: 'rules', signal: true }, 200);
    expect(room.message('c2', { type: 'rules', signal: true }, 300).out).toHaveLength(0);
  });

  it('a late joiner is told it is on, and the other player can switch it off again', () => {
    const room = two();
    room.message('c1', { type: 'rules', signal: true }, 100);
    const r = room.hello('c3', hello('Cy', 'key-cccccccc'), 500);
    const w = to(r, 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.rules).toEqual({ signal: true });
    // Only the host sets the room's rules.
    expect(to(room.message('c2', { type: 'rules', signal: false }, 550), 'c2')[0]).toMatchObject({ type: 'lobby', event: 'refused' });
    expect(room.rules.signal).toBe(true);
    const off = room.message('c1', { type: 'rules', signal: false }, 600);
    expect(rulesMsgs(off, 'c3')[0]).toMatchObject({ signal: false, by: 'p1' });
  });
});

describe('the room rules survive a hibernation', () => {
  it('a room that slept and woke still has radio range on, and a switch-off is not ignored', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    room.message('c1', { type: 'rules', signal: true }, 100);
    // Everyone sits still, the room is evicted, then it wakes from storage.
    const woke = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 20000, room.saveProps(), room.saveRules());
    expect(woke.rules.signal).toBe(true);
    const off = woke.message('c1', { type: 'rules', signal: false }, 20100);
    expect(off.out).toHaveLength(1);
    expect(woke.rules.signal).toBe(false);
    const late = woke.hello('c3', hello('Cy', 'key-cccccccc'), 20200);
    const w = to(late, 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.rules).toEqual({ signal: false });
  });

  it('restoring with no saved rules starts them off', () => {
    expect(RoomLogic.restore('ABCD', [], [], 0).rules.signal).toBe(false);
  });
});

import { MISSIONS } from '../src/shared/missions';
import type { MissionDef } from '../src/shared/mission-logic';

describe('missions in the room', () => {
  const missionMsgs = (r: Result, conn: string): Array<Extract<ServerMsg, { type: 'mission' }>> =>
    to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'mission' }> => m.type === 'mission');
  const crew = (n = 2): RoomLogic => {
    const room = new RoomLogic('ABCD');
    for (let i = 1; i <= n; i++) room.hello(`c${i}`, hello(`P${i}`, `key-${i}${i}${i}${i}${i}${i}${i}${i}`), 0);
    return room;
  };

  /** Clears the Tutorial's first stage (the controls), so the next report is the plank. */
  const learn = (room: RoomLogic, conn: string, at: number): void => {
    for (const obj of ['learn-drive', 'learn-hop', 'learn-boost', 'learn-drift']) room.message(conn, { type: 'mission', op: 'flag', obj }, at);
  };

  it('a new room has no mission, and says so in the welcome', () => {
    const room = new RoomLogic('ABCD');
    const w = to(room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0), 'c1').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.mission).toBeNull();
  });

  it('starting tells everyone, with who started it and the first stage', () => {
    const room = crew();
    const r = room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 1000);
    const m = missionMsgs(r, 'c2')[0]!;
    expect(m.event).toBe('start');
    expect(m.by).toBe('p1');
    expect(m.mission).toMatchObject({ id: 'tutorial', status: 'running', stage: 0, elapsedMs: 0, resets: 0 });
    expect(missionMsgs(r, 'c1')).toHaveLength(1); // the starter hears it too
  });

  it('is refused, to the asker only, when the mission does not exist, one is running, or the crew is too small', () => {
    const room = crew(1);
    for (const [id, name] of [['tutorial', 'Tutorial: The Terrace'], ['deadsignal', 'Dead Signal'], ['mudbog', 'Mud Bog Rescue']] as const) {
      const r = room.message('c1', { type: 'mission', op: 'start', id }, 0);
      expect(r.out).toHaveLength(1);
      expect(r.out[0]!.to).toEqual({ conn: 'c1' });
      expect(missionMsgs(r, 'c1')[0]).toMatchObject({ event: 'refused', reason: `${name} needs 2 players.` });
    }
    let r;
    expect(room.mission).toBeNull();

    const two = crew();
    expect(missionMsgs(two.message('c1', { type: 'mission', op: 'start', id: 'nope' }, 0), 'c1')[0]!.event).toBe('refused');
    two.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    r = two.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 100);
    expect(missionMsgs(r, 'c1')[0]).toMatchObject({ event: 'refused', reason: 'A mission is already running.' });
    // Only the host starts one.
    const other = crew();
    r = other.message('c2', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    expect(r.out).toHaveLength(1);
    expect(to(r, 'c2')[0]).toMatchObject({ type: 'lobby', event: 'refused', reason: expect.stringMatching(/only the host/i) });
    expect(other.mission).toBeNull();
  });

  it('reports move it along: a stage event, then the final one with stars from the room clock', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 1000);
    learn(room, 'c2', 1000);
    let r = room.message('c2', { type: 'mission', op: 'flag', obj: 'plank-held' }, 21000);
    expect(missionMsgs(r, 'c1')[0]).toMatchObject({ event: 'stage', mission: { stage: 2, elapsedMs: 20000 } });
    r = room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-ramp' }, 61000);
    expect(missionMsgs(r, 'c2')[0]!.event).toBe('stage');
    r = room.message('c2', { type: 'mission', op: 'reach', obj: 'reach-terrace' }, 101000);
    const done = missionMsgs(r, 'c1')[0]!;
    expect(done.event).toBe('complete');
    expect(done.by).toBe('p2');
    expect(done.mission).toMatchObject({ status: 'complete', elapsedMs: 100000, stars: 3 });
  });

  it('a slow or reset-ridden run earns fewer stars', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    room.message('c1', { type: 'mission', op: 'reset' }, 1000);
    learn(room, 'c1', 2000);
    room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-held' }, 5000);
    room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-ramp' }, 6000);
    const r = room.message('c1', { type: 'mission', op: 'reach', obj: 'reach-terrace' }, 999000);
    expect(missionMsgs(r, 'c2')[0]!.mission).toMatchObject({ status: 'complete', resets: 1, stars: 1 });
  });

  it('ignores reports for the wrong stage, the wrong kind, an unknown id, or when no mission runs', () => {
    const room = crew();
    expect(room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-held' }, 0).out).toHaveLength(0); // none running
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    expect(room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-ramp' }, 10).out).toHaveLength(0); // later stage
    expect(room.message('c1', { type: 'mission', op: 'reach', obj: 'plank-held' }, 10).out).toHaveLength(0); // wrong kind
    expect(room.message('c1', { type: 'mission', op: 'flag', obj: 'zzz' }, 10).out).toHaveLength(0);
    expect(room.message('c1', { type: 'mission', op: 'reset' }, 10).out).toHaveLength(1); // a reset is real news
  });

  it('abort ends it for everyone, and a new one can start', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    expect(to(room.message('c2', { type: 'mission', op: 'abort' }, 40), 'c2')[0]).toMatchObject({ type: 'lobby', event: 'refused' });
    expect(room.mission).not.toBeNull();
    const r = room.message('c1', { type: 'mission', op: 'abort' }, 50);
    expect(missionMsgs(r, 'c2')[0]).toMatchObject({ mission: null, event: 'abort', by: 'p1' });
    expect(room.mission).toBeNull();
    expect(missionMsgs(room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 60), 'c1')[0]!.event).toBe('start');
    expect(room.message('c1', { type: 'mission', op: 'abort' }, 70).out).toHaveLength(1);
    expect(room.message('c1', { type: 'mission', op: 'abort' }, 80).out).toHaveLength(0); // nothing to abort
  });

  it('starting puts the plank back where it started, unless a car is holding it', () => {
    const room = crew();
    room.message('c1', { type: 'attach', prop: 'plank1', end: 0 }, 0);
    room.message('c1', { type: 'detach', x: 5000, z: 5000, yaw: 100 }, 10); // set down somewhere else
    const r = room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 20);
    const prop = to(r, 'c2').find((m) => m.type === 'prop') as Extract<ServerMsg, { type: 'prop' }>;
    expect(prop.prop).toMatchObject({ id: 'plank1', h0: '', h1: '' });
    expect(prop.prop.x).not.toBe(5000);

    const held = crew();
    held.message('c1', { type: 'attach', prop: 'plank1', end: 0 }, 0);
    expect(to(held.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 20), 'c2').some((m) => m.type === 'prop')).toBe(false);
  });

  it('a late joiner is told where the mission is', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    learn(room, 'c1', 1000);
    room.message('c1', { type: 'mission', op: 'flag', obj: 'plank-held' }, 5000);
    const w = to(room.hello('c3', hello('Cy', 'key-cccccccc'), 8000), 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.mission).toMatchObject({ id: 'tutorial', status: 'running', stage: 2, elapsedMs: 8000 });
  });

  it('survives a hibernation: the stage and the running clock are restored', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 1000);
    learn(room, 'c2', 2000);
    room.message('c2', { type: 'mission', op: 'flag', obj: 'plank-held' }, 4000);
    const woke = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 30000, room.saveProps(), room.saveRules(), room.saveMission());
    expect(woke.missionInfo(30000)).toMatchObject({ id: 'tutorial', status: 'running', stage: 2, elapsedMs: 29000 });
    const r = woke.message('c1', { type: 'mission', op: 'flag', obj: 'plank-ramp' }, 31000);
    expect(missionMsgs(r, 'c2')[0]!.event).toBe('stage');
  });

  it('a room that wakes with nobody left from the group does not keep their mission', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    const woke = RoomLogic.restore('ABCD', room.save(), [], 99999, room.saveProps(), room.saveRules(), room.saveMission());
    expect(woke.mission).toBeNull();
  });

  it('the last player leaving ends it; others leaving does not', () => {
    const room = crew(3);
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 0);
    room.close('c3', 100);
    expect(room.mission).not.toBeNull();
    room.close('c2', 200);
    expect(room.mission).not.toBeNull();
    room.close('c1', 300);
    expect(room.mission).toBeNull();
  });

  describe('a mission that needs its own rules, and everyone to reach', () => {
    const TEST: MissionDef = {
      id: 'radio-test',
      name: 'Radio test',
      blurb: '',
      minPlayers: 1,
      rules: { signal: true },
      parSeconds: 100,
      stages: [{ id: 's', title: 'S', objectives: [{ id: 'all-reach', kind: 'reach', goal: 'terrace', who: 'all', text: 'all' }] }],
    };
    const withTest = (fn: () => void): void => {
      (MISSIONS as MissionDef[]).push(TEST);
      try {
        fn();
      } finally {
        (MISSIONS as MissionDef[]).pop();
      }
    };

    it('switches radio range on while it runs and puts it back after, whether it is completed or aborted', () => {
      withTest(() => {
        const room = crew();
        const start = room.message('c1', { type: 'mission', op: 'start', id: 'radio-test' }, 0);
        expect(to(start, 'c2').some((m) => m.type === 'rules' && m.signal)).toBe(true);
        expect(room.rules.signal).toBe(true);
        room.message('c1', { type: 'mission', op: 'reach', obj: 'all-reach' }, 100);
        const done = room.message('c2', { type: 'mission', op: 'reach', obj: 'all-reach' }, 200);
        expect(missionMsgs(done, 'c1')[0]!.event).toBe('complete');
        expect(to(done, 'c1').some((m) => m.type === 'rules' && !m.signal)).toBe(true);
        expect(room.rules.signal).toBe(false);

        room.message('c1', { type: 'mission', op: 'start', id: 'radio-test' }, 300);
        expect(room.rules.signal).toBe(true);
        room.message('c1', { type: 'mission', op: 'abort' }, 400);
        expect(room.rules.signal).toBe(false);
      });
    });

    it('does not touch a rule the room already had on', () => {
      withTest(() => {
        const room = crew();
        room.message('c1', { type: 'rules', signal: true }, 0);
        const r = room.message('c1', { type: 'mission', op: 'start', id: 'radio-test' }, 10);
        expect(to(r, 'c2').some((m) => m.type === 'rules')).toBe(false);
        room.message('c1', { type: 'mission', op: 'abort' }, 20);
        expect(room.rules.signal).toBe(true);
      });
    });

    it('a player leaving can complete an objective that needed everyone', () => {
      withTest(() => {
        const room = crew();
        room.message('c1', { type: 'mission', op: 'start', id: 'radio-test' }, 0);
        room.message('c1', { type: 'mission', op: 'reach', obj: 'all-reach' }, 100);
        const r = room.close('c2', 500);
        expect(r.out.some((o) => o.msg.type === 'mission' && o.msg.event === 'complete')).toBe(true);
        expect(room.mission?.status).toBe('complete');
      });
    });
  });
});

describe('goals', () => {
  it('a free goal is announced to everyone', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    const r = room.message('c1', { type: 'goal', id: 'terrace' }, 1000);
    expect(to(r, 'c2')).toContainEqual({ type: 'goal', id: 'terrace', by: 'p1' });
  });

  it('a goal that only a mission uses is ignored if a client sends it on its own', () => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    const r = room.message('c1', { type: 'goal', id: 'rock-far' }, 1000);
    expect(r.out).toEqual([]);
  });
});

describe('the crew toolbox in the room', () => {
  const two = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    return room;
  };
  const tools = (r: Result, conn = 'c2'): Extract<ServerMsg, { type: 'tools' }>[] => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'tools' }> => m.type === 'tools');
  const drop = (kind: 'b' | 's', x = 300, z = 400): ClientMsg => ({ type: 'tool', op: 'drop', kind, x, z, yaw: 500 });

  it('a new player is welcomed with the stock and the yard', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    const r = room.hello('c3', hello('Cy', 'key-cccccccc', 'relay'), 20);
    const w = to(r, 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.tools?.s).toBe('b1s2');
    expect(w.tools?.p).toHaveLength(1);
  });

  it('a drop is told to everyone, including the one who dropped it', () => {
    const room = two();
    const r = room.message('c1', drop('b'), 10);
    for (const conn of ['c1', 'c2']) {
      const t = tools(r, conn);
      expect(t).toHaveLength(1);
      expect(t[0]).toMatchObject({ event: 'drop', by: 'p1', kind: 'beacon' });
      expect(t[0]!.tools.p[0]).toMatchObject({ k: 'b', x: 300, z: 400, b: 'p1' });
      expect(t[0]!.tools.s).toBe('b1s2');
    }
  });

  it('another player can pick it up back into the stock', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    const id = room.tools.placed[0]!.id;
    const r = room.message('c2', { type: 'tool', op: 'pickup', id }, 20);
    expect(tools(r, 'c1')[0]).toMatchObject({ event: 'pickup', by: 'p2', kind: 'beacon' });
    expect(room.tools.placed).toHaveLength(0);
    expect(room.tools.stock.beacon).toBe(2);
  });

  it('refuses, to the sender only, a kind that has run out and a missing item', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    room.message('c1', drop('b'), 10);
    let r = room.message('c2', drop('b'), 11);
    expect(tools(r, 'c2')[0]).toMatchObject({ event: 'refused' });
    expect(to(r, 'c1').filter((m) => m.type === 'tools')).toHaveLength(0);
    r = room.message('c2', { type: 'tool', op: 'pickup', id: 'o99' }, 12);
    expect(tools(r, 'c2')[0]).toMatchObject({ event: 'refused' });
  });

  it('a drop far from the car is refused once the room knows where the car is', () => {
    const room = two();
    room.message('c1', { ...pose, x: 0, z: 0 }, 5);
    const r = room.message('c1', drop('b', 5000, 5000), 10);
    expect(tools(r, 'c1')[0]).toMatchObject({ event: 'refused' });
    expect(room.tools.placed).toHaveLength(0);
    const near = room.message('c1', drop('b', 200, 100), 11);
    expect(tools(near, 'c1')[0]).toMatchObject({ event: 'drop' });
  });

  it('picking up from across the yard is refused, nearby is fine', () => {
    const room = two();
    room.message('c1', drop('b', 200, 0), 10);
    const id = room.tools.placed[0]!.id;
    room.message('c2', { ...pose, x: 6000, z: 0 }, 11);
    expect(tools(room.message('c2', { type: 'tool', op: 'pickup', id }, 12), 'c2')[0]).toMatchObject({ event: 'refused' });
    room.message('c2', { ...pose, x: 400, z: 0 }, 13);
    expect(tools(room.message('c2', { type: 'tool', op: 'pickup', id }, 14), 'c2')[0]).toMatchObject({ event: 'pickup' });
  });

  it('a mission that offers only some tools refuses the others', () => {
    const room = two();
    room.message('c1', { type: 'mission', op: 'start', id: 'deadsignal' }, 5);
    const stake = tools(room.message('c1', drop('s'), 10), 'c1')[0]!;
    expect(stake).toMatchObject({ event: 'refused' });
    expect(tools(room.message('c1', drop('b'), 11), 'c1')[0]).toMatchObject({ event: 'drop' });
  });

  it('an unknown tool letter is refused', () => {
    const room = two();
    const r = room.message('c1', { type: 'tool', op: 'drop', kind: 'q', x: 300, z: 400, yaw: 0 }, 10);
    expect(tools(r, 'c1')[0]).toMatchObject({ event: 'refused' });
  });

  it('refuses a drop outside the yard', () => {
    const room = two();
    const r = room.message('c1', drop('b', 9500, 0), 10);
    expect(tools(r, 'c1')[0]).toMatchObject({ event: 'refused' });
  });

  it('starting a mission gives a full box and an empty yard', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    const r = room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 20);
    expect(tools(r, 'c2')[0]).toMatchObject({ event: 'reset' });
    expect(room.tools.placed).toHaveLength(0);
    expect(room.tools.stock).toEqual({ beacon: 2, stake: 2 });
  });

  it('a mission run carries a seed, the same for a late joiner and after a hibernation, and a new run gets another', () => {
    const room = two();
    const r = room.message('c1', { type: 'mission', op: 'start', id: 'deadsignal' }, 1000);
    const seed = room.mission?.seed;
    expect(seed).toBeGreaterThan(0);
    const info = to(r, 'c2').find((m) => m.type === 'mission');
    expect(info).toMatchObject({ mission: { seed } });
    const back = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 1100, room.saveProps(), room.saveRules(), room.saveMission(), room.saveTools());
    expect(back.mission?.seed).toBe(seed);
    room.message('c1', { type: 'mission', op: 'abort' }, 2000);
    room.message('c1', { type: 'mission', op: 'start', id: 'deadsignal' }, 3000);
    expect(room.mission?.seed).not.toBe(seed);
  });

  it('survives a hibernation with the players still there', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    room.message('c1', drop('s'), 11);
    const back = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 100, room.saveProps(), room.saveRules(), room.saveMission(), room.saveTools());
    expect(back.tools.placed).toHaveLength(2);
    expect(back.tools.stock).toEqual(room.tools.stock);
    expect(back.tools.next).toBe(room.tools.next);
    const r = back.message('c2', { type: 'tool', op: 'pickup', id: back.tools.placed[0]!.id }, 101);
    expect(tools(r, 'c1')[0]).toMatchObject({ event: 'pickup' });
  });

  it('an empty room hands the next group a fresh box', () => {
    const room = two();
    room.message('c1', drop('b'), 10);
    room.close('c1', 20);
    room.close('c2', 21);
    expect(room.tools.placed).toHaveLength(0);
    expect(room.tools.stock).toEqual({ beacon: 2, stake: 2 });
    const back = RoomLogic.restore('ABCD', [], [], 200, [], { signal: false }, null, { slots: [null, null], placed: [{ id: 'o1', kind: 'cone', x: 1, z: 1, yaw: 0, by: 'p1' }], next: 2 } as never);
    expect(back.tools.placed).toHaveLength(0);
  });
});

describe('a Relay charging the team battery', () => {
  const two = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa', 'relay'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'scout'), 0);
    return room;
  };
  const charges = (r: Result, conn: string) => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'charge' }> => m.type === 'charge');

  it('tops it up for everyone and says where the Relay was', () => {
    const room = two();
    room.message('c2', { type: 'nitro', on: true }, 1000);
    room.message('c2', { type: 'nitro', on: false }, 6000); // used half
    const before = room.battery.snapshot(6000).level;
    const r = room.message('c1', { type: 'charge', x: 6500, z: -6000 }, 6000);
    for (const conn of ['c1', 'c2']) {
      expect(charges(r, conn)[0]).toMatchObject({ by: 'p1', ok: true, x: 6500, z: -6000 });
      expect(to(r, conn).some((m) => m.type === 'battery')).toBe(true);
    }
    expect(room.battery.snapshot(6000).level).toBeCloseTo(Math.min(1, before + 0.3), 3);
  });

  it('only a Relay truck can', () => {
    const room = two();
    const r = room.message('c2', { type: 'charge', x: 0, z: 0 }, 1000);
    expect(charges(r, 'c2')[0]).toMatchObject({ ok: false });
    expect(charges(r, 'c1')).toHaveLength(0);
  });

  it('is on a cooldown, and tells you how long', () => {
    const room = two();
    room.message('c1', { type: 'charge', x: 0, z: 0 }, 1000);
    const r = room.message('c1', { type: 'charge', x: 0, z: 0 }, 6000);
    expect(charges(r, 'c1')[0]).toMatchObject({ ok: false, wait: 15 });
    expect(charges(room.message('c1', { type: 'charge', x: 0, z: 0 }, 21500), 'c2')[0]).toMatchObject({ ok: true });
  });

  it('a player who turns into a Relay can charge, and one who leaves forgets the cooldown', () => {
    const room = two();
    room.message('c2', { type: 'car', role: 'relay' }, 100);
    expect(charges(room.message('c2', { type: 'charge', x: 0, z: 0 }, 200), 'c1')[0]).toMatchObject({ ok: true, by: 'p2' });
  });
});

describe('the Hauler winch in the room', () => {
  const crew = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa', 'hauler'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'scout'), 0);
    return room;
  };
  const winches = (r: Result, conn: string) => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'winch' }> => m.type === 'winch');

  it('hooks a teammate, tells everyone, and drains the team battery like a boost', () => {
    const room = crew();
    const r = room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    for (const conn of ['c1', 'c2']) expect(winches(r, conn)[0]).toMatchObject({ by: 'p1', on: true, target: 'p2' });
    expect(room.battery.snapshot(1000).boosters).toBe(1);
    expect(room.battery.snapshot(6000).level).toBeCloseTo(0.5, 2); // 5 s of reeling is half a battery
  });

  it('stopping gives the battery its refill back and tells everyone', () => {
    const room = crew();
    room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    const r = room.message('c1', { type: 'winch', op: 'stop' }, 3000);
    expect(winches(r, 'c2')[0]).toMatchObject({ by: 'p1', on: false });
    expect(room.battery.snapshot(3000).boosters).toBe(0);
  });

  it('only a Hauler has a winch', () => {
    const room = crew();
    const r = room.message('c2', { type: 'winch', op: 'start', target: 'p1' }, 1000);
    expect(winches(r, 'c2')[0]).toMatchObject({ on: false });
    expect(winches(r, 'c1')).toHaveLength(0);
    expect(room.battery.snapshot(1000).boosters).toBe(0);
  });

  it('cannot hook yourself, a player who is not there, or a stake that is not there', () => {
    const room = crew();
    for (const target of ['p1', 'p4', 'o7']) {
      const r = room.message('c1', { type: 'winch', op: 'start', target }, 1000);
      expect(winches(r, 'c1')[0]).toMatchObject({ on: false });
    }
    expect(room.battery.snapshot(1000).boosters).toBe(0);
  });

  it('can hook a stake that has been put down, and lets go when the stake is picked up', () => {
    const room = crew();
    room.message('c2', { type: 'tool', op: 'drop', kind: 's', x: 500, z: 500, yaw: 0 }, 500); // a stake
    const id = room.tools.placed[0]!.id;
    expect(winches(room.message('c1', { type: 'winch', op: 'start', target: id }, 1000), 'c2')[0]).toMatchObject({ on: true, target: id });
    const r = room.message('c2', { type: 'tool', op: 'pickup', id }, 2000);
    expect(winches(r, 'c1')[0]).toMatchObject({ on: false, by: 'p1' });
    expect(room.battery.snapshot(2000).boosters).toBe(0);
  });

  it('a beacon is not an anchor', () => {
    const room = crew();
    room.message('c2', { type: 'tool', op: 'drop', kind: 'b', x: 500, z: 500, yaw: 0 }, 500); // a beacon
    const r = room.message('c1', { type: 'winch', op: 'start', target: room.tools.placed[0]!.id }, 1000);
    expect(winches(r, 'c1')[0]).toMatchObject({ on: false });
  });

  it('refuses when the battery is empty', () => {
    const room = crew();
    room.message('c2', { type: 'nitro', on: true }, 0);
    room.battery.snapshot(11000); // ran dry
    const r = room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 11000);
    expect(winches(r, 'c1')[0]).toMatchObject({ on: false, reason: expect.stringMatching(/battery/i) });
  });

  it('hooking something new lets go of the old one, and only one drain is kept', () => {
    const room = crew();
    room.hello('c3', hello('Cy', 'key-cccccccc', 'relay'), 0);
    room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    const r = room.message('c1', { type: 'winch', op: 'start', target: 'p3' }, 2000);
    expect(winches(r, 'c2').map((m) => `${m.on}:${m.target ?? ''}`)).toEqual(['false:', 'true:p3']);
    expect(room.battery.snapshot(2000).boosters).toBe(1);
  });

  it('turning into another car, the hooked player leaving, or the Hauler leaving, all let go', () => {
    let room = crew();
    room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    expect(winches(room.message('c1', { type: 'car', role: 'scout' }, 2000), 'c2').some((m) => !m.on)).toBe(true);
    expect(room.battery.snapshot(2000).boosters).toBe(0);

    room = crew();
    room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    expect(winches(room.close('c2', 2000), 'c1').some((m) => !m.on && m.by === 'p1')).toBe(true);
    expect(room.battery.snapshot(2000).boosters).toBe(0);

    room = crew();
    room.message('c1', { type: 'winch', op: 'start', target: 'p2' }, 1000);
    expect(winches(room.close('c1', 2000), 'c2').some((m) => !m.on)).toBe(true);
    expect(room.battery.snapshot(2000).boosters).toBe(0);
  });
});

describe('the winch and the stuck bot', () => {
  const crew = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa', 'hauler'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'scout'), 0);
    return room;
  };
  const winches = (r: Result, conn: string) => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'winch' }> => m.type === 'winch');

  it('there is no bot to hook outside Mud Bog Rescue', () => {
    const room = crew();
    const r = room.message('c1', { type: 'winch', op: 'start', target: 'bot' }, 1000);
    expect(winches(r, 'c1')[0]).toMatchObject({ on: false, reason: 'There is no bot to hook.' });
  });

  it('hooks the bot while the mission runs, and lets go when it is aborted', () => {
    const room = crew();
    room.message('c1', { type: 'mission', op: 'start', id: 'mudbog' }, 1000);
    const on = room.message('c1', { type: 'winch', op: 'start', target: 'bot' }, 2000);
    expect(winches(on, 'c2')[0]).toMatchObject({ by: 'p1', on: true, target: 'bot' });
    expect(room.battery.snapshot(2000).boosters).toBe(1);
    const back = room.message('c1', { type: 'mission', op: 'abort' }, 3000);
    expect(winches(back, 'c2').some((m) => !m.on && m.by === 'p1')).toBe(true);
    expect(room.battery.snapshot(3000).boosters).toBe(0);
  });
});

describe('the room map', () => {
  const two = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    return room;
  };
  const maps = (r: Result, conn: string) => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'map' }> => m.type === 'map');

  it('a new room is on the backyard and says so in the welcome', () => {
    const room = new RoomLogic('ABCD');
    const r = room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    const w = to(r, 'c1').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.map).toBe('backyard');
    expect(room.map).toBe('backyard');
  });

  it('the host can change it, and everyone is told who did; nobody else can', () => {
    const room = two();
    const no = room.message('c2', { type: 'map', id: 'field' }, 50);
    expect(no.out).toHaveLength(1);
    expect(to(no, 'c2')[0]).toMatchObject({ type: 'lobby', event: 'refused', reason: 'Only the host (Ada) can do that.' });
    expect(room.map).toBe('backyard');
    const r = room.message('c1', { type: 'map', id: 'field' }, 100);
    for (const conn of ['c1', 'c2']) expect(maps(r, conn)[0]).toEqual({ type: 'map', id: 'field', by: 'p1' });
    expect(room.map).toBe('field');
  });

  it('asking for the map it is already on says nothing; an unknown map is refused to the sender only', () => {
    const room = two();
    expect(room.message('c1', { type: 'map', id: 'backyard' }, 100).out).toEqual([]);
    const r = room.message('c1', { type: 'map', id: 'venus' }, 100);
    expect(maps(r, 'c1')[0]).toMatchObject({ id: 'backyard', reason: expect.stringMatching(/no such map/i) });
    expect(maps(r, 'c2')).toHaveLength(0);
    expect(room.map).toBe('backyard');
  });

  it('cannot change while a mission runs', () => {
    const room = two();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 100);
    const r = room.message('c1', { type: 'map', id: 'field' }, 200);
    expect(maps(r, 'c1')[0]).toMatchObject({ reason: expect.stringMatching(/mission/i) });
    expect(room.map).toBe('backyard');
  });

  it('a new place starts clean: no radio rule, a full box, the plank where it starts', () => {
    const room = two();
    room.message('c1', { type: 'rules', signal: true }, 50);
    room.message('c1', { type: 'tool', op: 'drop', kind: 'b', x: 300, z: 300, yaw: 0 }, 60);
    room.message('c1', { type: 'attach', prop: 'plank1', end: 0 }, 70);
    room.message('c1', { type: 'map', id: 'field' }, 100);
    expect(room.rules.signal).toBe(false);
    expect(room.tools.placed).toHaveLength(0);
    expect(room.tools.stock).toEqual({ beacon: 2, stake: 2 });
    expect(room.props.holding('p1')).toBeNull();
    expect(room.mission).toBeNull();
  });

  it('missions and the radio rule are refused on a map without them', () => {
    const room = two();
    room.message('c1', { type: 'map', id: 'field' }, 100);
    const m = room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 200);
    expect(to(m, 'c1').some((x) => x.type === 'mission' && x.event === 'refused' && /backyard/i.test(x.reason ?? ''))).toBe(true);
    expect(room.mission).toBeNull();
    expect(room.message('c1', { type: 'rules', signal: true }, 300).out).toEqual([]);
    expect(room.rules.signal).toBe(false);
  });

  it('the toolbox reaches the whole of a big map but not beyond it', () => {
    const room = two();
    room.message('c1', { type: 'map', id: 'field' }, 100);
    const far = room.message('c1', { type: 'tool', op: 'drop', kind: 'b', x: 20000, z: 0, yaw: 0 }, 200);
    expect(to(far, 'c1').some((m) => m.type === 'tools' && m.event === 'drop')).toBe(true); // 200 m out is inside a 450 m map
    const out = room.message('c1', { type: 'tool', op: 'drop', kind: 'b', x: 23000, z: 0, yaw: 0 }, 300);
    expect(to(out, 'c1').some((m) => m.type === 'tools' && m.event === 'refused')).toBe(true);
  });

  it('survives a hibernation: the room wakes on the same map, and a bad saved map falls back to the backyard', () => {
    const room = two();
    room.message('c1', { type: 'map', id: 'field' }, 100);
    const back = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 500, room.saveProps(), room.saveRules(), room.saveMission(), room.saveTools(), room.saveMap());
    expect(back.map).toBe('field');
    expect(RoomLogic.restore('ABCD', [], [], 0, [], { signal: false }, null, null, 'gone').map).toBe('backyard');
    expect(RoomLogic.restore('ABCD', [], [], 0).map).toBe('backyard');
  });
});

describe('a drawn track in the room', () => {
  const stadium = (): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    const R = 70;
    for (let i = 0; i <= 60; i++) out.push([-150 + (i / 60) * 300, -R]);
    for (let a = 0; a <= 180; a += 6) out.push([150 + Math.sin((a * Math.PI) / 180) * R, -R + R - Math.cos((a * Math.PI) / 180) * R]);
    for (let i = 0; i <= 60; i++) out.push([150 - (i / 60) * 300, R]);
    for (let a = 0; a <= 174; a += 6) out.push([-150 - Math.sin((a * Math.PI) / 180) * R, R - R + Math.cos((a * Math.PI) / 180) * R]);
    return out;
  };
  const drawing: Drawing = { ...emptyDrawing('field'), name: 'Ring', stroke: stadium() };
  const shared = prepareShare(drawing);
  if (!shared.ok) throw new Error(shared.message);
  const code = shared.code;
  const two = (): RoomLogic => {
    const room = new RoomLogic('ABCD');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    return room;
  };
  const maps = (r: Result, conn: string) => to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'map' }> => m.type === 'map');

  it('puts the track in the room and tells everyone, with the code', () => {
    const room = two();
    const r = room.message('c1', { type: 'track', code }, 100);
    for (const conn of ['c1', 'c2']) expect(maps(r, conn)[0]).toEqual({ type: 'map', id: 'custom', by: 'p1', track: code });
    expect(room.map).toBe('custom');
    expect(room.track).toBe(code);
  });

  it('a later joiner is welcomed with the map and the code', () => {
    const room = two();
    room.message('c1', { type: 'track', code }, 100);
    const r = room.hello('c3', hello('Cy', 'key-cccccccc', 'relay'), 200);
    const w = to(r, 'c3').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.map).toBe('custom');
    expect(w.track).toBe(code);
  });

  it('a normal welcome has no track', () => {
    const room = new RoomLogic('ABCD');
    const w = to(room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0), 'c1').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.track).toBeUndefined();
  });

  it('putting the same track again says nothing; a different one replaces it', () => {
    const room = two();
    room.message('c1', { type: 'track', code }, 100);
    expect(room.message('c2', { type: 'track', code }, 200).out).toEqual([]);
    const other = prepareShare({ ...drawing, theme: 'moon' });
    if (!other.ok) throw new Error(other.message);
    expect(to(room.message('c2', { type: 'track', code: other.code }, 250), 'c2')[0]).toMatchObject({ type: 'lobby', event: 'refused' });
    expect(room.track).toBe(code);
    const r = room.message('c1', { type: 'track', code: other.code }, 300);
    expect(maps(r, 'c2')[0]).toMatchObject({ id: 'custom', track: other.code });
    expect(room.track).toBe(other.code);
  });

  it('refuses text that is not a track, and a drawing that is not a road, to the sender only', () => {
    const room = two();
    const bad = room.message('c1', { type: 'track', code: 'AAAAAAAA' }, 100);
    expect(maps(bad, 'c1')[0]).toMatchObject({ id: 'backyard', reason: expect.stringMatching(/not a track/i) });
    expect(maps(bad, 'c2')).toHaveLength(0);
    const tiny = encodeDrawing({ ...drawing, stroke: [[0, 0], [10, 0], [20, 0]] });
    const r = room.message('c1', { type: 'track', code: tiny }, 100);
    expect(maps(r, 'c1')[0]).toMatchObject({ reason: expect.stringMatching(/not a road/i) });
    expect(room.map).toBe('backyard');
    expect(room.track).toBeNull();
  });

  it('the map list cannot pick the drawn map, and any other map clears the track', () => {
    const room = two();
    expect(maps(room.message('c1', { type: 'map', id: 'custom' }, 50), 'c1')[0]).toMatchObject({ reason: expect.stringMatching(/editor/i) });
    room.message('c1', { type: 'track', code }, 100);
    expect(maps(room.message('c1', { type: 'map', id: 'custom' }, 150), 'c1')[0]).toMatchObject({ id: 'custom', reason: expect.any(String) });
    const r = room.message('c1', { type: 'map', id: 'field' }, 200);
    expect(maps(r, 'c2')[0]).toEqual({ type: 'map', id: 'field', by: 'p1' });
    expect(room.map).toBe('field');
    expect(room.track).toBeNull();
  });

  it('is refused while a mission runs, and starts the new place clean', () => {
    const room = two();
    room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 100);
    expect(room.mission?.status).toBe('running');
    expect(maps(room.message('c1', { type: 'track', code }, 200), 'c1')[0]).toMatchObject({ reason: expect.stringMatching(/mission/i) });
    expect(room.map).toBe('backyard');
    const fresh = two();
    fresh.rules = { signal: true };
    fresh.message('c1', { type: 'track', code }, 100);
    expect(fresh.rules.signal).toBe(false);
  });

  it('survives a hibernation; a room whose track was lost falls back to the backyard', () => {
    const room = two();
    room.message('c1', { type: 'track', code }, 100);
    const back = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 500, room.saveProps(), room.saveRules(), room.saveMission(), room.saveTools(), room.saveMap(), room.saveRace(), room.saveTrack());
    expect(back.map).toBe('custom');
    expect(back.track).toBe(code);
    const lost = RoomLogic.restore('ABCD', room.save(), ['c1', 'c2'], 500, [], { signal: false }, null, null, 'custom', null, null);
    expect(lost.map).toBe('backyard');
    expect(lost.track).toBeNull();
    expect(RoomLogic.restore('ABCD', [], [], 0, [], { signal: false }, null, null, 'custom', null, 'not a track').map).toBe('backyard');
  });
});

describe('races in the room', () => {
  const lastRace = (r: Result): Extract<ServerMsg, { type: 'race' }> | undefined => r.out.map((o) => o.msg).filter((m): m is Extract<ServerMsg, { type: 'race' }> => m.type === 'race').pop();
  const onField = (n = 2, roles: Array<'scout' | 'hauler' | 'relay'> = ['scout', 'scout', 'scout', 'scout']): RoomLogic => {
    const room = new RoomLogic('RACE');
    for (let i = 1; i <= n; i++) room.hello(`c${i}`, hello(`P${i}`, `key-${i}${i}${i}${i}${i}${i}${i}${i}`, roles[i - 1]), 0);
    room.message('c1', { type: 'map', id: 'field' }, 0);
    return room;
  };
  const start = (room: RoomLogic, mode: 'class' | 'mixed' = 'class', now = 1000) => room.message('c1', { type: 'race', op: 'start', id: 'proving-loop', mode }, now);

  it('starts on the map the course is on, for everyone, with a countdown', () => {
    const room = onField();
    const r = start(room);
    const m = lastRace(r)!;
    expect(m.event).toBe('start');
    expect(m.by).toBe('p1');
    expect(m.race).toMatchObject({ id: 'proving-loop', mode: 'class', phase: 'countdown', laps: 3 });
    expect(m.race!.racers.map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(m.race!.elapsedMs).toBeLessThan(0);
    expect(r.out.every((o) => o.to === 'all')).toBe(true);
  });
  it('is refused on the wrong map, for an unknown course, and while one is on', () => {
    const room = new RoomLogic('RACE');
    room.hello('c1', hello('A', 'key-aaaaaaaa'), 0);
    expect(lastRace(start(room))!.event).toBe('refused'); // the backyard has no such course
    const field = onField();
    expect(lastRace(field.message('c1', { type: 'race', op: 'start', id: 'nope', mode: 'class' }, 5))!.reason).toMatch(/no such race/);
    start(field);
    expect(lastRace(start(field, 'class', 2000))!.reason).toMatch(/already/);
  });
  it('a class race needs everyone in the same kind of car', () => {
    const room = onField(2, ['scout', 'hauler']);
    const r = start(room, 'class');
    expect(lastRace(r)!.event).toBe('refused');
    expect(lastRace(r)!.reason).toMatch(/same|one kind/);
    expect(room.race).toBeNull();
    expect(lastRace(start(room, 'mixed'))!.event).toBe('start');
  });
  it('a refusal goes to the sender only', () => {
    const room = onField(2, ['scout', 'hauler']);
    const r = start(room, 'class');
    expect(r.out).toHaveLength(1);
    expect(r.out[0]!.to).toEqual({ conn: 'c1' });
  });
  it('takes gate reports in order and tells everyone; a lap and a finish are announced', () => {
    const room = onField(1);
    start(room);
    const go = 1000 + 4000;
    let t = go;
    const events: Array<string | undefined> = [];
    for (let lap = 0; lap < 3; lap++) {
      for (let i = 1; i <= 16; i++) {
        t += 6000;
        events.push(lastRace(room.message('c1', { type: 'race', op: 'gate', i: i % 16 }, t))?.event);
      }
    }
    expect(events.filter(Boolean)).toEqual(['lap', 'lap', 'complete']);
    expect(room.race!.finishedAt).not.toBeNull();
  });
  it('a wrong gate or an impossibly fast one changes nothing and says nothing', () => {
    const room = onField(1);
    start(room);
    expect(room.message('c1', { type: 'race', op: 'gate', i: 3 }, 6000).out).toEqual([]);
    expect(room.message('c1', { type: 'race', op: 'gate', i: 1 }, 5001).out).toEqual([]); // 1 ms after green, 40 m away
    expect(room.message('c1', { type: 'race', op: 'gate', i: 1 }, 6500).out).toHaveLength(1);
  });
  it('a reset costs a penalty, and is told to everyone', () => {
    const room = onField(1);
    start(room);
    const m = lastRace(room.message('c1', { type: 'race', op: 'reset' }, 7000))!;
    expect(m.race!.racers[0]!.penaltyMs).toBe(5000);
  });
  it('the host can end it, and everyone is told', () => {
    const room = onField();
    start(room);
    expect(room.message('c2', { type: 'race', op: 'abort' }, 1500).out[0]!.msg).toMatchObject({ type: 'lobby', event: 'refused' });
    expect(room.race).not.toBeNull();
    const r = room.message('c1', { type: 'race', op: 'abort' }, 2000);
    expect(lastRace(r)).toMatchObject({ race: null, event: 'abort', by: 'p1' });
    expect(room.race).toBeNull();
  });
  it('the welcome carries the race, so a late joiner sees it', () => {
    const room = onField();
    start(room);
    const r = room.hello('c3', hello('Late', 'key-33333333'), 2000);
    const w = r.out.map((o) => o.msg).find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.race).toMatchObject({ id: 'proving-loop', phase: 'countdown' });
    expect(w.race!.racers.map((x) => x.id)).toEqual(['p1', 'p2']); // they watch: they are not on the grid
  });
  it('nobody can change the map or start a mission or a second race during one', () => {
    const room = onField();
    start(room);
    const m = room.message('c1', { type: 'map', id: 'backyard' }, 2000);
    expect(m.out[0]!.msg).toMatchObject({ type: 'map', reason: expect.stringMatching(/race/) });
    expect(room.map).toBe('field');
  });
  it('a mission cannot start during a race either', () => {
    const room = new RoomLogic('RACE');
    room.hello('c1', hello('A', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('B', 'key-bbbbbbbb'), 0);
    room.race = { id: 'proving-loop', mode: 'class', goAt: 5000, racers: [], startedBy: 'p1', finishedAt: null };
    const r = room.message('c1', { type: 'mission', op: 'start', id: 'tutorial' }, 1000);
    expect(r.out[0]!.msg).toMatchObject({ type: 'mission', event: 'refused', reason: expect.stringMatching(/race/) });
  });
  it('a finished race does not block the next one', () => {
    const room = onField(1);
    start(room);
    let t = 5000;
    for (let lap = 0; lap < 3; lap++) for (let i = 1; i <= 16; i++) room.message('c1', { type: 'race', op: 'gate', i: i % 16 }, (t += 6000));
    expect(lastRace(start(room, 'class', t + 1000))!.event).toBe('start');
  });
  it('each driver keeps their own nitro tank: the team battery is not spent in a race', () => {
    const room = onField();
    const before = room.battery.snapshot(0).level;
    start(room);
    const r = room.message('c1', { type: 'nitro', on: true }, 6000);
    expect(r.out.map((o) => o.msg.type)).toEqual(['nitro']); // the flame, and no battery message
    expect(room.battery.isBoosting('p1')).toBe(false);
    expect(room.battery.snapshot(6000).level).toBe(before);
  });
  it('the team battery is used again once the race is over', () => {
    const room = onField(1);
    start(room);
    room.message('c1', { type: 'race', op: 'abort' }, 6000);
    const r = room.message('c1', { type: 'nitro', on: true }, 7000);
    expect(r.out.map((o) => o.msg.type)).toContain('battery');
  });
  it('a player who leaves drops out; the last one racing leaving ends it and the room clears when empty', () => {
    const room = onField(2);
    start(room);
    const r = room.close('c2', 9000);
    expect(room.race!.racers.map((x) => x.id)).toEqual(['p1']);
    expect(r.out.some((o) => o.msg.type === 'race')).toBe(true);
    room.close('c1', 9500);
    expect(room.race).toBeNull();
  });
  it('a mixed race lets a racer change car, with a cooldown the room keeps, and tells everyone', () => {
    const room = onField(2, ['scout', 'hauler']);
    start(room, 'mixed');
    const go = 1000 + 4000;
    const r1 = room.message('c1', { type: 'race', op: 'car', role: 'relay' }, go + 10000);
    expect(r1.out.map((o) => o.msg.type)).toEqual(['car', 'race']);
    expect(room.race!.racers[0]!.role).toBe('relay');
    expect(room.players.get('p1')!.role).toBe('relay');
    const m = lastRace(r1)!;
    expect(m.race!.racers[0]!.switchIn).toBe(20000);
    // too soon
    const r2 = room.message('c1', { type: 'race', op: 'car', role: 'scout' }, go + 15000);
    expect(r2.out).toHaveLength(1);
    expect(lastRace(r2)).toMatchObject({ event: 'refused', reason: expect.stringMatching(/ready in 15 s/) });
    expect(room.race!.racers[0]!.role).toBe('relay');
    // after the cooldown
    expect(lastRace(room.message('c1', { type: 'race', op: 'car', role: 'scout' }, go + 30001))!.event).toBeUndefined();
    expect(room.race!.racers[0]!.role).toBe('scout');
  });
  it('a class race refuses it', () => {
    const room = onField();
    start(room, 'class');
    const r = room.message('c1', { type: 'race', op: 'car', role: 'hauler' }, 1000 + 4000 + 5000);
    expect(lastRace(r)).toMatchObject({ event: 'refused', reason: expect.stringMatching(/class race/) });
    expect(room.race!.racers[0]!.role).toBe('scout');
  });
  it('on the grid a change is free, and costs no cooldown', () => {
    const room = onField(2, ['scout', 'hauler']);
    start(room, 'mixed');
    expect(lastRace(room.message('c1', { type: 'race', op: 'car', role: 'relay' }, 2000))!.event).toBeUndefined();
    expect(lastRace(room.message('c1', { type: 'race', op: 'car', role: 'hauler' }, 2500))!.event).toBeUndefined();
    expect(room.race!.racers[0]!.switchAt).toBeNull();
  });
  it('the saved race keeps the adjusted time and the cooldown', () => {
    const room = onField(2, ['scout', 'hauler']);
    start(room, 'mixed');
    room.message('c1', { type: 'race', op: 'car', role: 'relay' }, 15000);
    const saved = room.saveRace();
    const woke = RoomLogic.restore('RACE', room.save(), ['c1', 'c2'], 16000, [], { signal: false }, null, null, 'field', saved);
    expect(woke.race!.racers[0]).toMatchObject({ role: 'relay', switchAt: 15000 });
    // an older save with no such fields gets sane defaults
    const old = JSON.parse(JSON.stringify(saved));
    for (const r of old.racers) { delete r.adjMs; delete r.adjAt; delete r.switchAt; }
    const woke2 = RoomLogic.restore('RACE', room.save(), ['c1', 'c2'], 16000, [], { signal: false }, null, null, 'field', old);
    expect(woke2.race!.racers[0]).toMatchObject({ adjMs: 0, adjAt: 0, switchAt: null });
  });
  it('survives a hibernation, and is dropped when nobody is left', () => {
    const room = onField();
    start(room);
    const saved = room.saveRace();
    const woke = RoomLogic.restore('RACE', room.save(), ['c1', 'c2'], 5000, [], { signal: false }, null, null, 'field', saved);
    expect(woke.race).toMatchObject({ id: 'proving-loop', goAt: 5000 });
    expect(woke.raceInfo(5000)!.racers).toHaveLength(2);
    const empty = RoomLogic.restore('RACE', room.save(), [], 5000, [], { signal: false }, null, null, 'field', saved);
    expect(empty.race).toBeNull();
    const junk = RoomLogic.restore('RACE', room.save(), ['c1'], 5000, [], { signal: false }, null, null, 'field', { ...saved!, id: 'ghost' });
    expect(junk.race).toBeNull();
  });
});

describe('the lobby and its host', () => {
  const lobbyMsgs = (r: Result, conn: string): Array<Extract<ServerMsg, { type: 'lobby' }>> =>
    to(r, conn).filter((m): m is Extract<ServerMsg, { type: 'lobby' }> => m.type === 'lobby');
  const room3 = (map: 'backyard' | 'field' = 'backyard'): RoomLogic => {
    const room = new RoomLogic('LOBY');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0);
    room.hello('c3', hello('Cy', 'key-cccccccc'), 0);
    if (map !== 'backyard') room.message('c1', { type: 'map', id: map }, 0);
    return room;
  };

  it('the first in is the host, and the welcome says how the room stands', () => {
    const room = new RoomLogic('LOBY');
    const w = to(room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0), 'c1').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w.lobby).toEqual({ host: 'p1', session: 'lobby', plan: { kind: 'free' }, ready: [] });
    const w2 = to(room.hello('c2', hello('Bo', 'key-bbbbbbbb'), 0), 'c2').find((m) => m.type === 'welcome') as Extract<ServerMsg, { type: 'welcome' }>;
    expect(w2.lobby!.host).toBe('p1');
  });

  it('anyone can say they are ready, and everyone sees it; saying it twice says nothing', () => {
    const room = room3();
    const r = room.message('c2', { type: 'lobby', op: 'ready', on: true }, 10);
    expect(lobbyMsgs(r, 'c3')[0]).toMatchObject({ lobby: { ready: ['p2'] }, by: 'p2' });
    expect(room.message('c2', { type: 'lobby', op: 'ready', on: true }, 20).out).toEqual([]);
    room.message('c2', { type: 'lobby', op: 'ready', on: false }, 30);
    expect(room.ready.size).toBe(0);
  });

  it('only the host picks the plan, starts and calls everyone back', () => {
    const room = room3('field');
    for (const msg of [
      { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' } },
      { type: 'lobby', op: 'start' },
      { type: 'lobby', op: 'back' },
    ] as const) {
      const r = room.message('c2', msg, 10);
      expect(r.out).toHaveLength(1);
      expect(lobbyMsgs(r, 'c2')[0]).toMatchObject({ event: 'refused', reason: 'Only the host (Ada) can do that.' });
    }
    expect(room.plan).toEqual({ kind: 'free' });
    expect(room.session).toBe('lobby');
  });

  it('a plan must fit the map, and a new plan asks everyone to ready again', () => {
    const room = room3('field');
    expect(lobbyMsgs(room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'speedway', mode: 'mixed' } }, 10), 'c1')[0]).toMatchObject({ event: 'refused' });
    expect(lobbyMsgs(room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'tutorial' } }, 10), 'c1')[0]).toMatchObject({ event: 'refused', reason: expect.stringMatching(/backyard/) });
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 20);
    const r = room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' } }, 30);
    expect(lobbyMsgs(r, 'c3')[0]!.lobby).toEqual({ host: 'p1', session: 'lobby', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' }, ready: [] });
  });

  it('Start waits for everyone but the host to be ready, then the room plays', () => {
    const room = room3();
    const wait = room.message('c1', { type: 'lobby', op: 'start' }, 10);
    expect(lobbyMsgs(wait, 'c1')[0]).toMatchObject({ event: 'refused', reason: 'Waiting for Bo, Cy to be ready.' });
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 20);
    room.message('c3', { type: 'lobby', op: 'ready', on: true }, 20);
    const go = room.message('c1', { type: 'lobby', op: 'start' }, 30);
    expect(lobbyMsgs(go, 'c2')[0]).toMatchObject({ event: 'start', by: 'p1', lobby: { session: 'live', ready: [] } });
    expect(room.session).toBe('live');
  });

  it('a race from the lobby starts for everyone and comes back to the lobby when the last car is home', () => {
    const room = new RoomLogic('LOBY');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa'), 0);
    room.message('c1', { type: 'map', id: 'field' }, 0);
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'class' } }, 0);
    const go = room.message('c1', { type: 'lobby', op: 'start' }, 1000);
    expect(go.out.map((o) => o.msg.type)).toEqual(['race', 'lobby']);
    expect(room.race).not.toBeNull();
    let t = 5000;
    let back: Result | null = null;
    for (let lap = 0; lap < 3; lap++)
      for (let i = 1; i <= 16; i++) {
        t += 6000;
        const r = room.message('c1', { type: 'race', op: 'gate', i: i % 16 }, t);
        if (r.out.some((o) => o.msg.type === 'lobby')) back = r;
      }
    expect(back).not.toBeNull();
    expect(lobbyMsgs(back!, 'c1')[0]).toMatchObject({ event: 'back', lobby: { session: 'lobby' } });
    // The results stay to be read in the lobby.
    expect(room.race!.finishedAt).not.toBeNull();
  });

  it('a refused race start leaves the room in the lobby', () => {
    const room = new RoomLogic('LOBY');
    room.hello('c1', hello('Ada', 'key-aaaaaaaa', 'scout'), 0);
    room.hello('c2', hello('Bo', 'key-bbbbbbbb', 'hauler'), 0);
    room.message('c1', { type: 'map', id: 'field' }, 0);
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'class' } }, 0);
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 0);
    const r = room.message('c1', { type: 'lobby', op: 'start' }, 100);
    expect(r.out).toHaveLength(1);
    expect(to(r, 'c1')[0]).toMatchObject({ type: 'race', event: 'refused', reason: expect.stringMatching(/one kind of car/) });
    expect(room.session).toBe('lobby');
    expect(room.race).toBeNull();
  });

  it('Back ends a running race or mission for everyone', () => {
    const room = room3();
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'tutorial' } }, 0);
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 0);
    room.message('c3', { type: 'lobby', op: 'ready', on: true }, 0);
    room.message('c1', { type: 'lobby', op: 'start' }, 10);
    expect(room.mission?.status).toBe('running');
    const r = room.message('c1', { type: 'lobby', op: 'back' }, 20);
    expect(to(r, 'c2').map((m) => m.type)).toEqual(['mission', 'lobby']);
    expect(room.mission).toBeNull();
    expect(room.session).toBe('lobby');
    expect(room.message('c1', { type: 'lobby', op: 'back' }, 30).out).toEqual([]); // already there
  });

  it('a mission from the lobby that is ended goes back to the lobby; free roam stays until called back', () => {
    const room = room3();
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'tutorial' } }, 0);
    for (const c of ['c2', 'c3']) room.message(c, { type: 'lobby', op: 'ready', on: true }, 0);
    room.message('c1', { type: 'lobby', op: 'start' }, 10);
    room.message('c1', { type: 'mission', op: 'abort' }, 20);
    expect(room.session).toBe('lobby');
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'free' } }, 30);
    for (const c of ['c2', 'c3']) room.message(c, { type: 'lobby', op: 'ready', on: true }, 30);
    room.message('c1', { type: 'lobby', op: 'start' }, 40);
    expect(room.session).toBe('live');
  });

  it('a new map is a new session: back in the lobby with free roam', () => {
    const room = room3();
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'tutorial' } }, 0);
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 0);
    const r = room.message('c1', { type: 'map', id: 'field' }, 10);
    expect(lobbyMsgs(r, 'c3')[0]!.lobby).toEqual({ host: 'p1', session: 'lobby', plan: { kind: 'free' }, ready: [] });
  });

  it('a player who leaves is no longer ready, and the host job goes to the longest-standing player', () => {
    const room = room3();
    room.message('c3', { type: 'lobby', op: 'ready', on: true }, 0);
    room.close('c3', 10);
    expect(room.ready.has('p3')).toBe(false);
    room.close('c1', 20);
    expect(room.host).toBe('p2');
    // The new host can run the room.
    expect(room.message('c2', { type: 'map', id: 'field' }, 30).out.some((o) => o.msg.type === 'map')).toBe(true);
  });

  it('survives a hibernation, and a host who is gone when the room wakes is replaced', () => {
    const room = room3('field');
    room.message('c1', { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' } }, 0);
    room.message('c2', { type: 'lobby', op: 'ready', on: true }, 0);
    const lobby = room.saveLobby();
    const woke = RoomLogic.restore('LOBY', room.save(), ['c1', 'c2', 'c3'], 1000, [], { signal: false }, null, null, room.saveMap(), null, null, lobby);
    expect(woke.lobbyInfo()).toEqual({ host: 'p1', session: 'lobby', plan: { kind: 'race', id: 'proving-loop', mode: 'mixed' }, ready: ['p2'] });
    const without = RoomLogic.restore('LOBY', room.save(), ['c2', 'c3'], 1000, [], { signal: false }, null, null, room.saveMap(), null, null, lobby);
    expect(without.host).toBe('p2');
    // A saved plan that no longer fits the map is dropped.
    const moved = RoomLogic.restore('LOBY', room.save(), ['c1'], 1000, [], { signal: false }, null, null, 'backyard', null, null, lobby);
    expect(moved.plan).toEqual({ kind: 'free' });
    // A room saved before there was a lobby still gets a host.
    expect(RoomLogic.restore('LOBY', room.save(), ['c2', 'c3'], 1000).host).toBe('p2');
  });
});
