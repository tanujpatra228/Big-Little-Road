import { keyFor as k } from '../keymap-store';
import { addMenuStyle } from './menu-style';

/** Tips name the player's own keys (Controls can change them). */
const TIPS = (): string[] => [
  `${k('jump')} jumps. A jump over a ditch beats driving round it.`,
  `${k('nitro')} is nitro. In a room the whole team shares one battery.`,
  'The Hauler is slow but nothing pushes it around. Press 2.',
  `The Relay (3) charges the team battery with ${k('charge')}.`,
  `Flipped? Wait a moment and press ${k('reset')}.`,
  `${k('camera')} switches to the orbit camera: drag to look around.`,
  `${k('ping')} opens the ping wheel, to point things out to your team.`,
  `${k('lowRange')} is low range on the Hauler and the Relay: slow and strong over rocks.`,
  'Draw your own track under Create, drive it once, then share the link.',
  `${k('handbrake')} is the handbrake: tap it into a bend to drift.`,
  'Settings, Controls: put every key where you want it.',
];

/** Shown from the first moment of a game load until the world has drawn its first frame. */
export class LoadingScreen {
  private readonly root = document.createElement('div');
  private readonly name = document.createElement('h2');
  private readonly step = document.createElement('div');
  private readonly bar = document.createElement('div');

  constructor() {
    addMenuStyle();
    this.root.className = 'mscreen';
    this.root.dataset.screen = 'loading';
    this.root.style.cssText += ';z-index:80;background:radial-gradient(ellipse at 50% 40%,#1d2b22 0%,#0b1016 75%);align-items:center;justify-content:center;transition:opacity .35s';
    const box = document.createElement('div');
    box.style.cssText = 'width:min(460px,calc(100vw - 32px));text-align:center';
    const small = document.createElement('div');
    small.className = 'mnote';
    small.style.cssText = 'letter-spacing:.12em;text-transform:uppercase';
    small.textContent = 'Big Little Road';
    this.name.className = 'mtitle';
    this.name.style.cssText = 'font-size:40px;margin:8px 0 22px';
    this.name.textContent = 'Loading';
    const track = document.createElement('div');
    track.style.cssText = 'height:6px;border-radius:3px;background:#ffffff1f;overflow:hidden';
    this.bar.style.cssText = 'height:100%;width:4%;background:#ffd23f;border-radius:3px;transition:width .25s';
    track.appendChild(this.bar);
    this.step.className = 'mnote';
    this.step.style.marginTop = '8px';
    const tip = document.createElement('p');
    tip.style.cssText = 'margin-top:28px;opacity:.85';
    const tips = TIPS();
    tip.textContent = `Tip: ${tips[Math.floor(Math.random() * tips.length)]}`;
    box.append(small, this.name, track, this.step, tip);
    this.root.appendChild(box);
    document.body.appendChild(this.root);
  }

  setMap(name: string): void {
    this.name.textContent = name;
  }

  /** A step of the load, as a fraction of the whole. Waits for the browser to paint so the bar actually moves. */
  async progress(what: string, fraction: number): Promise<void> {
    this.step.textContent = what;
    this.bar.style.width = `${Math.round(Math.max(0.04, Math.min(1, fraction)) * 100)}%`;
    await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  }

  hide(): void {
    if (!this.root.isConnected) return;
    this.bar.style.width = '100%';
    this.root.style.opacity = '0';
    this.root.style.pointerEvents = 'none';
    setTimeout(() => this.root.remove(), 400);
  }
}
