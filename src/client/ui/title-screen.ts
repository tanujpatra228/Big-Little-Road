import type { CarRole } from '../../shared/cars';
import { mapById, type MapDef } from '../../shared/maps';
import { buildTrack } from '../../shared/track-build';
import type { TrackDef } from '../../shared/tracks';
import { LAST_KEY, continueLabel, parseLast, playQuery, roomFromInput, type LastPlayed, type PlayMode } from '../app-route';
import { library, setOpen } from '../game/track-library';
import type { TitleScene } from '../game/title-scene';
import { MODES, carCards, mapTags, mapsFor } from '../play-setup';
import { fleetOf } from '../../shared/fleets';
import { ControlsSheet } from './controls-sheet';
import { SettingsScreen } from './settings-screen';
import { AudioPanel } from './audio-panel';
import { GameAudio } from '../audio/game-audio';
import { forgetLearnedHints } from './key-hints';
import { drawMapPicture } from './map-picture';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

const NAME_KEY = 'blr-name';

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

type View = 'main' | 'friends' | 'mode' | 'maps' | 'car';

/** A map the player can pick: a built-in one, or their own drawn track. */
interface Pick {
  id: string;
  map: MapDef;
  name: string;
  blurb: string;
  drawn?: TrackDef;
  tags: string[];
  /** One of the player's own tracks: opened before driving, so "custom" means this one. */
  libId?: string;
}

/**
 * The front door: the game's name over the live scene, and the ways in. Play walks through the mode, the map and the
 * car; every road ends in a page load into the game (the world is built once per load), so a reload or a shared link
 * lands in the same place.
 */
/** A shot from the game for each mode (rendered by scripts/capture-mode-art.mjs, not drawn). */
function modePicture(id: PlayMode | 'missions', name: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = `${import.meta.env.BASE_URL}modes/${id}.jpg`;
  img.alt = name;
  img.width = 800;
  img.height = 480;
  img.decoding = 'async';
  return img;
}

export class TitleScreen {
  private readonly root = document.createElement('div');
  private readonly col = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly heading = document.createElement('h2');
  private readonly setup = document.createElement('div');
  private readonly controls = new ControlsSheet();
  private settingsScreen: SettingsScreen | null = null;
  private view: View = 'main';
  private readonly last: LastPlayed | null = parseLast(read(LAST_KEY));
  private mode: PlayMode = this.last?.mode ?? 'free';
  private pick: Pick | null = null;
  private car: CarRole = this.last?.car ?? 'scout';
  /** The map a room made from the friends screen starts on. */
  private friendsMap: { map: string; src?: 'shared'; name: string } = this.last ?? { map: 'backyard', name: 'The Backyard' };

  /** Made on first use: the sound sliders need the game's audio settings object (no sound plays here). */
  private openSettings(): void {
    this.settingsScreen ??= new SettingsScreen({
      soundBox: (host) => {
        const panel = new AudioPanel(new GameAudio(), host);
        return () => panel.sync();
      },
      resetHints: forgetLearnedHints,
    });
    this.settingsScreen.open(() => this.focusFirst(this.list));
  }

  constructor(
    private readonly go: (query: string) => void,
    private readonly scene?: TitleScene,
  ) {
    addMenuStyle();
    this.root.className = 'mscreen';
    this.root.style.background = 'linear-gradient(90deg,#0b1016e6 0%,#0b1016b3 34%,#0b101600 62%)';
    this.root.dataset.screen = 'title';
    this.col.style.cssText = 'margin:auto 0 auto clamp(16px,7vw,110px);width:min(380px,calc(100vw - 32px));display:flex;flex-direction:column';
    const title = document.createElement('h1');
    title.className = 'mtitle';
    title.innerHTML = 'Big <span>Little</span> Road';
    const sub = document.createElement('p');
    sub.className = 'msub';
    sub.textContent = 'Little RC cars, a big world, and friends to get you out of the mud.';
    this.heading.className = 'mh';
    this.heading.style.cssText = 'font-size:15px;letter-spacing:.1em;text-transform:uppercase;opacity:.7;margin:0 0 10px;display:none';
    this.list.className = 'mbtns';
    this.col.append(title, sub, this.heading, this.list, this.nameRow());
    this.setup.className = 'mpanel msetup';
    this.setup.style.display = 'none';
    this.root.append(this.col, this.setup);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || this.view === 'main') return;
      e.preventDefault();
      this.back();
    });
    document.body.appendChild(this.root);
    this.show(this.entry());
  }

  /**
   * Where the menu opens: the main column, or (from a finished race or lap, `?setup=maps` or `?setup=car`) straight
   * to the map or car pick for the mode just played, with the last map chosen.
   */
  private entry(): View {
    const want = new URLSearchParams(location.search).get('setup');
    if (want !== 'maps' && want !== 'car') return 'main';
    history.replaceState(null, '', location.pathname); // a reload lands on the menu, not back here
    const last = this.last;
    this.mode = last?.mode ?? 'free';
    if (want === 'maps' || !last) return 'maps';
    const open = library().open;
    this.pick = this.picks().find((p) => p.id === last.map && (!p.libId || p.libId === open)) ?? null;
    return this.pick ? 'car' : 'maps';
  }

  private back(): void {
    const prev: Record<View, View> = { main: 'main', friends: 'main', mode: 'main', maps: 'mode', car: 'maps' };
    this.show(prev[this.view]);
  }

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

  private show(view: View): void {
    this.view = view;
    const wide = view === 'mode' || view === 'maps' || view === 'car';
    this.col.style.display = wide ? 'none' : 'flex';
    this.setup.style.display = wide ? 'block' : 'none';
    this.root.style.background = wide ? 'linear-gradient(0deg,#0b1016cc 0%,#0b101640 60%)' : 'linear-gradient(90deg,#0b1016e6 0%,#0b1016b3 34%,#0b101600 62%)';
    this.scene?.focus(view === 'car' ? this.car : null);
    if (view === 'mode') this.renderModes();
    else if (view === 'maps') this.renderMaps();
    else if (view === 'car') this.renderCars();
    else this.renderColumn(view);
  }

  // ---- the left column: the main menu and Play with friends ----

  private renderColumn(view: 'main' | 'friends'): void {
    this.list.replaceChildren();
    this.heading.style.display = view === 'main' ? 'none' : 'block';
    this.heading.textContent = 'Play with friends';
    const add = (b: HTMLElement): void => void this.list.appendChild(b);
    const last = this.last;
    if (view === 'main') {
      if (last) {
        const cars = carCards(fleetOf(mapById(last.map)));
        const label = continueLabel(last, (r) => cars.find((c) => c.role === r)?.name ?? r);
        add(menuButton(`Continue`, label, () => this.go(playQuery(last.map, last)), true));
      }
      add(menuButton('Play', 'On your own: free drive, time trials, or the missions with your crew', () => this.show('mode'), !last));
      add(menuButton('Play with friends', 'Start a room or join one, up to four', () => {
        this.friendsMap = last ?? { map: 'backyard', name: 'The Backyard' };
        this.show('friends');
      }));
      const n = library().tracks.length;
      add(menuButton('Create', n ? `Your tracks (${n}) and the editor` : 'Draw your own track', () => this.go('?editor')));
      add(menuButton('Settings', 'Graphics, camera, sound', () => this.openSettings()));
      add(menuButton('Controls', null, () => this.controls.open(() => this.focusFirst(this.list))));
    } else {
      const f = this.friendsMap;
      add(menuButton('Create a room', `Starts on ${f.name}. You get a link to send.`, () => this.go(playQuery(f.map, { src: f.src, host: true, car: this.last?.car })), true));
      add(this.joinRow());
      add(menuButton('Back', null, () => this.show('main')));
    }
    this.focusFirst(this.list);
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

  // ---- the setup screens: mode, map, car ----

  private head(crumbs: string, title: string): HTMLElement {
    const h = document.createElement('div');
    h.className = 'mhead';
    const t = document.createElement('div');
    const c = document.createElement('div');
    c.className = 'crumbs';
    c.textContent = crumbs;
    const h2 = document.createElement('h2');
    h2.className = 'mh';
    h2.textContent = title;
    t.append(c, h2);
    h.append(t, menuButton('Back', null, () => this.back()));
    return h;
  }

  private card(title: string, line: string, onPick: () => void, extra: HTMLElement[] = [], picture?: HTMLElement): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mcard';
    if (picture) b.appendChild(picture);
    const inner = document.createElement('div');
    inner.className = 'in';
    const t = document.createElement('b');
    t.textContent = title;
    const l = document.createElement('div');
    l.className = 'ln';
    l.textContent = line;
    inner.append(t, l, ...extra);
    b.appendChild(inner);
    b.addEventListener('click', onPick);
    return b;
  }

  private tags(list: string[]): HTMLElement {
    const t = document.createElement('div');
    t.className = 'mtags';
    for (const x of list) {
      const s = document.createElement('span');
      s.textContent = x;
      t.appendChild(s);
    }
    return t;
  }

  private renderModes(): void {
    this.setup.className = 'mpanel msetup mid';
    const grid = document.createElement('div');
    grid.className = 'mgrid';
    grid.style.gridTemplateColumns = 'repeat(auto-fit,minmax(220px,1fr))';
    for (const m of MODES) {
      const c = this.card(m.name, m.line, () => {
        if (m.id === 'missions') {
          this.go(playQuery('backyard', { crew: true, car: this.car === 'f1' ? 'scout' : this.car }));
          return;
        }
        this.mode = m.id;
        this.show('maps');
      }, [this.tags(m.id === 'missions' ? ['3 missions', 'Solo with a crew'] : [m.id === 'trial' ? `${mapsFor('trial').length} tracks, and yours` : m.id === 'race' ? `${mapsFor('race').length} tracks, 3 rivals` : 'Every map'])], modePicture(m.id, m.name));
      if (m.id === this.mode) c.classList.add('on');
      grid.appendChild(c);
    }
    this.setup.replaceChildren(this.head('Play', 'How do you want to drive?'), grid);
    this.focusFirst(grid, '.on');
  }

  /** The maps for the chosen mode, and every one of the player's own tracks that makes a road. */
  private picks(): Pick[] {
    const out: Pick[] = mapsFor(this.mode).map((m) => ({ id: m.id, map: m, name: m.name, blurb: m.blurb, tags: mapTags(m) }));
    const custom = mapById('custom')!;
    for (const t of library().tracks.slice(0, 12)) {
      const d = t.d;
      const built = d.stroke.length >= 2 ? buildTrack(d) : null;
      if (!built?.ok) continue;
      const km = (built.drawn.length - (built.drawn.runup ?? 0)) / 1000;
      out.push({
        id: 'custom',
        libId: t.id,
        map: { ...custom, size: 560, lunar: d.theme === 'moon' },
        name: d.name || 'Your track',
        blurb: this.mode === 'trial' ? 'Your own track. A finished lap lets you share it.' : this.mode === 'race' ? 'Your own track, against three rivals.' : 'A track you drew.',
        drawn: built.track,
        tags: [d.theme === 'moon' ? 'Moon' : 'Earth', `${km.toFixed(1)} km ${built.drawn.closed ? 'lap' : 'run'}`, 'Yours'],
      });
    }
    return out;
  }

  private renderMaps(): void {
    this.setup.className = 'mpanel msetup mid';
    const grid = document.createElement('div');
    grid.className = 'mgrid';
    for (const p of this.picks()) {
      const pic = document.createElement('canvas');
      pic.width = 400;
      pic.height = 240;
      drawMapPicture(pic, p.map, p.drawn);
      const c = this.card(p.name, p.blurb, () => {
        this.pick = p;
        if (p.libId) setOpen(p.libId);
        this.show('car');
      }, [this.tags(p.tags)], pic);
      const chosen = this.pick ? this.pick.id === p.id && this.pick.libId === p.libId : p.id === this.last?.map && (!p.libId || p.libId === library().open);
      if (chosen) c.classList.add('on');
      grid.appendChild(c);
    }
    this.setup.replaceChildren(this.head(MODES.find((m) => m.id === this.mode)!.name, 'Pick a map'), grid);
    this.focusFirst(grid, '.on');
  }

  private renderCars(): void {
    const p = this.pick;
    if (!p) return this.show('maps');
    this.setup.className = 'mpanel msetup low';
    const grid = document.createElement('div');
    grid.className = 'mgrid';
    grid.style.gridTemplateColumns = 'repeat(auto-fit,minmax(200px,1fr))';
    const drive = (): void => this.go(playQuery(p.id, { mode: this.mode, car: this.car }));
    const cards = carCards(fleetOf(p.map));
    const buttons: HTMLButtonElement[] = [];
    const select = (role: CarRole): void => {
      this.car = role;
      this.scene?.focus(role);
      buttons.forEach((b) => b.classList.toggle('on', b.dataset.role === role));
    };
    for (const c of cards) {
      const bar = (label: string, v: number): HTMLElement => {
        const row = document.createElement('div');
        row.className = 'mbar';
        const l = document.createElement('span');
        l.textContent = label;
        const i = document.createElement('i');
        i.style.setProperty('--v', `${Math.round(v * 100)}%`);
        row.append(l, i);
        return row;
      };
      const sw = document.createElement('div');
      sw.className = 'mswatch';
      sw.style.background = `#${c.color.toString(16).padStart(6, '0')}`;
      // A click on the chosen car drives; on another car it chooses it. Focus (which a click also gives) chooses, so
      // whether the car was already chosen is read before it.
      let chosenBefore = false;
      const b = this.card(`${c.name}`, c.ability, () => {
        if (chosenBefore) drive();
        else select(c.role);
        chosenBefore = true;
      }, [this.tags([c.kind, `Key ${['scout', 'hauler', 'relay', 'f1'].indexOf(c.role) + 1}`]), bar('Speed', c.speed), bar('Off-road', c.offroad), bar('Weight', c.weight)]);
      b.prepend(sw);
      b.dataset.role = c.role;
      b.addEventListener('pointerdown', () => (chosenBefore = this.car === c.role));
      b.addEventListener('keydown', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') chosenBefore = true;
      });
      b.addEventListener('focus', () => select(c.role));
      b.querySelector('.ln')!.setAttribute('style', '-webkit-line-clamp:3');
      buttons.push(b);
      grid.appendChild(b);
    }
    const go = menuButton(`Drive`, null, drive, true);
    go.style.cssText = 'margin-top:12px;width:100%;text-align:center';
    const note = document.createElement('div');
    note.className = 'mnote';
    note.style.marginTop = '8px';
    note.textContent = 'You can change car any time with 1 to 4, or from the Esc menu.';
    this.setup.replaceChildren(this.head(`${MODES.find((m) => m.id === this.mode)!.name}  ›  ${p.name}`, 'Pick your car'), grid, go, note);
    select(this.car);
    buttons.find((b) => b.dataset.role === this.car)?.focus();
  }

  private focusFirst(within: HTMLElement, prefer?: string): void {
    ((prefer ? within.querySelector<HTMLElement>(prefer) : null) ?? within.querySelector<HTMLElement>('button'))?.focus();
  }
}
