import { CAR_ORDER, type CarRole, type CarSpec } from '../../shared/cars';
import { carForKey, slotKey } from '../../shared/car-slots';
import { CAR_SWITCH_COOLDOWN_MS } from '../../shared/race-logic';
import { onSettings, setSettings, settings } from '../settings';
import { Hotbar } from '../ui/hotbar';

export interface CarBarDeps {
  specs: Readonly<Record<CarRole, CarSpec>>;
  /** The pictures from `renderCarThumbs`, by car (missing ones show a colour). */
  thumbs: Readonly<Partial<Record<CarRole, string>>>;
  /** This player is racing, so the race decides which cars they may change to. */
  racing: () => boolean;
  /** May this player change to that car right now (a class race says no; a mixed race says no during the cooldown). */
  mayChangeTo: (role: CarRole, now: number) => boolean;
  /** Seconds until a car change is allowed in a mixed race, or null when no cooldown applies. */
  changeWait: (now: number) => number | null;
  /** Change to a car (the game's own switch, with its transformation). */
  pick: (role: CarRole) => void;
  /** Was this key pressed since the last frame. */
  wasPressed: (code: string) => boolean;
}

/**
 * The car bar and the number keys that go with it, in one place: the keys follow the slots the player arranged, the
 * bar shows which cars a race allows, and a drag on the bar is saved as the player's order.
 */
export class CarBar {
  private readonly bar: Hotbar;

  constructor(private readonly d: CarBarDeps) {
    const cars = Object.fromEntries(
      CAR_ORDER.map((r) => [r, { label: d.specs[r].label.split(' (')[0]!, color: d.specs[r].color, picture: d.thumbs[r] }]),
    ) as Record<CarRole, { label: string; color: number; picture?: string }>;
    this.bar = new Hotbar(settings().carOrder, cars, {
      onPick: (r) => d.pick(r),
      onReorder: (order) => setSettings({ carOrder: order }),
    });
    onSettings((s) => this.bar.setOrder(s.carOrder));
  }

  /** The cars in slot order, as the keys read them. */
  get order(): readonly CarRole[] {
    return settings().carOrder;
  }

  /** Call every frame, with the car being driven. */
  update(current: CarRole, now: number): void {
    const racing = this.d.racing();
    const locked = new Set<CarRole>(racing ? CAR_ORDER.filter((r) => !this.d.mayChangeTo(r, now)) : []);
    const wait = racing ? this.d.changeWait(now) : null;
    this.bar.update({ current, locked, cooldown: wait ? Math.min(1, wait / (CAR_SWITCH_COOLDOWN_MS / 1000)) : 0 }, now);
  }

  /** Call every frame: change car when the key of a slot was pressed. */
  pollKeys(): void {
    for (let i = 0; i < this.order.length; i++) {
      if (!this.d.wasPressed(slotKey(i))) continue;
      const role = carForKey(this.order, slotKey(i));
      if (role) this.d.pick(role);
    }
  }
}
