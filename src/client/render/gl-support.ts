/**
 * Can this graphics card render into the compact scene buffer (an 11 bit floating point colour format,
 * multisampled)? Asked once at start, by trying it: a card that cannot would otherwise draw a black screen.
 * The minimal subset of WebGL2 used here is typed so the check can be tested with a stand-in.
 */
export interface GlLike {
  getExtension(name: string): unknown;
  createFramebuffer(): unknown;
  createRenderbuffer(): unknown;
  bindFramebuffer(target: number, fb: unknown): void;
  bindRenderbuffer(target: number, rb: unknown): void;
  renderbufferStorageMultisample(target: number, samples: number, format: number, w: number, h: number): void;
  framebufferRenderbuffer(target: number, attachment: number, rbTarget: number, rb: unknown): void;
  checkFramebufferStatus(target: number): number;
  deleteFramebuffer(fb: unknown): void;
  deleteRenderbuffer(rb: unknown): void;
  getError(): number;
  FRAMEBUFFER: number;
  RENDERBUFFER: number;
  COLOR_ATTACHMENT0: number;
  FRAMEBUFFER_COMPLETE: number;
  R11F_G11F_B10F: number;
  NO_ERROR: number;
}

export function supportsCompactTarget(gl: GlLike | null | undefined, samples = 4): boolean {
  if (!gl || typeof gl.renderbufferStorageMultisample !== 'function') return false; // not WebGL2
  if (!gl.getExtension('EXT_color_buffer_float')) return false;
  const fb = gl.createFramebuffer();
  const rb = gl.createRenderbuffer();
  let ok = false;
  try {
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.R11F_G11F_B10F, 16, 16);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
  } catch {
    ok = false;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(rb);
  }
  return ok;
}
