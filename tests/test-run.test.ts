import { describe, expect, it } from 'vitest';
import { TestRun, clock } from '../src/shared/test-run';
import { raceFromCode } from '../src/shared/custom-race';
import { emptyDrawing, type Drawing } from '../src/shared/track-build';
import { prepareShare } from '../src/shared/track-share';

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
const race = (d: Partial<Drawing> = {}) => {
  const r = prepareShare({ ...emptyDrawing('field'), name: 'T', stroke: stadium(), ...d });
  if (!r.ok) throw new Error(r.message);
  return raceFromCode(r.code)!;
};

describe('the test run', () => {
  it('the clock waits for the car to move, then counts', () => {
    const run = new TestRun(race());
    const g0 = run.def.gates[0]!;
    expect(run.update(g0.x, g0.z, 0, 100)).toBeNull();
    expect(run.elapsed(5000)).toBe(0);
    expect(run.update(g0.x, g0.z, 0.5, 200)).toBeNull();
    expect(run.update(g0.x, g0.z, 3, 1000)).toBe('start');
    expect(run.elapsed(4000)).toBe(3000);
  });

  it('a circuit is every gate in order and then the line again', () => {
    const run = new TestRun(race());
    const n = run.def.gates.length;
    expect(run.total).toBe(n);
    run.update(0, 0, 5, 0);
    let t = 0;
    const events: Array<string | null> = [];
    for (let i = 1; i <= n; i++) {
      const g = run.def.gates[i % n]!;
      t += 3000;
      events.push(run.update(g.x, g.z, 20, t));
    }
    expect(events.slice(0, -1).every((e) => e === 'gate')).toBe(true);
    expect(events[events.length - 1]).toBe('finish');
    expect(run.finishedMs).toBe(t);
    expect(run.elapsed(t + 99999)).toBe(t);
    expect(run.update(g0(run), 0, 20, t + 1)).toBeNull(); // over: nothing more happens
  });

  it('gates out of order do not count, and the start line is not the finish at the beginning', () => {
    const run = new TestRun(race());
    const g = run.def.gates;
    run.update(g[0]!.x, g[0]!.z, 5, 0);
    expect(run.update(g[0]!.x, g[0]!.z, 20, 1000)).toBeNull(); // still on the line, gate 1 is next
    expect(run.update(g[5]!.x, g[5]!.z, 20, 2000)).toBeNull(); // skipped ahead
    expect(run.taken).toBe(0);
    expect(run.update(g[1]!.x, g[1]!.z, 20, 3000)).toBe('gate');
    expect(run.next).toBe(2);
  });

  it('a sprint ends at the finish gate, one fewer than a circuit would take', () => {
    const run = new TestRun(race({ stroke: sStroke() }));
    const n = run.def.gates.length;
    expect(run.total).toBe(n - 1);
    run.update(0, 0, 5, 0);
    let last: string | null = null;
    for (let i = 1; i < n; i++) last = run.update(run.def.gates[i]!.x, run.def.gates[i]!.z, 20, i * 2000);
    expect(last).toBe('finish');
    expect(run.finished).toBe(true);
  });

  it('reset starts over', () => {
    const run = new TestRun(race());
    run.update(0, 0, 5, 0);
    run.update(run.def.gates[1]!.x, run.def.gates[1]!.z, 20, 1000);
    run.reset();
    expect(run.next).toBe(1);
    expect(run.taken).toBe(0);
    expect(run.startedAt).toBeNull();
    expect(run.elapsed(9999)).toBe(0);
  });
});

function g0(run: TestRun): number {
  return run.def.gates[0]!.x;
}

describe('the clock text', () => {
  it('is minutes, seconds and tenths', () => {
    expect(clock(0)).toBe('0:00.0');
    expect(clock(83400)).toBe('1:23.4');
    expect(clock(9050)).toBe('0:09.1');
    expect(clock(-5)).toBe('0:00.0');
  });
});
