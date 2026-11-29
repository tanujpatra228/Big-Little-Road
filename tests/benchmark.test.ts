import { describe, expect, it } from 'vitest';
import { BenchRun, MAX_COUNTED_FRAME, benchTable } from '../src/shared/benchmark';

/** Runs a whole benchmark at a steady frame time; returns the settings it was told to apply, in order. */
function drive(run: BenchRun, dt: number, ms?: (applied: number) => number): number[] {
  const applied: number[] = [];
  let current = -1;
  for (let i = 0; i < 100000 && !run.finished; i++) {
    const s = run.frame(ms && current >= 0 ? ms(current) / 1000 : dt);
    if (s.apply !== undefined) {
      applied.push(s.apply);
      current = s.apply;
    }
  }
  return applied;
}

describe('the benchmark timing', () => {
  it('applies each setting once, in order, and finishes', () => {
    const run = new BenchRun(['a', 'b', 'c'], 1, 2);
    expect(drive(run, 1 / 30)).toEqual([0, 1, 2]);
    expect(run.finished).toBe(true);
    expect(run.results.map((r) => r.name)).toEqual(['a', 'b', 'c']);
  });

  it('measures the frame rate of each setting separately', () => {
    const run = new BenchRun(['fast', 'slow'], 1, 2);
    drive(run, 0, (applied) => (applied === 0 ? 10 : 40));
    expect(run.results[0]!.fps).toBeCloseTo(100, 0);
    expect(run.results[0]!.ms).toBeCloseTo(10, 0);
    expect(run.results[1]!.fps).toBeCloseTo(25, 0);
    expect(run.results[1]!.ms).toBeCloseTo(40, 0);
  });

  it('does not count the settling time: a slow settle does not spoil the average', () => {
    const run = new BenchRun(['x'], 1, 2);
    run.frame(0.016); // starts, applies 0
    run.frame(0.4);
    run.frame(0.4);
    run.frame(0.4); // settled; these were slow
    for (let i = 0; i < 400; i++) run.frame(0.01);
    expect(run.results[0]!.ms).toBeCloseTo(10, 0);
  });

  it('one huge frame is capped, so a stall does not ruin a result', () => {
    const run = new BenchRun(['x'], 0.1, 1);
    run.frame(0.016);
    run.frame(0.2);
    for (let i = 0; i < 50; i++) run.frame(0.02);
    run.frame(5);
    expect(run.results[0]!.ms).toBeLessThan((MAX_COUNTED_FRAME * 1000) / 2);
  });

  it('knows how long it takes and where it is', () => {
    const run = new BenchRun(['a', 'b'], 1, 3);
    expect(run.duration).toBe(8);
    expect(run.position).toEqual({ index: 0, total: 2, phase: 'settle' });
    drive(run, 1 / 60);
    expect(run.position.phase).toBe('done');
  });

  it('an empty list finishes at once', () => {
    const run = new BenchRun([]);
    expect(run.frame(0.016).finished).toBe(true);
  });
});

describe('the results table', () => {
  it('lines up and says how each setting compares with the first', () => {
    const lines = benchTable([
      { name: 'baseline', fps: 25, ms: 40, frames: 75 },
      { name: 'bloom off', fps: 40, ms: 24, frames: 120 },
      { name: 'worse', fps: 20, ms: 50, frames: 60 },
    ]);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('25 fps');
    expect(lines[1]).toContain('-40%');
    expect(lines[2]).toContain('+25%');
    expect(new Set(lines.map((l) => l.indexOf('fps'))).size).toBe(1);
  });
});
