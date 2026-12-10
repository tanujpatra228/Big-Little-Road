/**
 * The track editor's view of the map: where on the canvas a point of the map is drawn, how far in it is zoomed, and
 * where it looks. Canvas positions are in device pixels. At zoom 1 the whole map fits the canvas with a margin; zoomed
 * in, the view can be moved, but never past the edge of the map.
 *
 * Pure numbers: tested in node.
 */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

export class MapView {
  /** Pixels per metre at zoom 1. */
  private base = 1;
  private w = 1;
  private h = 1;
  zoom = 1;
  /** The point of the map in the middle of the canvas, metres. */
  cx = 0;
  cz = 0;

  constructor(private readonly size: number) {}

  /** The canvas is `w` by `h` device pixels; at zoom 1 the map fills the shorter side less `margin` pixels. */
  resize(w: number, h: number, margin: number): void {
    this.w = w;
    this.h = h;
    this.base = Math.max(1e-3, (Math.min(w, h) - margin * 2) / this.size);
    this.clamp();
  }

  get scale(): number {
    return this.base * this.zoom;
  }

  sx(x: number): number {
    return this.w / 2 + (x - this.cx) * this.scale;
  }

  sy(z: number): number {
    return this.h / 2 + (z - this.cz) * this.scale;
  }

  /** The point of the map under a canvas position. */
  toWorld(px: number, py: number): [number, number] {
    return [this.cx + (px - this.w / 2) / this.scale, this.cz + (py - this.h / 2) / this.scale];
  }

  /** Zoom by `factor`, keeping the point of the map under (px, py) where it is on the canvas. */
  zoomAt(factor: number, px: number, py: number): void {
    const [wx, wz] = this.toWorld(px, py);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    this.cx = wx - (px - this.w / 2) / this.scale;
    this.cz = wz - (py - this.h / 2) / this.scale;
    this.clamp();
  }

  /** Move the view by a drag of (dx, dy) canvas pixels: the map follows the pointer. */
  pan(dx: number, dy: number): void {
    this.cx -= dx / this.scale;
    this.cz -= dy / this.scale;
    this.clamp();
  }

  /** Back to the whole map. */
  fit(): void {
    this.zoom = 1;
    this.cx = 0;
    this.cz = 0;
  }

  /** Keeps the map over the canvas: on an axis where all the map is in view it sits in the middle, else it fills the view. */
  private clamp(): void {
    const half = this.size / 2;
    const fix = (c: number, vis: number): number => (vis >= half ? 0 : Math.min(half - vis, Math.max(-half + vis, c)));
    this.cx = fix(this.cx, this.w / 2 / this.scale);
    this.cz = fix(this.cz, this.h / 2 / this.scale);
  }
}
