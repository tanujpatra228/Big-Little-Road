import { DEFAULT_KEYMAP, defaultKeymap, keyOf, parseKeymap, type ActionId, type Keymap } from '../shared/keymap';

const STORE = 'blr-keymap';

function load(): Keymap {
  try {
    return parseKeymap(localStorage.getItem(STORE));
  } catch {
    return defaultKeymap(); // private window: the default keys, every load
  }
}

let current: Keymap = load();
const listeners = new Set<() => void>();

/** The keys in use now. Shared by the input, the hints and both Controls screens, so a change applies at once. */
export function keymap(): Readonly<Keymap> {
  return current;
}

export function setKeymap(map: Keymap): void {
  current = map;
  try {
    localStorage.setItem(STORE, JSON.stringify(map));
  } catch {
    /* kept for this visit only */
  }
  for (const f of listeners) f();
}

export function resetKeymap(): void {
  setKeymap(defaultKeymap());
}

export function isDefaultKeymap(): boolean {
  return JSON.stringify(current) === JSON.stringify(DEFAULT_KEYMAP);
}

export function onKeymapChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** An action's main key by name, for text such as "hold R to go back to the start". */
export function keyFor(action: ActionId): string {
  return keyOf(current, action);
}
