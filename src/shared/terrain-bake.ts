/**
 * The terrain's colour is worked out once, from above, into a texture (the "bake"), instead of
 * every pixel working out about 15 noise patterns every frame. This file is the pure part: where a
 * point of the yard lands in that texture, and what it costs.
 *
 * The picture is taken by a camera looking straight down with its up pointing toward -z, so
 * screen-right is +x and the top of the picture is the far (-z) edge. Texture v runs from the bottom.
 */

/** Pixels along one side of the baked picture. 2048 is 16 MB (21 MB with mipmaps) and about 8 cm a pixel on a 160 m yard. */
export const BAKE_SIZE = 2048;

/** Where (x, z) in the yard is in the baked picture, 0 to 1 on each axis. */
export function bakeUV(x: number, z: number, yardSize: number): { u: number; v: number } {
  const half = yardSize / 2;
  return { u: (x + half) / yardSize, v: (half - z) / yardSize };
}

/** Metres of yard per pixel of the picture. */
export function metresPerPixel(yardSize: number, pixels: number = BAKE_SIZE): number {
  return yardSize / pixels;
}

/** Memory the picture takes: four bytes a pixel, a third more with mipmaps. */
export function bakeBytes(pixels: number = BAKE_SIZE, mipmaps = true): number {
  return Math.round(pixels * pixels * 4 * (mipmaps ? 4 / 3 : 1));
}

/** The largest picture that is allowed: a graphics card's texture limit, and a cap so a huge card does not waste memory. */
export function bakeSizeFor(maxTextureSize: number, wanted: number = BAKE_SIZE): number {
  const cap = Math.min(wanted, maxTextureSize, 4096);
  // A power of two at or below the cap, never under 512.
  let s = 512;
  while (s * 2 <= cap) s *= 2;
  return s;
}
