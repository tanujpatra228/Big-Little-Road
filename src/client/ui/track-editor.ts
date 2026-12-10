import {
  CUSTOM_MAP_SIZE,
  NAME_MAX,
  RAMP_STICKERS,
  SURFACE_LENGTH,
  THEMES,
  buildTrack,
  emptyDrawing,
  featureFor,
  placementProblem,
  type BuildResult,
  type Drawing,
  type FeatureMark,
  type FeatureSticker,
  type Sticker,
  type Theme,
} from '../../shared/track-build';
import { featureHeight, featureLength, roadSurfaceAt, type RoadSurface } from '../../shared/tracks';
import { bestTime, loadDrawing, saveDrawing, trackLink } from '../game/custom-track';
import { clock } from '../../shared/test-run';
import { prepareShare, type ShareResult } from '../../shared/track-share';
import { keepInside, snapAngle, straightPoints } from '../../shared/pen-line';

/**
 * The track editor (PLAN.md section 0f, step E3): a page where you draw a track with the pen. The stroke is the road;
 * lift the pen near where you started and it closes into a circuit, otherwise it is a run from a start to a finish.
 * Stickers set what the road is made of and put jumps, mud, water and craters in it. "Drive it" opens the track in the
 * game. The rules for what is a road, and what the stickers do, are in shared/track-draw.ts and shared/track-build.ts:
 * this file only draws and listens.
 */

type Tool = { kind: 'pen' } | { kind: 'erase' } | { kind: 'surface'; surface: RoadSurface } | { kind: 'feature'; feature: FeatureSticker };

const HALF = CUSTOM_MAP_SIZE / 2;
/** The pen adds a point every time it has moved this far (metres). */
const PEN_STEP = 3;
/** The most points one stroke can have. */
const PEN_MAX = 1900;

const ROAD_COLOUR: Record<RoadSurface, string> = { tarmac: '#3b3e44', dirt: '#8b5a2b', sand: '#e3c46a', regolith: '#8e8e94' };
const SURFACE_LABEL: Record<RoadSurface, string> = { tarmac: 'Tarmac', dirt: 'Dirt', sand: 'Sand', regolith: 'Regolith' };
const FEATURE_LABEL: Record<FeatureSticker, string> = {
  jump: 'Small jump',
  table: 'Big jump',
  mega: 'Mega jump',
  kicker: 'Kicker',
  launch: 'Launch ramp',
  stepup: 'Step-up',
  double: 'Double',
  whoops: 'Whoops',
  gap: 'Water gap',
  mud: 'Mud',
  water: 'Water',
  dip: 'Crater',
};
const FEATURE_COLOUR: Record<FeatureSticker, string> = {
  jump: '#e0603a',
  table: '#e8862e',
  mega: '#f2b632',
  kicker: '#d94a6a',
  launch: '#c03fa8',
  stepup: '#8f5bd6',
  double: '#e05a2a',
  whoops: '#c9a227',
  gap: '#2fb3c4',
  mud: '#5b3a1e',
  water: '#3a7bd5',
  dip: '#1d1d22',
};
const isRampSticker = (f: FeatureSticker): boolean => (RAMP_STICKERS as readonly string[]).includes(f);

/** The side view of a feature as a small picture, drawn to one scale so a mega jump looks bigger than a kicker. */
function profileIcon(theme: Theme, f: FeatureSticker): SVGSVGElement {
  const feat = featureFor(theme, f, 0);
  const len = featureLength(feat);
  const W = 56;
  const H = 18;
  const mx = W / 60; // 60 m across the icon
  const my = 4.5; // px per metre of height, exaggerated
  const base = H - 4;
  const pts: string[] = [`0,${base}`];
  for (let i = 0; i <= 60; i++) {
    const u = (i / 60) * len;
    const h = featureHeight(feat, u, 0);
    pts.push(`${(2 + u * mx).toFixed(1)},${Math.min(H, Math.max(0, base - h * my)).toFixed(1)}`);
  }
  pts.push(`${(2 + len * mx).toFixed(1)},${base}`, `${W},${base}`);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  svg.setAttribute('aria-hidden', 'true');
  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', pts.join(' '));
  poly.setAttribute('fill', FEATURE_COLOUR[f]);
  poly.setAttribute('stroke', '#fff');
  poly.setAttribute('stroke-width', '0.8');
  svg.appendChild(poly);
  return svg;
}

/** "3.0 m high, 56 m long": what a ramp is, for its tooltip. */
function featureSummary(theme: Theme, f: FeatureSticker): string {
  const feat = featureFor(theme, f, 0);
  const len = Math.round(featureLength(feat));
  if (feat.kind === 'jump' || feat.kind === 'double' || feat.kind === 'gap') return `${FEATURE_LABEL[f]}: ${feat.height.toFixed(1)} m high, ${len} m long`;
  if (feat.kind === 'whoops') return `${FEATURE_LABEL[f]}: ${feat.count} rollers, ${len} m long`;
  return `${FEATURE_LABEL[f]}: ${len} m long`;
}
const GROUND: Record<Theme, string> = { field: '#32603a', moon: '#3b3b42' };

export class TrackEditor {
  private readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly info = document.createElement('div');
  private readonly note = document.createElement('div');
  private readonly palette = document.createElement('div');
  private readonly nameInput = document.createElement('input');
  private readonly lengthInput = document.createElement('input');
  private readonly lengthLabel = document.createElement('span');
  private readonly themeSelect = document.createElement('select');
  private readonly undoBtn = document.createElement('button');
  private doc: Drawing = emptyDrawing();
  private built: BuildResult | null = null;
  /** The drawing as it would be shared (thinned, as text, read back): what "Drive it" and the link give. */
  private share: ShareResult | null = null;
  private undoStack: Drawing[] = [];
  private tool: Tool = { kind: 'pen' };
  private pen: Array<[number, number]> | null = null;
  /** While Shift is held: the index of the pen point the straight line runs from, or null. */
  private anchor: number | null = null;
  private message = '';
  private scale = 1;
  private ox = 0;
  private oy = 0;

  open(): void {
    const saved = loadDrawing();
    if (saved) this.doc = saved;
    this.build();
    document.title = 'Big Little Road: track editor';
    const css = document.createElement('style');
    css.textContent = `
      .ted{position:fixed;inset:0;display:flex;flex-direction:column;background:#10151c;color:#fff;font:14px/1.4 system-ui,sans-serif;z-index:50}
      .ted .bar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#161d27;border-bottom:1px solid #fff2;flex:none}
      .ted .bar input{flex:1;min-width:120px;max-width:360px;font-weight:700}
      .ted .bar .sp{flex:1}
      .ted .main{flex:1;min-height:0;display:flex}
      .ted .side{width:264px;flex:none;padding:14px;box-sizing:border-box;overflow:auto;background:#161d27;border-right:1px solid #fff2;display:flex;flex-direction:column;gap:10px}
      .ted h1{margin:0;font-size:18px}
      .ted .sub{opacity:.7;font-size:12px}
      .ted .grp{display:flex;flex-wrap:wrap;gap:6px}
      .ted button,.ted select,.ted input{font:inherit;color:#fff;background:#232d3b;border:1px solid #fff2;border-radius:8px;padding:5px 9px}
      .ted button{cursor:pointer}
      .ted button:disabled{opacity:.4;cursor:default}
      .ted button.on{outline:2px solid #ffd23f}
      .ted button.go{background:#3a7bd5;border-color:#3a7bd5;font-weight:700}
      .ted .chip{display:inline-flex;align-items:center;gap:6px}
      .ted .chip i{width:12px;height:12px;border-radius:3px;display:inline-block}
      .ted .chip svg{flex:none;display:block}
      .ted .grp.tiles{display:grid;grid-template-columns:1fr 1fr;gap:6px}
      .ted .grp.tiles .chip{flex-direction:column;justify-content:center;gap:4px;padding:6px 4px;font-size:12px}
      .ted .stat{font-size:13px}
      .ted .warn{color:#ffb86b;font-size:12px}
      .ted .err{color:#ff8a8a;font-size:13px}
      .ted .area{flex:1;min-width:0;position:relative;touch-action:none}
      .ted canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair}
      @media (max-width:700px){.ted .main{flex-direction:column}.ted .bar .sp{display:none}.ted .side{width:auto;max-height:46%;border-right:0;border-bottom:1px solid #fff2}}
    `;
    document.head.appendChild(css);
    this.root.className = 'ted';
    const side = document.createElement('div');
    side.className = 'side';
    const title = document.createElement('h1');
    title.textContent = 'Draw a track';
    const hint = document.createElement('div');
    hint.className = 'sub';
    hint.textContent = 'Press and drag to draw the road. Hold Shift for a straight line (snaps to 15 degrees). Lift the pen near the start to close the loop, or anywhere else for a run to a finish. Drawing again starts over.';

    this.nameInput.type = 'text';
    this.nameInput.placeholder = 'Name your track';
    this.nameInput.maxLength = NAME_MAX;
    this.nameInput.value = this.doc.name;
    this.nameInput.addEventListener('input', () => {
      this.doc.name = this.nameInput.value;
      this.save();
    });

    for (const t of Object.keys(THEMES) as Theme[]) {
      const o = document.createElement('option');
      o.value = t;
      o.textContent = `${THEMES[t].label} (${t === 'field' ? 'grass, tarmac, mud' : 'regolith, craters'})`;
      this.themeSelect.appendChild(o);
    }
    this.themeSelect.value = this.doc.theme;
    this.themeSelect.addEventListener('change', () => this.setTheme(this.themeSelect.value as Theme));

    this.undoBtn.textContent = 'Undo';
    this.undoBtn.addEventListener('click', () => this.undo());
    const clear = document.createElement('button');
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => this.clear());

    this.lengthInput.type = 'range';
    this.lengthInput.min = String(SURFACE_LENGTH.min);
    this.lengthInput.max = String(SURFACE_LENGTH.max);
    this.lengthInput.step = '10';
    this.lengthInput.value = String(SURFACE_LENGTH.default);
    this.lengthInput.style.width = '100%';
    this.lengthInput.addEventListener('input', () => this.updateLengthLabel());
    this.updateLengthLabel();

    const go = document.createElement('button');
    go.className = 'go';
    go.textContent = 'Drive it';
    go.addEventListener('click', () => this.drive());
    const link = document.createElement('button');
    link.textContent = 'Share';
    link.title = 'Copy a link that opens this track for anyone';
    link.addEventListener('click', () => this.copyLink());
    const back = document.createElement('button');
    back.textContent = '\u2190 My tracks';
    back.title = 'All your tracks (this one is saved as you draw)';
    back.addEventListener('click', () => location.assign(`${location.pathname}?editor`));

    this.info.className = 'stat';
    this.note.className = 'sub';
    const tools = document.createElement('div');
    tools.className = 'grp';
    tools.append(this.undoBtn, clear);

    // The top bar: back to the library, the track's name, and the two things to do with it.
    const bar = document.createElement('div');
    bar.className = 'bar';
    const sp = document.createElement('div');
    sp.className = 'sp';
    bar.append(back, this.nameInput, sp, go, link);
    side.append(title, hint, this.themeSelect, tools, this.palette, this.lengthLabel, this.lengthInput, this.info, this.note);
    const area = document.createElement('div');
    area.className = 'area';
    area.appendChild(this.canvas);
    const main = document.createElement('div');
    main.className = 'main';
    main.append(side, area);
    this.root.append(bar, main);
    document.body.appendChild(this.root);

    this.renderPalette();
    this.canvas.addEventListener('pointerdown', (e) => this.down(e));
    this.canvas.addEventListener('pointermove', (e) => this.move(e));
    this.canvas.addEventListener('pointerup', (e) => this.up(e));
    this.canvas.addEventListener('pointercancel', (e) => this.up(e));
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.eraseAt(this.world(e));
    });
    addEventListener('resize', () => this.resize());
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      }
    });
    this.resize();
  }

  // ---- state ----

  private build(): void {
    this.built = this.doc.stroke.length >= 2 ? buildTrack(this.doc) : null;
    this.share = this.built?.ok ? prepareShare(this.doc) : null;
  }

  private save(): void {
    saveDrawing(this.doc);
  }

  /** Remember the drawing before a change, so Undo can bring it back. */
  private remember(): void {
    this.undoStack.push(JSON.parse(JSON.stringify(this.doc)) as Drawing);
    if (this.undoStack.length > 60) this.undoStack.shift();
  }

  private changed(message = ''): void {
    this.message = message;
    this.build();
    this.save();
    this.refresh();
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.doc = prev;
    this.nameInput.value = prev.name;
    this.themeSelect.value = prev.theme;
    this.renderPalette();
    this.changed('');
  }

  private clear(): void {
    if (!this.doc.stroke.length) return;
    this.remember();
    this.doc = { ...emptyDrawing(this.doc.theme), name: this.doc.name };
    this.changed('');
  }

  private setTheme(theme: Theme): void {
    if (theme === this.doc.theme) return;
    this.remember();
    const info = THEMES[theme];
    const before = this.doc.stickers.length;
    this.doc = {
      ...this.doc,
      theme,
      stickers: this.doc.stickers.filter((s) => (s.kind === 'surface' ? info.surfaces.includes(s.surface) : info.features.includes(s.feature))),
    };
    const dropped = before - this.doc.stickers.length;
    if (this.tool.kind === 'surface' || this.tool.kind === 'feature') this.tool = { kind: 'pen' };
    this.renderPalette();
    this.changed(dropped ? `${dropped} sticker${dropped === 1 ? '' : 's'} that do not suit this theme were removed.` : '');
  }

  private drive(): void {
    this.save();
    if (!this.share || !this.share.ok) {
      this.message = this.built && !this.built.ok ? this.built.message : this.share && !this.share.ok ? this.share.message : 'Draw a road first.';
      this.refresh();
      return;
    }
    location.assign(`${location.pathname}?map=custom`);
  }

  /** Put the link to this track on the clipboard (or show it, where the browser will not allow that). */
  private copyLink(): void {
    if (!this.share || !this.share.ok) {
      this.message = this.built && !this.built.ok ? this.built.message : this.share && !this.share.ok ? this.share.message : 'Draw a road first.';
      this.refresh();
      return;
    }
    if (bestTime(this.share.code) === null) {
      this.message = 'Drive it to the end first: finish one lap (or the run), then the link works. That proves the track can be finished.';
      this.refresh();
      return;
    }
    const link = trackLink(this.share.code);
    const done = (text: string): void => {
      this.message = text;
      this.refresh();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => done('Link copied. Anyone who opens it can drive your track.'), () => done(link));
    else done(link);
  }

  // ---- the palette ----

  private updateLengthLabel(): void {
    this.lengthLabel.textContent = `Stretch length for surface stickers: ${this.lengthInput.value} m`;
    this.lengthLabel.className = 'sub';
  }

  private renderPalette(): void {
    this.palette.replaceChildren();
    const info = THEMES[this.doc.theme];
    const group = (label: string, tiles = false): HTMLElement => {
      const l = document.createElement('div');
      l.className = 'sub';
      l.textContent = label;
      const g = document.createElement('div');
      g.className = tiles ? 'grp tiles' : 'grp';
      this.palette.append(l, g);
      return g;
    };
    const add = (into: HTMLElement, text: string, colour: string, tool: Tool, icon?: Element, tip?: string): void => {
      const b = document.createElement('button');
      b.className = 'chip';
      const dot = document.createElement('i');
      dot.style.background = colour;
      b.append(icon ?? dot, text);
      if (tip) b.title = tip;
      b.dataset.tool = JSON.stringify(tool);
      b.addEventListener('click', () => {
        this.tool = tool;
        this.syncTools();
      });
      into.appendChild(b);
    };
    const pen = group('Tool');
    add(pen, 'Pen', '#ffffff', { kind: 'pen' });
    add(pen, 'Erase sticker', '#ff6b6b', { kind: 'erase' });
    const surfaces = group('Road surface (click the road)');
    for (const s of info.surfaces) add(surfaces, SURFACE_LABEL[s], ROAD_COLOUR[s], { kind: 'surface', surface: s });
    const ramps = group('Jumps and ramps (click a straight)', true);
    const hazards = group('Hazards (click a straight)');
    const theme = this.doc.theme;
    for (const f of info.features) {
      const ramp = isRampSticker(f);
      add(ramp ? ramps : hazards, FEATURE_LABEL[f], FEATURE_COLOUR[f], { kind: 'feature', feature: f }, ramp ? profileIcon(theme, f) : undefined, featureSummary(theme, f));
    }
    this.syncTools();
  }

  private syncTools(): void {
    const now = JSON.stringify(this.tool);
    this.palette.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.tool === now));
    this.canvas.style.cursor = this.tool.kind === 'pen' ? 'crosshair' : this.tool.kind === 'erase' ? 'not-allowed' : 'copy';
  }

  // ---- the canvas ----

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    const side = Math.min(r.width, r.height) - 24;
    this.scale = (side / CUSTOM_MAP_SIZE) * dpr;
    this.ox = (this.canvas.width - side * dpr) / 2;
    this.oy = (this.canvas.height - side * dpr) / 2;
    this.refresh();
  }

  private px(x: number): number {
    return this.ox + (x + HALF) * this.scale;
  }

  private py(z: number): number {
    return this.oy + (z + HALF) * this.scale;
  }

  /** A pointer position in metres on the map. */
  private world(e: PointerEvent | MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / r.width;
    const x = ((e.clientX - r.left) * dpr - this.ox) / this.scale - HALF;
    const z = ((e.clientY - r.top) * dpr - this.oy) / this.scale - HALF;
    return [x, z];
  }

  private inMap(p: [number, number]): [number, number] {
    const lim = HALF - 4;
    return [Math.max(-lim, Math.min(lim, p[0])), Math.max(-lim, Math.min(lim, p[1]))];
  }

  // ---- the pointer ----

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    const w = this.world(e);
    if (this.tool.kind === 'pen') {
      this.canvas.setPointerCapture(e.pointerId);
      this.pen = [this.inMap(w)];
      this.anchor = null;
      this.draw();
      return;
    }
    if (this.tool.kind === 'erase') {
      this.eraseAt(w);
      return;
    }
    this.stick(w);
  }

  private move(e: PointerEvent): void {
    if (!this.pen) return;
    const p = this.inMap(this.world(e));
    if (e.shiftKey) {
      // Shift: a straight line from where the pen was when Shift went down towards the cursor, snapped to 15 degrees.
      this.anchor ??= this.pen.length - 1;
      this.pen.length = this.anchor + 1;
      const from = this.pen[this.anchor]!;
      const end = keepInside(from, snapAngle(from, this.world(e)), HALF - 4); // on a multiple of 15 degrees
      this.pen.push(...straightPoints(from, end, PEN_STEP, PEN_MAX - this.pen.length));
      this.draw();
      return;
    }
    this.anchor = null; // Shift let go: on freehand from the end of the line
    const last = this.pen[this.pen.length - 1]!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= PEN_STEP && this.pen.length < PEN_MAX) {
      this.pen.push(p);
      this.draw();
    }
  }

  private up(e: PointerEvent): void {
    if (!this.pen) return;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    const stroke = this.pen;
    this.pen = null;
    this.anchor = null;
    if (stroke.length < 2) {
      this.refresh();
      return;
    }
    this.remember();
    const hadStickers = this.doc.stickers.length > 0;
    // A new road has new distances, so the stickers of the old one would land in the wrong places.
    this.doc = { ...this.doc, stroke, stickers: [] };
    this.changed(hadStickers ? 'You drew a new road, so its stickers were cleared.' : '');
  }

  /** The distance along the road of the road point nearest to a place, if the road is within `reach` metres of it. */
  private nearestOnRoad(w: [number, number], reach = 16): number | null {
    if (!this.built || !this.built.ok) return null;
    let best = reach;
    let s: number | null = null;
    for (const p of this.built.drawn.points) {
      const d = Math.hypot(p.x - w[0], p.z - w[1]);
      if (d < best) {
        best = d;
        s = p.s;
      }
    }
    return s;
  }

  private stick(w: [number, number]): void {
    if (!this.built || !this.built.ok) {
      this.message = 'Draw a road first.';
      this.refresh();
      return;
    }
    const s = this.nearestOnRoad(w);
    if (s === null) {
      this.message = 'Click on the road.';
      this.refresh();
      return;
    }
    const tool = this.tool;
    if (tool.kind === 'surface') {
      const length = Number(this.lengthInput.value);
      this.remember();
      this.doc = { ...this.doc, stickers: [...this.doc.stickers, { kind: 'surface', surface: tool.surface, at: Math.max(0, Math.round(s - length / 2)), length }] };
      this.changed('');
    } else if (tool.kind === 'feature') {
      const len = featureLength(featureFor(this.doc.theme, tool.feature, 0));
      const mark: FeatureMark = { kind: 'feature', feature: tool.feature, at: Math.max(0, Math.round(s - len / 2)) };
      const why = placementProblem(this.built.drawn, this.doc.theme, this.doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature'), mark);
      if (why) {
        this.message = why;
        this.refresh();
        return;
      }
      this.remember();
      this.doc = { ...this.doc, stickers: [...this.doc.stickers, mark] };
      this.changed('');
    }
  }

  /** Where a sticker sits on the map: the point of the road at its middle. */
  private stickerSpot(m: Sticker): [number, number] | null {
    if (!this.built || !this.built.ok) return null;
    const mid = m.kind === 'surface' ? m.at + m.length / 2 : m.at + featureLength(featureFor(this.doc.theme, m.feature, m.at)) / 2;
    const pts = this.built.drawn.points;
    const p = pts[Math.min(pts.length - 1, Math.max(0, Math.round(mid / this.built.drawn.spacing)))]!;
    return [p.x, p.z];
  }

  private eraseAt(w: [number, number]): void {
    let best = -1;
    let bd = 22;
    this.doc.stickers.forEach((m, i) => {
      const at = this.stickerSpot(m);
      if (!at) return;
      const d = Math.hypot(at[0] - w[0], at[1] - w[1]);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best < 0) return;
    this.remember();
    this.doc = { ...this.doc, stickers: this.doc.stickers.filter((_, i) => i !== best) };
    this.changed('');
  }

  // ---- drawing ----

  private refresh(): void {
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.renderInfo();
    this.draw();
  }

  private renderInfo(): void {
    this.info.replaceChildren();
    const line = (text: string, cls = ''): void => {
      const d = document.createElement('div');
      d.textContent = text;
      if (cls) d.className = cls;
      this.info.appendChild(d);
    };
    if (!this.built) {
      line('No road yet.');
    } else if (!this.built.ok) {
      line(this.built.message, 'err');
    } else {
      const t = this.built.drawn;
      line(`${t.closed ? 'Circuit' : 'Sprint: start to finish'}, ${((t.length - (t.runup ?? 0)) / 1000).toFixed(2)} km`);
      line(`Tightest bend ${Number.isFinite(t.minRadius) ? `${Math.round(t.minRadius)} m` : 'none'}${t.crossings.length ? `, ${t.crossings.length} crossing${t.crossings.length === 1 ? '' : 's'}` : ''}`);
      line(`${this.doc.stickers.length} sticker${this.doc.stickers.length === 1 ? '' : 's'}`);
      for (const w of this.built.warnings) line(w, 'warn');
      if (this.share && !this.share.ok) line(this.share.message, 'err');
      else if (this.share) {
        const best = bestTime(this.share.code);
        line(best !== null ? `Test run: ${clock(best)}. Ready to share.` : 'Not driven to the end yet. Drive it, finish a lap, then share it.', best !== null ? '' : 'warn');
      }
    }
    this.note.textContent = this.message;
  }

  private draw(): void {
    const g = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0c1016';
    g.fillRect(0, 0, w, h);
    // The ground.
    g.fillStyle = GROUND[this.doc.theme];
    g.fillRect(this.px(-HALF), this.py(-HALF), CUSTOM_MAP_SIZE * this.scale, CUSTOM_MAP_SIZE * this.scale);
    g.strokeStyle = '#ffffff14';
    g.lineWidth = 1;
    for (let m = -HALF + 50; m < HALF; m += 50) {
      g.beginPath();
      g.moveTo(this.px(m), this.py(-HALF));
      g.lineTo(this.px(m), this.py(HALF));
      g.moveTo(this.px(-HALF), this.py(m));
      g.lineTo(this.px(HALF), this.py(m));
      g.stroke();
    }
    this.drawRuler();
    // The wall, a little inside the edge.
    g.strokeStyle = '#ff6b6b55';
    g.setLineDash([6, 6]);
    g.strokeRect(this.px(-HALF + 12), this.py(-HALF + 12), (CUSTOM_MAP_SIZE - 24) * this.scale, (CUSTOM_MAP_SIZE - 24) * this.scale);
    g.setLineDash([]);

    if (this.built && this.built.ok) this.drawRoad(this.built);
    else if (this.doc.stroke.length > 1 && !this.pen) this.line(this.doc.stroke, '#ff8a8a', 3);
    if (this.pen) this.line(this.pen, '#ffffff', 3);
    if (!this.doc.stroke.length && !this.pen) {
      g.fillStyle = '#ffffff99';
      g.font = `${Math.round(18 * (this.canvas.width / this.canvas.clientWidth))}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillText('Draw your road here', w / 2, h / 2);
    }
  }

  /** A scale along the top and left edges of the ground: a tick every 10 m, a number every 50 m, and the full width at the end. */
  private drawRuler(): void {
    const g = this.ctx;
    const k = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    const x0 = this.px(-HALF);
    const y0 = this.py(-HALF);
    g.save();
    g.strokeStyle = '#ffffffcc';
    g.fillStyle = '#ffffffee';
    g.lineWidth = Math.max(1, k);
    g.font = `600 ${Math.round(11 * k)}px system-ui, sans-serif`;
    // The last number is the full width; the 50 m mark beside it would run into it, so it goes without a number.
    const label = (m: number): string => (m === CUSTOM_MAP_SIZE ? `${m} m` : m % 50 === 0 && CUSTOM_MAP_SIZE - m >= 30 ? (m === 0 ? '0' : `${m} m`) : '');
    const pill = (text: string, cx: number, cy: number, align: CanvasTextAlign): void => {
      g.textAlign = align;
      g.textBaseline = 'middle';
      const w = g.measureText(text).width;
      const left = align === 'center' ? cx - w / 2 : cx;
      g.fillStyle = '#0c1016b3';
      g.fillRect(left - 3 * k, cy - 7 * k, w + 6 * k, 14 * k);
      g.fillStyle = '#ffffffee';
      g.fillText(text, cx, cy);
    };
    const ends = [...Array.from({ length: Math.floor(CUSTOM_MAP_SIZE / 10) + 1 }, (_, i) => i * 10), CUSTOM_MAP_SIZE].filter((m, i, a) => a.indexOf(m) === i);
    g.beginPath();
    for (const m of ends) {
      const long = m % 50 === 0 || m === CUSTOM_MAP_SIZE;
      const len = (long ? 9 : 4) * k;
      g.moveTo(x0 + m * this.scale, y0);
      g.lineTo(x0 + m * this.scale, y0 + len);
      g.moveTo(x0, y0 + m * this.scale);
      g.lineTo(x0 + len, y0 + m * this.scale);
    }
    g.stroke();
    for (const m of ends) {
      const text = label(m);
      if (!text) continue;
      if (m === 0) {
        pill('0', x0 + 4 * k, y0 + 17 * k, 'left');
        continue;
      }
      pill(text, x0 + m * this.scale, y0 + 17 * k, m === CUSTOM_MAP_SIZE ? 'right' : 'center');
      pill(text, x0 + 14 * k, y0 + m * this.scale, 'left');
    }
    g.restore();
  }

  private line(pts: ReadonlyArray<readonly [number, number]>, colour: string, width: number): void {
    const g = this.ctx;
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(this.px(p[0]), this.py(p[1])) : g.lineTo(this.px(p[0]), this.py(p[1]))));
    g.stroke();
  }

  private drawRoad(b: Extract<BuildResult, { ok: true }>): void {
    const g = this.ctx;
    const t = b.drawn;
    const pts = t.points;
    const width = b.track.width * this.scale;
    const path = (from: number, to: number): void => {
      g.beginPath();
      for (let i = from; i <= to; i++) {
        const p = pts[i % pts.length]!;
        if (i === from) g.moveTo(this.px(p.x), this.py(p.z));
        else g.lineTo(this.px(p.x), this.py(p.z));
      }
    };
    const last = t.closed ? pts.length : pts.length - 1;
    g.lineCap = 'butt';
    g.lineJoin = 'round';
    // The edge, then the road in the colour of what it is made of, run by run.
    g.strokeStyle = '#00000066';
    g.lineWidth = width + 4;
    path(0, last);
    g.stroke();
    let from = 0;
    let cur = roadSurfaceAt(b.track, pts[0]!.s);
    for (let i = 1; i <= last; i++) {
      const sfc = roadSurfaceAt(b.track, pts[i % pts.length]!.s);
      if (sfc !== cur || i === last) {
        g.strokeStyle = ROAD_COLOUR[cur];
        g.lineWidth = width;
        path(from, i);
        g.stroke();
        from = i;
        cur = sfc;
      }
    }
    // The way it goes: small arrows along the road.
    g.fillStyle = '#ffffffaa';
    for (let i = 20; i < pts.length - 10; i += 40) {
      const p = pts[i]!;
      const a = Math.atan2(p.hz, p.hx);
      const sx = this.px(p.x);
      const sy = this.py(p.z);
      const r = Math.max(4, b.track.width * 0.3 * this.scale);
      g.beginPath();
      g.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
      g.lineTo(sx + Math.cos(a + 2.5) * r, sy + Math.sin(a + 2.5) * r);
      g.lineTo(sx + Math.cos(a - 2.5) * r, sy + Math.sin(a - 2.5) * r);
      g.fill();
    }
    // Features: a coloured band across the road, over its length.
    const marks = this.doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature');
    for (const f of b.track.features ?? []) {
      const len = featureLength(f);
      // The sticker this feature came from (several stickers make a `jump`), else a colour by its kind.
      const mark = marks.find((m) => Math.abs(m.at - f.at) < 0.6);
      const kind: FeatureSticker = mark?.feature ?? (f.kind === 'mud' || f.kind === 'water' || f.kind === 'dip' || f.kind === 'gap' || f.kind === 'whoops' || f.kind === 'double' ? f.kind : 'jump');
      g.strokeStyle = FEATURE_COLOUR[kind] + 'cc';
      g.lineWidth = width * 0.9;
      g.lineCap = 'butt';
      const i0 = Math.round(f.at / t.spacing);
      const i1 = Math.round((f.at + len) / t.spacing);
      path(i0, Math.min(i1, pts.length - 1));
      g.stroke();
    }
    // Where the road crosses itself.
    g.strokeStyle = '#ffb86b';
    g.lineWidth = 2;
    for (const c of t.crossings) {
      g.beginPath();
      g.arc(this.px(c.x), this.py(c.z), b.track.width * 0.9 * this.scale, 0, Math.PI * 2);
      g.stroke();
    }
    // Start and finish.
    const first = pts[Math.min(pts.length - 1, Math.round((t.runup ?? 0) / t.spacing))]!; // the start line: past the lead-in of an open road
    const end = pts[pts.length - 1]!;
    this.flag(first.x, first.z, '#4cd964', t.closed ? 'S/F' : 'Start');
    if (!t.closed) this.flag(end.x, end.z, '#ffffff', 'Finish');
  }

  private flag(x: number, z: number, colour: string, text: string): void {
    const g = this.ctx;
    const sx = this.px(x);
    const sy = this.py(z);
    g.fillStyle = colour;
    g.strokeStyle = '#000000';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(sx, sy, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.round(12 * (this.canvas.width / Math.max(1, this.canvas.clientWidth)))}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.strokeStyle = '#000000cc';
    g.lineWidth = 3;
    g.strokeText(text, sx + 11, sy + 4);
    g.fillText(text, sx + 11, sy + 4);
  }
}
