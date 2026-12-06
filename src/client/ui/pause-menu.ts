import { ControlsSheet } from './controls-sheet';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

export interface PauseActions {
  /** True while in a room: the world keeps running for the others. */
  online(): boolean;
  roomCode(): string;
  /** The test run or time trial's "back to the start", when there is one. */
  restart: (() => void) | null;
  invite(): void;
  muted(): boolean;
  toggleMute(): void;
  leave(): void;
  /** Told when the menu opens and closes, so the game can freeze or hold the car. */
  onChange(open: boolean): void;
}

/** Esc in the game. Alone the world stops; in a room it runs on and only your car is held. */
export class PauseMenu {
  private readonly root = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly sub = document.createElement('p');
  private readonly controls = new ControlsSheet();
  private openNow = false;

  constructor(private readonly a: PauseActions) {
    addMenuStyle();
    this.root.className = 'mscreen dim';
    this.root.dataset.screen = 'pause';
    this.root.style.cssText += ';align-items:center;justify-content:center;display:none';
    const panel = document.createElement('div');
    panel.className = 'mpanel';
    panel.style.cssText = 'width:min(340px,calc(100vw - 32px))';
    const h = document.createElement('h2');
    h.className = 'mh';
    h.textContent = 'Paused';
    this.sub.className = 'mnote';
    this.sub.style.margin = '-8px 0 14px';
    this.list.className = 'mbtns';
    this.list.style.minWidth = '0';
    panel.append(h, this.sub, this.list);
    this.root.appendChild(panel);
    arrowNav(this.root);
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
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
    b.push(menuButton(online ? 'Invite friends' : 'Play with friends', online ? 'Copies the room link' : 'Opens a room on this map', () => {
      a.invite();
      if (online) this.render();
      else this.close();
    }));
    b.push(menuButton('Controls', null, () => this.controls.open(() => this.list.querySelector<HTMLButtonElement>('button')?.focus())));
    b.push(menuButton(a.muted() ? 'Sound: off' : 'Sound: on', 'M also mutes', () => {
      a.toggleMute();
      this.render();
      this.list.querySelectorAll('button')[b.length - 2]?.focus();
    }));
    b.push(menuButton(online ? 'Leave the room' : 'Main menu', online ? 'Back to the main menu' : null, () => a.leave()));
    this.list.replaceChildren(...b);
  }
}
