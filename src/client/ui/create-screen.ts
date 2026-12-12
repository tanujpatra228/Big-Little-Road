import { trackShareLink } from '../share-links';
import { mapById } from '../../shared/maps';
import { clock } from '../../shared/test-run';
import { buildTrack, type Drawing } from '../../shared/track-build';
import { decodeDrawing, prepareShare } from '../../shared/track-share';
import { bestTime } from '../game/custom-track';
import { addTrack, copyName, deleteTrack, duplicateTrack, forgetShared, library, setOpen, sharedList } from '../game/track-library';
import { drawMapPicture } from './map-picture';
import { addMenuStyle, arrowNav, menuButton } from './menu-style';

type Tab = 'mine' | 'shared';

/** What a card says about a drawing: its picture's road, tags, and the code a link would carry (when it is a road). */
function describe(d: Drawing): { drawn: ReturnType<typeof buildTrack> | null; tags: string[]; code: string | null } {
  const built = d.stroke.length >= 2 ? buildTrack(d) : null;
  const tags = [d.theme === 'moon' ? 'Moon' : 'Earth'];
  if (built?.ok) {
    const km = (built.drawn.length - (built.drawn.runup ?? 0)) / 1000;
    tags.push(`${km.toFixed(1)} km`, built.drawn.closed ? 'Circuit' : 'Sprint');
  } else tags.push(d.stroke.length ? 'Not a road yet' : 'Empty');
  const share = built?.ok ? prepareShare(d) : null;
  return { drawn: built, tags, code: share?.ok ? share.code : null };
}

/**
 * Create (U6): the player's tracks and the ones shared with them, as cards over the title scene. A card opens the
 * editor, drives the track, copies its link once it has been driven to the end, makes a copy or deletes it.
 */
export class CreateScreen {
  private readonly root = document.createElement('div');
  private readonly panel = document.createElement('div');
  private tab: Tab = 'mine';
  private message = '';

  constructor(private readonly go: (query: string) => void) {
    addMenuStyle();
    const css = document.createElement('style');
    css.textContent = `
      .mtabs{display:flex;gap:6px;margin:-4px 0 14px}
      .mtabs button{font:700 14px/1 system-ui,sans-serif;color:#fff;background:#ffffff12;border:1px solid #ffffff22;border-radius:999px;padding:8px 14px;cursor:pointer}
      .mtabs button.on{background:#ffd23f;color:#1a1d22;border-color:#ffd23f}
      .mtabs button:focus-visible{outline:2px solid #ffd23f;outline-offset:2px}
      .tcard{cursor:default}
      .tcard:hover{transform:none}
      .tcard canvas{cursor:pointer}
      .tacts{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
      .tacts button{font:600 12px/1 system-ui,sans-serif;color:#fff;background:#ffffff1a;border:1px solid #ffffff26;border-radius:7px;padding:6px 8px;cursor:pointer}
      .tacts button.pri{background:#3a7bd5;border-color:#3a7bd5}
      .tacts button.bad{color:#ffb3a8}
      .tacts button.bad.armed{background:#ff5a5a;border-color:#ff5a5a;color:#fff}
      .tacts button:hover,.tacts button:focus-visible{border-color:#ffd23f;outline:none}
      .tnew{align-items:center;justify-content:center;min-height:210px;font:800 18px system-ui,sans-serif;gap:6px}
      .tnew i{font-style:normal;font-size:44px;line-height:1;color:#ffd23f}
      .tmsg{min-height:20px;margin:10px 0 0;font-size:13px;color:#ffd23f}
    `;
    document.head.appendChild(css);
    this.root.className = 'mscreen';
    this.root.dataset.screen = 'create';
    this.panel.className = 'mpanel msetup mid';
    this.root.appendChild(this.panel);
    arrowNav(this.root);
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') this.go('');
    });
    document.body.appendChild(this.root);
    document.title = 'Big Little Road: my tracks';
    this.render();
  }

  private say(text: string): void {
    this.message = text;
    this.render();
  }

  private button(label: string, onClick: () => void, cls = '', title = ''): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  /**
   * A button that asks before it acts, inside the page: the first press turns it into `sure` for three seconds, and a
   * second press then acts. No browser dialog, which a game inside another site's frame is not allowed to open.
   */
  private confirmButton(label: string, sure: string, act: () => void): HTMLButtonElement {
    let armed = 0;
    const b = this.button(label, () => {
      if (armed) {
        clearTimeout(armed);
        armed = 0;
        act();
        return;
      }
      b.textContent = sure;
      b.classList.add('armed');
      armed = window.setTimeout(() => {
        armed = 0;
        b.textContent = label;
        b.classList.remove('armed');
      }, 3000);
    }, 'bad', 'Press twice to delete; it cannot be undone');
    return b;
  }

  private card(d: Drawing, line: string, actions: HTMLButtonElement[], onPicture: () => void): HTMLElement {
    const info = describe(d);
    const c = document.createElement('div');
    c.className = 'mcard tcard';
    const pic = document.createElement('canvas');
    pic.width = 400;
    pic.height = 240;
    drawMapPicture(pic, { ...mapById('custom')!, size: 560, lunar: d.theme === 'moon' }, info.drawn?.ok ? info.drawn.track : undefined);
    pic.addEventListener('click', onPicture);
    const inner = document.createElement('div');
    inner.className = 'in';
    const t = document.createElement('b');
    t.textContent = d.name.trim() || 'Untitled track';
    const l = document.createElement('div');
    l.className = 'ln';
    l.textContent = line;
    const tags = document.createElement('div');
    tags.className = 'mtags';
    for (const x of info.tags) {
      const s = document.createElement('span');
      s.textContent = x;
      tags.appendChild(s);
    }
    const acts = document.createElement('div');
    acts.className = 'tacts';
    acts.append(...actions);
    inner.append(t, l, tags, acts);
    c.append(pic, inner);
    return c;
  }

  private copy(code: string): void {
    this.say('Making the link...');
    trackShareLink(code).then(
      (link) => {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => this.say('Link copied. Anyone who opens it can drive the track.'), () => this.say(link));
        else this.say(link);
      },
      () => this.say('The link could not be made: the game server did not answer. Try again in a moment.'),
    );
  }

  private mine(grid: HTMLElement): void {
    const fresh = document.createElement('button');
    fresh.type = 'button';
    fresh.className = 'mcard tnew';
    const plus = document.createElement('i');
    plus.textContent = '+';
    fresh.append(plus, 'New track');
    fresh.addEventListener('click', () => {
      setOpen(null); // the editor makes the track on the first stroke, so an empty one is not left behind
      this.go('?editor&edit');
    });
    grid.appendChild(fresh);
    for (const t of library().tracks) {
      const info = describe(t.d);
      const best = info.code ? bestTime(info.code) : null;
      const edit = (): void => {
        setOpen(t.id);
        this.go('?editor&edit');
      };
      const acts = [this.button('Edit', edit, 'pri')];
      if (info.code)
        acts.push(
          this.button('Drive', () => {
            setOpen(t.id);
            this.go('?map=custom');
          }),
          this.button('Share', () => (best === null ? this.say('Drive it to the end first: one finished lap (or run) proves it can be finished, then the link works.') : this.copy(info.code!)), '', 'Copy a link anyone can open'),
        );
      acts.push(
        this.button('Copy', () => {
          duplicateTrack(t.id);
          this.say(`Made a copy of ${t.d.name.trim() || 'the track'}.`);
        }, '', 'Make a copy to change'),
        this.confirmButton('Delete', 'Sure? Delete', () => {
          deleteTrack(t.id);
          this.say(`Deleted ${t.d.name.trim() || 'the track'}.`);
        }),
      );
      const line = best !== null ? `Best ${clock(best)}. Ready to share.` : info.code ? 'Not driven to the end yet.' : 'Keep drawing: it is not a road yet.';
      grid.appendChild(this.card(t.d, line, acts, edit));
    }
  }

  private shared(grid: HTMLElement): void {
    const list = sharedList();
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'mnote';
      p.textContent = 'Tracks friends send you (a link, or a room) show up here, to drive again or to copy and change.';
      grid.appendChild(p);
      return;
    }
    for (const s of list) {
      const d = decodeDrawing(s.code);
      if (!d) continue;
      const drive = (): void => this.go(`?track=${s.code}`);
      const best = bestTime(s.code);
      grid.appendChild(
        this.card(d, best !== null ? `Your best ${clock(best)}.` : 'Shared with you.', [
          this.button('Drive', drive, 'pri'),
          this.button('Edit a copy', () => {
            addTrack({ ...d, name: copyName(d.name) });
            this.go('?editor&edit');
          }, '', 'A copy of your own to change'),
          this.button('Remove', () => {
            forgetShared(s.code);
            this.say('Removed from the list.');
          }, 'bad'),
        ], drive),
      );
    }
  }

  private render(): void {
    const head = document.createElement('div');
    head.className = 'mhead';
    const t = document.createElement('div');
    const crumbs = document.createElement('div');
    crumbs.className = 'crumbs';
    crumbs.textContent = 'Create';
    const h2 = document.createElement('h2');
    h2.className = 'mh';
    h2.textContent = this.tab === 'mine' ? 'My tracks' : 'Shared with me';
    t.append(crumbs, h2);
    head.append(t, menuButton('Back', null, () => this.go('')));
    const tabs = document.createElement('div');
    tabs.className = 'mtabs';
    const mineCount = library().tracks.length;
    const sharedCount = sharedList().length;
    for (const [id, label] of [['mine', `My tracks (${mineCount})`], ['shared', `Shared with me (${sharedCount})`]] as const) {
      const b = this.button(label, () => {
        this.tab = id;
        this.message = '';
        this.render();
        this.panel.querySelector<HTMLButtonElement>('.mtabs .on')?.focus();
      }, id === this.tab ? 'on' : '');
      tabs.appendChild(b);
    }
    const grid = document.createElement('div');
    grid.className = 'mgrid';
    if (this.tab === 'mine') this.mine(grid);
    else this.shared(grid);
    const msg = document.createElement('p');
    msg.className = 'tmsg';
    msg.textContent = this.message;
    this.panel.replaceChildren(head, tabs, grid, msg);
  }

  /** Focus for the keyboard: the first card's main button. */
  focus(): void {
    this.panel.querySelector<HTMLButtonElement>('.mgrid button')?.focus();
  }
}
