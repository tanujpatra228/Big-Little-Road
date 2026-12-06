import { MAPS } from '../../shared/maps';
import { LAST_KEY, parseLast, playQuery, roomFromInput } from '../app-route';
import { loadDrawing } from '../game/custom-track';
import { ControlsSheet } from './controls-sheet';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

const NAME_KEY = 'blr-name';

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

/**
 * The front door: the game's name over the live scene, and the ways in. Every choice is a page load into the game
 * (the world is built once per load), so a reload or a shared link lands in the same place.
 */
export class TitleScreen {
  private readonly root = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly heading = document.createElement('h2');
  private readonly controls = new ControlsSheet();

  constructor(private readonly go: (query: string) => void) {
    addMenuStyle();
    this.root.className = 'mscreen';
    this.root.style.background = 'linear-gradient(90deg,#0b1016e6 0%,#0b1016b3 34%,#0b101600 62%)';
    this.root.dataset.screen = 'title';
    const col = document.createElement('div');
    col.style.cssText = 'margin:auto 0 auto clamp(16px,7vw,110px);width:min(380px,calc(100vw - 32px));display:flex;flex-direction:column';
    const title = document.createElement('h1');
    title.className = 'mtitle';
    title.innerHTML = 'Big <span>Little</span> Road';
    const sub = document.createElement('p');
    sub.className = 'msub';
    sub.textContent = 'Little RC cars, a big world, and friends to get you out of the mud.';
    this.heading.className = 'mh';
    this.heading.style.cssText = 'font-size:15px;letter-spacing:.1em;text-transform:uppercase;opacity:.7;margin:0 0 10px;display:none';
    this.list.className = 'mbtns';
    col.append(title, sub, this.heading, this.list, this.nameRow());
    this.root.appendChild(col);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.view !== 'main') {
        e.preventDefault();
        this.show('main');
      }
    });
    document.body.appendChild(this.root);
    this.show('main');
  }

  private view: 'main' | 'play' | 'friends' = 'main';

  private nameRow(): HTMLElement {
    const wrap = document.createElement('label');
    wrap.style.cssText = 'margin-top:22px;display:flex;flex-direction:column;gap:6px';
    const cap = document.createElement('span');
    cap.className = 'mnote';
    cap.textContent = 'Your driver name (friends see it)';
    const input = document.createElement('input');
    input.className = 'minput';
    input.maxLength = 16;
    input.placeholder = 'Driver';
    let name = read(NAME_KEY);
    if (!name) {
      // The same kind of name a room would give you, kept so the room shows what this box shows.
      name = `Driver${100 + Math.floor(Math.random() * 900)}`;
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* ignore */
      }
    }
    input.value = name;
    input.addEventListener('input', () => {
      try {
        localStorage.setItem(NAME_KEY, input.value.trim().slice(0, 16));
      } catch {
        /* a private window: the name lasts this page only */
      }
    });
    wrap.append(cap, input);
    return wrap;
  }

  private show(view: 'main' | 'play' | 'friends'): void {
    this.view = view;
    this.list.replaceChildren();
    this.heading.style.display = view === 'main' ? 'none' : 'block';
    this.heading.textContent = view === 'play' ? 'Pick a map' : 'Play with friends';
    const last = parseLast(read(LAST_KEY));
    const add = (b: HTMLElement): void => void this.list.appendChild(b);
    if (view === 'main') {
      if (last) add(menuButton(`Continue: ${last.name}`, 'Back where you left off', () => this.go(playQuery(last.map, last.src)), true));
      add(menuButton('Play', 'Drive on your own: free roam and time trials', () => this.show('play'), !last));
      add(menuButton('Play with friends', 'Start a room or join one, up to four', () => this.show('friends')));
      add(menuButton('Create', 'Draw your own track', () => this.go('?editor')));
      add(menuButton('Controls', null, () => this.controls.open(() => this.focusFirst())));
    } else if (view === 'play') {
      for (const m of MAPS) add(menuButton(m.name, m.blurb, () => this.go(playQuery(m.id))));
      if (loadDrawing()) add(menuButton('Your track', 'The track you drew in the editor', () => this.go(playQuery('custom'))));
      add(menuButton('Back', null, () => this.show('main')));
      this.list.style.cssText = 'max-height:min(56vh,520px);overflow:auto;padding-right:4px';
    } else {
      const map = last?.map ?? 'backyard';
      add(menuButton('Create a room', `Starts on ${last?.name ?? 'The Backyard'}. You get a link to send.`, () => this.go(playQuery(map, last?.src, true)), true));
      add(this.joinRow());
      add(menuButton('Back', null, () => this.show('main')));
    }
    if (view !== 'play') this.list.style.cssText = '';
    this.focusFirst();
  }

  private joinRow(): HTMLElement {
    const row = document.createElement('form');
    row.className = 'mrow';
    const input = document.createElement('input');
    input.className = 'minput';
    input.placeholder = 'Room code or link';
    input.style.flex = '1';
    input.autocomplete = 'off';
    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'mbtn';
    btn.textContent = 'Join';
    const err = document.createElement('div');
    err.className = 'mnote';
    err.style.cssText = 'color:#ff9b8a;min-height:0';
    row.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = roomFromInput(input.value);
      if (code) this.go(`?room=${code}`);
      else {
        err.textContent = 'That is not a room code. It is four letters, like KMNP.';
        input.focus();
      }
    });
    row.append(input, btn);
    const wrap = document.createElement('div');
    wrap.append(row, err);
    return wrap;
  }

  private focusFirst(): void {
    this.list.querySelector<HTMLElement>('button')?.focus();
  }
}
