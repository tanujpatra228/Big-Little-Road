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
