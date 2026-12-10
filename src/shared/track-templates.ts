/**
 * Starting points for the track editor: a few roads to begin from instead of a blank map. Each is a pen stroke and
 * some stickers, as if the player had drawn them, so everything after (editing, sharing) is the same as for a road
 * drawn by hand. Every template builds on both themes with no sticker left out (tests/track-templates.test.ts).
 */
import type { Drawing, Sticker, Theme } from './track-build';

export interface TrackTemplate {
  id: string;
  label: string;
  blurb: string;
  stroke: () => Array<[number, number]>;
  stickers: readonly Sticker[];
}

const arc = (out: Array<[number, number]>, cx: number, cz: number, r: number, from: number, to: number, step = 6): void => {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / step));
  for (let i = 1; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
};
const line = (out: Array<[number, number]>, x: number, z: number, step = 5): void => {
  const [x0, z0] = out[out.length - 1]!;
  const n = Math.max(1, Math.ceil(Math.hypot(x - x0, z - z0) / step));
  for (let i = 1; i <= n; i++) out.push([x0 + ((x - x0) * i) / n, z0 + ((z - z0) * i) / n]);
};

/** Two long straights and two round ends, driven clockwise on the map. */
function oval(): Array<[number, number]> {
  const out: Array<[number, number]> = [[-160, -80]];
  line(out, 160, -80);
  arc(out, 160, 0, 80, -90, 90);
  line(out, -160, 80);
  arc(out, -160, 0, 80, 90, 264);
  return out;
}

/** A figure of eight: two loops that cross in the middle. */
function eight(): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  // Begun a quarter of the way round, on a loop, not at the crossing.
  for (let i = 0; i <= 236; i++) {
    const t = Math.PI / 4 + (i / 240) * Math.PI * 2;
    out.push([Math.sin(t) * 220, Math.sin(t) * Math.cos(t) * 190]);
  }
  return out;
}

/** A sprint: a long straight, an S through the middle, a long straight to the finish. */
function sprint(): Array<[number, number]> {
  const out: Array<[number, number]> = [[-240, 160]];
  line(out, -60, 160);
  arc(out, -60, 80, 80, 90, 0);
  line(out, 20, -20);
  arc(out, 100, -20, 80, 180, 270);
  line(out, 240, -100);
  return out;
}

export const TEMPLATES: readonly TrackTemplate[] = [
  { id: 'oval', label: 'Oval', blurb: 'Two straights, two bends', stroke: oval, stickers: [] },
  { id: 'eight', label: 'Figure eight', blurb: 'Loops that cross', stroke: eight, stickers: [] },
  { id: 'sprint', label: 'Sprint', blurb: 'Start to finish', stroke: sprint, stickers: [] },
  {
    id: 'jumps',
    label: 'Jump park',
    blurb: 'An oval full of air',
    stroke: oval,
    stickers: [
      { kind: 'feature', feature: 'kicker', at: 50 },
      { kind: 'feature', feature: 'table', at: 120 },
      { kind: 'feature', feature: 'whoops', at: 610 },
      { kind: 'feature', feature: 'mega', at: 710 },
    ],
  },
];

/** A template as a drawing on a theme, keeping the name the player already gave. */
export function fromTemplate(t: TrackTemplate, theme: Theme, name = ''): Drawing {
  return { v: 1, name, theme, stroke: t.stroke(), stickers: t.stickers.map((s) => ({ ...s })) };
}
