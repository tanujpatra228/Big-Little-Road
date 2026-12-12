import type { CarRole } from '../../shared/cars';
import { DEFAULT_KEYMAP, keyName, type ActionId, type Keymap } from '../../shared/keymap';
import { keymap } from '../keymap-store';

/**
 * The few keys worth showing right now, bottom right. Each hint goes away once you have used its key a few times
 * (remembered in the browser), so a new player is taught and a returning one sees only "Esc menu".
 */
export interface HintContext {
  role: CarRole;
  online: boolean;
  racing: boolean;
  lowRange: boolean;
  /** The car is on its roof (or on its side) and cannot drive. */
  flipped: boolean;
  /** Under water or drowned: R takes the car to dry ground. */
  drowned?: boolean;
}

export interface Hint {
  id: string;
  key: string;
  label: string;
}

interface HintDef extends Omit<Hint, 'label' | 'key'> {
  /** What the key does; a function when it depends on where you are (R in a race, or flipped). */
  label: string | ((c: HintContext) => string);
  /** The actions whose keys it shows (their main keys, in this order) and whose use counts. */
  actions: readonly ActionId[];
  /** Fixed keys instead (the car slots), shown as `key`. */
  codes?: readonly string[];
  key?: string;
  /** Uses after which it is learned. */
  learn: number;
  when(c: HintContext): boolean;
}

const always = (): boolean => true;

const DEFS: readonly HintDef[] = [
  { id: 'reset', actions: ['reset'], label: (c) => (c.racing ? 'back to the last gate' : c.drowned ? 'hold: back to the start' : 'repair (hold: back to start)'), learn: 2, when: (c) => c.racing || c.flipped || !!c.drowned },
  { id: 'drive', actions: ['forward', 'left', 'back', 'right'], label: 'drive', learn: 2, when: always },
  { id: 'jump', actions: ['jump'], label: 'jump', learn: 3, when: always },
  { id: 'nitro', actions: ['nitro'], label: 'nitro', learn: 3, when: always },
  { id: 'charge', actions: ['charge'], label: 'charge the team battery', learn: 2, when: (c) => c.role === 'relay' && c.online && !c.racing },
  { id: 'winch', actions: ['winch'], label: 'winch', learn: 2, when: (c) => c.role === 'hauler' && c.online && !c.racing },
  { id: 'low', actions: ['lowRange'], label: 'low range for rocks', learn: 2, when: (c) => c.lowRange && !c.racing },
  { id: 'drift', actions: ['handbrake'], label: 'handbrake drift', learn: 3, when: always },
  { id: 'cars', actions: [], key: '1 to 4', label: 'change car', codes: ['Digit1', 'Digit2', 'Digit3', 'Digit4'], learn: 2, when: (c) => !c.racing },
  { id: 'ping', actions: ['ping'], label: 'ping your team', learn: 2, when: (c) => c.online },
  { id: 'camera', actions: ['camera'], label: 'orbit camera', learn: 2, when: always },
];

export const MAX_HINTS = 3;

/** The keys a hint shows: "W A S D", "Shift", or the fixed text of the car slots. */
function hintKey(d: HintDef, map: Readonly<Keymap>): string {
  if (d.key) return d.key;
  return d.actions.map((a) => { const c = map[a].find((k) => k !== null); return c ? keyName(c) : '?'; }).join(' ');
}

/** The hints to show: those that apply here and are not yet learned, most useful first, at most three. */
export function pickHints(c: HintContext, used: Readonly<Record<string, number>>, map: Readonly<Keymap> = DEFAULT_KEYMAP): Hint[] {
  const out: Hint[] = [];
  for (const d of DEFS) {
    if (out.length >= MAX_HINTS) break;
    if (!d.when(c) || (used[d.id] ?? 0) >= d.learn) continue;
    out.push({ id: d.id, key: hintKey(d, map), label: typeof d.label === 'function' ? d.label(c) : d.label });
  }
  return out;
}

/** Which hint a key press counts towards, if any. */
export function hintOfKey(code: string, map: Readonly<Keymap> = DEFAULT_KEYMAP): string | null {
  // Driving counts on the throttle alone: steering without going anywhere is not driving.
  return DEFS.find((d) => (d.codes ?? (d.id === 'drive' ? map.forward : d.actions.flatMap((a) => map[a]))).includes(code))?.id ?? null;
}

const USED_KEY = 'blr-keys-used';

export function parseUsed(raw: string | null): Record<string, number> {
  try {
    const v = JSON.parse(raw ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, number> = {};
    for (const d of DEFS) {
      const n = (v as Record<string, unknown>)[d.id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[d.id] = Math.min(99, Math.floor(n));
    }
    return out;
  } catch {
    return {};
  }
}

/** The hints box. Redraws only when the list changes. */
/** Every hint shows again, as for a new player. */
export function forgetLearnedHints(): void {
  try {
    localStorage.removeItem(USED_KEY);
  } catch {
    /* ignore */
  }
}

export class KeyHints {
  private readonly root = document.createElement('div');
  private used: Record<string, number>;
  private lastKey = '';

  constructor() {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(USED_KEY);
    } catch {
      /* private window: hints start fresh each load */
    }
    this.used = parseUsed(raw);
    const css = document.createElement('style');
    css.textContent = `
      .keyhints{position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;align-items:flex-end;gap:5px;z-index:10;pointer-events:none;opacity:.8;font:600 11px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000a}
      .keyhints div{display:flex;align-items:center;gap:7px;background:#10151c99;padding:4px 9px 4px 5px;border-radius:999px;animation:khin .3s ease-out}
      .keyhints div.esc{opacity:.7;background:#10151c66}
      .keyhints kbd{font:700 10px/1 ui-monospace,monospace;background:#ffffff26;border:1px solid #ffffff40;border-bottom-width:2px;border-radius:4px;padding:2px 5px}
      @keyframes khin{from{opacity:0;transform:translateX(10px)}}
    `;
    document.head.appendChild(css);
    this.root.className = 'keyhints';
    document.body.appendChild(this.root);
    addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      const id = hintOfKey(e.code, keymap());
      if (!id) return;
      this.used[id] = Math.min(99, (this.used[id] ?? 0) + 1);
      try {
        localStorage.setItem(USED_KEY, JSON.stringify(this.used));
      } catch {
        /* ignore */
      }
    });
  }

  /** Brings back every hint (Settings, Learned hints). */
  reset(): void {
    forgetLearnedHints();
    this.used = {};
    this.lastKey = '';
  }

  /** Hide or show the whole corner (Settings, Key hints). */
  setVisible(on: boolean): void {
    this.root.style.display = on ? '' : 'none';
  }

  update(c: HintContext): void {
    const hints = pickHints(c, this.used, keymap());
    const key = hints.map((h) => `${h.id}:${h.key}:${h.label}`).join(',');
    if (key === this.lastKey) return;
    this.lastKey = key;
    const row = (k: string, label: string, cls = ''): HTMLElement => {
      const d = document.createElement('div');
      if (cls) d.className = cls;
      const kb = document.createElement('kbd');
      kb.textContent = k;
      const s = document.createElement('span');
      s.textContent = label;
      d.append(kb, s);
      return d;
    };
    this.root.replaceChildren(...hints.map((h) => row(h.key, h.label)), row('Esc', 'menu', 'esc'));
  }
}
