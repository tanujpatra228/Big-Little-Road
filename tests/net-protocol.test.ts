import { describe, expect, it } from 'vitest';
import { encode, parseClientMessage, cleanName, ROOM_CODE, type PoseFrame } from '../src/shared/net/protocol';
import { dequantizePose, nextPoseDelay, quantizePose, PARK_AFTER_MS } from '../src/shared/net/pose';
import { MAX_FRAME_BYTES } from '../src/shared/constants';

const pose = (over: Partial<PoseFrame> = {}): string =>
  JSON.stringify({ type: 'pose', s: 1, t: 1000, x: 120, y: 90, z: -340, qx: 0, qy: 5000, qz: 0, qw: 8660, v: 55, st: -120, ...over });

describe('frame validation', () => {
  it('accepts a good pose and a good hello', () => {
    expect(parseClientMessage(pose())).toMatchObject({ type: 'pose', x: 120 });
    const m = (o: object): unknown => parseClientMessage(JSON.stringify({ type: 'mission', ...o }));
    expect(m({ op: 'start', id: 'terrace' })).toEqual({ type: 'mission', op: 'start', id: 'terrace' });
    expect(m({ op: 'abort' })).toEqual({ type: 'mission', op: 'abort' });
    expect(m({ op: 'reset' })).toEqual({ type: 'mission', op: 'reset' });
    expect(m({ op: 'reach', obj: 'reach-terrace' })).toEqual({ type: 'mission', op: 'reach', obj: 'reach-terrace' });
    expect(m({ op: 'flag', obj: 'plank-held' })).toEqual({ type: 'mission', op: 'flag', obj: 'plank-held' });
    expect(m({ op: 'start' })).toBeNull();
    expect(m({ op: 'start', id: 'Has Spaces' })).toBeNull();
    expect(m({ op: 'start', id: 'x'.repeat(40) })).toBeNull();
    expect(m({ op: 'flag', obj: 5 })).toBeNull();
    expect(m({ op: 'explode' })).toBeNull();
    expect(m({})).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'rules', signal: true }))).toEqual({ type: 'rules', signal: true });
    expect(parseClientMessage(JSON.stringify({ type: 'rules', signal: 'yes' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'rules' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'nitro', on: true }))).toEqual({ type: 'nitro', on: true });
    expect(parseClientMessage(JSON.stringify({ type: 'nitro', on: 1 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'nitro' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'hello', name: 'Ada', role: 'scout', key: 'abcdefgh12345678' }))).toMatchObject({ type: 'hello', name: 'Ada' });
  });

  it('rejects junk, wrong types and non-objects', () => {
    for (const bad of ['', 'nope', '[]', 'null', '{"type":"pose"}', '{"type":"mystery"}', 42, null, undefined]) {
      expect(parseClientMessage(bad as unknown)).toBeNull();
    }
  });

  it('rejects out-of-range and non-integer numbers', () => {
    expect(parseClientMessage(pose({ x: 999999 }))).toBeNull();
    expect(parseClientMessage(pose({ y: 6000 }))).toBeNull();
    expect(parseClientMessage(pose({ x: 1.5 }))).toBeNull();
    expect(parseClientMessage(pose({ v: 5000 }))).toBeNull();
    expect(parseClientMessage(pose({ x: Number.NaN as unknown as number }))).toBeNull();
  });

  it('rejects a rotation that is not a unit quaternion', () => {
    expect(parseClientMessage(pose({ qx: 9000, qy: 9000, qz: 9000, qw: 9000 }))).toBeNull();
    expect(parseClientMessage(pose({ qx: 0, qy: 0, qz: 0, qw: 0 }))).toBeNull();
  });

  it('enforces the frame size cap', () => {
    const big = JSON.stringify({ type: 'hello', name: 'x', role: 'scout', key: 'abcdefgh12345678', pad: 'a'.repeat(MAX_FRAME_BYTES) });
    expect(parseClientMessage(big)).toBeNull();
    expect(encode({ type: 'pose', ...(JSON.parse(pose()) as PoseFrame) }).length).toBeLessThan(MAX_FRAME_BYTES);
  });

  it('validates names, keys, roles, pings', () => {
    expect(cleanName('  Ada <b>  ')).toBe('Ada b');
    expect(cleanName('')).toBeNull();
    expect(cleanName('x'.repeat(17))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'hello', name: 'A', role: 'tank', key: 'abcdefgh12345678' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'hello', name: 'A', role: 'scout', key: 'short' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'ping', kind: 'go', x: 100, z: 200 }))).not.toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'ping', kind: 'nuke', x: 100, z: 200 }))).toBeNull();
  });

  it('room codes avoid I and O', () => {
    expect(ROOM_CODE.test('ABCD')).toBe(true);
    expect(ROOM_CODE.test('ABIO')).toBe(false);
    expect(ROOM_CODE.test('abcd')).toBe(false);
    expect(ROOM_CODE.test('ABC')).toBe(false);
  });
});

describe('pose quantisation', () => {
  it('round trips within a centimetre and a hair of rotation', () => {
    const p = { x: 12.345, y: 1.07, z: -33.3, qx: 0.1, qy: 0.7, qz: -0.1, qw: 0.7, v: 12.34, steer: 0.31 };
    const back = dequantizePose(quantizePose(p, 1, 500));
    expect(Math.abs(back.x - p.x)).toBeLessThan(0.006);
    expect(Math.abs(back.z - p.z)).toBeLessThan(0.006);
    expect(Math.abs(back.v - p.v)).toBeLessThan(0.06);
    expect(Math.abs(back.steer - p.steer)).toBeLessThan(0.001);
    const n = Math.hypot(back.qx, back.qy, back.qz, back.qw);
    expect(Math.abs(n - 1)).toBeLessThan(0.001);
  });

  it('quantised frames always pass validation', () => {
    const frame = quantizePose({ x: 10, y: 1, z: -5, qx: 0.2, qy: 0.5, qz: 0.1, qw: 0.8, v: 8, steer: 0.2 }, 3, 9000);
    expect(parseClientMessage(JSON.stringify({ type: 'pose', ...frame }))).not.toBeNull();
  });

  it('clamps wild values instead of producing invalid frames', () => {
    const frame = quantizePose({ x: 5000, y: 900, z: -9000, qx: 0, qy: 0, qz: 0, qw: 1, v: 900, steer: 9 }, 1, 1);
    expect(parseClientMessage(JSON.stringify({ type: 'pose', ...frame }))).not.toBeNull();
  });
});

describe('adaptive send rate', () => {
  it('10 Hz moving, 2 Hz when nearly still, silent once parked', () => {
    expect(nextPoseDelay(8, 0)).toBe(100);
    expect(nextPoseDelay(0.1, 1000)).toBe(500);
    expect(nextPoseDelay(0.1, PARK_AFTER_MS + 1)).toBeNull();
    expect(nextPoseDelay(-5, PARK_AFTER_MS + 1)).toBe(100); // reversing counts as moving
  });
});

describe('toolbox frames', () => {
  const parse = (o: unknown) => parseClientMessage(JSON.stringify(o));
  it('accepts a drop and a pickup', () => {
    expect(parse({ type: 'tool', op: 'drop', kind: 's', x: 300, z: -400, yaw: 500 })).toEqual({ type: 'tool', op: 'drop', kind: 's', x: 300, z: -400, yaw: 500 });
    expect(parse({ type: 'tool', op: 'pickup', id: 'o12' })).toEqual({ type: 'tool', op: 'pickup', id: 'o12' });
  });
  it('rejects bad kinds, positions, ids and ops', () => {
    expect(parse({ type: 'tool', op: 'drop', kind: 'bb', x: 0, z: 0, yaw: 0 })).toBeNull();
    expect(parse({ type: 'tool', op: 'drop', kind: '-', x: 0, z: 0, yaw: 0 })).toBeNull();
    expect(parse({ type: 'tool', op: 'drop', kind: 5, x: 0, z: 0, yaw: 0 })).toBeNull();
    expect(parse({ type: 'tool', op: 'drop', kind: 'b', x: 99999999, z: 0, yaw: 0 })).toBeNull();
    expect(parse({ type: 'tool', op: 'drop', kind: 'b', x: 0, z: 0, yaw: 9000 })).toBeNull();
    expect(parse({ type: 'tool', op: 'drop', kind: 'b', x: 'a', z: 0, yaw: 0 })).toBeNull();
    expect(parse({ type: 'tool', op: 'pickup', id: '../x' })).toBeNull();
    expect(parse({ type: 'tool', op: 'pickup' })).toBeNull();
    expect(parse({ type: 'tool', op: 'nuke' })).toBeNull();
  });
});

describe('charge frames', () => {
  it('a charge carries only where the Relay is', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'charge', x: 6500, z: -6000, amount: 1 }))).toEqual({ type: 'charge', x: 6500, z: -6000 });
  });
  it('rejects a charge without a position, or with a silly one', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'charge' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'charge', x: 99999999, z: 0 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'charge', x: 1.5, z: 0 }))).toBeNull();
  });
});

describe('winch frames', () => {
  const parse = (o: unknown) => parseClientMessage(JSON.stringify(o));
  it('accepts a start on a player or a stake, and a stop', () => {
    expect(parse({ type: 'winch', op: 'start', target: 'p2' })).toEqual({ type: 'winch', op: 'start', target: 'p2' });
    expect(parse({ type: 'winch', op: 'start', target: 'o12' })).toEqual({ type: 'winch', op: 'start', target: 'o12' });
    expect(parse({ type: 'winch', op: 'stop', target: 'x' })).toEqual({ type: 'winch', op: 'stop' });
  });
  it('rejects odd targets and ops', () => {
    for (const target of ['p5', 'p', '../x', 'o', 'o1234567', '', 5]) expect(parse({ type: 'winch', op: 'start', target })).toBeNull();
    expect(parse({ type: 'winch', op: 'pull' })).toBeNull();
    expect(parse({ type: 'winch', op: 'start' })).toBeNull();
  });
});

describe('map frames', () => {
  const parse = (o: unknown) => parseClientMessage(JSON.stringify(o));
  it('accepts a map id and rejects odd ones', () => {
    expect(parse({ type: 'map', id: 'field' })).toEqual({ type: 'map', id: 'field' });
    expect(parse({ type: 'map', id: 'backyard' })).toEqual({ type: 'map', id: 'backyard' });
    for (const id of ['', 'A', '../x', 'a'.repeat(17), 5, null]) expect(parse({ type: 'map', id })).toBeNull();
    expect(parse({ type: 'map' })).toBeNull();
  });
  it('now accepts positions out to 300 m, which a big map needs, and not beyond', () => {
    expect(parseClientMessage(pose({ x: 29000 }))).not.toBeNull();
    expect(parseClientMessage(pose({ x: 30001 }))).toBeNull();
  });
  it('keeps a pose far out on a big map instead of clamping it to 100 m', () => {
    for (const x of [150, 249.99, -220.5]) {
      const back = dequantizePose(quantizePose({ x, y: 1, z: x / 2, qx: 0, qy: 0, qz: 0, qw: 1, v: 0, steer: 0 }, 1, 0));
      expect(back.x).toBeCloseTo(x, 2);
      expect(back.z).toBeCloseTo(x / 2, 2);
    }
  });
});

describe('race frames', () => {
  const parse = (o: unknown) => parseClientMessage(JSON.stringify(o));
  it('accepts start, abort, gate and reset', () => {
    expect(parse({ type: 'race', op: 'start', id: 'proving-loop', mode: 'class' })).toEqual({ type: 'race', op: 'start', id: 'proving-loop', mode: 'class' });
    expect(parse({ type: 'race', op: 'start', id: 'x', mode: 'mixed' })).toMatchObject({ mode: 'mixed' });
    expect(parse({ type: 'race', op: 'abort' })).toEqual({ type: 'race', op: 'abort' });
    expect(parse({ type: 'race', op: 'reset' })).toEqual({ type: 'race', op: 'reset' });
    expect(parse({ type: 'race', op: 'gate', i: 0 })).toEqual({ type: 'race', op: 'gate', i: 0 });
    expect(parse({ type: 'race', op: 'gate', i: 63 })).toEqual({ type: 'race', op: 'gate', i: 63 });
    expect(parse({ type: 'race', op: 'car', role: 'hauler' })).toEqual({ type: 'race', op: 'car', role: 'hauler' });
  });
  it('rejects odd ones', () => {
    for (const bad of [
      { type: 'race', op: 'gate', i: -1 },
      { type: 'race', op: 'gate', i: 64 },
      { type: 'race', op: 'gate', i: 1.5 },
      { type: 'race', op: 'gate' },
      { type: 'race', op: 'start', id: 'x', mode: 'free' },
      { type: 'race', op: 'start', id: '../x', mode: 'class' },
      { type: 'race', op: 'start', mode: 'class' },
      { type: 'race', op: 'car', role: 'tank' },
      { type: 'race', op: 'car' },
      { type: 'race', op: 'win' },
      { type: 'race' },
    ])
      expect(parse(bad)).toBeNull();
  });
});

describe('the track message', () => {
  const frame = (o: object): string => JSON.stringify({ type: 'track', ...o });
  it('accepts a code well over the usual frame limit, and nothing else may be that long', () => {
    const code = 'A'.repeat(2000);
    expect(parseClientMessage(frame({ code }))).toEqual({ type: 'track', code });
    expect(parseClientMessage(JSON.stringify({ type: 'map', id: 'field', pad: 'x'.repeat(2000) }))).toBeNull();
  });

  it('refuses a code that is empty, too long, not text or not URL-safe, and a frame past the track limit', () => {
    for (const code of ['', 'abc', 'A'.repeat(2801), 12, null, 'has space!', 'a/b+c==']) expect(parseClientMessage(frame({ code }))).toBeNull();
    expect(parseClientMessage(frame({ code: 'A'.repeat(2800), pad: 'x'.repeat(2000) }))).toBeNull();
  });
});

describe('lobby frames', () => {
  const parse = (o: unknown) => parseClientMessage(JSON.stringify(o));
  it('reads ready, start, back and a plan', () => {
    expect(parse({ type: 'lobby', op: 'ready', on: true })).toEqual({ type: 'lobby', op: 'ready', on: true });
    expect(parse({ type: 'lobby', op: 'start' })).toEqual({ type: 'lobby', op: 'start' });
    expect(parse({ type: 'lobby', op: 'back', extra: 1 })).toEqual({ type: 'lobby', op: 'back' });
    expect(parse({ type: 'lobby', op: 'plan', plan: { kind: 'free', id: 'x' } })).toEqual({ type: 'lobby', op: 'plan', plan: { kind: 'free' } });
    expect(parse({ type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'speedway', mode: 'mixed' } })).toEqual({ type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'speedway', mode: 'mixed' } });
    expect(parse({ type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'terrace' } })).toEqual({ type: 'lobby', op: 'plan', plan: { kind: 'mission', id: 'terrace' } });
  });
  it('refuses anything else', () => {
    for (const bad of [
      { type: 'lobby' },
      { type: 'lobby', op: 'ready', on: 'yes' },
      { type: 'lobby', op: 'kick', id: 'p2' },
      { type: 'lobby', op: 'plan' },
      { type: 'lobby', op: 'plan', plan: null },
      { type: 'lobby', op: 'plan', plan: { kind: 'race', id: 'speedway' } },
      { type: 'lobby', op: 'plan', plan: { kind: 'race', id: '../x', mode: 'mixed' } },
      { type: 'lobby', op: 'plan', plan: { kind: 'party' } },
    ])
      expect(parse(bad)).toBeNull();
  });
});
