import { DEFAULT_CAR_ORDER, parseCarOrder } from '../shared/car-slots';
import type { CarRole } from '../shared/cars';

/**
 * The player's settings, kept in the browser (`blr-settings`). Read once at boot and applied live where the
 * game can (everything here can). Sound volumes live with the audio (`blr-volumes`), not here.
 */
export type QualitySetting = 'auto' | 'low' | 'high';
export type CamDistance = 'near' | 'normal' | 'far';
export type Units = 'kmh' | 'mph';

export interface Settings {
  /** Auto steps down when frames are slow and back up when there is headroom; Low or High pins it. */
  quality: QualitySetting;
  /** A small frames-per-second readout. */
  fps: boolean;
  units: Units;
  /** The key hints in the bottom-right corner. */
  hints: boolean;
  /** How far behind the car the chase camera sits. */
  camDistance: CamDistance;
  /** The view widens and drops back with speed and nitro. Off for reduced motion. */
  speedFx: boolean;
  /** Bigger menus, HUD and panels. */
  largeText: boolean;
  /** Which car sits in which slot of the car bar (slot 1 is key 1). */
  carOrder: CarRole[];
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  quality: 'auto',
  fps: false,
  units: 'kmh',
  hints: true,
  camDistance: 'normal',
  speedFx: true,
  largeText: false,
  carOrder: [...DEFAULT_CAR_ORDER],
};

export const SETTINGS_KEY = 'blr-settings';

/** Chase camera distance in metres for each choice. `normal` is the camera's long-standing default. */
export const CAM_DISTANCE: Readonly<Record<CamDistance, number>> = { near: 6, normal: 7.5, far: 9.5 };

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

/** Reads saved settings; anything missing, unknown or broken falls back to its default. */
export function parseSettings(raw: string | null): Settings {
  let o: Record<string, unknown> = {};
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (v && typeof v === 'object' && !Array.isArray(v)) o = v as Record<string, unknown>;
  } catch {
    /* broken: defaults */
  }
  const d = DEFAULT_SETTINGS;
  return {
    quality: pick(o.quality, ['auto', 'low', 'high'] as const, d.quality),
    fps: bool(o.fps, d.fps),
    units: pick(o.units, ['kmh', 'mph'] as const, d.units),
    hints: bool(o.hints, d.hints),
    camDistance: pick(o.camDistance, ['near', 'normal', 'far'] as const, d.camDistance),
    speedFx: bool(o.speedFx, d.speedFx),
    largeText: bool(o.largeText, d.largeText),
    carOrder: parseCarOrder(o.carOrder),
  };
}

/** The speed readout: the game shows units/s × 3.6 so it reads like km/h; mph is that over 1.609. */
export function speedText(unitsPerSecond: number, units: Units): { value: string; unit: string } {
  const kmh = Math.abs(unitsPerSecond * 3.6);
  return units === 'mph' ? { value: (kmh / 1.609344).toFixed(0), unit: 'mph' } : { value: kmh.toFixed(0), unit: 'km/h' };
}

type Listener = (s: Readonly<Settings>) => void;
let current: Settings | null = null;
const listeners = new Set<Listener>();

export function settings(): Readonly<Settings> {
  if (!current) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SETTINGS_KEY);
    } catch {
      /* private window: defaults */
    }
    current = parseSettings(raw);
  }
  return current;
}

/** Changes one or more settings, saves them and tells everyone listening. */
export function setSettings(patch: Partial<Settings>): void {
  current = parseSettings(JSON.stringify({ ...settings(), ...patch }));
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    /* ignore */
  }
  for (const fn of listeners) fn(current);
}

/** Calls `fn` now and on every change. Returns a function that stops it. */
export function onSettings(fn: Listener): () => void {
  listeners.add(fn);
  fn(settings());
  return () => listeners.delete(fn);
}

/** Larger text is page-wide: a class on <html> the menus and HUD scale with. */
let largeCss = false;
export function applyPageSettings(s: Readonly<Settings>): void {
  if (!largeCss) {
    largeCss = true;
    const css = document.createElement('style');
    // Everything on the page but the 3D view: the HUD, panels and menus scale together.
    css.textContent = 'html.blr-large body>:not(canvas){zoom:1.2}';
    document.head.appendChild(css);
  }
  document.documentElement.classList.toggle('blr-large', s.largeText);
}
