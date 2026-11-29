import * as THREE from 'three';
import { CARS } from '../../shared/cars';
import type { RemoteCar } from '../net/remote-car';

/** Closer than this the car itself is easy to see, so no marker. */
const NEAR_M = 30;
const EDGE = 44; // px kept clear at the screen edge

interface Marker {
  el: HTMLDivElement;
  arrow: HTMLSpanElement;
  text: HTMLSpanElement;
}

/**
 * Where your teammates are, on a map too big to just look round: a name and a distance over a car far
 * away, and at the edge of the screen an arrow towards one you cannot see (off to the side, behind you,
 * or beyond the view). Close cars get no marker; their own name tag does that job.
 */
export class TeamMarkers {
  private readonly layer = document.createElement('div');
  private readonly markers = new Map<string, Marker>();
  private readonly v = new THREE.Vector3();

  constructor() {
    const css = document.createElement('style');
    css.textContent = `
      .teamlayer{position:fixed;inset:0;pointer-events:none;z-index:20;overflow:hidden}
      .teammark{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;font:600 12px/1 system-ui,sans-serif;color:#fff;background:#10151ccc;border:2px solid var(--c);border-radius:999px;padding:3px 8px;white-space:nowrap;will-change:transform}
      .teammark .arrow{display:inline-block;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid var(--c)}
      .teammark .arrow.off{display:none}
    `;
    document.head.appendChild(css);
    this.layer.className = 'teamlayer';
    document.body.appendChild(this.layer);
  }

  /** Call every frame with the people in the room (not yourself) and where you are (for the distance). */
  update(remotes: ReadonlyMap<string, RemoteCar & { visible?: boolean }>, camera: THREE.Camera, self: { x: number; z: number }): void {
    const w = innerWidth;
    const h = innerHeight;
    for (const [id, m] of this.markers) {
      if (!remotes.has(id)) {
        m.el.remove();
        this.markers.delete(id);
      }
    }
    for (const [id, rc] of remotes) {
      let m = this.markers.get(id);
      if (!m) {
        const el = document.createElement('div');
        el.className = 'teammark';
        el.style.setProperty('--c', `#${CARS[rc.role].color.toString(16).padStart(6, '0')}`);
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        const text = document.createElement('span');
        el.append(arrow, text);
        this.layer.append(el);
        m = { el, arrow, text };
        this.markers.set(id, m);
      }
      const dist = Math.hypot(rc.position.x - self.x, rc.position.z - self.z);
      // Nothing known about the car yet (no pose has arrived), or it is close: no marker.
      if (rc.visible === false || dist < NEAR_M) {
        m.el.style.display = 'none';
        continue;
      }
      m.el.style.display = 'flex';
      m.el.style.setProperty('--c', `#${CARS[rc.role].color.toString(16).padStart(6, '0')}`);
      m.text.textContent = `${rc.name} ${Math.round(dist)} m`;
      this.v.set(rc.position.x, rc.position.y + 2.5, rc.position.z).project(camera);
      let nx = this.v.x;
      let ny = this.v.y;
      const behind = this.v.z > 1;
      if (behind) {
        nx = -nx;
        ny = -ny;
      }
      let sx = (nx * 0.5 + 0.5) * w;
      let sy = (-ny * 0.5 + 0.5) * h;
      const inside = !behind && sx > EDGE && sx < w - EDGE && sy > EDGE && sy < h - EDGE;
      let angle = 0;
      if (!inside) {
        // Push to the screen edge along the line from the centre, and point outwards.
        const dx = sx - w / 2;
        const dy = sy - h / 2;
        angle = Math.atan2(dy, dx) + Math.PI / 2;
        const k = Math.min((w / 2 - EDGE) / Math.max(1e-3, Math.abs(dx)), (h / 2 - EDGE) / Math.max(1e-3, Math.abs(dy)));
        sx = w / 2 + dx * Math.min(1, k) * (behind ? 1e3 : 1);
        sy = h / 2 + dy * Math.min(1, k) * (behind ? 1e3 : 1);
        sx = Math.min(w - EDGE, Math.max(EDGE, sx));
        sy = Math.min(h - EDGE, Math.max(EDGE, sy));
      }
      m.arrow.className = inside ? 'arrow off' : 'arrow';
      m.arrow.style.transform = `rotate(${angle}rad)`;
      m.el.style.transform = `translate(${Math.round(sx)}px,${Math.round(sy)}px) translate(-50%,-50%)`;
    }
  }
}
