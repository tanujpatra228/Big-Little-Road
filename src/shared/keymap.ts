/**
 * Which keys do what. Every action has up to two keys (a main one and a spare, such as W and the up arrow); the
 * player can change both. The car and tool slots (1 to 6), Esc, Tab and F3 stay where they are.
 */

export type ActionId =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'nitro'
  | 'handbrake'
  | 'reset'
  | 'lowRange'
  | 'charge'
  | 'winch'
  | 'ping'
  | 'horn'
  | 'hook'
  | 'returnPlank'
  | 'drop'
  | 'pickUp'
  | 'camera'
  | 'mute';

export interface ActionDef {
  id: ActionId;
  label: string;
  group: string;
  /** The keys it starts on, as KeyboardEvent.code values. */
  keys: readonly string[];
}

export const ACTIONS: readonly ActionDef[] = [
  { id: 'forward', label: 'Throttle', group: 'Driving', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Brake and reverse', group: 'Driving', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Steer left', group: 'Driving', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Steer right', group: 'Driving', keys: ['KeyD', 'ArrowRight'] },
  { id: 'jump', label: 'Jump', group: 'Driving', keys: ['Space'] },
  { id: 'nitro', label: 'Nitro', group: 'Driving', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'handbrake', label: 'Handbrake (drift)', group: 'Driving', keys: ['KeyC'] },
  { id: 'reset', label: 'Repair (hold: back to the start)', group: 'Driving', keys: ['KeyR'] },
  { id: 'lowRange', label: 'Low range (Hauler, Relay)', group: 'Cars', keys: ['KeyG'] },
  { id: 'charge', label: 'Charge the team battery (Relay)', group: 'Cars', keys: ['KeyB'] },
  { id: 'winch', label: 'Winch (Hauler)', group: 'Cars', keys: ['KeyZ'] },
  { id: 'ping', label: 'Ping wheel', group: 'Team', keys: ['KeyQ'] },
  { id: 'horn', label: 'Horn', group: 'Team', keys: ['KeyH'] },
  { id: 'hook', label: 'Hook the plank', group: 'Team', keys: ['KeyF'] },
  { id: 'returnPlank', label: 'Return the plank', group: 'Team', keys: ['KeyT'] },
  { id: 'drop', label: 'Drop a tool', group: 'Tools', keys: ['KeyE'] },
  { id: 'pickUp', label: 'Pick a tool back up', group: 'Tools', keys: ['KeyX'] },
  { id: 'camera', label: 'Orbit camera', group: 'Camera and game', keys: ['KeyV'] },
  { id: 'mute', label: 'Mute', group: 'Camera and game', keys: ['KeyM'] },
];

/** Keys the game keeps: the slots, the menu, the room box and the performance panel. */
export const RESERVED = new Set(['Escape', 'Tab', 'F3', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);

/** Each action's keys: [main, spare], either can be missing. */
export type Keymap = Record<ActionId, Array<string | null>>;

export const SLOTS = 2;

export function defaultKeymap(): Keymap {
  const out = {} as Keymap;
  for (const a of ACTIONS) out[a.id] = Array.from({ length: SLOTS }, (_, i) => a.keys[i] ?? null);
  return out;
}

export const DEFAULT_KEYMAP: Readonly<Keymap> = defaultKeymap();

const CODE_RE = /^[A-Za-z][A-Za-z0-9]{1,24}$/;

/** A stored keymap, mended: unknown actions and junk codes go, missing actions get their defaults, a key is used once. */
export function parseKeymap(raw: string | null): Keymap {
  const out = defaultKeymap();
  if (!raw) return out;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  const seen = new Set<string>();
  for (const a of ACTIONS) {
    const stored = (v as Record<string, unknown>)[a.id];
    if (!Array.isArray(stored)) continue;
    out[a.id] = Array.from({ length: SLOTS }, (_, i) => {
      const c = stored[i];
      return typeof c === 'string' && CODE_RE.test(c) && !RESERVED.has(c) ? c : null;
    });
  }
  // A key used twice keeps its first action; the other loses it.
  for (const a of ACTIONS) {
    out[a.id] = out[a.id].map((c) => {
      if (c === null) return null;
      if (seen.has(c)) return null;
      seen.add(c);
      return c;
    });
  }
  return out;
}

/** The action a key does right now, if any. */
export function actionOfKey(map: Readonly<Keymap>, code: string): ActionId | null {
  for (const a of ACTIONS) if (map[a.id].includes(code)) return a.id;
  return null;
}

export interface BindResult {
  map: Keymap;
  /** The action that had this key before, if another did (it got this slot's old key in return, when there was one). */
  took: ActionId | null;
}

/**
 * Put `code` on an action's slot. Another action that had it gets this slot's old key instead (a swap), so two
 * actions never share a key and nothing quietly loses its only key when a swap can save it.
 */
export function bindKey(map: Readonly<Keymap>, action: ActionId, slot: number, code: string): BindResult {
  const next = Object.fromEntries(ACTIONS.map((a) => [a.id, [...map[a.id]]])) as Keymap;
  const old = next[action][slot] ?? null;
  let took: ActionId | null = null;
  for (const a of ACTIONS) {
    const i = next[a.id].indexOf(code);
    if (i < 0 || (a.id === action && i === slot)) continue;
    if (a.id !== action) took = a.id;
    next[a.id][i] = old; // a swap (between two actions, or this action's two slots)
  }
  next[action][slot] = code;
  return { map: next, took };
}

export function clearKey(map: Readonly<Keymap>, action: ActionId, slot: number): Keymap {
  const next = Object.fromEntries(ACTIONS.map((a) => [a.id, [...map[a.id]]])) as Keymap;
  next[action][slot] = null;
  return next;
}

/** Actions left with no key at all (worth a warning: throttle with no key is a car that cannot drive). */
export function unbound(map: Readonly<Keymap>): ActionId[] {
  return ACTIONS.filter((a) => map[a.id].every((c) => c === null)).map((a) => a.id);
}

const NAMES: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Right Alt',
  MetaLeft: 'Meta',
  MetaRight: 'Right Meta',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: 'Enter',
  Backspace: 'Backspace',
  CapsLock: 'Caps Lock',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  IntlBackslash: '\\',
};

/** A key as printed on it: KeyW is "W", Digit7 is "7", Numpad2 is "Num 2". */
export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code]!;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** The main key of an action, by name ("R"), or "none". */
export function keyOf(map: Readonly<Keymap>, action: ActionId): string {
  const c = map[action].find((k) => k !== null);
  return c ? keyName(c) : 'none';
}
