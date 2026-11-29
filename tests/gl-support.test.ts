import { describe, expect, it } from 'vitest';
import { supportsCompactTarget, type GlLike } from '../src/client/render/gl-support';

/** A stand-in graphics context that records what was made and freed, and can be told to fail. */
function fakeGl(over: Partial<{ ext: boolean; status: number; error: number; throws: boolean; webgl2: boolean }> = {}): { gl: GlLike; live: Set<unknown> } {
  const o = { ext: true, status: 36053, error: 0, throws: false, webgl2: true, ...over };
  const live = new Set<unknown>();
  let n = 0;
  const gl = {
    FRAMEBUFFER: 1, RENDERBUFFER: 2, COLOR_ATTACHMENT0: 3, FRAMEBUFFER_COMPLETE: 36053, R11F_G11F_B10F: 35898, NO_ERROR: 0,
    getExtension: () => (o.ext ? {} : null),
    createFramebuffer: () => { const x = { fb: ++n }; live.add(x); return x; },
    createRenderbuffer: () => { const x = { rb: ++n }; live.add(x); return x; },
    bindFramebuffer: () => {},
    bindRenderbuffer: () => {},
    renderbufferStorageMultisample: () => { if (o.throws) throw new Error('nope'); },
    framebufferRenderbuffer: () => {},
    checkFramebufferStatus: () => o.status,
    deleteFramebuffer: (x: unknown) => live.delete(x),
    deleteRenderbuffer: (x: unknown) => live.delete(x),
    getError: () => o.error,
  } as unknown as GlLike;
  if (!o.webgl2) delete (gl as unknown as Record<string, unknown>).renderbufferStorageMultisample;
  return { gl, live };
}

describe('can the card use the compact scene buffer', () => {
  it('yes when the extension is there and the buffer is complete', () => {
    expect(supportsCompactTarget(fakeGl().gl)).toBe(true);
  });
  it('no without the float colour extension', () => {
    expect(supportsCompactTarget(fakeGl({ ext: false }).gl)).toBe(false);
  });
  it('no when the buffer is incomplete, or the card reports an error', () => {
    expect(supportsCompactTarget(fakeGl({ status: 36054 }).gl)).toBe(false);
    expect(supportsCompactTarget(fakeGl({ error: 1282 }).gl)).toBe(false);
  });
  it('no when making it throws, and no without WebGL2 or without a context', () => {
    expect(supportsCompactTarget(fakeGl({ throws: true }).gl)).toBe(false);
    expect(supportsCompactTarget(fakeGl({ webgl2: false }).gl)).toBe(false);
    expect(supportsCompactTarget(null)).toBe(false);
    expect(supportsCompactTarget(undefined)).toBe(false);
  });
  it('always cleans up what it made, success or not', () => {
    for (const o of [{}, { ext: true, status: 1 }, { throws: true }]) {
      const { gl, live } = fakeGl(o);
      supportsCompactTarget(gl);
      expect(live.size).toBe(0);
    }
  });
});
