import type { CarRole } from '../../shared/cars';
import { ControlsSheet } from './controls-sheet';
import { SettingsScreen, type SettingsHooks } from './settings-screen';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

export interface PauseActions {
  /** True while in a room: the world keeps running for the others. */
  online(): boolean;
  roomCode(): string;
  /** The test run or time trial's "back to the start", when there is one. */
  restart: (() => void) | null;
  invite(): void;
  /** Alone in a race or time trial on a built-in course: back to the menu's car and map pick. */
  changeSetup: (() => void) | null;
  /** Back to the editor on a drawn track ("Edit track", or "Edit a copy" of someone else's), or null elsewhere. */
  editTrack(): { label: string; go: () => void } | null;
  /** The host's "back to the lobby" (ends the race or mission for everyone), or null when it is not theirs to call. */
  toLobby(): (() => void) | null;
  /** The cars to switch between (with the key that does it), or null when the car cannot change (a class race). */
  cars(): Array<{ role: CarRole; label: string; key: string; on: boolean }> | null;
  pickCar(role: CarRole): void;
  /** The Settings screen's hooks: the volume sliders and bringing the key hints back. */
  settings: SettingsHooks;
  leave(): void;
  /** Told when the menu opens and closes, so the game can freeze or hold the car. */
  onChange(open: boolean): void;
}

/** Esc in the game. Alone the world stops; in a room it runs on and only your car is held. */
export class PauseMenu {
  private readonly root = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly sub = document.createElement('p');
  private readonly carRow = document.createElement('div');
  private readonly controls = new ControlsSheet();
  private readonly settingsScreen: SettingsScreen;
  private openNow = false;

  constructor(private readonly a: PauseActions) {
    addMenuStyle();
    this.root.className = 'mscreen dim';
    this.root.dataset.screen = 'pause';
    this.root.style.cssText += ';align-items:center;justify-content:center;display:none';
    const panel = document.createElement('div');
    panel.className = 'mpanel';
    panel.style.cssText = 'width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto';
    const h = document.createElement('h2');
    h.className = 'mh';
    h.textContent = 'Paused';
    this.sub.className = 'mnote';
    this.sub.style.margin = '-8px 0 14px';
    this.list.className = 'mbtns';
    this.list.style.minWidth = '0';
    this.carRow.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:0 0 12px';
    this.settingsScreen = new SettingsScreen(a.settings);
    panel.append(h, this.sub, this.carRow, this.list);
    this.root.appendChild(panel);
    arrowNav(this.root);
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || e.repeat) return;
      if ((e.target instanceof HTMLInputElement && e.target.type !== 'range') || e.target instanceof HTMLSelectElement) return;
      e.preventDefault();
      if (this.openNow) this.close();
      else this.open();
    });
    document.body.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.openNow;
  }

  open(): void {
    if (this.openNow) return;
    this.openNow = true;
    this.render();
    this.root.style.display = 'flex';
    this.a.onChange(true);
    this.list.querySelector<HTMLButtonElement>('button')?.focus();
  }

  close(): void {
    if (!this.openNow) return;
    this.controls.close();
    this.settingsScreen.close();
    this.openNow = false;
    this.root.style.display = 'none';
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.a.onChange(false);
  }

  private render(): void {
    const a = this.a;
    const online = a.online();
    this.sub.textContent = online ? `Room ${a.roomCode()}. The others keep driving.` : 'The world is stopped.';
    const b: HTMLElement[] = [menuButton('Resume', null, () => this.close(), true)];
    if (a.restart) {
      const restart = a.restart;
      b.push(menuButton('Back to the start', null, () => {
        this.close();
        restart();
      }));
    }
    if (a.changeSetup && !online) {
      const change = a.changeSetup;
      b.push(menuButton('Change car or map', 'Back to the car pick for this mode', () => change()));
    }
    const ed = a.editTrack();
    if (ed) b.push(menuButton(ed.label, a.online() ? 'Leaves the room for the editor' : 'Back to the editor', () => ed.go()));
    const back = a.toLobby();
    if (back)
      b.push(menuButton('Back to the lobby', 'Ends this for everyone', () => {
        this.close();
        back();
      }));
    b.push(menuButton(online ? 'Invite friends' : 'Play with friends', online ? 'Copies the room link' : 'Opens a room on this map', () => {
      a.invite();
      if (online) this.render();
      else this.close();
    }));
    b.push(menuButton('Controls', null, () => this.controls.open(() => this.list.querySelector<HTMLButtonElement>('button')?.focus())));
    b.push(menuButton('Settings', 'Graphics, camera, sound', () => this.settingsScreen.open(() => this.list.querySelector<HTMLButtonElement>('button')?.focus())));
    b.push(menuButton(online ? 'Leave the room' : 'Main menu', online ? 'Back to the main menu' : null, () => a.leave()));
    this.list.replaceChildren(...b);
    this.renderCars();
  }

  private renderCars(): void {
    const cars = this.a.cars();
    this.carRow.style.display = cars ? 'grid' : 'none';
    this.carRow.replaceChildren(
      ...(cars ?? []).map((c) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = c.on ? 'mbtn primary' : 'mbtn';
        btn.style.cssText = 'padding:9px 6px;text-align:center;font-size:13px';
        btn.textContent = c.label;
        const k = document.createElement('small');
        k.textContent = c.key;
        btn.appendChild(k);
        btn.title = `Change to the ${c.label} (${c.key})`;
        btn.addEventListener('click', () => {
          this.a.pickCar(c.role);
          this.renderCars();
          btn.focus();
        });
        return btn;
      }),
    );
  }
}
