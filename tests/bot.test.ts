import { describe, expect, it } from 'vitest';
import { ASHORE_DIST, DIG_TOTAL, HITCH_DIST, REEL_SPEED, ROPE, newBot, sinkOf, stepBot, type BotInput, type BotState } from '../src/shared/bot';
import { CAPACITY_SECONDS } from '../src/shared/battery';

const hauler = { x: 20, z: 0 };
const shore = { x: -30, z: 0 };
const input = (over: Partial<BotInput> = {}): BotInput => ({ winchBy: 'p2', powered: true, where: (id) => (id === 'p2' ? hauler : null), shore, ...over });

function run(s: BotState, secs: number, i: BotInput, dt = 0.1): { state: BotState; events: string[] } {
  const events: string[] = [];
  for (let t = 0; t < secs - 1e-9; t += dt) {
    const r = stepBot(s, dt, i);
    s = r.state;
    if (r.event) events.push(r.event);
  }
  return { state: s, events };
}

describe('the stuck bot', () => {
  it('digs only while a powered winch pulls it', () => {
    let s = newBot({ x: 0, z: 0 });
    s = run(s, 5, input({ winchBy: null })).state;
    expect(s.dig).toBe(0);
    s = run(s, 5, input({ powered: false })).state;
    expect(s.dig).toBe(0);
    s = run(s, 5, input()).state;
    expect(s.dig).toBeCloseTo(5, 5);
    expect(s.phase).toBe('stuck');
  });

  it('needs more winching than one full battery, so the Relay has to charge it', () => {
    expect(DIG_TOTAL).toBeGreaterThan(CAPACITY_SECONDS);
  });

  it('comes free after DIG_TOTAL seconds of pull, once', () => {
    const r = run(newBot({ x: 0, z: 0 }), DIG_TOTAL + 1, input());
    expect(r.events).toContain('free');
    expect(r.events.filter((e) => e === 'free')).toHaveLength(1);
    expect(r.state.phase).not.toBe('stuck');
  });

  it('creeps only a little toward the Hauler while it digs', () => {
    const s = run(newBot({ x: 0, z: 0 }), DIG_TOTAL - 0.5, input()).state;
    expect(Math.hypot(s.x, s.z)).toBeLessThan(1.5);
  });

  it('sinks less as it digs, and is up once free', () => {
    const a = newBot({ x: 0, z: 0 });
    const half = run(a, DIG_TOTAL / 2, input()).state;
    expect(sinkOf(half)).toBeLessThan(sinkOf(a));
    expect(sinkOf(run(a, DIG_TOTAL + 1, input()).state)).toBe(0);
  });
});

describe('reel, hitch and tow', () => {
  const free = (): BotState => ({ ...newBot({ x: 0, z: 0 }), phase: 'reel' });

  it('comes toward the Hauler at REEL_SPEED and hitches within HITCH_DIST', () => {
    const r = run(free(), 2, input());
    expect(r.state.x).toBeCloseTo(REEL_SPEED * 2, 0);
    const done = run(free(), 10, input());
    expect(done.events).toEqual(['hitched']);
    expect(done.state.phase).toBe('tow');
    expect(done.state.towBy).toBe('p2');
    expect(Math.hypot(done.state.x - hauler.x, done.state.z - hauler.z)).toBeLessThanOrEqual(HITCH_DIST + 0.01);
  });

  it('waits where it is when the winch stops or the battery runs dry', () => {
    const a = run(free(), 1, input()).state;
    const b = run(a, 3, input({ powered: false })).state;
    expect(b.x).toBe(a.x);
    const c = run(a, 3, input({ winchBy: null })).state;
    expect(c.x).toBe(a.x);
  });

  it('trails the Hauler on the rope, and no closer than that is needed', () => {
    let s: BotState = { ...newBot({ x: 10, z: 0 }), phase: 'tow', towBy: 'p2' };
    let h = { x: 12, z: 0 };
    const where = (id: string) => (id === 'p2' ? h : null);
    for (let i = 0; i < 100; i++) {
      h = { x: h.x - 0.2, z: 0 }; // the Hauler drives toward the flag, 2 m/s
      s = stepBot(s, 0.1, input({ winchBy: null, where })).state;
    }
    expect(Math.hypot(s.x - h.x, s.z - h.z)).toBeLessThanOrEqual(ROPE + 0.3);
    expect(Math.hypot(s.x - h.x, s.z - h.z)).toBeGreaterThan(ROPE - 1.5);
  });

  it('keeps its place when the Hauler is out of sight', () => {
    const s: BotState = { ...newBot({ x: 5, z: 5 }), phase: 'tow', towBy: 'p9' };
    const r = stepBot(s, 1, input({ winchBy: null }));
    expect(r.state.x).toBe(5);
  });

  it('is ashore within ASHORE_DIST of the flag, and stays', () => {
    const s: BotState = { ...newBot({ x: shore.x + ASHORE_DIST - 1, z: 0 }), phase: 'tow', towBy: 'p2' };
    const r = stepBot(s, 0.1, input({ winchBy: null }));
    expect(r.event).toBe('ashore');
    expect(r.state.phase).toBe('ashore');
    const again = stepBot(r.state, 5, input({ winchBy: null }));
    expect(again.state).toEqual(r.state);
    expect(again.event).toBeNull();
  });

  it('does not change the state it is given', () => {
    const s = newBot({ x: 0, z: 0 });
    stepBot(s, 1, input());
    expect(s.dig).toBe(0);
  });
});
