import { DEFAULT_CAR_ORDER } from '../../shared/car-slots';
import { setSettings, settings, type Settings } from '../settings';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

type Choice<K extends keyof Settings> = ReadonlyArray<[Settings[K], string]>;

const ONOFF: ReadonlyArray<[boolean, string]> = [
  [true, 'On'],
  [false, 'Off'],
];

export interface SettingsHooks {
  /** Fills the box the volume sliders live in, once. May return a function that brings the sliders up to date. */
  soundBox(host: HTMLElement): (() => void) | void;
  /** Brings back every key hint, as for a new player. */
  resetHints(): void;
}

/** Settings, as a card over whatever is behind it (the Title or the Pause menu). Every change applies at once. */
export class SettingsScreen {
  private readonly root = document.createElement('div');
  private readonly rows = document.createElement('div');
  private onClose: (() => void) | null = null;
  private readonly sound = document.createElement('div');
  private syncSound: (() => void) | null = null;

  constructor(private readonly hooks: SettingsHooks) {
    addMenuStyle();
    const css = document.createElement('style');
    css.textContent = `
      .mset{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:6px 28px}
      .mset h4{grid-column:1/-1;margin:12px 0 2px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#ffd23f}
      .mset h4:first-child{margin-top:0}
      .mset .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #ffffff12}
      .mset .row span{font-size:14px}
      .mset .row small{display:block;opacity:.6;font-size:12px}
      .mseg{display:inline-flex;background:#0006;border:1px solid #ffffff26;border-radius:999px;padding:2px;flex-shrink:0}
      .mseg button{font:600 13px/1 system-ui,sans-serif;color:#fff;background:none;border:0;border-radius:999px;padding:7px 11px;cursor:pointer}
      .mseg button.on{background:#ffd23f;color:#1a1d22}
      .mseg button:focus-visible{outline:2px solid #ffd23f;outline-offset:1px}
      .mset .snd.hosted .box{background:none;padding:0;border:0}
      .mset .linkbtn{font:600 13px system-ui,sans-serif;color:#fff;background:#ffffff1a;border:1px solid #ffffff26;border-radius:8px;padding:6px 10px;cursor:pointer}
    `;
    document.head.appendChild(css);
    this.root.className = 'mscreen dim';
    this.root.dataset.screen = 'settings';
    this.root.style.cssText += ';align-items:center;justify-content:center;z-index:70;display:none';
    const panel = document.createElement('div');
    panel.className = 'mpanel';
    panel.style.cssText = 'width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box';
    const h = document.createElement('h2');
    h.className = 'mh';
    h.textContent = 'Settings';
    this.rows.className = 'mset';
    const note = document.createElement('p');
    note.className = 'mnote';
    note.textContent = 'Saved in this browser. Changes apply straight away.';
    const back = menuButton('Back', null, () => this.close());
    back.style.marginTop = '12px';
    panel.append(h, this.rows, note, back);
    this.root.appendChild(panel);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation(); // no driving or game keys while this is open
      if (e.code === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    document.body.appendChild(this.root);
    this.sound.style.gridColumn = '1/-1';
    this.syncSound = this.hooks.soundBox(this.sound) ?? null;
    this.build();
  }

  private seg<K extends keyof Settings>(key: K, choices: Choice<K>): HTMLElement {
    const box = document.createElement('div');
    box.className = 'mseg';
    box.setAttribute('role', 'radiogroup');
    const paint = (): void => {
      [...box.children].forEach((b, i) => {
        const on = settings()[key] === choices[i]![0];
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      });
    };
    for (const [value, label] of choices) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.textContent = label;
      b.addEventListener('click', () => {
        setSettings({ [key]: value } as Partial<Settings>);
        paint();
      });
      box.append(b);
    }
    paint();
    return box;
  }

  private row(label: string, sub: string | null, control: HTMLElement): HTMLElement {
    const r = document.createElement('div');
    r.className = 'row';
    const t = document.createElement('span');
    t.textContent = label;
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      t.append(s);
    }
    r.append(t, control);
    return r;
  }

  /** A small button that runs `fn` and says "Done" for a moment. */
  private actionButton(label: string, fn: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'linkbtn';
    b.textContent = label;
    b.addEventListener('click', () => {
      fn();
      b.textContent = 'Done';
      window.setTimeout(() => (b.textContent = label), 1500);
    });
    return b;
  }

  private build(): void {
    const h = (text: string): HTMLElement => {
      const e = document.createElement('h4');
      e.textContent = text;
      return e;
    };
    const reset = this.actionButton('Show all', () => this.hooks.resetHints());
    const resetCars = this.actionButton('Reset', () => setSettings({ carOrder: [...DEFAULT_CAR_ORDER] }));
    this.rows.replaceChildren(
      h('Graphics'),
      this.row('Quality', 'Auto lowers detail when frames are slow', this.seg('quality', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']])),
      this.row('Show FPS', null, this.seg('fps', ONOFF)),
      h('Camera'),
      this.row('Distance', 'How far behind the car', this.seg('camDistance', [['near', 'Near'], ['normal', 'Normal'], ['far', 'Far']])),
      this.row('Speed effects', 'The view widens with speed and nitro', this.seg('speedFx', ONOFF)),
      h('Gameplay'),
      this.row('Speed in', null, this.seg('units', [['kmh', 'km/h'], ['mph', 'mph']])),
      this.row('Key hints', 'The few keys that matter, bottom right', this.seg('hints', ONOFF)),
      this.row('Learned hints', 'Hints go once you use a key', reset),
      this.row('Car order', 'Drag the cars on the bar to rearrange; this puts them back', resetCars),
      h('Accessibility'),
      this.row('Larger text', 'Menus, HUD and panels', this.seg('largeText', ONOFF)),
      h('Sound'),
      this.sound,
    );
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none';
  }

  open(onClose?: () => void): void {
    this.onClose = onClose ?? null;
    this.build();
    this.syncSound?.(); // in step with anything changed elsewhere (M mutes)
    this.root.style.display = 'flex';
    this.root.querySelector<HTMLButtonElement>('.mseg button.on')?.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.style.display = 'none';
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }
}
