import { ACTIONS, RESERVED, SLOTS, bindKey, clearKey, keyName, unbound, type ActionId } from '../../shared/keymap';
import { isDefaultKeymap, keymap, onKeymapChange, resetKeymap, setKeymap } from '../keymap-store';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

/** Keys that stay where they are, shown under their group. */
const FIXED: Readonly<Record<string, ReadonlyArray<[string, string]>>> = {
  Cars: [['1 2 3 4', 'Scout, Hauler, Relay, F1']],
  Tools: [['5, 6', 'Choose a tool (when there are two)']],
  'Camera and game': [
    ['Esc', 'Menu'],
    ['Tab', 'The room box (the Lobby in a room)'],
  ],
};

const GROUPS = [...new Set(ACTIONS.map((a) => a.group))];

let styled = false;
function addStyle(): void {
  if (styled) return;
  styled = true;
  const css = document.createElement('style');
  css.textContent = `
    .kmap .mkeys div{align-items:center}
    .kmap .kslots{display:flex;gap:6px;flex:none}
    .kmap .kbtn{font:700 12px/1 ui-monospace,monospace;color:#fff;min-width:54px;background:#ffffff1f;border:1px solid #ffffff33;border-bottom-width:2px;border-radius:5px;padding:5px 7px;cursor:pointer;white-space:nowrap}
    .kmap .kbtn:hover,.kmap .kbtn:focus-visible{border-color:#ffd23f;outline:none;background:#ffffff33}
    .kmap .kbtn.empty{opacity:.45;font-weight:500}
    .kmap .kbtn.listen{background:#ffd23f;color:#1a1d22;border-color:#ffd23f;animation:kpulse 1s ease-in-out infinite}
    .kmap .kbtn.none{border-color:#ff6b5b;color:#ffb3aa}
    @keyframes kpulse{50%{opacity:.6}}
    .kmap .kstatus{min-height:20px;margin-top:10px;font-size:13px}
    .kmap .kstatus.warn{color:#ffb3aa}
    .kmap .kfoot{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
    .kmap .kfoot .mbtn{padding:10px 16px;font-size:15px}
  `;
  document.head.appendChild(css);
}

/** Every key in the game, grouped, and the place to change them: click a key, press the new one. */
export class ControlsSheet {
  private readonly root = document.createElement('div');
  private readonly grid = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly resetBtn: HTMLButtonElement;
  private onClose: (() => void) | null = null;
  /** The slot waiting for a key press, if any. */
  private listening: { action: ActionId; slot: number } | null = null;

  constructor() {
    addMenuStyle();
    addStyle();
    this.root.className = 'mscreen dim kmap';
    this.root.style.cssText += ';align-items:center;justify-content:center;z-index:70;display:none';
    const panel = document.createElement('div');
    panel.className = 'mpanel';
    panel.style.cssText = 'width:min(820px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto';
    const h = document.createElement('h2');
    h.className = 'mh';
    h.textContent = 'Controls';
    const how = document.createElement('p');
    how.className = 'mnote';
    how.style.margin = '0 0 12px';
    how.textContent = 'Click a key, then press the new one. Each action takes two keys. A key already in use swaps over.';
    this.grid.className = 'mkeys';
    this.status.className = 'kstatus';
    const pad = document.createElement('p');
    pad.className = 'mnote';
    pad.textContent = 'A gamepad works too: triggers to drive, left stick to steer, A to jump, bumpers for nitro, X for the handbrake.';
    const foot = document.createElement('div');
    foot.className = 'kfoot';
    this.resetBtn = menuButton('Reset to defaults', null, () => {
      this.stopListening();
      resetKeymap();
      this.say('Every key is back where it started.');
    });
    foot.append(menuButton('Back', null, () => this.close()), this.resetBtn);
    panel.append(h, how, this.grid, this.status, pad, foot);
    this.root.appendChild(panel);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    });
    // While a slot listens, the next key press is the new key: caught before anything else (menus, the game) sees it.
    addEventListener(
      'keydown',
      (e) => {
        if (!this.listening || !this.isOpen) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        this.take(e.code);
      },
      true,
    );
    onKeymapChange(() => this.render());
    this.render();
    document.body.appendChild(this.root);
  }

  private say(text: string, warn = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('warn', warn);
  }

  private label(action: ActionId): string {
    return ACTIONS.find((a) => a.id === action)!.label;
  }

  /** A key was pressed for the listening slot. */
  private take(code: string): void {
    const l = this.listening!;
    if (code === 'Escape') {
      this.stopListening();
      this.say('');
      return;
    }
    if (code === 'Backspace' || code === 'Delete') {
      setKeymap(clearKey(keymap(), l.action, l.slot));
      this.stopListening();
      this.afterChange(`${this.label(l.action)}: key cleared.`);
      return;
    }
    if (RESERVED.has(code)) {
      this.say(`${keyName(code)} stays where it is (Esc, Tab, F3 and 1 to 6). Press another key.`, true);
      return;
    }
    const { map, took } = bindKey(keymap(), l.action, l.slot, code);
    setKeymap(map);
    this.stopListening();
    this.afterChange(took ? `${keyName(code)} is now ${this.label(l.action)}. ${this.label(took)} took its old key.` : `${keyName(code)} is now ${this.label(l.action)}.`);
  }

  /** Report the change, and warn when an action has no key left. */
  private afterChange(text: string): void {
    const none = unbound(keymap());
    if (none.length) this.say(`${text} No key for: ${none.map((a) => this.label(a)).join(', ')}.`, true);
    else this.say(text);
  }

  private stopListening(): void {
    this.listening = null;
    this.render();
  }

  private render(): void {
    const map = keymap();
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.slot : undefined;
    this.grid.replaceChildren();
    for (const group of GROUPS) {
      const col = document.createElement('section');
      const t = document.createElement('h4');
      t.textContent = group;
      col.appendChild(t);
      for (const a of ACTIONS.filter((x) => x.group === group)) {
        const row = document.createElement('div');
        const w = document.createElement('span');
        w.textContent = a.label;
        const slots = document.createElement('span');
        slots.className = 'kslots';
        const none = map[a.id].every((c) => c === null);
        for (let i = 0; i < SLOTS; i++) {
          const code = map[a.id][i] ?? null;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'kbtn';
          b.dataset.slot = `${a.id}:${i}`;
          const listen = this.listening?.action === a.id && this.listening.slot === i;
          if (listen) {
            b.classList.add('listen');
            b.textContent = 'Press a key';
          } else if (code) {
            b.textContent = keyName(code);
          } else {
            b.classList.add(i === 0 && none ? 'none' : 'empty');
            b.textContent = i === 0 && none ? 'none' : '+';
          }
          b.title = `${a.label}: ${i === 0 ? 'main' : 'spare'} key. Click, then press a key (Esc cancels, Backspace clears).`;
          b.addEventListener('click', () => {
            this.listening = { action: a.id, slot: i };
            this.say(`Press a key for ${a.label}. Esc cancels, Backspace clears.`);
            this.render();
          });
          slots.appendChild(b);
        }
        row.append(w, slots);
        col.appendChild(row);
      }
      for (const [key, what] of FIXED[group] ?? []) {
        const row = document.createElement('div');
        const w = document.createElement('span');
        w.textContent = what;
        const k = document.createElement('kbd');
        k.textContent = key;
        k.title = 'This key stays where it is';
        row.append(w, k);
        col.appendChild(row);
      }
      this.grid.appendChild(col);
    }
    this.resetBtn.disabled = isDefaultKeymap();
    this.resetBtn.style.opacity = this.resetBtn.disabled ? '0.45' : '';
    if (focused) this.grid.querySelector<HTMLButtonElement>(`[data-slot="${focused}"]`)?.focus();
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none';
  }

  open(onClose?: () => void): void {
    this.onClose = onClose ?? null;
    this.listening = null;
    this.say('');
    this.render();
    this.root.style.display = 'flex';
    this.root.querySelector<HTMLButtonElement>('.kfoot button')?.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.listening = null;
    this.root.style.display = 'none';
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }
}
