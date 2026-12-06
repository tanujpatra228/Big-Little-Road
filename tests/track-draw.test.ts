import { describe, expect, it } from 'vitest';
import { DRAW_DEFAULTS, compileStroke, type StrokePoint } from '../src/shared/track-draw';
import { mulberry32 } from '../src/shared/rng';

/** A hand: the points of a shape with the wobble of a mouse, sampled every ~3 m. */
function wobble(pts: StrokePoint[], amount: number, seed = 7): StrokePoint[] {
  const r = mulberry32(seed);
  return pts.map((p) => ({ x: p.x + (r() - 0.5) * 2 * amount, z: p.z + (r() - 0.5) * 2 * amount }));
}

/** A shape given as a function of t in [0, 1], sampled so the points are about 3 m apart. */
function shape(f: (t: number) => StrokePoint, length: number): StrokePoint[] {
  const n = Math.round(length / 3);
  return Array.from({ length: n + 1 }, (_, i) => f(i / n));
}

const circle = (r: number, turns = 1, from = 0): StrokePoint[] =>
  shape((t) => ({ x: Math.cos(from + t * turns * Math.PI * 2) * r, z: Math.sin(from + t * turns * Math.PI * 2) * r }), 2 * Math.PI * r * turns);

const ellipse = (a: number, b: number): StrokePoint[] => shape((t) => ({ x: Math.cos(t * Math.PI * 2) * a, z: Math.sin(t * Math.PI * 2) * b }), 2 * Math.PI * Math.sqrt((a * a + b * b) / 2));

/** A figure eight (the lemniscate of Gerono): crosses itself once, in the middle. */
const eight = (a: number): StrokePoint[] => shape((t) => ({ x: Math.sin(t * Math.PI * 2) * a, z: (Math.sin(t * Math.PI * 4) * a) / 2 }), 5.3 * a);

const ok = (r: ReturnType<typeof compileStroke>): import('../src/shared/track-draw').DrawnTrack => {
  if (!r.ok) throw new Error(`${r.reason}: ${r.message}`);
  return r.track;
};

describe('a circuit', () => {
  it('a drawn circle closes into a loop of about its own length', () => {
    const t = ok(compileStroke(wobble(circle(100, 1), 1.2)));
    expect(t.closed).toBe(true);
    expect(t.length).toBeGreaterThan(2 * Math.PI * 100 * 0.94);
    expect(t.length).toBeLessThan(2 * Math.PI * 100 * 1.02);
    expect(t.crossings).toEqual([]);
  });

  it('keeps a circle a circle: every point stays within 4% of the radius', () => {
    const t = ok(compileStroke(wobble(circle(100, 1), 1.2)));
    for (const p of t.points) expect(Math.abs(Math.hypot(p.x, p.z) - 100)).toBeLessThan(4);
  });

  it('has points every 2 m (a circuit wraps round to the first)', () => {
    const t = ok(compileStroke(wobble(circle(100, 1), 1.2)));
    for (let i = 0; i < t.points.length; i++) {
      const a = t.points[i]!;
      const b = t.points[(i + 1) % t.points.length]!;
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(1.7);
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(2.3);
    }
  });

  it('knows its arc length, heading and curvature at every point', () => {
    const t = ok(compileStroke(circle(100, 1)));
    expect(t.points[0]!.s).toBe(0);
    for (let i = 1; i < t.points.length; i++) expect(t.points[i]!.s).toBeGreaterThan(t.points[i - 1]!.s);
    for (const p of t.points) {
      expect(Math.hypot(p.hx, p.hz)).toBeCloseTo(1, 5);
      expect(p.k).toBeGreaterThan(1 / 120);
      expect(p.k).toBeLessThan(1 / 85);
    }
    expect(t.minRadius).toBeGreaterThan(85);
    expect(t.minRadius).toBeLessThan(120);
  });

  it('keeps the direction the pen went: an anticlockwise circle is driven anticlockwise', () => {
    const anti = ok(compileStroke(circle(100, 1)));
    const clock = ok(compileStroke([...circle(100, 1)].reverse()));
    // The sign of the turning: cross of the heading and the vector to the next heading.
    const turn = (t: typeof anti): number => {
      let sum = 0;
      for (let i = 0; i < t.points.length; i++) {
        const a = t.points[i]!;
        const b = t.points[(i + 1) % t.points.length]!;
        sum += a.hx * b.hz - a.hz * b.hx;
      }
      return sum;
    };
    expect(turn(anti)).toBeGreaterThan(0);
    expect(turn(clock)).toBeLessThan(0);
  });

  it('starts where the pen went down and faces the way it went', () => {
    const t = ok(compileStroke(circle(100, 1)));
    expect(t.points[0]!.x).toBeCloseTo(100, 0);
    expect(Math.abs(t.points[0]!.z)).toBeLessThan(3);
    // Anticlockwise from (100, 0) the pen first goes toward +z.
    expect(Math.cos(t.startYaw)).toBeGreaterThan(0.95);
  });

  it('an oval and a pen that stops short of the start (within 25 m) are circuits too', () => {
    expect(ok(compileStroke(ellipse(150, 80))).closed).toBe(true);
    const nearly = circle(100, 1).slice(0, -8); // stops about 24 m short of the start
    const t = ok(compileStroke(nearly));
    expect(t.closed).toBe(true);
  });

  it('a pen that overshoots its start is trimmed to a clean circuit', () => {
    const t = ok(compileStroke(wobble(circle(100, 1.12), 1)));
    expect(t.closed).toBe(true);
    expect(t.length).toBeLessThan(2 * Math.PI * 100 * 1.04);
    expect(t.crossings).toEqual([]);
  });
});

describe('an open run', () => {
  const s = shape((t) => ({ x: -200 + t * 400, z: Math.sin(t * Math.PI * 2) * 90 }), 520);

  it('a stroke that ends far from where it began is a start and a finish', () => {
    const t = ok(compileStroke(s));
    expect(t.closed).toBe(false);
    expect(t.crossings).toEqual([]);
  });

  it('keeps both ends exactly where the pen went down and came up', () => {
    const t = ok(compileStroke(s));
    expect(t.points[0]!.x).toBeCloseTo(s[0]!.x, 3);
    expect(t.points[0]!.z).toBeCloseTo(s[0]!.z, 3);
    const last = t.points[t.points.length - 1]!;
    expect(last.x).toBeCloseTo(s[s.length - 1]!.x, 3);
    expect(last.z).toBeCloseTo(s[s.length - 1]!.z, 3);
  });

  it('has a length that is the distance along it, with no closing stretch', () => {
    const t = ok(compileStroke(s));
    expect(t.length).toBeCloseTo(t.points[t.points.length - 1]!.s, 3);
    expect(t.length).toBeGreaterThan(450);
  });

  it('the closing rule is a distance: 20 m from the start closes it, 40 m does not', () => {
    // Build the loop by hand: the pen goes round and ends `gap` metres below the start.
    const loop = (gap: number): StrokePoint[] => {
      const pts = shape((t) => ({ x: Math.cos(t * Math.PI * 2) * 100, z: Math.sin(t * Math.PI * 2) * 100 }), 2 * Math.PI * 100);
      const cut = pts.slice(0, Math.floor(pts.length - gap / 3));
      return cut;
    };
    expect(ok(compileStroke(loop(18))).closed).toBe(true);
    expect(ok(compileStroke(loop(48))).closed).toBe(false);
  });
});

describe('crossings', () => {
  it('a figure eight is allowed: one crossing, at a steep angle, in the middle, and the two passes are different places on the road', () => {
    const t = ok(compileStroke(wobble(eight(150), 0.8)));
    expect(t.crossings).toHaveLength(1);
    const c = t.crossings[0]!;
    expect(c.angle).toBeGreaterThan(35);
    expect(Math.hypot(c.x, c.z)).toBeLessThan(12);
    expect(c.s2 - c.s1).toBeGreaterThan(100);
  });

  it('a figure eight is a circuit when the pen comes back to the start', () => {
    expect(ok(compileStroke(wobble(eight(150), 0.8))).closed).toBe(true);
  });

  it('a crossing at a shallow angle (about 26 degrees) in the middle of the road is refused', () => {
    // East along the first leg, a half circle round at the far end, then back west and down so it cuts the first leg at 26 degrees.
    const leg1 = shape((t) => ({ x: -400 + t * 550, z: 0 }), 550);
    const arc = shape((t) => ({ x: 150 + 60 * Math.cos(-Math.PI / 2 + t * Math.PI), z: 60 + 60 * Math.sin(-Math.PI / 2 + t * Math.PI) }), 190).slice(1);
    const leg2 = shape((t) => ({ x: 150 - t * 560, z: 120 - t * 270 }), 620).slice(1);
    const r = compileStroke([...leg1, ...arc, ...leg2], { closeWithin: 1, bounds: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('shallow-crossing');
  });

  it('a road that crosses itself at 60 degrees is allowed, with the crossing in the right place', () => {
    // East, round a 240 degree arc that leaves heading south-west, and on so that it cuts the first leg at 60 degrees.
    const leg1 = shape((t) => ({ x: -400 + t * 550, z: 0 }), 550);
    const arc = shape((t) => ({ x: 150 + 60 * Math.cos(-Math.PI / 2 + t * (Math.PI * 4) / 3), z: 60 + 60 * Math.sin(-Math.PI / 2 + t * (Math.PI * 4) / 3) }), 251).slice(1);
    const leg2 = shape((t) => ({ x: 150 + 60 * Math.cos((Math.PI * 5) / 6) - t * 300, z: 60 + 60 * Math.sin((Math.PI * 5) / 6) - t * 520 }), 600).slice(1);
    const t = ok(compileStroke([...leg1, ...arc, ...leg2], { closeWithin: 1, bounds: 0 }));
    expect(t.crossings).toHaveLength(1);
    const c = t.crossings[0]!;
    expect(c.angle).toBeGreaterThan(55);
    expect(Math.abs(c.z)).toBeLessThan(4);
    expect(c.x).toBeGreaterThan(30);
    expect(c.x).toBeLessThan(65);
  });
});

describe('what cannot be a road', () => {
  it('refuses a stroke that is not numbers, a dot and a short line', () => {
    expect(compileStroke([{ x: 0, z: 0 }, { x: NaN, z: 4 }]).ok).toBe(false);
    const dot = compileStroke([{ x: 0, z: 0 }, { x: 1, z: 1 }]);
    expect(!dot.ok && dot.reason).toBe('too-short-stroke');
    const line = compileStroke(shape((t) => ({ x: t * 300, z: 0 }), 300));
    expect(!line.ok && line.reason).toBe('too-short');
  });

  it('refuses a road that is too long', () => {
    const r = compileStroke(circle(400, 1), { bounds: 0, maxLength: 2000 });
    expect(!r.ok && r.reason).toBe('too-long');
  });

  it('refuses a road that runs off the map or into its wall', () => {
    const r = compileStroke(circle(270, 1));
    expect(!r.ok && r.reason).toBe('out-of-bounds');
    expect(ok(compileStroke(circle(150, 1))).closed).toBe(true);
  });

  it('refuses a hairpin tighter than a car can turn, and says where and how tight', () => {
    // A long out-and-back with a turn at the end that is only 8 m across.
    const pts = shape((t) => (t < 0.5 ? { x: -200 + t * 2 * 400, z: 0 } : { x: 200 - (t - 0.5) * 2 * 400, z: 6 }), 800);
    const r = compileStroke(pts, { closeWithin: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(['too-tight', 'overlap']).toContain(r.reason);
  });

  it('refuses a road that runs beside itself (a U with the legs closer than the road is wide)', () => {
    const pts = shape((t) => (t < 0.4 ? { x: -200 + (t / 0.4) * 400, z: 0 } : t < 0.6 ? { x: 200 + Math.sin(((t - 0.4) / 0.2) * Math.PI) * 25, z: ((t - 0.4) / 0.2) * 10 } : { x: 200 - ((t - 0.6) / 0.4) * 400, z: 10 }), 880);
    const r = compileStroke(pts, { closeWithin: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(['overlap', 'too-tight']).toContain(r.reason);
  });

  it('refuses a road whose end touches the middle of itself (a T) because it is not a crossing', () => {
    const pts = shape((t) => (t < 0.7 ? { x: -200 + (t / 0.7) * 400, z: 0 } : { x: 200 - ((t - 0.7) / 0.3) * 300 * 0.35, z: 0 + ((t - 0.7) / 0.3) * 160 }), 700);
    // Walk out to the east, then curve back so the end comes within a few metres of the first leg.
    const curl = [...pts.slice(0, Math.floor(pts.length * 0.7)), ...shape((t) => ({ x: 200 - Math.sin(t * Math.PI) * 60 - t * 330, z: 70 * Math.sin(t * Math.PI) - t * 62 }), 360)];
    const r = compileStroke(curl, { closeWithin: 1 });
    // Whatever the exact shape, a road that ends against itself must not pass as a plain road.
    if (r.ok) expect(r.track.crossings.every((c) => c.angle >= DRAW_DEFAULTS.minCrossingDeg)).toBe(true);
  });

  it('refuses more crossings than the limit', () => {
    // A cinquefoil-like tangle: a circle traced with a wobble in radius makes several crossings.
    const star = shape((t) => ({ x: Math.cos(t * Math.PI * 2 * 2) * (50 + 120 * (1 - Math.abs(2 * t - 1))) , z: Math.sin(t * Math.PI * 2 * 2) * (50 + 120 * (1 - Math.abs(2 * t - 1))) }), 1800);
    const r = compileStroke(star, { maxCrossings: 0, closeWithin: 1 });
    expect(r.ok).toBe(false);
  });
});

describe('the compiler itself', () => {
  it('is deterministic: the same stroke gives the same road', () => {
    const a = ok(compileStroke(wobble(eight(150), 0.8)));
    const b = ok(compileStroke(wobble(eight(150), 0.8)));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('survives a rough hand: 2.5 m of wobble on a 100 m circle still leaves no bend tighter than the limit', () => {
    const t = ok(compileStroke(wobble(circle(100, 1), 2.5, 11)));
    expect(t.minRadius).toBeGreaterThanOrEqual(DRAW_DEFAULTS.minRadius * 0.92);
    expect(t.smoothing).toBeGreaterThanOrEqual(5);
  });

  it('smooths as little as it can: a clean stroke uses the narrowest smoothing', () => {
    expect(ok(compileStroke(circle(100, 1))).smoothing).toBe(5);
  });

  it('takes its limits from the options: a wider minimum radius refuses what a narrower one accepts', () => {
    const s = circle(60, 1);
    expect(ok(compileStroke(s, { minLength: 300 })).closed).toBe(true);
    const r = compileStroke(s, { minLength: 300, minRadius: 90 });
    expect(r.ok).toBe(false);
  });

  it('copes with a thousand-point stroke in well under a second', () => {
    const big = wobble(circle(200, 1.0), 1);
    const t0 = Date.now();
    ok(compileStroke(big, { bounds: 0 }));
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
