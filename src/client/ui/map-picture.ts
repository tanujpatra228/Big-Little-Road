import type { MapDef } from '../../shared/maps';
import { moonCraters, ZONES, PLATFORM } from '../../shared/terrain';
import { startPath, trackById, type RoadSurface, type TrackDef } from '../../shared/tracks';
import { BOG, BOWL_REACH, FLOOR, HILL, MUD_BOWL, TABLETOP, CRUSH, CRUSH_ROW_HALF, WHOOPS } from '../../shared/arena';

const ROAD: Record<RoadSurface, string> = { tarmac: '#3b3d42', dirt: '#8a6440', sand: '#d9c07a', regolith: '#b9b7b2' };

/**
 * A top-down picture of a map, drawn from the map's own data: the yard's zones, the field's patches, the Moon's
 * craters, the road of a track. Cheap (no terrain is generated), so every card can have one.
 */
export function drawMapPicture(canvas: HTMLCanvasElement, map: MapDef, drawn?: TrackDef): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const scale = Math.min(W, H) / map.size;
  const px = (x: number): number => W / 2 + x * scale;
  const pz = (z: number): number => H / 2 + z * scale;
  const disc = (x: number, z: number, r: number, fill: string): void => {
    ctx.beginPath();
    ctx.arc(px(x), pz(z), Math.max(1.5, r * scale), 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const lunar = !!map.lunar || drawn?.surface === 'regolith';
  const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
  bg.addColorStop(0, lunar ? '#9a9a9c' : '#6aa64c');
  bg.addColorStop(1, lunar ? '#5e5f63' : '#3f7a33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (map.id === 'backyard') {
    const z = ZONES;
    disc(z.woodpile.x, z.woodpile.z, z.woodpile.r * 0.8, '#7c5d3c');
    disc(z.sand.x, z.sand.z, z.sand.r, '#dcc47e');
    disc(z.mud.x, z.mud.z, z.mud.r, '#5e4028');
    disc(z.rock.x, z.rock.z, z.rock.r, '#8c8b86');
    disc(z.pond.x, z.pond.z, z.pond.r, '#4a8cc4');
    ctx.fillStyle = '#cfc8bb';
    const p = z.patio;
    ctx.fillRect(px(p.x - p.r), pz(p.z - p.r), p.r * 2 * scale, p.r * 2 * scale);
    disc(PLATFORM.x, PLATFORM.z, PLATFORM.r, '#b49a78');
  } else if (map.id === 'field') {
    disc(120, 80, 55, '#dcc47e');
    disc(-110, -80, 38, '#5e4028');
    disc(map.spawn.x, map.spawn.z, 22, '#cfc8bb');
  }
  if (map.monster) {
    // The arena from the roof: the bowl of seats, the dirt floor, the two mud bogs, the hill, the jumps and the car row.
    const rr = (hx: number, hz: number, r: number, fill: string): void => {
      ctx.beginPath();
      ctx.roundRect(px(-hx), pz(-hz), hx * 2 * scale, hz * 2 * scale, r * scale);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.fillStyle = '#2b2e36';
    ctx.fillRect(0, 0, W, H);
    rr(FLOOR.hx + BOWL_REACH, FLOOR.hz + BOWL_REACH, FLOOR.corner + BOWL_REACH, '#6d7380');
    rr(FLOOR.hx + 1.5, FLOOR.hz + 1.5, FLOOR.corner + 1.5, '#1f2a44');
    rr(FLOOR.hx, FLOOR.hz, FLOOR.corner, '#9a6e45');
    for (const m of [MUD_BOWL, BOG]) {
      ctx.beginPath();
      ctx.ellipse(px(m.x), pz(m.z), m.rx * scale, m.rz * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#4e321f';
      ctx.fill();
    }
    disc(HILL.x, HILL.z, HILL.r, '#b0835a');
    ctx.fillStyle = '#b88c5e';
    const t = TABLETOP;
    ctx.fillRect(px(t.x - t.up - t.top / 2), pz(t.z - t.halfWidth), (t.up * 2 + t.top) * scale, t.halfWidth * 2 * scale);
    for (let z = WHOOPS.z0; z < WHOOPS.z1; z += WHOOPS.period) ctx.fillRect(px(WHOOPS.x - WHOOPS.halfWidth), pz(z + WHOOPS.period / 2 - 0.8), WHOOPS.halfWidth * 2 * scale, Math.max(1, 1.6 * scale));
    ctx.fillStyle = '#c9c4b8';
    ctx.fillRect(px(CRUSH.x - CRUSH_ROW_HALF), pz(CRUSH.z - 1.3), CRUSH_ROW_HALF * 2 * scale, 2.6 * scale);
    return;
  }
  if (map.lunar) {
    for (const c of moonCraters(map.seed, map)) {
      disc(c.x, c.z, c.r * 1.12, '#b3b2ae');
      disc(c.x, c.z, c.r, '#6f7075');
    }
    if (!map.track) disc(map.spawn.x, map.spawn.z, 30, '#a8a7a2');
  }

  const def = drawn ?? (map.track ? trackById(map.track) : undefined);
  if (!def) return;
  const path = startPath(def, 4);
  const line = (from: number, to: number, color: string, width: number): void => {
    ctx.beginPath();
    let first = true;
    for (const p of path.pts) {
      if (p.s < from || p.s > to) continue;
      if (first) ctx.moveTo(px(p.x), pz(p.z));
      else ctx.lineTo(px(p.x), pz(p.z));
      first = false;
    }
    if (path.closed && from <= 0 && to >= path.length) ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  const w = Math.max(3, def.width * scale);
  line(0, path.length, '#ffffffcc', w + 2.5);
  line(0, path.length, ROAD[def.surface ?? 'tarmac'], w);
  for (const st of def.surfaces ?? []) line(st.from, st.to, ROAD[st.surface], w);
  // The start line: a white bar across the road.
  const s0 = path.pts[0]!;
  ctx.save();
  ctx.translate(px(s0.x), pz(s0.z));
  ctx.rotate(Math.atan2(s0.hz, s0.hx));
  ctx.fillStyle = '#fff';
  ctx.fillRect(-1.5, -w * 0.9, 3, w * 1.8);
  ctx.restore();
}
