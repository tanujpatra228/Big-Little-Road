import { addMenuStyle, arrowNav, menuButton } from './menu-style';

/** Every key in the game, grouped. The HUD shows only the few that matter at the moment; this is the full list. */
export const CONTROL_GROUPS: ReadonlyArray<{ title: string; keys: ReadonlyArray<[string, string]> }> = [
  {
    title: 'Driving',
    keys: [
      ['W / S', 'Throttle and brake'],
      ['A / D', 'Steer'],
      ['Space', 'Jump'],
      ['Shift', 'Nitro'],
      ['C', 'Handbrake (drift)'],
      ['R', 'Tap: repair, back on your wheels facing the camera (costs a reset in a mission only if you were flipped). Hold: back to the start, the way out of water. In a race a tap goes back to the last gate'],
    ],
  },
  {
    title: 'Cars',
    keys: [
      ['1 2 3 4', 'Scout, Hauler, Relay, F1'],
      ['G', 'Low range (Hauler, Relay)'],
      ['B', 'Charge the team battery (Relay)'],
      ['Z', 'Winch (Hauler)'],
    ],
  },
  {
    title: 'Team',
    keys: [
      ['Q', 'Ping wheel'],
      ['H', 'Horn'],
      ['F', 'Hook the plank'],
      ['T', 'Return the plank'],
    ],
  },
  {
    title: 'Tools',
    keys: [
      ['5, 6', 'Choose a tool (when there are two)'],
      ['E', 'Drop one'],
      ['X', 'Pick it back up'],
    ],
  },
  {
    title: 'Camera and game',
    keys: [
      ['V', 'Orbit camera'],
      ['M', 'Mute'],
      ['Esc', 'Menu'],
      ['Tab', 'The room box (the Lobby in a room)'],
    ],
  },
];

/** The full list of keys, as a card over whatever is behind it. */
export class ControlsSheet {
  private readonly root = document.createElement('div');
  private onClose: (() => void) | null = null;

  constructor() {
    addMenuStyle();
    this.root.className = 'mscreen dim';
    this.root.style.cssText += ';align-items:center;justify-content:center;z-index:70;display:none';
    const panel = document.createElement('div');
    panel.className = 'mpanel';
    panel.style.cssText = 'width:min(760px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto';
    const h = document.createElement('h2');
    h.className = 'mh';
    h.textContent = 'Controls';
    const grid = document.createElement('div');
    grid.className = 'mkeys';
    for (const g of CONTROL_GROUPS) {
      const col = document.createElement('section');
      const t = document.createElement('h4');
      t.textContent = g.title;
      col.appendChild(t);
      for (const [key, what] of g.keys) {
        const row = document.createElement('div');
        const k = document.createElement('kbd');
        k.textContent = key;
        const w = document.createElement('span');
        w.textContent = what;
        w.style.textAlign = 'right';
        row.append(k, w);
        col.appendChild(row);
      }
      grid.appendChild(col);
    }
    const pad = document.createElement('p');
    pad.className = 'mnote';
    pad.textContent = 'A gamepad works too: triggers to drive, left stick to steer, A to jump, bumpers for nitro, X for the handbrake.';
    const back = menuButton('Back', null, () => this.close());
    back.style.marginTop = '14px';
    panel.append(h, grid, pad, back);
    this.root.appendChild(panel);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    });
    document.body.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none';
  }

  open(onClose?: () => void): void {
    this.onClose = onClose ?? null;
    this.root.style.display = 'flex';
    this.root.querySelector<HTMLButtonElement>('button')?.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.style.display = 'none';
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }
}
