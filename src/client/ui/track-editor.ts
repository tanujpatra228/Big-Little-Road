import { trackShareLink } from '../share-links';
/**
 * The track editor (`?editor&edit`): draw a road on a top-down map, lay stickers on it, drive it, share it.
 *
 * The page is a top bar (back, name, theme, undo and redo, the three steps to a shared track), a tool panel, the map,
 * and under the map the road's side view. Everything a click would do is shown before the click: a sticker's place on
 * the road, green where it fits and red with the reason where it does not; the end a road can be drawn on from; where
 * lifting the pen closes the loop. The map zooms (wheel, pinch, + and -) and pans (Space or middle drag, two fingers).
 * The rules are all in `shared/track-build.ts`; this file is only the screen.
 */
import {
  CUSTOM_MAP_SIZE,
  EXTEND_REACH,
  NAME_MAX,
  RAMP_STICKERS,
  SURFACE_LENGTH,
  THEMES,
  buildTrack,
  emptyDrawing,
  extendDrawing,
  featureFor,
  placementProblem,
  type BuildResult,
  type Drawing,
  type FeatureMark,
  type FeatureSticker,
  type Sticker,
  type Theme,
} from '../../shared/track-build';
import { DRAW_DEFAULTS } from '../../shared/track-draw';
import { featureHeight, featureLength, roadSurfaceAt, type RoadSurface } from '../../shared/tracks';
import { bestTime, loadDrawing, saveDrawing } from '../game/custom-track';
import { clock } from '../../shared/test-run';
import { prepareShare, type ShareResult } from '../../shared/track-share';
import { keepInside, snapAngle, straightPoints } from '../../shared/pen-line';
import { TEMPLATES, fromTemplate, type TrackTemplate } from '../../shared/track-templates';
import { MapView } from './map-view';

type Tool = { kind: 'pen' } | { kind: 'erase' } | { kind: 'surface'; surface: RoadSurface } | { kind: 'feature'; feature: FeatureSticker };
type Built = Extract<BuildResult, { ok: true }>;

const HALF = CUSTOM_MAP_SIZE / 2;
/** The pen adds a point every time it has moved this far (metres). */
const PEN_STEP = 3;
/** The most points one stroke can have. */
const PEN_MAX = 1900;
const ACCENT = '#ffd23f';
const OK = '#4cd964';
const BAD = '#ff5a5a';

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
  mud: '#7a4e28',
  water: '#3a7bd5',
  dip: '#55555f',
};
const GROUND: Record<Theme, string> = { field: '#32603a', moon: '#3b3b42' };
const THEME_BLURB: Record<Theme, string> = { field: 'Grass, tarmac, mud and water', moon: 'Regolith, craters, low gravity' };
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

/** "3.0 m high, 56 m long": what a sticker is. */
function featureSummary(theme: Theme, f: FeatureSticker): string {
  const feat = featureFor(theme, f, 0);
  const len = Math.round(featureLength(feat));
  if (feat.kind === 'jump' || feat.kind === 'double' || feat.kind === 'gap') return `${feat.height.toFixed(1)} m high, ${len} m long`;
  if (feat.kind === 'whoops') return `${feat.count} rollers, ${len} m long`;
  return `${len} m long`;
}

/** A template's road as a small picture for its button. */
function templatePicture(t: TrackTemplate): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 120;
  c.height = 72;
  const g = c.getContext('2d');
  if (!g) return c;
  const s = t.stroke();
  const xs = s.map((p) => p[0]);
  const zs = s.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const k = Math.min(100 / (Math.max(...xs) - minX), 54 / (Math.max(...zs) - minZ));
  const ox = (120 - (Math.max(...xs) - minX) * k) / 2;
  const oz = (72 - (Math.max(...zs) - minZ) * k) / 2;
  g.strokeStyle = '#ffffffcc';
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  s.forEach(([x, z], i) => (i ? g.lineTo(ox + (x - minX) * k, oz + (z - minZ) * k) : g.moveTo(ox + (x - minX) * k, oz + (z - minZ) * k)));
  g.stroke();
  return c;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const kbd = (key: string): HTMLElement => el('kbd', '', key);

export class TrackEditor {
  private readonly root = el('div', 'ted');
  private readonly area = el('div', 'area');
  private readonly canvas = el('canvas', 'map');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly profile = el('canvas', 'profile');
  private readonly pctx = this.profile.getContext('2d')!;
  private readonly stats = el('div', 'stats');
  private readonly palette = el('div', 'palette');
  private readonly hintBar = el('div', 'hint');
  private readonly toastBox = el('div', 'toast');
  private readonly tip = el('div', 'tip');
  private readonly empty = el('div', 'empty');
  private readonly zoomLabel = el('span', 'zl');
  private readonly steps = el('div', 'steps');
  private readonly themeSeg = el('div', 'seg');
  private readonly nameInput = el('input');
  private readonly lengthInput = el('input');
  private readonly lengthLabel = el('span');
  private readonly undoBtn = el('button', 'icon', '↶');
  private readonly redoBtn = el('button', 'icon', '↷');
  private readonly view = new MapView(CUSTOM_MAP_SIZE);
  private doc: Drawing = emptyDrawing();
  private built: BuildResult | null = null;
  /** The drawing as it would be shared (thinned, as text, read back): what "Drive it" and the link give. */
  private share: ShareResult | null = null;
  private undoStack: Drawing[] = [];
  private redoStack: Drawing[] = [];
  private tool: Tool = { kind: 'pen' };
  private pen: Array<[number, number]> | null = null;
  /** The pen went down at the end of the open road: the stroke draws the road on from there. */
  private extending = false;
  /** While Shift is held: the index of the pen point the straight line runs from, or null. */
  private anchor: number | null = null;
  /** The pointer over the map (metres), or the distance along the road the side view is pointing at. */
  private hover: [number, number] | null = null;
  private hoverS: number | null = null;
  private hoverFromProfile = false;
  private spaceDown = false;
  private drag: { id: number; x: number; y: number } | null = null;
  private readonly touches = new Map<number, [number, number]>();
  private pinch: { d: number; x: number; y: number } | null = null;
  private toastTimer = 0;
  private dpr = 1;

  open(): void {
    const saved = loadDrawing();
    if (saved) this.doc = saved;
    this.build();
    document.title = 'Big Little Road: track editor';
    this.addStyle();

    // ---- top bar ----
    const bar = el('div', 'bar');
    const back = el('button', 'ghost', '← My tracks');
    back.title = 'All your tracks (this one is saved as you draw)';
    back.addEventListener('click', () => location.assign(`${location.pathname}?editor`));
    this.nameInput.type = 'text';
    this.nameInput.className = 'name';
    this.nameInput.placeholder = 'Name your track';
    this.nameInput.maxLength = NAME_MAX;
    this.nameInput.value = this.doc.name;
    this.nameInput.setAttribute('aria-label', 'Track name');
    this.nameInput.addEventListener('input', () => {
      this.doc.name = this.nameInput.value;
      this.save();
    });
    for (const t of Object.keys(THEMES) as Theme[]) {
      const b = el('button', '', THEMES[t].label);
      b.dataset.theme = t;
      b.title = THEME_BLURB[t];
      b.addEventListener('click', () => this.setTheme(t));
      this.themeSeg.appendChild(b);
    }
    this.undoBtn.title = 'Undo (Ctrl+Z)';
    this.undoBtn.setAttribute('aria-label', 'Undo');
    this.undoBtn.addEventListener('click', () => this.undo());
    this.redoBtn.title = 'Redo (Ctrl+Shift+Z)';
    this.redoBtn.setAttribute('aria-label', 'Redo');
    this.redoBtn.addEventListener('click', () => this.redo());
    const history = el('div', 'hist');
    history.append(this.undoBtn, this.redoBtn);
    bar.append(back, this.nameInput, this.themeSeg, history, el('div', 'sp'), this.steps);

    // ---- tool panel ----
    const side = el('div', 'side');
    this.lengthInput.type = 'range';
    this.lengthInput.min = String(SURFACE_LENGTH.min);
    this.lengthInput.max = String(SURFACE_LENGTH.max);
    this.lengthInput.step = '10';
    this.lengthInput.value = String(SURFACE_LENGTH.default);
    this.lengthInput.setAttribute('aria-label', 'Length of a painted stretch');
    this.lengthInput.addEventListener('input', () => {
      this.lengthLabel.textContent = `${this.lengthInput.value} m`;
      this.renderHint();
      this.draw();
    });
    this.lengthLabel.textContent = `${this.lengthInput.value} m`;
    const clear = el('button', 'danger', 'Clear road');
    clear.addEventListener('click', () => this.clear());
    side.append(this.palette, this.stats, clear);

    // ---- the map and the side view ----
    const mapBox = el('div', 'mapbox');
    const zoom = el('div', 'zoom');
    const zin = el('button', 'icon', '+');
    zin.title = 'Zoom in (+, or scroll)';
    zin.addEventListener('click', () => this.zoomBy(1.5));
    const zout = el('button', 'icon', '−');
    zout.title = 'Zoom out (-)';
    zout.addEventListener('click', () => this.zoomBy(1 / 1.5));
    const fit = el('button', '', 'Fit');
    fit.title = 'Show the whole map (F)';
    fit.addEventListener('click', () => {
      this.view.fit();
      this.draw();
    });
    zoom.append(zout, this.zoomLabel, zin, fit);
    this.renderEmpty();
    mapBox.append(this.canvas, this.toastBox, zoom, this.empty, this.tip);
    const profBox = el('div', 'profbox');
    profBox.append(this.profile);
    // The tool's line sits in a strip of its own above the map, never over the road being drawn.
    this.area.append(this.hintBar, mapBox, profBox);
    const main = el('div', 'main');
    main.append(side, this.area);
    this.root.append(bar, main);
    document.body.appendChild(this.root);

    this.renderPalette();
    this.listen();
    this.resize();
  }

  private addStyle(): void {
    const css = el('style');
    css.textContent = `
      .ted{position:fixed;inset:0;display:flex;flex-direction:column;background:#0c1016;color:#fff;font:14px/1.4 system-ui,sans-serif;z-index:50}
      .ted button,.ted input{font:inherit;color:#fff}
      .ted button{cursor:pointer;background:#ffffff12;border:1px solid #ffffff24;border-radius:9px;padding:6px 11px;transition:background .12s,border-color .12s}
      .ted button:hover{background:#ffffff22;border-color:#ffffff40}
      .ted button:focus-visible{outline:2px solid ${ACCENT};outline-offset:1px}
      .ted button:disabled{opacity:.35;cursor:default;background:#ffffff12}
      .ted button.ghost{background:none;border-color:transparent}
      .ted button.ghost:hover{background:#ffffff14}
      .ted button.icon{width:34px;padding:6px 0;font-size:17px;line-height:1}
      .ted button.primary{background:${ACCENT};border-color:${ACCENT};color:#1a1d22;font-weight:800}
      .ted button.primary:hover{background:#ffe27a}
      .ted button.danger{background:none;border-color:#ff5a5a55;color:#ff9a9a;font-size:13px}
      .ted button.danger:hover{background:#ff5a5a22}
      .ted kbd{font:700 10px/1 ui-monospace,monospace;background:#ffffff1f;border:1px solid #ffffff33;border-bottom-width:2px;border-radius:4px;padding:2px 4px;color:#fffc}
      .ted .bar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#121923;border-bottom:1px solid #ffffff18;flex:none;flex-wrap:wrap}
      .ted .name{flex:1;min-width:120px;max-width:300px;font-weight:700;background:#0007;border:1px solid #ffffff2a;border-radius:9px;padding:6px 10px;outline:none}
      .ted .name:focus{border-color:${ACCENT}}
      .ted .seg{display:flex;background:#0007;border:1px solid #ffffff22;border-radius:10px;padding:2px}
      .ted .seg button{border:0;background:none;border-radius:8px;padding:5px 12px;font-weight:700;opacity:.7}
      .ted .seg button.on{background:#ffffff26;opacity:1}
      .ted .hist{display:flex;gap:4px}
      .ted .sp{flex:1}
      .ted .steps{display:flex;align-items:center;gap:6px}
      .ted .step{display:flex;align-items:center;gap:7px;font-weight:700;white-space:nowrap}
      .ted .step i{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#ffffff1c;font-size:12px}
      .ted .step.done i{background:${OK};color:#0c1016}
      .ted .step.now{border-color:${ACCENT}}
      .ted .step.primary i{background:#1a1d2233}
      .ted .arrow{opacity:.35}
      .ted .main{flex:1;min-height:0;display:flex}
      .ted .side{width:272px;flex:none;padding:12px;box-sizing:border-box;overflow:auto;background:#121923;border-right:1px solid #ffffff18;display:flex;flex-direction:column;gap:12px}
      .ted .palette{display:flex;flex-direction:column;gap:12px}
      .ted h4{margin:0 0 6px;font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:${ACCENT};display:flex;align-items:center;gap:8px}
      .ted h4 small{color:#fff9;text-transform:none;letter-spacing:0;font-weight:500}
      .ted .grp{display:flex;flex-wrap:wrap;gap:6px}
      .ted .tiles{display:grid;grid-template-columns:1fr 1fr;gap:6px}
      .ted .t{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 4px 7px;font-size:12px;font-weight:600}
      .ted .t kbd{position:absolute;top:4px;right:4px;font-size:9px;padding:1px 3px;opacity:.7}
      .ted .t.on,.ted .chip.on,.ted .tool.on{border-color:${ACCENT};background:#ffd23f1f;box-shadow:inset 0 0 0 1px ${ACCENT}}
      .ted .chip{display:inline-flex;align-items:center;gap:6px;font-size:13px}
      .ted .chip i{width:12px;height:12px;border-radius:3px;display:inline-block;box-shadow:0 0 0 1px #fff4}
      .ted .tool{display:flex;align-items:center;gap:8px;flex:1;justify-content:center;font-weight:700}
      .ted .len{display:flex;align-items:center;gap:8px;font-size:12px;color:#fffb;margin-top:6px}
      .ted .len input{flex:1;accent-color:${ACCENT}}
      .ted .stats{margin-top:auto;background:#0006;border:1px solid #ffffff18;border-radius:12px;padding:10px 12px;font-size:13px;display:flex;flex-direction:column;gap:3px}
      .ted .stats b{font-size:15px}
      .ted .stats .dim{color:#fffa}
      .ted .warn{color:#ffb86b;font-size:12px}
      .ted .err{color:#ff9a9a}
      .ted .area{flex:1;min-width:0;display:flex;flex-direction:column}
      .ted .mapbox{flex:1;min-height:0;position:relative;touch-action:none;overflow:hidden}
      .ted .map{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair}
      .ted .profbox{flex:none;height:96px;border-top:1px solid #ffffff18;background:#0f141b;position:relative}
      .ted .profile{position:absolute;inset:0;width:100%;height:100%;cursor:pointer}
      .ted .hint{flex:none;min-height:20px;padding:6px 14px;background:#0f141b;border-bottom:1px solid #ffffff18;font-size:13px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ted .hint b{color:${ACCENT}}
      .ted .toast{position:absolute;left:50%;top:16px;transform:translate(-50%,-8px);opacity:0;transition:opacity .2s,transform .2s;background:#1b2430f2;border:1px solid #ffffff33;border-radius:10px;padding:9px 14px;font-weight:600;max-width:min(520px,calc(100% - 32px));text-align:center;pointer-events:none;box-shadow:0 8px 26px #0009}
      .ted .toast.show{opacity:1;transform:translate(-50%,0)}
      .ted .toast.bad{border-color:#ff5a5a;background:#3a1616f2}
      .ted .toast.good{border-color:${OK}}
      .ted .tip{position:absolute;pointer-events:none;background:#0c1016ee;border:1px solid #ffffff33;border-radius:8px;padding:5px 9px;font-size:12px;font-weight:600;white-space:nowrap;display:none;z-index:2}
      .ted .tip.ok{border-color:${OK}}
      .ted .tip.bad{border-color:${BAD};color:#ffc4c4}
      .ted .zoom{position:absolute;right:12px;bottom:12px;display:flex;align-items:center;gap:4px;background:#0c1016d9;border:1px solid #ffffff1f;border-radius:10px;padding:4px}
      .ted .zoom button{border:0;background:none}
      .ted .zoom button:hover{background:#ffffff1c}
      .ted .zl{min-width:44px;text-align:center;font-size:12px;font-weight:700;color:#fffc}
      .ted .empty{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#0c1016e6;border:1px solid #ffffff26;border-radius:16px;padding:18px 20px;text-align:center;box-shadow:0 12px 40px #0008;backdrop-filter:blur(8px);max-width:calc(100% - 32px);box-sizing:border-box}
      .ted .empty h3{margin:0 0 4px;font-size:20px}
      .ted .empty p{margin:0 0 14px;color:#fffb}
      .ted .empty .tpl{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
      .ted .empty .tpl button{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px;font-size:12px}
      .ted .empty .tpl canvas{width:96px;height:58px;background:#ffffff0d;border-radius:6px}
      .ted .empty .tpl small{color:#fff9;font-size:11px}
      @media (max-width:760px){
        .ted .bar{padding:6px 8px;gap:6px}
        .ted .main{flex-direction:column}
        .ted .side{order:2;width:auto;max-height:34vh;border-right:0;border-top:1px solid #ffffff18;padding:10px}
        .ted .tiles{grid-template-columns:repeat(3,1fr)}
        .ted .stats{margin-top:0}
        .ted .step span{display:none}
        .ted .arrow{display:none}
        .ted .profbox{height:72px}
        .ted .empty{padding:12px;top:auto;bottom:10px;transform:translateX(-50%);width:calc(100% - 20px)}
        .ted .empty h3{font-size:16px}
        .ted .empty p{font-size:12px;margin-bottom:8px}
        .ted .empty .tpl{gap:5px}
        .ted .empty .tpl button{padding:5px 3px;font-size:11px}
        .ted .empty .tpl canvas{width:64px;height:38px}
        .ted .empty .tpl small{display:none}
        .ted .hint{display:none}
        .ted .zoom{bottom:8px;right:8px}
      }
    `;
    document.head.appendChild(css);
  }

  // ---- listeners ----

  private listen(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('pointerleave', () => {
      if (this.pen || this.drag) return;
      this.hover = null;
      this.hoverS = null;
      this.showTip(null);
      this.draw();
    });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.eraseAt(this.world(e));
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const [px, py] = this.devicePos(e);
        this.view.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), px, py);
        this.draw();
      },
      { passive: false },
    );
    const p = this.profile;
    p.addEventListener('pointermove', (e) => {
      this.hoverS = this.profileS(e);
      this.hoverFromProfile = true;
      this.hover = null;
      this.showTip(null);
      this.draw();
    });
    p.addEventListener('pointerleave', () => {
      this.hoverS = null;
      this.hoverFromProfile = false;
      this.draw();
    });
    p.addEventListener('click', (e) => {
      const s = this.profileS(e);
      if (s === null) return;
      if (this.tool.kind === 'surface' || this.tool.kind === 'feature') this.stickAt(s);
      else if (this.tool.kind === 'erase') this.eraseAtS(s);
    });
    addEventListener('resize', () => this.resize());
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (e.code === 'Space') {
      if (down === this.spaceDown) return;
      this.spaceDown = down;
      this.syncCursor();
      e.preventDefault();
      return;
    }
    if (!down) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'p' || k === 'escape') this.setTool({ kind: 'pen' });
    else if (k === 'e') this.setTool({ kind: 'erase' });
    else if (k === 'f') {
      this.view.fit();
      this.draw();
    } else if (k === '+' || k === '=') this.zoomBy(1.5);
    else if (k === '-' || k === '_') this.zoomBy(1 / 1.5);
    else if (/^[1-9]$/.test(k)) {
      const ramp = this.ramps()[Number(k) - 1];
      if (ramp) this.setTool({ kind: 'feature', feature: ramp });
    }
  }

  // ---- state ----

  private build(): void {
    this.built = this.doc.stroke.length >= 2 ? buildTrack(this.doc) : null;
    this.share = this.built?.ok ? prepareShare(this.doc) : null;
  }

  private ok(): Built | null {
    return this.built && this.built.ok ? this.built : null;
  }

  private save(): void {
    saveDrawing(this.doc);
  }

  private copy(d: Drawing): Drawing {
    return JSON.parse(JSON.stringify(d)) as Drawing;
  }

  /** Remember the drawing before a change, so Undo can bring it back. A new change ends the redo trail. */
  private remember(): void {
    this.undoStack.push(this.copy(this.doc));
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }

  private changed(message = '', kind: 'info' | 'good' | 'bad' = 'info'): void {
    this.build();
    this.save();
    if (message) this.toast(message, kind);
    this.refresh();
  }

  private restore(d: Drawing): void {
    const themeChanged = d.theme !== this.doc.theme;
    this.doc = d;
    this.nameInput.value = d.name;
    if (themeChanged) this.renderPalette();
    this.changed('');
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.copy(this.doc));
    this.restore(prev);
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.copy(this.doc));
    this.restore(next);
  }

  private clear(): void {
    if (!this.doc.stroke.length) return;
    this.remember();
    this.doc = { ...emptyDrawing(this.doc.theme), name: this.doc.name };
    this.changed('Road cleared. Undo brings it back.');
  }

  private useTemplate(t: TrackTemplate): void {
    this.remember();
    this.doc = fromTemplate(t, this.doc.theme, this.doc.name);
    this.view.fit();
    this.changed(`${t.label} loaded. Reshape it, or add jumps and surfaces.`, 'good');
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
    this.changed(dropped ? `${dropped} sticker${dropped === 1 ? '' : 's'} that do not suit the ${info.label} were removed.` : `${info.label}: ${THEME_BLURB[theme].toLowerCase()}.`);
  }

  /** Why the track cannot be driven or shared yet, or null if it can. */
  private notReady(): string | null {
    if (!this.built) return 'Draw a road first.';
    if (!this.built.ok) return this.built.message;
    if (this.share && !this.share.ok) return this.share.message;
    return null;
  }

  private drive(): void {
    this.save();
    const why = this.notReady();
    if (why) {
      this.toast(why, 'bad');
      return;
    }
    location.assign(`${location.pathname}?map=custom`);
  }

  /** Put the link to this track on the clipboard (or show it, where the browser will not allow that). */
  private copyLink(): void {
    const why = this.notReady();
    if (why || !this.share || !this.share.ok) {
      this.toast(why ?? 'Draw a road first.', 'bad');
      return;
    }
    if (bestTime(this.share.code) === null) {
      this.toast('Drive it to the end first: one lap, or the run to the finish. That proves it can be finished.', 'bad');
      return;
    }
    trackShareLink(this.share.code).then(
      (link) => {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => this.toast('Link copied. Anyone who opens it can drive your track.', 'good'), () => this.toast(link));
        else this.toast(link);
      },
      () => this.toast('The link could not be made: the game server did not answer. Try again in a moment.', 'bad'),
    );
  }

  // ---- the panel ----

  private ramps(): FeatureSticker[] {
    return THEMES[this.doc.theme].features.filter(isRampSticker);
  }

  private setTool(tool: Tool): void {
    this.tool = tool;
    this.syncTools();
    this.renderHint();
    this.updateTip();
    this.draw();
  }

  private renderPalette(): void {
    this.palette.replaceChildren();
    const info = THEMES[this.doc.theme];
    const theme = this.doc.theme;
    const section = (title: string, note = ''): HTMLElement => {
      const s = el('div');
      const h = el('h4', '', title);
      if (note) h.appendChild(el('small', '', note));
      s.appendChild(h);
      this.palette.appendChild(s);
      return s;
    };
    const button = (into: HTMLElement, cls: string, tool: Tool, tip: string, ...content: Array<Node | string>): HTMLButtonElement => {
      const b = el('button', cls);
      b.append(...content);
      b.title = tip;
      b.dataset.tool = JSON.stringify(tool);
      b.addEventListener('click', () => this.setTool(tool));
      into.appendChild(b);
      return b;
    };
    const dot = (colour: string): HTMLElement => {
      const i = el('i');
      i.style.background = colour;
      return i;
    };

    const draw = section('Draw');
    const row = el('div', 'grp');
    button(row, 'tool', { kind: 'pen' }, 'Pen (P): draw a road, or draw on from the end of one', '✎ Pen ', kbd('P'));
    button(row, 'tool', { kind: 'erase' }, 'Erase (E): click a sticker to remove it', '✕ Erase ', kbd('E'));
    draw.appendChild(row);

    const paint = section('Paint the road');
    const chips = el('div', 'grp');
    for (const s of info.surfaces) button(chips, 'chip', { kind: 'surface', surface: s }, `Paint ${SURFACE_LABEL[s].toLowerCase()} on the road`, dot(ROAD_COLOUR[s]), SURFACE_LABEL[s]);
    const len = el('label', 'len');
    len.append('Stretch', this.lengthInput, this.lengthLabel);
    paint.append(chips, len);

    const jumps = section('Jumps and ramps', 'on a straight');
    const tiles = el('div', 'tiles');
    this.ramps().forEach((f, i) => {
      button(tiles, 't', { kind: 'feature', feature: f }, `${FEATURE_LABEL[f]} (${i + 1}): ${featureSummary(theme, f)}`, profileIcon(theme, f), FEATURE_LABEL[f], kbd(String(i + 1)));
    });
    jumps.appendChild(tiles);

    const hazards = section('Hazards', 'on a straight');
    const hz = el('div', 'grp');
    for (const f of info.features.filter((x) => !isRampSticker(x))) button(hz, 'chip', { kind: 'feature', feature: f }, `${FEATURE_LABEL[f]}: ${featureSummary(theme, f)}`, dot(FEATURE_COLOUR[f]), FEATURE_LABEL[f]);
    hazards.appendChild(hz);

    for (const b of this.themeSeg.querySelectorAll('button')) b.classList.toggle('on', (b as HTMLElement).dataset.theme === theme);
    this.syncTools();
  }

  private syncTools(): void {
    const now = JSON.stringify(this.tool);
    this.palette.querySelectorAll('button[data-tool]').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.tool === now));
    this.syncCursor();
  }

  private syncCursor(): void {
    this.canvas.style.cursor = this.drag ? 'grabbing' : this.spaceDown ? 'grab' : this.tool.kind === 'pen' ? 'crosshair' : this.tool.kind === 'erase' ? 'pointer' : 'copy';
  }

  /** What the tool in hand does, in a line above the map. */
  private renderHint(): void {
    const h = this.hintBar;
    h.replaceChildren();
    const b = (t: string): HTMLElement => el('b', '', t);
    const road = this.ok();
    switch (this.tool.kind) {
      case 'pen':
        if (!road) h.append(b('Pen. '), 'Drag to draw a road. Hold ', kbd('Shift'), ' for straight lines. Finish near the start to close a loop.');
        else if (road.drawn.closed) h.append(b('Pen. '), 'Drag to draw a new road; it replaces this one. ', kbd('Ctrl'), ' ', kbd('Z'), ' undoes.');
        else h.append(b('Pen. '), 'Drag from the yellow end to draw the road on. Drag anywhere else for a new road.');
        break;
      case 'erase':
        h.append(b('Erase. '), 'Click a sticker on the map or in the side view. Right-click removes one with any tool.');
        break;
      case 'surface':
        h.append(b(`${SURFACE_LABEL[this.tool.surface]}. `), `Click the road to paint ${this.lengthInput.value} m of it.`);
        break;
      case 'feature':
        h.append(b(`${FEATURE_LABEL[this.tool.feature]}. `), `${featureSummary(this.doc.theme, this.tool.feature)}. Click a straight part of the road: green fits, red says why not.`);
        break;
    }
  }

  private renderEmpty(): void {
    this.empty.replaceChildren();
    this.empty.append(el('h3', '', 'Draw your road'), el('p', '', 'Press and drag anywhere on the map. Or start from one of these:'));
    const row = el('div', 'tpl');
    for (const t of TEMPLATES) {
      const b = el('button');
      b.append(templatePicture(t), el('b', '', t.label), el('small', '', t.blurb));
      b.addEventListener('click', () => this.useTemplate(t));
      row.appendChild(b);
    }
    this.empty.appendChild(row);
  }

  private renderSteps(): void {
    this.steps.replaceChildren();
    const road = !!this.ok() && !(this.share && !this.share.ok);
    const driven = road && !!this.share && this.share.ok && bestTime(this.share.code) !== null;
    const step = (n: string, label: string, done: boolean, primary: boolean, tip: string, act: () => void): void => {
      const b = el('button', `step${done ? ' done' : ''}${primary ? ' primary' : ''}`);
      const i = el('i', '', done ? '✓' : n);
      b.append(i, el('span', '', label));
      b.title = tip;
      b.addEventListener('click', act);
      this.steps.appendChild(b);
    };
    const arrow = (): void => void this.steps.appendChild(el('span', 'arrow', '›'));
    step('1', 'Draw', road, false, road ? 'The road is ready' : 'Draw a road on the map', () => this.setTool({ kind: 'pen' }));
    arrow();
    const best = driven && this.share && this.share.ok ? bestTime(this.share.code) : null;
    step('2', best !== null ? `Driven ${clock(best)}` : 'Drive it', driven, road && !driven, 'Drive the track: finish it once to unlock sharing', () => this.drive());
    arrow();
    step('3', 'Share', false, driven, driven ? 'Copy a link anyone can open' : 'Unlocks once you have driven it to the end', () => this.copyLink());
  }

  private renderStats(): void {
    this.stats.replaceChildren();
    const line = (text: string, cls = ''): HTMLElement => {
      const d = el('div', cls, text);
      this.stats.appendChild(d);
      return d;
    };
    if (!this.built) {
      line('No road yet', 'dim');
      return;
    }
    if (!this.built.ok) {
      line('Not a road yet', 'err').style.fontWeight = '700';
      line(this.built.message, 'err');
      return;
    }
    const t = this.built.drawn;
    const head = el('b', '', `${t.closed ? 'Circuit' : 'Sprint'} · ${((t.length - (t.runup ?? 0)) / 1000).toFixed(2)} km`);
    this.stats.appendChild(head);
    line(`Tightest bend ${Number.isFinite(t.minRadius) ? `${Math.round(t.minRadius)} m` : 'none'}`, 'dim');
    if (t.crossings.length) line(`${t.crossings.length} crossing${t.crossings.length === 1 ? '' : 's'}`, 'dim');
    const features = this.doc.stickers.filter((s) => s.kind === 'feature').length;
    line(`${features} jump${features === 1 ? '' : 's'} and hazard${features === 1 ? '' : 's'}, ${this.doc.stickers.length - features} painted stretch${this.doc.stickers.length - features === 1 ? '' : 'es'}`, 'dim');
    for (const w of this.built.warnings) line(w, 'warn');
    if (this.share && !this.share.ok) line(this.share.message, 'err');
  }

  // ---- messages ----

  private toast(text: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
    this.toastBox.textContent = text;
    this.toastBox.className = `toast show${kind === 'info' ? '' : ` ${kind}`}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastBox.className = 'toast'), Math.max(3200, text.length * 55));
  }

  /** A note by the pointer, or none. */
  private showTip(text: string | null, kind: 'ok' | 'bad' | '' = '', at?: [number, number]): void {
    if (!text || !at) {
      this.tip.style.display = 'none';
      return;
    }
    this.tip.textContent = text;
    this.tip.className = `tip${kind ? ` ${kind}` : ''}`;
    this.tip.style.display = 'block';
    const box = this.canvas.getBoundingClientRect();
    const x = at[0] / this.dpr;
    const y = at[1] / this.dpr;
    const w = this.tip.offsetWidth;
    this.tip.style.left = `${Math.min(box.width - w - 8, x + 16)}px`;
    this.tip.style.top = `${Math.max(8, y - 34)}px`;
  }

  // ---- the canvas ----

  private resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.canvas, this.profile]) {
      const r = c.getBoundingClientRect();
      c.width = Math.max(1, Math.round(r.width * this.dpr));
      c.height = Math.max(1, Math.round(r.height * this.dpr));
    }
    this.view.resize(this.canvas.width, this.canvas.height, 16 * this.dpr);
    this.refresh();
  }

  private zoomBy(f: number): void {
    this.view.zoomAt(f, this.canvas.width / 2, this.canvas.height / 2);
    this.draw();
  }

  private px(x: number): number {
    return this.view.sx(x);
  }

  private py(z: number): number {
    return this.view.sy(z);
  }

  private devicePos(e: MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * this.dpr, (e.clientY - r.top) * this.dpr];
  }

  /** A pointer position in metres on the map. */
  private world(e: MouseEvent): [number, number] {
    const [px, py] = this.devicePos(e);
    return this.view.toWorld(px, py);
  }

  private inMap(p: [number, number]): [number, number] {
    const lim = HALF - 4;
    return [Math.max(-lim, Math.min(lim, p[0])), Math.max(-lim, Math.min(lim, p[1]))];
  }

  /** The end of the open road the pen can draw on from, or null. */
  private roadEnd(): [number, number] | null {
    const road = this.ok();
    if (!road || road.drawn.closed) return null;
    const e = this.doc.stroke[this.doc.stroke.length - 1];
    return e ? [e[0], e[1]] : null;
  }

  // ---- the pointer ----

  private down(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, this.devicePos(e));
      if (this.touches.size === 2) {
        // Two fingers: the stroke so far is dropped and the fingers move and zoom the map.
        this.pen = null;
        this.extending = false;
        const [a, b] = [...this.touches.values()] as [[number, number], [number, number]];
        this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
        this.draw();
        return;
      }
    }
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      this.syncCursor();
      return;
    }
    if (e.button !== 0) return;
    const w = this.world(e);
    if (this.tool.kind === 'pen') {
      this.canvas.setPointerCapture(e.pointerId);
      const end = this.roadEnd();
      this.extending = !!end && Math.hypot(w[0] - end[0], w[1] - end[1]) <= EXTEND_REACH;
      this.pen = [this.extending && end ? end : this.inMap(w)];
      this.anchor = null;
      this.showTip(null);
      this.draw();
      return;
    }
    if (this.tool.kind === 'erase') {
      this.eraseAt(w);
      return;
    }
    const s = this.nearestOnRoad(w);
    if (s === null) {
      this.toast(this.ok() ? 'Click on the road.' : 'Draw a road first.', 'bad');
      return;
    }
    this.stickAt(s);
  }

  private move(e: PointerEvent): void {
    if (this.pinch && this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, this.devicePos(e));
      if (this.touches.size < 2) return;
      const [a, b] = [...this.touches.values()] as [[number, number], [number, number]];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const x = (a[0] + b[0]) / 2;
      const y = (a[1] + b[1]) / 2;
      this.view.pan(x - this.pinch.x, y - this.pinch.y);
      if (this.pinch.d > 0) this.view.zoomAt(d / this.pinch.d, x, y);
      this.pinch = { d, x, y };
      this.draw();
      return;
    }
    if (this.drag && e.pointerId === this.drag.id) {
      this.view.pan((e.clientX - this.drag.x) * this.dpr, (e.clientY - this.drag.y) * this.dpr);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.draw();
      return;
    }
    if (!this.pen) {
      this.hover = this.world(e);
      this.hoverFromProfile = false;
      this.hoverS = this.tool.kind === 'pen' ? null : this.nearestOnRoad(this.hover, this.tool.kind === 'erase' ? 30 : 16);
      this.updateTip(this.devicePos(e));
      this.draw();
      return;
    }
    const p = this.inMap(this.world(e));
    if (e.shiftKey) {
      // Shift: a straight line from where the pen was when Shift went down towards the cursor, snapped to 15 degrees.
      this.anchor ??= this.pen.length - 1;
      this.pen.length = this.anchor + 1;
      const from = this.pen[this.anchor]!;
      const end = keepInside(from, snapAngle(from, this.world(e)), HALF - 4); // on a multiple of 15 degrees
      this.pen.push(...straightPoints(from, end, PEN_STEP, PEN_MAX - this.pen.length));
    } else {
      this.anchor = null; // Shift let go: on freehand from the end of the line
      const last = this.pen[this.pen.length - 1]!;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < PEN_STEP || this.pen.length >= PEN_MAX) return;
      this.pen.push(p);
    }
    const closing = this.closingHere();
    this.showTip(closing ? 'Lift to close the loop' : null, 'ok', this.devicePos(e));
    this.draw();
  }

  private up(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      this.touches.delete(e.pointerId);
      if (this.pinch) {
        if (this.touches.size === 0) this.pinch = null;
        return;
      }
    }
    if (this.drag && e.pointerId === this.drag.id) {
      this.drag = null;
      this.syncCursor();
      return;
    }
    if (!this.pen) return;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    const stroke = this.pen;
    const extending = this.extending;
    this.pen = null;
    this.anchor = null;
    this.extending = false;
    this.showTip(null);
    if (stroke.length < 2) {
      this.refresh();
      return;
    }
    if (extending) {
      const r = extendDrawing(this.doc, stroke.slice(1));
      if (r) {
        this.remember();
        this.doc = r.doc;
        this.build();
        const closed = this.ok()?.drawn.closed ?? false;
        this.changed(closed ? 'The road is a circuit now.' : r.dropped ? `Road extended. ${r.dropped} sticker${r.dropped === 1 ? '' : 's'} no longer fit.` : 'Road extended.', closed ? 'good' : 'info');
        this.badRoadToast();
        return;
      }
    }
    this.remember();
    const hadStickers = this.doc.stickers.length > 0;
    // A new road has new distances, so the stickers of the old one would land in the wrong places.
    this.doc = { ...this.doc, stroke, stickers: [] };
    this.changed(hadStickers ? 'New road, so its stickers were cleared. Undo brings them back.' : '');
    this.badRoadToast();
  }

  /** Says at once when the road just drawn is not a road, and why. */
  private badRoadToast(): void {
    if (this.built && !this.built.ok) this.toast(this.built.message, 'bad');
  }

  /** While drawing: the pen is near where the road starts, far enough round to close it into a loop. */
  private closingHere(): boolean {
    if (!this.pen || this.pen.length < 2) return false;
    const start = this.extending ? this.doc.stroke[0] : this.pen[0];
    if (!start) return false;
    const end = this.pen[this.pen.length - 1]!;
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) > DRAW_DEFAULTS.closeWithin) return false;
    let len = 0;
    const all = this.extending ? [...this.doc.stroke, ...this.pen] : this.pen;
    for (let i = 1; i < all.length; i++) len += Math.hypot(all[i]![0] - all[i - 1]![0], all[i]![1] - all[i - 1]![1]);
    return len > DRAW_DEFAULTS.minLength * 0.6;
  }

  /** The distance along the road of the road point nearest to a place, if the road is within `reach` metres of it. */
  private nearestOnRoad(w: [number, number], reach = 16): number | null {
    const road = this.ok();
    if (!road) return null;
    let best = reach;
    let s: number | null = null;
    for (const p of road.drawn.points) {
      const d = Math.hypot(p.x - w[0], p.z - w[1]);
      if (d < best) {
        best = d;
        s = p.s;
      }
    }
    return s;
  }

  /** The sticker the tool in hand would put on the road with its middle at `s`, and why it cannot go there, if not. */
  private proposed(s: number): { mark: Sticker; problem: string | null } | null {
    const road = this.ok();
    if (!road) return null;
    const tool = this.tool;
    if (tool.kind === 'surface') {
      const length = Number(this.lengthInput.value);
      return { mark: { kind: 'surface', surface: tool.surface, at: Math.max(0, Math.round(s - length / 2)), length }, problem: null };
    }
    if (tool.kind !== 'feature') return null;
    const len = featureLength(featureFor(this.doc.theme, tool.feature, 0));
    const mark: FeatureMark = { kind: 'feature', feature: tool.feature, at: Math.max(0, Math.round(s - len / 2)) };
    const problem = placementProblem(road.drawn, this.doc.theme, this.doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature'), mark);
    return { mark, problem };
  }

  private stickAt(s: number): void {
    const p = this.proposed(s);
    if (!p) return;
    if (p.problem) {
      this.toast(p.problem, 'bad');
      return;
    }
    this.remember();
    this.doc = { ...this.doc, stickers: [...this.doc.stickers, p.mark] };
    this.changed('');
    this.updateTip();
  }

  /** The stretch of road a sticker covers, metres. */
  private span(m: Sticker): [number, number] {
    return m.kind === 'surface' ? [m.at, m.at + m.length] : [m.at, m.at + featureLength(featureFor(this.doc.theme, m.feature, m.at))];
  }

  /** The sticker at a distance along the road: a jump or hazard first (they sit on top of the paint), else the latest paint. */
  private stickerAtS(s: number, slack = 6): number {
    let feature = -1;
    let paint = -1;
    this.doc.stickers.forEach((m, i) => {
      const [a, b] = this.span(m);
      if (s < a - slack || s > b + slack) return;
      if (m.kind === 'feature') feature = i;
      else paint = i;
    });
    return feature >= 0 ? feature : paint;
  }

  private eraseAt(w: [number, number]): void {
    const s = this.nearestOnRoad(w, 30);
    if (s !== null) this.eraseAtS(s);
  }

  private eraseAtS(s: number): void {
    const i = this.stickerAtS(s);
    if (i < 0) return;
    const m = this.doc.stickers[i]!;
    this.remember();
    this.doc = { ...this.doc, stickers: this.doc.stickers.filter((_, j) => j !== i) };
    this.changed(`${m.kind === 'surface' ? SURFACE_LABEL[m.surface] : FEATURE_LABEL[m.feature]} removed.`);
    this.updateTip();
  }

  /** The note by the pointer for what a click would do here. */
  private updateTip(at?: [number, number]): void {
    if (!at) {
      if (!this.hover) return this.showTip(null);
      at = [this.px(this.hover[0]), this.py(this.hover[1])];
    }
    if (this.spaceDown || !this.hover) return this.showTip(null);
    if (this.tool.kind === 'pen') {
      const end = this.roadEnd();
      const near = end && Math.hypot(this.hover[0] - end[0], this.hover[1] - end[1]) <= EXTEND_REACH;
      return this.showTip(near ? 'Drag to draw on from here' : null, 'ok', at);
    }
    if (this.hoverS === null) return this.showTip(this.ok() && this.tool.kind !== 'erase' ? 'Click on the road' : null, '', at);
    if (this.tool.kind === 'erase') {
      const i = this.stickerAtS(this.hoverS);
      const m = this.doc.stickers[i];
      return this.showTip(m ? `Remove ${m.kind === 'surface' ? SURFACE_LABEL[m.surface].toLowerCase() : FEATURE_LABEL[m.feature].toLowerCase()}` : null, 'bad', at);
    }
    const p = this.proposed(this.hoverS);
    if (!p) return this.showTip(null);
    this.showTip(p.problem ?? 'Click to place', p.problem ? 'bad' : 'ok', at);
  }

  // ---- drawing ----

  private refresh(): void {
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.redoBtn.disabled = this.redoStack.length === 0;
    this.empty.style.display = this.doc.stroke.length || this.pen ? 'none' : '';
    this.renderStats();
    this.renderSteps();
    this.renderHint();
    this.draw();
  }

  private draw(): void {
    this.drawMap();
    this.drawProfile();
    this.zoomLabel.textContent = `${Math.round(this.view.zoom * 100)}%`;
    this.empty.style.display = this.doc.stroke.length || this.pen ? 'none' : '';
  }

  private drawMap(): void {
    const g = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0c1016';
    g.fillRect(0, 0, w, h);
    g.fillStyle = GROUND[this.doc.theme];
    g.fillRect(this.px(-HALF), this.py(-HALF), CUSTOM_MAP_SIZE * this.view.scale, CUSTOM_MAP_SIZE * this.view.scale);
    const step = this.gridStep();
    g.strokeStyle = '#ffffff12';
    g.lineWidth = 1;
    g.beginPath();
    for (let m = step; m < CUSTOM_MAP_SIZE; m += step) {
      g.moveTo(this.px(m - HALF), this.py(-HALF));
      g.lineTo(this.px(m - HALF), this.py(HALF));
      g.moveTo(this.px(-HALF), this.py(m - HALF));
      g.lineTo(this.px(HALF), this.py(m - HALF));
    }
    g.stroke();
    // The wall, a little inside the edge.
    g.strokeStyle = '#ff6b6b55';
    g.setLineDash([6, 6]);
    g.strokeRect(this.px(-HALF + 12), this.py(-HALF + 12), (CUSTOM_MAP_SIZE - 24) * this.view.scale, (CUSTOM_MAP_SIZE - 24) * this.view.scale);
    g.setLineDash([]);

    const road = this.ok();
    if (road) this.drawRoad(road);
    else if (this.doc.stroke.length > 1 && !this.pen) this.line(this.doc.stroke, '#ff8a8a', 3);
    if (this.pen) {
      const start = this.extending ? this.doc.stroke[0] : this.pen[0];
      if (start && this.closingHere()) this.ring(start[0], start[1], OK, 14);
      this.line(this.pen, '#ffffff', 3);
    }
    this.drawRuler();
  }

  /** Metres between grid lines and ruler numbers: the smallest step that keeps the numbers apart. */
  private gridStep(): number {
    for (const s of [10, 20, 50, 100, 200]) if (s * this.view.scale >= 64 * this.dpr) return s;
    return 280;
  }

  /** A scale along the top and left edges of the canvas, in metres across the map. */
  private drawRuler(): void {
    const g = this.ctx;
    const k = this.dpr;
    const step = this.gridStep();
    const minor = step / 5;
    g.save();
    g.fillStyle = '#0c1016b0';
    g.fillRect(0, 0, this.canvas.width, 18 * k);
    g.fillRect(0, 0, 18 * k, this.canvas.height);
    g.strokeStyle = '#ffffff99';
    g.lineWidth = Math.max(1, k);
    g.beginPath();
    for (let m = 0; m <= CUSTOM_MAP_SIZE + 1e-6; m += minor) {
      const long = Math.abs(m / step - Math.round(m / step)) < 1e-6;
      const len = (long ? 8 : 4) * k;
      const x = this.px(m - HALF);
      const y = this.py(m - HALF);
      g.moveTo(x, 18 * k);
      g.lineTo(x, 18 * k - len);
      g.moveTo(18 * k, y);
      g.lineTo(18 * k - len, y);
    }
    g.stroke();
    g.fillStyle = '#ffffffdd';
    g.font = `600 ${Math.round(10 * k)}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    for (let m = step; m < CUSTOM_MAP_SIZE; m += step) {
      g.textAlign = 'center';
      const x = this.px(m - HALF);
      if (x > 30 * k && x < this.canvas.width - 20 * k) g.fillText(`${m}`, x, 7 * k);
      const y = this.py(m - HALF);
      if (y > 30 * k && y < this.canvas.height - 10 * k) {
        g.save();
        g.translate(7 * k, y);
        g.rotate(-Math.PI / 2);
        g.fillText(`${m}`, 0, 0);
        g.restore();
      }
    }
    g.textAlign = 'center';
    g.fillText('m', 9 * k, 9 * k);
    g.restore();
  }

  private line(pts: ReadonlyArray<readonly [number, number]>, colour: string, width: number): void {
    const g = this.ctx;
    g.strokeStyle = colour;
    g.lineWidth = width * this.dpr;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(this.px(p[0]), this.py(p[1])) : g.lineTo(this.px(p[0]), this.py(p[1]))));
    g.stroke();
  }

  private ring(x: number, z: number, colour: string, r: number): void {
    const g = this.ctx;
    g.strokeStyle = colour;
    g.lineWidth = 3 * this.dpr;
    g.fillStyle = `${colour}33`;
    g.beginPath();
    g.arc(this.px(x), this.py(z), r * this.dpr, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  private drawRoad(b: Built): void {
    const g = this.ctx;
    const t = b.drawn;
    const pts = t.points;
    const width = Math.max(3 * this.dpr, b.track.width * this.view.scale);
    const path = (from: number, to: number): void => {
      g.beginPath();
      for (let i = from; i <= to; i++) {
        const p = pts[i % pts.length]!;
        if (i === from) g.moveTo(this.px(p.x), this.py(p.z));
        else g.lineTo(this.px(p.x), this.py(p.z));
      }
    };
    const span = (a: number, z: number): [number, number] => [Math.max(0, Math.round(a / t.spacing)), Math.min(pts.length - 1, Math.round(z / t.spacing))];
    const last = t.closed ? pts.length : pts.length - 1;
    g.lineCap = 'butt';
    g.lineJoin = 'round';
    // The edge, then the road in the colour of what it is made of, run by run.
    g.strokeStyle = '#00000077';
    g.lineWidth = width + 4 * this.dpr;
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
    // The way it goes: small arrows along the road, closer together when zoomed in.
    g.fillStyle = '#ffffffaa';
    const every = Math.max(8, Math.round(60 / this.view.zoom / t.spacing));
    for (let i = Math.round(every / 2); i < pts.length - 4; i += every) {
      const p = pts[i]!;
      const a = Math.atan2(p.hz, p.hx);
      const sx = this.px(p.x);
      const sy = this.py(p.z);
      const r = Math.max(4 * this.dpr, width * 0.3);
      g.beginPath();
      g.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
      g.lineTo(sx + Math.cos(a + 2.5) * r, sy + Math.sin(a + 2.5) * r);
      g.lineTo(sx + Math.cos(a - 2.5) * r, sy + Math.sin(a - 2.5) * r);
      g.fill();
    }
    // Jumps and hazards: a band across the road over its length, and its name when there is room.
    const marks = this.doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature');
    const labels: Array<[number, number, string]> = [];
    for (const f of b.track.features ?? []) {
      const mark = marks.find((m) => Math.abs(m.at - f.at) < 0.6);
      const kind: FeatureSticker = mark?.feature ?? (f.kind === 'mud' || f.kind === 'water' || f.kind === 'dip' || f.kind === 'gap' || f.kind === 'whoops' || f.kind === 'double' ? f.kind : 'jump');
      const [i0, i1] = span(f.at, f.at + featureLength(f));
      g.strokeStyle = FEATURE_COLOUR[kind];
      g.lineWidth = width * 0.86;
      path(i0, i1);
      g.stroke();
      const mid = pts[Math.round((i0 + i1) / 2)]!;
      labels.push([this.px(mid.x), this.py(mid.z), FEATURE_LABEL[kind]]);
    }
    // What a click would do: the sticker in hand, where it would go, green or red; or the sticker the eraser would take.
    if (this.hoverS !== null && !this.pen) {
      if (this.tool.kind === 'erase') {
        const i = this.stickerAtS(this.hoverS);
        const m = this.doc.stickers[i];
        if (m) {
          const [a, z] = this.span(m);
          const [i0, i1] = span(a, z);
          g.strokeStyle = BAD;
          g.lineWidth = width + 8 * this.dpr;
          g.globalAlpha = 0.75;
          path(i0, i1);
          g.stroke();
          g.globalAlpha = 1;
        }
      } else if (this.tool.kind === 'surface' || this.tool.kind === 'feature') {
        const p = this.proposed(this.hoverS);
        if (p) {
          const [a, z] = this.span(p.mark);
          const [i0, i1] = span(a, z);
          g.strokeStyle = p.problem ? BAD : OK;
          g.lineWidth = width + 8 * this.dpr;
          path(i0, i1);
          g.stroke();
          g.strokeStyle = p.mark.kind === 'surface' ? ROAD_COLOUR[p.mark.surface] : FEATURE_COLOUR[p.mark.feature];
          g.globalAlpha = p.problem ? 0.45 : 0.9;
          g.lineWidth = width * 0.86;
          path(i0, i1);
          g.stroke();
          g.globalAlpha = 1;
        }
      }
    }
    // Where the road crosses itself.
    g.strokeStyle = '#ffb86b';
    g.lineWidth = 2 * this.dpr;
    for (const c of t.crossings) {
      g.beginPath();
      g.arc(this.px(c.x), this.py(c.z), Math.max(8 * this.dpr, b.track.width * 0.9 * this.view.scale), 0, Math.PI * 2);
      g.stroke();
    }
    // The point the side view is at.
    if (this.hoverFromProfile && this.hoverS !== null) {
      const p = pts[Math.min(pts.length - 1, Math.max(0, Math.round(this.hoverS / t.spacing)))]!;
      this.ring(p.x, p.z, ACCENT, 9);
    }
    // Start and finish, and the end the pen can draw on from.
    const first = pts[Math.min(pts.length - 1, Math.round((t.runup ?? 0) / t.spacing))]!; // the start line: past the lead-in of an open road
    const end = pts[pts.length - 1]!;
    this.flag(first.x, first.z, OK, t.closed ? 'Start / finish' : 'Start');
    if (!t.closed) {
      this.flag(end.x, end.z, '#ffffff', 'Finish');
      if (this.tool.kind === 'pen' && !this.pen) {
        const e = this.roadEnd();
        if (e) this.ring(e[0], e[1], ACCENT, EXTEND_REACH * this.view.scale / this.dpr);
      }
    }
    // Names of the jumps and hazards, once the road is wide enough on screen to tell them apart.
    if (width >= 9 * this.dpr) {
      g.font = `700 ${Math.round(11 * this.dpr)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const [x, y, text] of labels) {
        const tw = g.measureText(text).width + 10 * this.dpr;
        g.fillStyle = '#0c1016d0';
        g.fillRect(x - tw / 2, y - width / 2 - 20 * this.dpr, tw, 16 * this.dpr);
        g.fillStyle = '#fff';
        g.fillText(text, x, y - width / 2 - 12 * this.dpr);
      }
    }
  }

  private flag(x: number, z: number, colour: string, text: string): void {
    const g = this.ctx;
    const k = this.dpr;
    const sx = this.px(x);
    const sy = this.py(z);
    g.fillStyle = colour;
    g.strokeStyle = '#000000';
    g.lineWidth = 2 * k;
    g.beginPath();
    g.arc(sx, sy, 7 * k, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.round(12 * k)}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.strokeStyle = '#000000cc';
    g.lineWidth = 3 * k;
    g.strokeText(text, sx + 10 * k, sy + 18 * k);
    g.fillText(text, sx + 10 * k, sy + 18 * k);
  }

  // ---- the side view ----

  private readonly PAD = 14;

  /** The distance along the road under a pointer on the side view, or null if there is no road. */
  private profileS(e: MouseEvent): number | null {
    const road = this.ok();
    if (!road) return null;
    const r = this.profile.getBoundingClientRect();
    const u = (e.clientX - r.left - this.PAD) / Math.max(1, r.width - this.PAD * 2);
    return Math.min(road.drawn.length, Math.max(0, u * road.drawn.length));
  }

  /** The whole road as one line seen from the side: how high it is along its length, what it is made of, where its jumps are. */
  private drawProfile(): void {
    const g = this.pctx;
    const W = this.profile.width;
    const H = this.profile.height;
    const k = this.dpr;
    g.clearRect(0, 0, W, H);
    const road = this.ok();
    g.font = `600 ${Math.round(11 * k)}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    if (!road) {
      g.fillStyle = '#ffffff66';
      g.textAlign = 'center';
      g.fillText("The road's side view shows here.", W / 2, H / 2);
      return;
    }
    const L = road.drawn.length;
    const pad = this.PAD * k;
    const X = (s: number): number => pad + (s / L) * (W - pad * 2);
    const feats = road.track.features ?? [];
    const n = Math.max(2, Math.min(1600, Math.round(W / k)));
    const hs: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * L;
      let h = 0;
      for (const f of feats) h += featureHeight(f, s - f.at, 0);
      hs.push(h);
    }
    const top = 22 * k;
    const bottom = H - 20 * k;
    const hi = Math.max(1, ...hs);
    const lo = Math.min(0, ...hs);
    const per = Math.min(9 * k, (bottom - top) / (hi - lo));
    const base = top + hi * per;
    const Y = (h: number): number => base - h * per;
    // The ground under the road.
    g.fillStyle = '#1d2530';
    g.beginPath();
    g.moveTo(X(0), bottom);
    hs.forEach((h, i) => g.lineTo(X((i / n) * L), Y(h)));
    g.lineTo(X(L), bottom);
    g.closePath();
    g.fill();
    // Each jump and hazard filled in its colour.
    const marks = this.doc.stickers.filter((m): m is FeatureMark => m.kind === 'feature');
    for (const f of feats) {
      const mark = marks.find((m) => Math.abs(m.at - f.at) < 0.6);
      const kind: FeatureSticker = mark?.feature ?? 'jump';
      const len = featureLength(f);
      g.fillStyle = FEATURE_COLOUR[kind];
      g.beginPath();
      g.moveTo(X(f.at), Y(0));
      for (let u = 0; u <= len; u += Math.max(0.25, len / 120)) g.lineTo(X(f.at + u), Y(featureHeight(f, u, 0)));
      g.lineTo(X(f.at + len), Y(0));
      g.closePath();
      g.fill();
      const text = FEATURE_LABEL[kind];
      const tw = g.measureText(text).width;
      const cx = X(f.at + len / 2);
      if (tw < Math.max(X(f.at + len) - X(f.at), 1) + 40 * k) {
        g.fillStyle = '#ffffffd0';
        g.textAlign = 'center';
        g.fillText(text, cx, Math.max(9 * k, Y(Math.max(0, ...[0, 0.25, 0.5, 0.75].map((q) => featureHeight(f, q * len, 0)))) - 9 * k));
      }
    }
    // The road surface as a stripe, and the road line.
    for (let i = 0; i < n; i++) {
      const s = (i / n) * L;
      g.fillStyle = ROAD_COLOUR[roadSurfaceAt(road.track, s)];
      g.fillRect(X(s), bottom + 2 * k, X(((i + 1) / n) * L) - X(s) + 0.5, 5 * k);
    }
    g.strokeStyle = '#ffffffcc';
    g.lineWidth = 1.5 * k;
    g.beginPath();
    hs.forEach((h, i) => (i ? g.lineTo(X((i / n) * L), Y(h)) : g.moveTo(X(0), Y(h))));
    g.stroke();
    // Distances, the start and the finish.
    const tick = L > 2400 ? 500 : L > 1000 ? 200 : 100;
    g.fillStyle = '#ffffff80';
    g.textAlign = 'center';
    for (let s = tick; s < L - tick / 3; s += tick) g.fillText(`${s} m`, X(s), H - 7 * k);
    const startS = road.drawn.runup ?? 0;
    g.fillStyle = OK;
    g.fillRect(X(startS) - k, top - 10 * k, 2 * k, bottom - top + 10 * k);
    g.textAlign = 'left';
    g.fillText('Start', X(startS) + 4 * k, top - 8 * k);
    if (startS > 0) {
      g.fillStyle = '#ffffff10';
      g.fillRect(X(0), top - 12 * k, X(startS) - X(0), bottom - top + 12 * k);
    }
    if (!road.drawn.closed) {
      g.fillStyle = '#fff';
      g.fillRect(X(L) - k, top - 10 * k, 2 * k, bottom - top + 10 * k);
      g.textAlign = 'right';
      g.fillText('Finish', X(L) - 4 * k, top - 8 * k);
    }
    // The point being looked at, from the map or from here.
    if (this.hoverS !== null) {
      const x = X(this.hoverS);
      g.strokeStyle = ACCENT;
      g.lineWidth = 1.5 * k;
      g.beginPath();
      g.moveTo(x, top - 12 * k);
      g.lineTo(x, bottom);
      g.stroke();
      g.fillStyle = ACCENT;
      g.textAlign = x > W - 60 * k ? 'right' : 'left';
      g.fillText(`${Math.round(this.hoverS)} m`, x + (x > W - 60 * k ? -5 : 5) * k, bottom - 8 * k);
    }
  }
}
