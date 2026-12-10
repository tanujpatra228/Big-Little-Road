import { describe, expect, it } from 'vitest';
import { EXTEND_REACH, buildTrack, emptyDrawing, extendDrawing, type Drawing } from '../src/shared/track-build';
import { TEMPLATES, fromTemplate } from '../src/shared/track-templates';
import { prepareShare } from '../src/shared/track-share';

describe('the starter templates', () => {
  for (const t of TEMPLATES) {
    for (const theme of ['field', 'moon'] as const) {
      it(`${t.label} builds on the ${theme} with every sticker in place, and can be shared`, () => {
        const d = fromTemplate(t, theme, 'Mine');
        expect(d.name).toBe('Mine');
        const r = buildTrack(d);
        if (!r.ok) throw new Error(r.message);
        expect(r.warnings).toEqual([]);
        expect(r.track.features?.length ?? 0).toBe(t.stickers.length);
        expect(prepareShare(d).ok).toBe(true);
      });
    }
  }
  it('the oval and the eight are circuits, the sprint is not, and the eight crosses itself', () => {
    const built = (id: string) => {
      const r = buildTrack(fromTemplate(TEMPLATES.find((t) => t.id === id)!, 'field'));
      if (!r.ok) throw new Error(r.message);
      return r.drawn;
    };
    expect(built('oval').closed).toBe(true);
    expect(built('eight').closed).toBe(true);
    expect(built('eight').crossings.length).toBe(1);
    expect(built('sprint').closed).toBe(false);
  });
});

describe('drawing on from the end of a road', () => {
  const straight = (x0: number, x1: number, z = 0): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let x = x0; x <= x1; x += 3) out.push([x, z]);
    return out;
  };
  const base = (): Drawing => ({ ...emptyDrawing('field'), stroke: straight(-250, 170), stickers: [{ kind: 'feature', feature: 'jump', at: 120 }] });

  it('a stroke that starts at the end makes the road longer and keeps its stickers where they were', () => {
    const d = base();
    const before = buildTrack(d);
    const r = extendDrawing(d, straight(172, 250))!;
    expect(r).not.toBeNull();
    expect(r.dropped).toBe(0);
    const after = buildTrack(r.doc);
    if (!before.ok || !after.ok) throw new Error('not a road');
    expect(after.drawn.length).toBeGreaterThan(before.drawn.length + 60);
    expect(r.doc.stickers).toEqual(d.stickers);
    expect(after.warnings).toEqual([]);
  });

  it('a stroke that starts anywhere else is a new road', () => {
    expect(extendDrawing(base(), straight(-200, 0, 60))).toBeNull();
    const end = base().stroke.at(-1)!;
    expect(extendDrawing(base(), [[end[0] + EXTEND_REACH + 2, 0], [end[0] + 60, 0]])).toBeNull();
  });

  it('a circuit is never extended', () => {
    const oval = fromTemplate(TEMPLATES[0]!, 'field');
    const end = oval.stroke.at(-1)!;
    expect(extendDrawing(oval, [[end[0], end[1]], [end[0] + 30, end[1]]])).toBeNull();
  });

  it('closing the road into a circuit drops the lead-in, and the stickers move back with it', () => {
    // An open U: along the bottom, up the right, back along the top towards the start.
    const u: Array<[number, number]> = [...straight(-160, 160, -80)];
    for (let a = -90; a <= 90; a += 6) u.push([160 + Math.cos((a * Math.PI) / 180) * 80, Math.sin((a * Math.PI) / 180) * 80]);
    const d: Drawing = { ...emptyDrawing('field'), stroke: u, stickers: [{ kind: 'feature', feature: 'jump', at: 150 }] };
    const open = buildTrack(d);
    if (!open.ok) throw new Error(open.message);
    expect(open.drawn.closed).toBe(false);
    const back: Array<[number, number]> = [];
    for (let x = 158; x >= -160; x -= 3) back.push([x, 80]);
    for (let a = 90; a <= 264; a += 6) back.push([-160 + Math.cos((a * Math.PI) / 180) * 80, Math.sin((a * Math.PI) / 180) * 80]);
    const r = extendDrawing(d, back)!;
    const closed = buildTrack(r.doc);
    if (!closed.ok) throw new Error(closed.message);
    expect(closed.drawn.closed).toBe(true);
    expect(r.doc.stickers[0]!.at).toBe(150 - (open.drawn.runup ?? 0));
  });
});
