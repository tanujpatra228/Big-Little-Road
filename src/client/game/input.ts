import { approach, deadzone, type DriveInput } from '../../shared/driving';
import type { ActionId } from '../../shared/keymap';
import { keymap } from '../keymap-store';

/** Keyboard + gamepad. Keyboard steering ramps so taps are gentle and holds are full lock. */
export class InputDevices {
  private keys = new Set<string>();
  private steerSmooth = 0;
  private pressed = new Set<string>();
  private held = false;

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || this.held) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      // Keys that would scroll the page or move focus do nothing else while driving.
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || (e.code !== 'Tab' && Object.values(keymap()).some((k) => k.includes(e.code)) && !e.ctrlKey && !e.metaKey)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  /** While a menu is open: every key is let go and nothing new is read, so the car coasts and no key fires twice. */
  set suspended(on: boolean) {
    this.held = on;
    this.keys.clear();
    this.pressed.clear();
    this.steerSmooth = 0;
  }

  get suspended(): boolean {
    return this.held;
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** True once per physical key press. */
  wasPressed(code: string): boolean {
    return this.pressed.delete(code);
  }

  /** Any key of this action held now (the keys the player chose in Controls). */
  down(action: ActionId): boolean {
    return keymap()[action].some((c) => c !== null && this.keys.has(c));
  }

  /** True once per press of any key of this action. */
  pressedAction(action: ActionId): boolean {
    let hit = false;
    for (const c of keymap()[action]) if (c !== null && this.pressed.delete(c)) hit = true;
    return hit;
  }

  private pad(): Gamepad | null {
    if (this.held) return null;
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) if (p?.connected) return p;
    return null;
  }

  /** Gamepad right stick (camera look), each axis -1..1, with a dead zone. */
  look(): { x: number; y: number } {
    const pad = this.pad();
    return pad ? { x: deadzone(pad.axes[2] ?? 0), y: deadzone(pad.axes[3] ?? 0) } : { x: 0, y: 0 };
  }

  private padJump = false;

  /** True once per press of the jump key (Space unless changed) or gamepad A. Call once per frame. */
  jumpPressed(): boolean {
    let fired = this.pressedAction('jump');
    const down = this.pad()?.buttons[0]?.pressed ?? false;
    if (down && !this.padJump) fired = true;
    this.padJump = down;
    return fired;
  }

  read(dt: number): DriveInput {
    let throttle = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    let steerTarget = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    let handbrake = this.down('handbrake');
    let nitro = this.down('nitro');

    const pad = this.pad();
    if (pad) {
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.05 || lt > 0.05) throttle = rt - lt;
      const ax = deadzone(pad.axes[0] ?? 0);
      if (ax !== 0) {
        this.steerSmooth = ax;
        steerTarget = ax;
      }
      handbrake = handbrake || (pad.buttons[2]?.pressed ?? false);
      nitro = nitro || (pad.buttons[5]?.pressed ?? false) || (pad.buttons[4]?.pressed ?? false);
    }

    const padSteering = pad !== null && deadzone(pad.axes[0] ?? 0) !== 0;
    if (!padSteering) {
      const rate = steerTarget === 0 ? 7 : Math.sign(this.steerSmooth) !== Math.sign(steerTarget) ? 9 : 4.5;
      this.steerSmooth = approach(this.steerSmooth, steerTarget, rate, dt);
    }
    return { throttle, steer: this.steerSmooth, handbrake, nitro };
  }
}
