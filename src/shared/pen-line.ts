/**
 * Holding Shift with the pen draws a straight line: from the last point the pen had before Shift went down to
 * wherever it is now. This is the pure part: the points of that line.
 */
export type Pt = readonly [number, number];

/**
 * The points of a straight line from `from` (not included) to `to` (the last point), about `step` metres apart, and no
 * more than `room` of them. A line cut short by `room` stops on the line, short of `to`.
 */
export function straightPoints(from: Pt, to: Pt, step: number, room: number): Array<[number, number]> {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6 || room <= 0) return [];
  const n = Math.max(1, Math.ceil(len / step));
  const out: Array<[number, number]> = [];
  for (let i = 1; i <= Math.min(n, room); i++) {
    const t = i / n;
    out.push([from[0] + dx * t, from[1] + dz * t]);
  }
  return out;
}

/** The Shift line snaps to this many degrees. */
export const SNAP_DEG = 15;

/**
 * `to`, turned about `from` to the nearest multiple of `deg` degrees (measured on the map from the x axis), keeping
 * its distance. So the straight line goes dead horizontal, vertical or at 15, 30, 45 ... degrees.
 */
export function snapAngle(from: Pt, to: Pt, deg: number = SNAP_DEG): [number, number] {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-9) return [to[0], to[1]];
  const step = (deg * Math.PI) / 180;
  const a = Math.round(Math.atan2(dz, dx) / step) * step;
  return [from[0] + Math.cos(a) * len, from[1] + Math.sin(a) * len];
}

/**
 * Shortens the line from `from` to `to` so that `to` is inside the square of half size `lim` around the origin,
 * keeping its direction (a clamp of each coordinate would bend the angle just snapped).
 */
export function keepInside(from: Pt, to: Pt, lim: number): [number, number] {
  let t = 1;
  for (const i of [0, 1] as const) {
    const d = to[i] - from[i];
    if (to[i] > lim && d > 0) t = Math.min(t, (lim - from[i]) / d);
    else if (to[i] < -lim && d < 0) t = Math.min(t, (-lim - from[i]) / d);
  }
  t = Math.max(0, t);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}
