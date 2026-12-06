import type { CarRole } from '../../shared/cars';
import { slotLabel, swapSlots } from '../../shared/car-slots';

export interface HotbarCar {
  /** Short name, for the hover text. */
  label: string;
  /** The car's colour, shown when there is no picture. */
  color: number;
  /** An image address, or undefined if the picture could not be drawn. */
  picture?: string;
}

export interface HotbarHooks {
  /** A slot was clicked or tapped. */
  onPick(role: CarRole): void;
  /** The player dragged one slot onto another: the new order. */
  onReorder(order: CarRole[]): void;
}

/** What the bar shows right now. Cheap to pass every frame: nothing is redrawn unless it changed. */
export interface HotbarState {
  current: CarRole;
  /** Cars that cannot be picked now (a class race, a car change that is not ready). */
  locked: ReadonlySet<CarRole>;
  /** 0 ready, up to 1 just changed: a sweep over the slots while a mixed race makes you wait. */
  cooldown: number;
}

/** After a change of car the bar shows up fully for this long, in ms. */
const FLASH_MS = 2000;

/**
 * The car bar: one small picture of each car with its number key, bottom centre. It is a quiet part of the screen:
 * faint until you change car or point at it. Click or tap a slot to change to that car; drag a slot onto another to
 * swap them (the number keys follow the slots). It knows nothing about the game, only what it is told.
 */
export class Hotbar {
  private readonly root = document.createElement('div');
  private readonly slots = new Map<CarRole, { el: HTMLElement; wait: HTMLElement }>();
  private order: CarRole[];
  private last = '';
  private flashUntil = 0;
  private current: CarRole | null = null;

  constructor(
    order: readonly CarRole[],
    private readonly cars: Readonly<Record<CarRole, HotbarCar>>,
    private readonly hooks: HotbarHooks,
  ) {
    this.order = [...order];
    const css = document.createElement('style');
    css.textContent = `
      .hotbar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:6px;z-index:14;opacity:.42;transition:opacity .3s;font:700 10px/1 system-ui,sans-serif;color:#fff;user-select:none}
      .hotbar:hover,.hotbar.flash{opacity:1}
      .hotbar .slot{position:relative;width:56px;height:42px;border-radius:9px;background:#0a0d12a6;border:1px solid #ffffff26;overflow:hidden;cursor:pointer;display:grid;place-items:center}
      .hotbar .slot.cur{border-color:#ffffffcc;background:#0a0d12d9}
      .hotbar .slot.locked{filter:grayscale(1);opacity:.4;cursor:not-allowed}
      .hotbar .slot.over{outline:2px dashed #ffd23f;outline-offset:-3px}
      .hotbar .slot img{width:100%;height:100%;object-fit:contain;pointer-events:none}
      .hotbar .slot .dot{width:22px;height:22px;border-radius:50%;background:var(--c)}
      .hotbar .slot .k{position:absolute;left:4px;top:3px;text-shadow:0 1px 2px #000}
      .hotbar .slot .wait{position:absolute;left:0;right:0;bottom:0;height:0;background:#ffffff40;pointer-events:none}
      @media (max-width:520px){.hotbar .slot{width:46px;height:36px}.hotbar{gap:4px}}
    `;
    document.head.appendChild(css);
    this.root.className = 'hotbar';
    this.root.setAttribute('role', 'toolbar');
    this.root.setAttribute('aria-label', 'Change car');
    document.body.appendChild(this.root);
    this.build();
  }

  private build(): void {
    this.slots.clear();
    this.root.replaceChildren(
      ...this.order.map((role, i) => {
        const car = this.cars[role];
        const el = document.createElement('div');
        el.className = 'slot';
        el.draggable = true;
        el.title = `${car.label} (${slotLabel(i)})`;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', `Change to the ${car.label}, key ${slotLabel(i)}`);
        if (car.picture) {
          const img = document.createElement('img');
          img.src = car.picture;
          img.alt = '';
          el.appendChild(img);
        } else {
          const dot = document.createElement('span');
          dot.className = 'dot';
          dot.style.setProperty('--c', `#${car.color.toString(16).padStart(6, '0')}`);
          el.appendChild(dot);
        }
        const k = document.createElement('span');
        k.className = 'k';
        k.textContent = slotLabel(i);
        const wait = document.createElement('span');
        wait.className = 'wait';
        el.append(k, wait);
        el.addEventListener('click', () => this.hooks.onPick(role));
        el.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', String(i)));
        el.addEventListener('dragover', (e) => {
          e.preventDefault();
          el.classList.add('over');
        });
        el.addEventListener('dragleave', () => el.classList.remove('over'));
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          el.classList.remove('over');
          const from = Number(e.dataTransfer?.getData('text/plain'));
          if (Number.isInteger(from) && from !== i) this.hooks.onReorder(swapSlots(this.order, from, i));
        });
        this.slots.set(role, { el, wait });
        return el;
      }),
    );
    this.last = '';
  }

  /** The player's order changed (they dragged, or the setting was reset). */
  setOrder(order: readonly CarRole[]): void {
    if (order.join() === this.order.join()) return;
    this.order = [...order];
    this.build();
  }

  setVisible(on: boolean): void {
    this.root.style.display = on ? 'flex' : 'none';
  }

  /** Call every frame. */
  update(s: HotbarState, now: number): void {
    if (this.current !== null && this.current !== s.current) this.flashUntil = now + FLASH_MS;
    this.current = s.current;
    this.root.classList.toggle('flash', now < this.flashUntil);
    const key = `${s.current}|${[...s.locked].sort().join()}|${s.cooldown.toFixed(2)}`;
    if (key === this.last) return;
    this.last = key;
    for (const [role, { el, wait }] of this.slots) {
      el.classList.toggle('cur', role === s.current);
      el.classList.toggle('locked', s.locked.has(role) && role !== s.current);
      wait.style.height = role !== s.current && s.cooldown > 0 ? `${Math.round(s.cooldown * 100)}%` : '0';
    }
  }
}
