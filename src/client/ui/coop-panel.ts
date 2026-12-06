import { menuOpen } from './menu-style';
import { CARS, type CarRole } from '../../shared/cars';
import type { NetStatus } from '../net/room-client';

export interface PanelPlayer {
  id: string;
  name: string;
  role: CarRole;
  self: boolean;
  rtt: number;
}

export interface PanelState {
  status: NetStatus;
  code: string;
  max: number;
  players: PanelPlayer[];
  /** Simulated one-way delay in ms (?lag=), shown so nobody mistakes it for their real connection. */
  lag?: number;
  /** Radio range (signal web) is on. */
  signal?: boolean;
  /** The maps on offer and the one this player is on. */
  map?: { list: Array<{ id: string; name: string }>; current: string; /** The player has a drawn track of their own that they could play or put in the room. */ ownTrack?: boolean; /** The map is a drawn track from a link or a room, which can be opened in the editor as a copy. */ copyable?: boolean };
  /** The missions on offer, and which one is running (its id), if any. */
  /** The race courses on this map, and whether a race is on (it can then be ended). */
  races?: { list: Array<{ id: string; name: string; laps: number }>; on: boolean };
  missions?: { list: Array<{ id: string; name: string; minPlayers: number }>; running: string | null };
}

const NAME_KEY = 'blr-name';

function defaultName(): string {
  try {
    const saved = localStorage.getItem(NAME_KEY);
    if (saved) return saved;
  } catch {
    /* ignore */
  }
  return `Driver${100 + Math.floor(Math.random() * 900)}`;
}

/** The "play with friends" box: start a room, share the link, see who is here. */
export class CoopPanel {
  private readonly root = document.createElement('div');
  private nameValue = defaultName();
  private rttEl: HTMLElement | null = null;
  private readonly chip = document.createElement('button');
  private readonly body = document.createElement('div');
  private chipRtt: HTMLElement | null = null;

  /** Open or close the room box under the chip. */
  toggle(open = !this.root.classList.contains('open')): void {
    this.root.classList.toggle('open', open);
    if (!open && this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  constructor(private readonly actions: { start(): void; leave(): void; setSignal(on: boolean): void; startMission(id: string): void; abortMission(): void; setMap(id: string): void; shareTrack?(): void; editCopy?(): void; startRace(id: string, mode: 'class' | 'mixed'): void; abortRace(): void; openEditor?(): void }) {
    const css = document.createElement('style');
    css.textContent = `
      .coop{position:fixed;top:14px;right:14px;width:230px;font:13px/1.4 system-ui,sans-serif;color:#fff;display:flex;flex-direction:column;align-items:flex-end;gap:6px;z-index:12}
      .coop .chip{font:600 13px/1 system-ui,sans-serif;color:#fff;background:#10151cb8;border:1px solid #ffffff2a;border-radius:999px;padding:8px 12px;margin:0;cursor:pointer;backdrop-filter:blur(6px);display:flex;gap:8px;align-items:center}
      .coop .chip:hover{border-color:#ffd23f}
      .coop .chip .code{font:700 14px/1 ui-monospace,monospace;letter-spacing:.12em;margin:0}
      .coop .chip kbd{font:700 10px/1 ui-monospace,monospace;background:#ffffff26;border-radius:4px;padding:2px 4px;opacity:.8}
      .coop .body{width:100%;box-sizing:border-box;background:#10151cd9;border:1px solid #ffffff22;border-radius:12px;padding:10px 12px;text-shadow:none;backdrop-filter:blur(6px);display:none}
      .coop.open .body{display:block}
      .coop b{font-size:13px}
      .coop .code{font:700 26px/1 ui-monospace,monospace;letter-spacing:.18em;margin:4px 0 8px}
      .coop button{font:inherit;color:#fff;background:#3a7bd5;border:0;border-radius:8px;padding:6px 10px;cursor:pointer;margin:2px 4px 2px 0}
      .coop button.ghost{background:#ffffff1f}
      .coop input{font:inherit;width:100%;box-sizing:border-box;margin:6px 0;padding:5px 8px;border-radius:8px;border:1px solid #ffffff33;background:#0006;color:#fff}
      .coop ul{list-style:none;margin:6px 0;padding:0}
      .coop li{display:flex;align-items:center;gap:8px;padding:2px 0}
      .coop .dot{width:10px;height:10px;border-radius:50%}
      .coop .rtt{margin-left:auto;opacity:.7;font-size:12px}
      .coop .note{opacity:.75;font-size:12px}
      .coop .missions{margin:8px 0 2px;border-top:1px solid #ffffff22;padding-top:6px}
      .coop .missions b{display:block;margin-bottom:4px}
      .coop .missions button{display:block;width:100%;text-align:left}
      .coop .missions button:disabled{opacity:.45;cursor:default}
      .coop .races{margin:8px 0 2px;border-top:1px solid #ffffff22;padding-top:6px}
      .coop .races b{display:block;margin-bottom:4px}
      .coop .races .pair{display:flex;gap:4px}
      .coop .races .pair button{flex:1;font-size:12px;padding:5px 4px}
      .coop label.rule{display:flex;align-items:center;gap:8px;margin:8px 0 2px;cursor:pointer}
      .coop label.rule input{width:auto;margin:0}
    `;
    document.head.appendChild(css);
    this.root.className = 'coop';
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.chip.type = 'button';
    this.chip.className = 'chip';
    this.chip.addEventListener('click', () => this.toggle());
    this.body.className = 'body';
    this.root.append(this.chip, this.body);
    // Tab opens and closes it, like a scoreboard.
    addEventListener('keydown', (e) => {
      if (e.code !== 'Tab' || e.repeat || e.target instanceof HTMLInputElement || menuOpen()) return;
      e.preventDefault();
      this.toggle();
    });
    document.body.appendChild(this.root);
    this.render({ status: 'off', code: '', max: 4, players: [] });
  }

  get name(): string {
    return this.nameValue.trim().slice(0, 16) || 'Driver';
  }

  private saveName(v: string): void {
    this.nameValue = v;
    try {
      localStorage.setItem(NAME_KEY, this.name);
    } catch {
      /* ignore */
    }
  }

  /** Updates only the ping readout, so buttons and hover state are not rebuilt under the player's cursor. */
  setRtt(ms: number): void {
    if (this.rttEl) this.rttEl.textContent = ms ? `${ms} ms` : '';
    if (this.chipRtt) this.chipRtt.textContent = ms ? `${ms} ms` : '';
  }

  /** The chip: the room at a glance (code, drivers, ping), or the way to the options when alone. */
  private renderChip(s: PanelState): void {
    const parts: Array<string | HTMLElement> = [];
    const span = (text: string, cls = ''): HTMLElement => {
      const e = document.createElement('span');
      e.textContent = text;
      if (cls) e.className = cls;
      return e;
    };
    if (s.status === 'on') {
      parts.push(span(s.code, 'code'), span(`${s.players.length}/${s.max}`));
      const self = s.players.find((p) => p.self);
      this.chipRtt = span(self?.rtt ? `${self.rtt} ms` : '');
      this.chipRtt.style.opacity = '.7';
      parts.push(this.chipRtt);
    } else if (s.status === 'connecting' || s.status === 'reconnecting') parts.push(span(s.status === 'connecting' ? 'Connecting...' : 'Reconnecting...'));
    else parts.push(span(s.status === 'failed' ? 'Could not connect' : s.status === 'full' ? 'Room full' : 'Map and friends'));
    const k = document.createElement('kbd');
    k.textContent = 'Tab';
    parts.push(k);
    this.chip.replaceChildren(...parts);
    this.chip.title = s.status === 'on' ? 'The room: invite, map, missions, races (Tab)' : 'Change map, start a room (Tab)';
  }

  /** The radio range switch: shared with everyone in a room, local when playing alone. */
  private signalRow(s: PanelState): HTMLElement {
    const label = document.createElement('label');
    label.className = 'rule';
    label.title = 'Cars lose control far from the base station unless a Relay truck carries the signal';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!s.signal;
    box.addEventListener('change', () => this.actions.setSignal(box.checked));
    const text = document.createElement('span');
    text.textContent = 'Radio range (needs a Relay)';
    label.append(box, text);
    return label;
  }

  /** The map picker: a choice of places. In a room it changes the room's map for everyone. */
  private mapRow(s: PanelState): HTMLElement | null {
    if (!s.map || s.map.list.length < 2) return null;
    const label = document.createElement('label');
    label.className = 'rule';
    const text = document.createElement('span');
    text.textContent = 'Map';
    const sel = document.createElement('select');
    sel.style.cssText = 'flex:1;font:inherit;color:#fff;background:#0007;border:1px solid #fff3;border-radius:6px;padding:2px 4px';
    for (const m of s.map.list) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.name;
      o.selected = m.id === s.map.current;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => this.actions.setMap(sel.value));
    label.append(text, sel);
    // The buttons go on a row of their own that wraps, so none is pushed out of the panel.
    const buttons = document.createElement('div');
    buttons.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px';
    // Draw your own track: opens the editor in this window.
    if (this.actions.openEditor) {
      const draw = document.createElement('button');
      draw.type = 'button';
      draw.textContent = 'Draw';
      draw.title = 'Draw a track of your own';
      draw.style.cssText = 'font:inherit;color:#fff;background:#3a7bd5;border:0;border-radius:6px;padding:2px 8px;cursor:pointer';
      draw.addEventListener('click', () => this.actions.openEditor!());
      buttons.append(draw);
    }
    // Play the track they drew: alone it loads it, in a room it becomes the room's map for everyone.
    if (s.map.ownTrack && this.actions.shareTrack) {
      const mine = document.createElement('button');
      mine.type = 'button';
      mine.textContent = 'My track';
      mine.title = 'Play your drawn track (in a room, everyone plays it)';
      mine.style.cssText = 'font:inherit;color:#fff;background:#2f9e6b;border:0;border-radius:6px;padding:2px 8px;cursor:pointer';
      mine.addEventListener('click', () => this.actions.shareTrack!());
      buttons.append(mine);
    }
    // A track somebody else drew: open a copy of it in the editor.
    if (s.map.copyable && this.actions.editCopy) {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Edit copy';
      copy.title = 'Open a copy of this track in the editor';
      copy.style.cssText = 'font:inherit;color:#fff;background:#c9822b;border:0;border-radius:6px;padding:2px 8px;cursor:pointer';
      copy.addEventListener('click', () => this.actions.editCopy!());
      buttons.append(copy);
    }
    const row = document.createElement('div');
    row.append(label);
    if (buttons.childElementCount) row.append(buttons);
    return row;
  }

  render(s: PanelState): void {
    const root = this.body;
    root.replaceChildren();
    this.rttEl = null;
    this.chipRtt = null;
    this.renderChip(s);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      if (cls) n.className = cls;
      return n;
    };

    if (s.status === 'off' || s.status === 'failed' || s.status === 'full') {
      root.append(el('b', 'Play with friends'));
      if (s.status === 'full' || s.status === 'failed') this.toggle(true);
      if (s.status === 'full') root.append(el('div', 'That room is full (4 players).', 'note'));
      if (s.status === 'failed') root.append(el('div', 'Could not connect. Check your connection and try again.', 'note'));
      const input = el('input');
      input.value = this.nameValue;
      input.maxLength = 16;
      input.placeholder = 'Your name';
      input.addEventListener('input', () => this.saveName(input.value));
      const start = el('button', 'Start a room');
      start.addEventListener('click', () => this.actions.start());
      root.append(input, start);
      const mr = this.mapRow(s);
      if (mr) root.append(mr);
      if (s.map?.current === 'backyard' || !s.map) root.append(this.signalRow(s));
      return;
    }

    if (s.status === 'connecting' || s.status === 'reconnecting') {
      root.append(el('b', s.status === 'connecting' ? 'Connecting...' : 'Reconnecting...'));
      return;
    }

    root.append(el('b', 'Room code'), el('div', s.code, 'code'));
    const copy = el('button', 'Copy invite link');
    copy.addEventListener('click', () => {
      const link = `${location.origin}/?room=${s.code}`;
      void navigator.clipboard?.writeText(link).then(
        () => (copy.textContent = 'Copied!'),
        () => (copy.textContent = link),
      );
      window.setTimeout(() => (copy.textContent = 'Copy invite link'), 1800);
    });
    const leave = el('button', 'Leave', 'ghost');
    leave.addEventListener('click', () => this.actions.leave());
    root.append(copy, leave);

    const list = el('ul');
    for (const p of s.players) {
      const li = el('li');
      const dot = el('span', '', 'dot');
      dot.style.background = `#${CARS[p.role].color.toString(16).padStart(6, '0')}`;
      const rtt = el('span', p.self && p.rtt ? `${p.rtt} ms` : '', 'rtt');
      if (p.self) this.rttEl = rtt;
      li.append(dot, el('span', p.self ? `${p.name} (you)` : p.name), rtt);
      list.append(li);
    }
    root.append(list, el('div', `${s.players.length} of ${s.max} drivers`, 'note'));
    const mr2 = this.mapRow(s);
    if (mr2) root.append(mr2);
    if (s.map?.current === 'backyard' || !s.map) root.append(this.signalRow(s));
    if (s.missions) {
      const box = el('div', '', 'missions');
      box.append(el('b', 'Missions'));
      const running = s.missions.list.find((m) => m.id === s.missions!.running);
      if (running) {
        box.append(el('div', `Running: ${running.name}`, 'note'));
        const abort = el('button', 'End the mission', 'ghost');
        abort.addEventListener('click', () => this.actions.abortMission());
        box.append(abort);
      } else {
        for (const m of s.missions.list) {
          const need = s.players.length < m.minPlayers;
          const b = el('button', need ? `${m.name} (needs ${m.minPlayers} players)` : `Start: ${m.name}`);
          b.disabled = need;
          b.addEventListener('click', () => this.actions.startMission(m.id));
          box.append(b);
        }
      }
      root.append(box);
    }
    if (s.races && s.races.list.length) {
      const box = el('div', '', 'races');
      box.append(el('b', 'Races'));
      for (const r of s.races.list) {
        if (s.races.on) continue;
        box.append(el('div', `${r.name}, ${r.laps} laps`, 'note'));
        const pair = el('div', '', 'pair');
        const same = el('button', 'Same car');
        same.title = 'Everyone drives the same kind of car (press 1, 2 or 3)';
        same.addEventListener('click', () => this.actions.startRace(r.id, 'class'));
        const mixed = el('button', 'Mixed cars');
        mixed.title = 'Any cars; scored against each class';
        mixed.addEventListener('click', () => this.actions.startRace(r.id, 'mixed'));
        pair.append(same, mixed);
        box.append(pair);
      }
      if (s.races.on) {
        box.append(el('div', 'A race is on.', 'note'));
        const end = el('button', 'End the race', 'ghost');
        end.addEventListener('click', () => this.actions.abortRace());
        box.append(end);
      }
      root.append(box);
    }
    if (s.lag) root.append(el('div', `Simulated lag: ${s.lag} ms each way`, 'note'));
  }
}
