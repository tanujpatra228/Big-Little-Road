import { afterEach, describe, expect, it } from 'vitest';
import { LocalRoom, LocalSocket } from '../src/client/net/local-room';
import { CREW_GAP, CREW_REEL_SPEED, CREW_TIPS, crewRoles, crewSlot, parkedPose, reelStep, yawOfPose } from '../src/client/game/crew';
import { quantizePose } from '../src/shared/net/pose';
import { encode, type ServerMsg } from '../src/shared/net/protocol';
import { MISSIONS } from '../src/shared/missions';

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** A crew room with the player's socket open and saying hello, collecting what the room sends back. */
async function room(): Promise<{ room: LocalRoom; sock: LocalSocket; got: ServerMsg[] }> {
  const room = new LocalRoom();
  const sock = room.open();
  const got: ServerMsg[] = [];
  sock.onmessage = (e) => got.push(JSON.parse(String(e.data)) as ServerMsg);
  await flush();
  sock.send(encode({ type: 'hello', name: 'Ada', role: 'scout', key: 'abcdefghijklmnopqrstuvwx' }));
  await flush();
  return { room, sock, got };
}

const park = (x: number) => quantizePose(parkedPose('hauler', x, 0, 0, 0), 0, 0);

let open: LocalRoom | null = null;
afterEach(() => open?.close());

describe('crew helpers', () => {
  it('the crew is the two mission cars you are not driving', () => {
    expect(crewRoles('scout')).toEqual(['hauler', 'relay']);
    expect(crewRoles('hauler')).toEqual(['scout', 'relay']);
    expect(crewRoles('relay')).toEqual(['scout', 'hauler']);
    expect(crewRoles('f1')).toEqual(['scout', 'hauler']);
  });

  it('crew cars park in a row, a Hauler width apart', () => {
    const a = crewSlot({ x: 0, z: 0 }, 0.7, 0);
    const b = crewSlot({ x: 0, z: 0 }, 0.7, 1);
    expect(Math.hypot(a.x, a.z)).toBeCloseTo(CREW_GAP);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(CREW_GAP);
  });

  it('a parked pose faces the way it was parked', () => {
    for (const yaw of [0, 1.2, -2.5]) expect(yawOfPose(parkedPose('relay', 0, 0, 0, yaw))).toBeCloseTo(yaw);
  });

  it('every mission has a tip for playing it alone', () => {
    for (const m of MISSIONS) expect(CREW_TIPS[m.id]).toBeTruthy();
  });
});

describe('LocalRoom', () => {
  it('welcomes the player as the host, and crew cars join ready', async () => {
    const r = await room();
    open = r.room;
    const welcome = r.got.find((m) => m.type === 'welcome');
    expect(welcome && welcome.type === 'welcome' && welcome.id).toBe('p1');
    const id = r.room.addCrew('Hauler', 'hauler', park(4));
    await flush();
    expect(id).toBe('p2');
    expect(r.got.some((m) => m.type === 'join' && m.player.id === 'p2')).toBe(true);
    expect(r.got.some((m) => m.type === 'pose' && m.id === 'p2')).toBe(true);
    expect(r.room.logic.ready.has('p2')).toBe(true);
    expect(r.room.logic.host).toBe('p1');
  });

  it('a mission for two starts with one player and a crew', async () => {
    const r = await room();
    open = r.room;
    r.room.addCrew('Hauler', 'hauler', park(4));
    r.sock.send(encode({ type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'mudbog' } }));
    r.sock.send(encode({ type: 'lobby', op: 'start' }));
    await flush();
    expect(r.room.logic.mission?.id).toBe('mudbog');
  });

  it('hopping hands the seat over: the socket speaks for the crew car, and the old car stays a parked player', async () => {
    const r = await room();
    open = r.room;
    const id = r.room.addCrew('Hauler', 'hauler', park(4))!;
    const me = quantizePose(parkedPose('scout', -3, 0, 0, 0), 1, 0);
    expect(r.room.hop(id, me)).toBe(id);
    await flush();
    expect(r.room.selfId).toBe('p2');
    expect(r.room.isCrew('p1')).toBe(true);
    expect(r.room.isCrew('p2')).toBe(false);
    // The car left behind is drawn where it was left, and named for what it is; the driver keeps their name.
    expect(r.got.some((m) => m.type === 'pose' && m.id === 'p1' && m.x === me.x)).toBe(true);
    expect(r.room.logic.players.get('p1')!.name).toBe('Scout');
    expect(r.room.logic.players.get('p2')!.name).toBe('Ada');
    // The player runs the room from whichever car they drive.
    expect(r.room.logic.host).toBe('p2');
    // What the player says now comes from the Hauler: it can winch.
    r.sock.send(encode({ type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'mudbog' } }));
    r.sock.send(encode({ type: 'lobby', op: 'start' }));
    await flush();
    r.got.length = 0;
    r.sock.send(encode({ type: 'winch', op: 'start', target: 'bot' }));
    await flush();
    expect(r.got.some((m) => m.type === 'winch' && m.by === 'p2' && m.on)).toBe(true);
  });

  it('a parked crew Hauler can be told to stop its winch', async () => {
    const r = await room();
    open = r.room;
    const id = r.room.addCrew('Hauler', 'hauler', park(4))!;
    r.sock.send(encode({ type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'mudbog' } }));
    r.sock.send(encode({ type: 'lobby', op: 'start' }));
    r.room.crewAct(id, { type: 'winch', op: 'start', target: 'bot' });
    await flush();
    r.got.length = 0;
    r.room.crewAct(id, { type: 'winch', op: 'stop' });
    await flush();
    expect(r.got.some((m) => m.type === 'winch' && m.by === id && !m.on)).toBe(true);
  });

  it('hop refuses a car that is not in the crew', async () => {
    const r = await room();
    open = r.room;
    expect(r.room.hop('p9')).toBeNull();
    expect(r.room.selfId).toBe('p1');
  });

  it('a reeled crew car comes in at the reel speed and never overshoots the Hauler', () => {
    const a = reelStep({ x: 0, z: 0 }, { x: 0, z: 10 }, 0.5);
    expect(a.z).toBeCloseTo(CREW_REEL_SPEED * 0.5);
    expect(reelStep({ x: 0, z: 0 }, { x: 0, z: 0.1 }, 1)).toEqual({ x: 0, z: 0.1 });
  });

  it('a crew car being reeled in never sends two poses a moment apart', async () => {
    const r = await room();
    open = r.room;
    const id = r.room.addCrew('Scout', 'scout', park(4))!;
    await flush();
    r.got.length = 0;
    for (let i = 0; i < 5; i++) r.room.moveCrew(id, park(4 + i * 0.1));
    await flush();
    expect(r.got.filter((m) => m.type === 'pose' && m.id === id).length).toBe(1);
    expect(r.room.frameOf(id)).toEqual(park(4.4));
  });
});
