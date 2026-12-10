import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CUSTOM_MAP_SIZE, MAX_STICKERS, RAMP_STICKERS, THEMES, buildTrack, emptyDrawing, featureFor, parseDrawing, placementProblem, serializeDrawing, type Drawing, type FeatureMark } from '../src/shared/track-build';
import { featureHeight, featureLength, registerTrack, roadSurfaceAt, startPath, unregisterTrack } from '../src/shared/tracks';
import { CUSTOM_MAP as CUSTOM_MAP_DEF, SPEEDWAY_MAP, MOON_MAP, type MapDef } from '../src/shared/maps';
import { generateTerrain } from '../src/shared/terrain';
import { Surface, SURFACE_NAMES } from '../src/shared/surfaces';
import { WATER_LEVEL } from '../src/shared/terrain';

/** An S from west to east, open: about 520 m, straight at the ends. */
const sStroke = (): Array<[number, number]> => Array.from({ length: 174 }, (_, i) => {
  const t = i / 173;
  return [-200 + t * 400, Math.sin(t * Math.PI * 2) * 90] as [number, number];
});
/** A stadium (two long straights, two ends) as a circuit. */
const stadium = (): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  const R = 70;
  for (let i = 0; i <= 60; i++) out.push([-150 + (i / 60) * 300, -R]);
  for (let a = 0; a <= 180; a += 6) out.push([150 + Math.sin((a * Math.PI) / 180) * R, -R + R - Math.cos((a * Math.PI) / 180) * R]);
  for (let i = 0; i <= 60; i++) out.push([150 - (i / 60) * 300, R]);
  for (let a = 0; a <= 174; a += 6) out.push([-150 - Math.sin((a * Math.PI) / 180) * R, R - R + Math.cos((a * Math.PI) / 180) * R]);
  return out;
};
const doc = (over: Partial<Drawing> = {}): Drawing => ({ ...emptyDrawing('field'), name: 'Test', stroke: sStroke(), ...over });
const must = (r: ReturnType<typeof buildTrack>) => {
  if (!r.ok) throw new Error(`${r.reason}: ${r.message}`);
  return r;
};

describe('the themes', () => {
  it('each has a base road, a palette that includes it, and features that suit the place', () => {
    for (const t of Object.values(THEMES)) {
      expect(t.surfaces).toContain(t.base);
      expect(t.width).toBeGreaterThan(10);
      // Tight bends are allowed: a car can be asked to turn well inside a drift hairpin.
      expect(t.minRadius).toBeGreaterThan(0);
      expect(t.minRadius).toBeLessThanOrEqual(16);
    }
    expect(THEMES.moon.features).not.toContain('water');
    expect(THEMES.moon.features).not.toContain('mud');
    expect(THEMES.field.features).not.toContain('dip');
  });

  it('the Moon gets low jumps and a long shallow crater, the field gets bigger jumps', () => {
    const moon = featureFor('moon', 'jump', 100);
    const field = featureFor('field', 'jump', 100);
    expect(moon.kind === 'jump' && field.kind === 'jump' && moon.height < field.height).toBe(true);
    expect(featureFor('moon', 'dip', 0).kind).toBe('dip');
  });

  it('both themes have the jumps and ramps; only the field has the water gap', () => {
    for (const r of RAMP_STICKERS) expect(THEMES.field.features).toContain(r);
    for (const r of RAMP_STICKERS.filter((x) => x !== 'gap')) expect(THEMES.moon.features).toContain(r);
    expect(THEMES.moon.features).not.toContain('gap');
  });
});

describe('jumps and ramps', () => {
  /** A long straight: room for any one feature. */
  const straight = (): Array<[number, number]> => Array.from({ length: 160 }, (_, i) => [-240 + i * 3, 0] as [number, number]);

  it('every sticker of each theme builds on a straight, with the shape the theme gives it', () => {
    for (const theme of ['field', 'moon'] as const) {
      for (const feature of THEMES[theme].features) {
        const r = must(buildTrack(doc({ theme, stroke: straight(), stickers: [{ kind: 'feature', feature, at: 120 }] })));
        expect(r.warnings, `${theme} ${feature}`).toEqual([]);
        expect(r.track.features).toEqual([featureFor(theme, feature, 120)]);
      }
    }
  });

  it('the shapes are cut into the road: the ground follows the profile', () => {
    for (const feature of ['mega', 'kicker', 'stepup', 'double', 'whoops'] as const) {
      const id = `ramp-shape-${feature}`;
      const r = must(buildTrack(doc({ stroke: straight(), stickers: [{ kind: 'feature', feature, at: 120 }] }), id));
      registerTrack(r.track);
      try {
        const map: MapDef = { ...CUSTOM_MAP_DEF, track: id };
        const terrain = generateTerrain(map.seed, map);
        const path = startPath(r.track, 2);
        const f = r.track.features![0]!;
        for (let u = 0; u < featureLength(f); u += 1.3) {
          const p = path.pts[Math.round((f.at + u) / 2)]!;
          // The grid is about a metre, so the ground is within what the profile is a metre either side, give or take.
          const near = [-1, -0.5, 0, 0.5, 1].map((d) => 0.2 + featureHeight(f, Math.min(featureLength(f), Math.max(0, u + d))));
          const h = terrain.heightAt(p.x, p.z);
          expect(h, `${feature} at ${u.toFixed(1)}`).toBeGreaterThan(Math.min(...near) - 0.15);
          expect(h, `${feature} at ${u.toFixed(1)}`).toBeLessThan(Math.max(...near) + 0.15);
        }
      } finally {
        unregisterTrack(id);
      }
    }
  });

  it('two ramps can sit 20 m apart, a ramp and a pit need 40 m', () => {
    const s = straight();
    const r = must(buildTrack(doc({ stroke: s, stickers: [{ kind: 'feature', feature: 'jump', at: 100 }, { kind: 'feature', feature: 'kicker', at: 100 + 27 + 22 }] })));
    expect(r.warnings).toEqual([]);
    const pit = must(buildTrack(doc({ stroke: s, stickers: [{ kind: 'feature', feature: 'jump', at: 100 }, { kind: 'feature', feature: 'mud', at: 100 + 27 + 22 }] })));
    expect(pit.warnings.length).toBe(1);
  });
});

describe('a drawing becomes a track', () => {
  it('an open stroke is a sprint road: a drawn track with the pen points and no vertices', () => {
    const r = must(buildTrack(doc()));
    expect(r.track.drawn!.closed).toBe(false);
    expect(r.track.vertices).toEqual([]);
    expect(r.track.name).toBe('Test');
    expect(r.track.width).toBe(14);
    expect(r.track.surface).toBe('tarmac');
    expect(r.track.drawn!.points.length).toBe(r.drawn.points.length);
    expect(r.warnings).toEqual([]);
  });

  it('a stroke that comes back to the start is a circuit', () => {
    const r = must(buildTrack(doc({ stroke: stadium() })));
    expect(r.track.drawn!.closed).toBe(true);
  });

  it('the Moon theme makes a wider regolith road', () => {
    const r = must(buildTrack(doc({ theme: 'moon' })));
    expect(r.track.width).toBe(16);
    expect(r.track.surface).toBe('regolith');
  });

  it('passes the compiler\'s refusals on, with the reason', () => {
    const r = buildTrack(doc({ stroke: [[0, 0], [5, 5]] }));
    expect(!r.ok && r.reason).toBe('too-short-stroke');
    const tight = buildTrack(doc({ theme: 'moon', stroke: Array.from({ length: 80 }, (_, i) => [Math.cos(i / 12) * 38, Math.sin(i / 12) * 38] as [number, number]) }));
    expect(tight.ok).toBe(false);
  });
});

describe('surface stickers', () => {
  it('paint a stretch of the road, and later ones go over earlier ones', () => {
    const r = must(buildTrack(doc({ stickers: [{ kind: 'surface', surface: 'dirt', at: 100, length: 200 }, { kind: 'surface', surface: 'sand', at: 200, length: 60 }] })));
    expect(roadSurfaceAt(r.track, 50)).toBe('tarmac');
    expect(roadSurfaceAt(r.track, 150)).toBe('dirt');
    expect(roadSurfaceAt(r.track, 230)).toBe('sand');
    expect(roadSurfaceAt(r.track, 290)).toBe('dirt');
    expect(roadSurfaceAt(r.track, 400)).toBe('tarmac');
  });

  it('are clipped to the road, and make no stretches when there are none', () => {
    const none = must(buildTrack(doc()));
    expect(none.track.surfaces).toBeUndefined();
    const edge = must(buildTrack(doc({ stickers: [{ kind: 'surface', surface: 'dirt', at: 400, length: 400 }] })));
    for (const z of edge.track.surfaces!) {
      expect(z.to).toBeLessThanOrEqual(edge.drawn.length + 1e-6);
      expect(z.from).toBeLessThan(z.to);
    }
  });

  it('are left out with a warning when they are not for the theme (no sand on the Moon)', () => {
    const r = must(buildTrack(doc({ theme: 'moon', stickers: [{ kind: 'surface', surface: 'sand', at: 100, length: 100 }] })));
    expect(r.warnings.length).toBe(1);
    expect(r.track.surfaces).toBeUndefined();
  });
});

describe('feature stickers', () => {
  const drawn = must(buildTrack(doc({ stroke: stadium() }))).drawn;
  const mark = (feature: FeatureMark['feature'], at: number): FeatureMark => ({ kind: 'feature', feature, at });

  it('are accepted on a straight and become the track\'s features, in order along the road', () => {
    const r = must(buildTrack(doc({ stroke: stadium(), stickers: [mark('water', 620), mark('jump', 100)] })));
    expect(r.warnings).toEqual([]);
    expect(r.track.features!.map((f) => f.kind)).toEqual(['jump', 'water']);
  });

  it('are refused on a bend, near the start or the finish, too near another feature, or for the wrong theme', () => {
    const bendAt = drawn.points.find((p) => p.k > 0.012)!.s - 10;
    expect(placementProblem(drawn, 'field', [], mark('jump', bendAt))).toMatch(/bend/);
    expect(placementProblem(drawn, 'field', [], mark('jump', 10))).toMatch(/start/);
    expect(placementProblem(drawn, 'field', [], mark('jump', drawn.length - 30))).toMatch(/start or the finish/);
    const a = mark('mud', 100);
    expect(placementProblem(drawn, 'field', [a], mark('jump', 140))).toMatch(/another feature/);
    expect(placementProblem(drawn, 'field', [a], mark('jump', 220))).toBeNull();
    expect(placementProblem(drawn, 'moon', [], mark('water', 100))).toMatch(/not for this theme/);
  });

  it('are left out of the track with a warning, not failed, when they do not fit', () => {
    const r = must(buildTrack(doc({ stroke: stadium(), stickers: [mark('jump', 5), mark('jump', 100)] })));
    expect(r.warnings).toHaveLength(1);
    expect(r.track.features).toHaveLength(1);
  });

  it('keep clear of the crossing of a figure eight and of another part of the road alongside', () => {
    const eight: Array<[number, number]> = Array.from({ length: 330 }, (_, i) => {
      const t = i / 329;
      return [Math.sin(t * Math.PI * 2) * 150, (Math.sin(t * Math.PI * 4) * 150) / 2] as [number, number];
    });
    const e = must(buildTrack(doc({ stroke: eight }))).drawn;
    expect(e.crossings).toHaveLength(1);
    const c = e.crossings[0]!;
    expect(placementProblem(e, 'field', [], mark('jump', c.s1 - 30))).not.toBeNull();
  });
});

describe('a track built from a drawing works in the world', () => {
  beforeAll(() => undefined);
  afterAll(() => unregisterTrack('custom'));

  it('sand stretches and a ford are really in the ground', () => {
    const r = must(buildTrack(doc({ stroke: stadium(), stickers: [{ kind: 'surface', surface: 'sand', at: 40, length: 120 }, { kind: 'feature', feature: 'water', at: 620 }] })));
    registerTrack(r.track);
    const map: MapDef = { ...SPEEDWAY_MAP, track: 'custom' };
    const t = generateTerrain(map.seed, map);
    const p = startPath(r.track, 2);
    const at = (s: number) => p.pts[Math.round(s / 2)]!;
    expect(SURFACE_NAMES[t.surfaceAt(at(100).x, at(100).z)]).toBe(SURFACE_NAMES[Surface.Sand]);
    expect(SURFACE_NAMES[t.surfaceAt(at(300).x, at(300).z)]).toBe(SURFACE_NAMES[Surface.Tarmac]);
    const ford = at(620 + 11);
    expect(t.heightAt(ford.x, ford.z)).toBeLessThan(WATER_LEVEL + 0.5);
    unregisterTrack('custom');
  });

  it('a moon drawing has regolith, a crater in the road and the lunar gravity', () => {
    const r = must(buildTrack(doc({ stroke: stadium(), theme: 'moon', stickers: [{ kind: 'feature', feature: 'dip', at: 100 }] })));
    registerTrack(r.track);
    const map: MapDef = { ...MOON_MAP, id: 'moon', track: 'custom', size: CUSTOM_MAP_SIZE, points: 513 };
    const t = generateTerrain(map.seed, map);
    const p = startPath(r.track, 2);
    const mid = p.pts[Math.round(150 / 2)]!;
    expect(t.gravity).toBeCloseTo(1.62);
    expect(t.surfaceAt(p.pts[20]!.x, p.pts[20]!.z)).toBe(Surface.Regolith);
    expect(t.heightAt(mid.x, mid.z)).toBeLessThan(0.2 - 0.8);
    unregisterTrack('custom');
  });
});

describe('saving and loading a drawing', () => {
  const d: Drawing = doc({ name: 'Mine', stickers: [{ kind: 'surface', surface: 'dirt', at: 100, length: 100 }, { kind: 'feature', feature: 'jump', at: 300 }] });

  it('round-trips through text', () => {
    const back = parseDrawing(JSON.parse(serializeDrawing(d)));
    expect(back).not.toBeNull();
    expect(back!.name).toBe('Mine');
    expect(back!.stickers).toEqual(d.stickers);
    expect(back!.stroke.length).toBe(d.stroke.length);
    expect(back!.stroke[3]![0]).toBeCloseTo(d.stroke[3]![0], 1);
  });

  it('is a few kilobytes for a long road', () => {
    expect(serializeDrawing(d).length).toBeLessThan(8000);
  });

  it('rejects what is not a drawing: wrong version, theme, shape, numbers that are not numbers, too many points, points off the map', () => {
    expect(parseDrawing(null)).toBeNull();
    expect(parseDrawing({ ...d, v: 2 })).toBeNull();
    expect(parseDrawing({ ...d, theme: 'mars' })).toBeNull();
    expect(parseDrawing({ ...d, stroke: [[0, 0]] })).toBeNull();
    expect(parseDrawing({ ...d, stroke: [[0, 0], [NaN, 1]] })).toBeNull();
    expect(parseDrawing({ ...d, stroke: [[0, 0], ['a', 1]] })).toBeNull();
    expect(parseDrawing({ ...d, stroke: Array.from({ length: 2500 }, () => [0, 0]) })).toBeNull();
    expect(parseDrawing({ ...d, stroke: [[0, 0], [CUSTOM_MAP_SIZE + 10, 0]] })).toBeNull();
  });

  it('cleans what it keeps: drops bad or wrong-theme stickers, clamps lengths, caps their number, strips the name', () => {
    const messy = {
      ...d,
      name: '  <b>Hi</b>\u0001 there  ',
      theme: 'moon',
      stickers: [
        { kind: 'surface', surface: 'sand', at: 10, length: 50 },
        { kind: 'surface', surface: 'tarmac', at: 10, length: 5000 },
        { kind: 'feature', feature: 'water', at: 10 },
        { kind: 'feature', feature: 'dip', at: 'x' },
        { kind: 'feature', feature: 'dip', at: 200 },
        ...Array.from({ length: 100 }, () => ({ kind: 'feature', feature: 'jump', at: 100 })),
      ],
    };
    const back = parseDrawing(messy)!;
    expect(back.name).toBe('bHi/b there');
    expect(back.stickers.length).toBeLessThanOrEqual(MAX_STICKERS);
    expect(back.stickers.some((s) => s.kind === 'surface' && s.surface === 'sand')).toBe(false);
    expect(back.stickers.some((s) => s.kind === 'feature' && s.feature === 'water')).toBe(false);
    const tar = back.stickers.find((s) => s.kind === 'surface')!;
    expect(tar.kind === 'surface' && tar.length).toBe(400);
  });
});

describe('the lead-in behind the start of an open road', () => {
  it('an open road gets 30 m of straight road behind its first point, and the start line is that far along', () => {
    const r = must(buildTrack(doc()));
    expect(r.drawn.closed).toBe(false);
    expect(r.drawn.runup).toBe(30);
    expect(r.track.drawn!.runup).toBe(30);
    const pts = r.drawn.points;
    expect(pts[0]!.s).toBe(0);
    // Straight, in line with the road: the heading never changes over the lead-in, and the points are in order.
    for (let i = 0; i < 15; i++) {
      expect(pts[i]!.k).toBe(0);
      expect(pts[i]!.hx).toBeCloseTo(pts[15]!.hx, 6);
      expect(Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z)).toBeCloseTo(2, 5);
    }
    // The raw road starts where the lead-in ends.
    const raw = must(buildTrack(doc({ stroke: sStroke() })));
    expect(raw.drawn.length).toBeGreaterThan(500);
    expect(pts[15]!.s).toBeCloseTo(30, 5);
  });

  it('the road is longer by the lead-in, crossings move with it, and the sticker rule counts from the start line', () => {
    const plain = compileStrokeLength();
    const r = must(buildTrack(doc()));
    expect(r.drawn.length).toBeCloseTo(plain + 30, 1);
    const early: FeatureMark = { kind: 'feature', feature: 'jump', at: 60 };
    expect(placementProblem(r.drawn, 'field', [], early)).toMatch(/start/); // 30 m past the line is too close: the rule is 40 m after it
    expect(placementProblem(r.drawn, 'field', [], { kind: 'feature', feature: 'jump', at: 90 })).toBeNull();
  });

  it('a circuit has none: the closing stretch is behind its line', () => {
    const r = must(buildTrack(doc({ stroke: stadium() })));
    expect(r.drawn.closed).toBe(true);
    expect(r.drawn.runup).toBeUndefined();
    expect(r.track.drawn!.runup).toBeUndefined();
  });

  it('is shorter, or absent, where the road would leave the map, and never changes the road itself', () => {
    // Start 25 m inside the edge of the 560 m map, heading outward behind it: only part of a lead-in fits.
    const near: Array<[number, number]> = Array.from({ length: 140 }, (_, i) => [-255 + i * 3, 0] as [number, number]);
    const r = must(buildTrack(doc({ stroke: near })));
    expect(r.drawn.runup ?? 0).toBeLessThan(30);
    for (const p of r.drawn.points) expect(Math.abs(p.x)).toBeLessThanOrEqual(CUSTOM_MAP_SIZE / 2);
  });

  it('is the same every time', () => {
    expect(must(buildTrack(doc())).track).toEqual(must(buildTrack(doc())).track);
  });
});

function compileStrokeLength(): number {
  // The same road without the lead-in: its length is the compiled stroke's.
  const r = must(buildTrack(doc()));
  return r.drawn.length - (r.drawn.runup ?? 0);
}

describe('hairpins', () => {
  // A long thin stadium: two 300 m straights joined by half circles of radius r.
  const stadium = (r: number): Drawing => {
    const stroke: Array<[number, number]> = [];
    const L = 300;
    for (let x = -L / 2; x <= L / 2; x += 3) stroke.push([x, -r]);
    for (let a = -Math.PI / 2; a <= Math.PI / 2; a += 0.08) stroke.push([L / 2 + Math.cos(a) * r, Math.sin(a) * r]);
    for (let x = L / 2; x >= -L / 2; x -= 3) stroke.push([x, r]);
    for (let a = Math.PI / 2; a <= (3 * Math.PI) / 2 + 0.2; a += 0.08) stroke.push([-L / 2 + Math.cos(a) * r, Math.sin(a) * r]);
    return { ...emptyDrawing(), name: 'Hairpins', stroke };
  };
  // A big square whose corners turn on a radius of r.
  const square = (r: number): Drawing => {
    const H = 150;
    const stroke: Array<[number, number]> = [];
    const corners: Array<[number, number, number]> = [[H - r, -H + r, -Math.PI / 2], [H - r, H - r, 0], [-H + r, H - r, Math.PI / 2], [-H + r, -H + r, Math.PI]];
    let prev: [number, number] | null = null;
    for (const [cx, cz, a0] of corners) {
      for (let a = a0; a <= a0 + Math.PI / 2 + 1e-6; a += 0.1) {
        const p: [number, number] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
        if (prev) for (let t = 3; t < Math.hypot(p[0] - prev[0], p[1] - prev[1]); t += 3) stroke.push([prev[0] + ((p[0] - prev[0]) * t) / Math.hypot(p[0] - prev[0], p[1] - prev[1]), prev[1] + ((p[1] - prev[1]) * t) / Math.hypot(p[0] - prev[0], p[1] - prev[1])]);
        stroke.push(p);
        prev = p;
      }
    }
    stroke.push(stroke[0]!);
    return { ...emptyDrawing(), name: 'Square', stroke };
  };
  it('a drift hairpin of 16 m is a road, and so is a very tight 5 m corner', () => {
    const ok = buildTrack(stadium(16));
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.drawn.minRadius).toBeLessThan(25);
    const tight = buildTrack(square(5));
    expect(tight.ok).toBe(true);
    if (tight.ok) expect(tight.drawn.minRadius).toBeLessThan(12);
  });

  it('still refuses a U whose legs are closer than the road is wide', () => {
    expect(buildTrack(stadium(5)).ok).toBe(false);
  });
});
