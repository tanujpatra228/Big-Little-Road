import { roomLink } from '../share-links';
import { menuOpen } from './menu-style';
import { CARS, type CarRole } from '../../shared/cars';
import type { NetStatus } from '../net/room-client';
import type { LobbyInfo, LobbyPlan } from '../../shared/net/protocol';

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
  /** A crew room in this tab: the missions alone, with parked crew cars. No code, no link. */
  crew?: boolean;
  /** What a room in this tab is called when it is not the crew (a solo race against rivals). */
  solo?: string;
  /** The maps on offer and the one this player is on. */
  map?: { list: Array<{ id: string; name: string }>; current: string; /** The player has a drawn track of their own that they could play or put in the room. */ ownTrack?: boolean; /** The map is a drawn track from a link or a room, which can be opened in the editor as a copy. */ copyable?: boolean };
  /** The race courses on this map, for the host's plan. */
  races?: { list: Array<{ id: string; name: string; laps: number }> };
  /** The missions on this map, for the host's plan. */
  missions?: { list: Array<{ id: string; name: string; minPlayers: number }> };
  /** How the room stands: host, lobby or playing, the plan and who is ready. */
  lobby?: LobbyInfo;
  /** A line about the last race, shown in the lobby once it is over. */
  lastRace?: string;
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
/** "Race: Proving Loop, mixed cars", for the lobby and the chip. */
export function planLabel(plan: LobbyPlan, s: Pick<PanelState, 'races' | 'missions'>): string {
  if (plan.kind === 'free') return 'Free roam';
  if (plan.kind === 'race') return `Race: ${s.races?.list.find((r) => r.id === plan.id)?.name ?? plan.id}, ${plan.mode === 'class' ? 'same car' : 'mixed cars'}`;
  return `Mission: ${s.missions?.list.find((m) => m.id === plan.id)?.name ?? plan.id}`;
}

const planKey = (p: LobbyPlan): string => (p.kind === 'free' ? 'free' : p.kind === 'race' ? `race:${p.id}:${p.mode}` : `mission:${p.id}`);

export interface CoopActions {
  start(): void;
  leave(): void;
  setSignal(on: boolean): void;
  setMap(id: string): void;
  shareTrack?(): void;
  editCopy?(): void;
  openEditor?(): void;
  /** The host picks what the room plays next. */
  setPlan(plan: LobbyPlan): void;
  ready(on: boolean): void;
  /** The host's Start. */
  go(): void;
  /** The host calls everyone back to the lobby. */
  back(): void;
}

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

  constructor(private readonly actions: CoopActions) {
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
      .coop.inroom{width:236px;font-size:12px}
      .coop.inroom .body{background:#10151cb3;padding:8px 10px;border-radius:10px}
      .coop .head{display:flex;align-items:center;gap:6px}
      .coop .head .code{font-size:16px;letter-spacing:.14em;margin:0;flex:1}
      .coop .head button{font-size:11px;padding:3px 7px;margin:0;border-radius:6px}
      .coop.inroom ul{margin:5px 0 0}
      .coop.inroom li{padding:1px 0;gap:6px}
      .coop.inroom li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .coop.inroom li .nm.me{font-weight:700}
      .coop .tag,.coop .rtt{white-space:nowrap}
      .coop.inroom li .rtt{margin-left:0;min-width:34px;text-align:right}
      .coop .sect{margin:6px 0 0;border-top:1px solid #ffffff1a;padding-top:5px}
      .coop .sect>b{display:block;margin-bottom:3px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;opacity:.6}
      .coop.inroom label.rule{margin:4px 0 0}
      .coop.inroom .rtt{font-size:11px}
      /* Out of the way while you drive: faint until the pointer or the keyboard comes to it. */
      .coop .chip,.coop .body{transition:opacity .4s}
      .coop.driving:not(:hover):not(:focus-within) .body{opacity:.3}
      .coop.driving:not(:hover):not(:focus-within) .chip{opacity:.45}
      .coop.live:not(.open) .chip{padding:5px 9px;font-size:11px;background:#10151c80;border-color:#ffffff18;opacity:.7}
      .coop.live:not(.open) .chip .code{font-size:11px}
      .coop.live:not(.open):hover .chip{opacity:1}
      .coop .tag{font-size:11px;border-radius:999px;padding:1px 7px;background:#ffffff1f;margin-left:auto}
      .coop .tag.host{background:#ffd23f;color:#1b1b1b;font-weight:700}
      .coop .tag.ready{background:#2f9e6b}
      .coop .tag.wait{opacity:.6}
      .coop select.plan{width:100%;font:inherit;color:#fff;background:#0007;border:1px solid #fff3;border-radius:6px;padding:4px}
      .coop .plan-now{font-weight:600}
      .coop .go{display:block;width:100%;margin:6px 0 2px;padding:7px 10px;font-weight:700;font-size:13px;background:#2f9e6b}
      .coop .go.off{background:#3a7bd5}
      .coop .go:disabled{opacity:.5;cursor:default}
      .coop .last{margin-top:6px;font-size:12px;opacity:.85}
      .coop label.rule{display:flex;align-items:center;gap:8px;margin:8px 0 2px;cursor:pointer}
      .coop label.rule input{width:auto;margin:0}
    `;
    document.head.appendChild(css);
    this.root.className = 'coop';
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    // A mouse click or a pick from a list hands the keys back to the car, so W drives instead of pressing the button again.
    this.root.addEventListener('click', (e) => {
      if (e.detail > 0 && e.target instanceof HTMLButtonElement) e.target.blur();
    });
    this.root.addEventListener('change', (e) => {
      if (e.target instanceof HTMLSelectElement) e.target.blur();
    });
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

  /** Fades the box and chip while the car is moving, so it does not pull the eye; hovering brings it back. */
  setDriving(on: boolean): void {
    if (on !== this.root.classList.contains('driving')) this.root.classList.toggle('driving', on);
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
      if (s.crew) parts.push(span(s.solo ?? 'Your crew'));
      else parts.push(span(s.code, 'code'), span(`${s.players.length}/${s.max}`));
      if (s.lobby?.session === 'lobby' && !s.solo) parts.push(span('Lobby'));
      if (s.lobby?.session === 'lobby') {
        const self = s.players.find((p) => p.self);
        this.chipRtt = span(self?.rtt ? `${self.rtt} ms` : '');
        this.chipRtt.style.opacity = '.7';
        parts.push(this.chipRtt);
      }
    } else if (s.status === 'connecting' || s.status === 'reconnecting') parts.push(span(s.status === 'connecting' ? 'Connecting...' : 'Reconnecting...'));
    else parts.push(span(s.status === 'failed' ? 'Could not connect' : s.status === 'full' ? 'Room full' : 'Map and friends'));
    const k = document.createElement('kbd');
    k.textContent = 'Tab';
    parts.push(k);
    this.chip.replaceChildren(...parts);
    this.chip.title = s.status === 'on' ? 'The lobby: invite, players, map and what to play (Tab)' : 'Change map, start a room (Tab)';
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
    this.root.classList.remove('lobby', 'inroom', 'live');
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

    const lobby = s.lobby ?? { host: null, session: 'live' as const, plan: { kind: 'free' } as LobbyPlan, ready: [] };
    const selfId = s.players.find((p) => p.self)?.id ?? '';
    const isHost = lobby.host === selfId;
    const hostName = s.players.find((p) => p.id === lobby.host)?.name ?? 'the host';
    const inLobby = lobby.session === 'lobby';
    this.root.classList.toggle('lobby', inLobby);
    this.root.classList.add('inroom');
    this.root.classList.toggle('live', !inLobby);

    const head = el('div', '', 'head');
    const copy = el('button', 'Copy link');
    copy.title = 'Copy the invite link';
    copy.addEventListener('click', () => {
      const link = roomLink(s.code);
      void navigator.clipboard?.writeText(link).then(
        () => (copy.textContent = 'Copied!'),
        () => (copy.textContent = link),
      );
      window.setTimeout(() => (copy.textContent = 'Copy link'), 1800);
    });
    const leave = el('button', 'Leave', 'ghost');
    leave.addEventListener('click', () => this.actions.leave());
    if (s.crew) head.append(el('div', s.solo ?? 'Your crew', 'code'), leave);
    else head.append(el('div', s.code, 'code'), copy, leave);
    root.append(head);

    // Players: the host wears the crown; in the lobby everyone else shows ready or not.
    const list = el('ul');
    for (const p of s.players) {
      const li = el('li');
      const dot = el('span', '', 'dot');
      dot.style.background = `#${CARS[p.role].color.toString(16).padStart(6, '0')}`;
      const nm = el('span', p.name, p.self ? 'nm me' : 'nm');
      if (p.self) nm.title = 'You';
      li.append(dot, nm);
      const rtt = el('span', p.self && p.rtt ? `${p.rtt} ms` : '', 'rtt');
      if (p.self) this.rttEl = rtt;
      if (p.id === lobby.host) li.append(el('span', 'Host', 'tag host'));
      else if (inLobby) li.append(lobby.ready.includes(p.id) ? el('span', 'Ready', 'tag ready') : el('span', 'Not ready', 'tag wait'));
      li.append(rtt);
      list.append(li);
    }
    root.append(list);

    // The place and the rules: the host changes them, everyone sees them.
    const where = el('div', '', 'sect');
    if (isHost) {
      const mr2 = this.mapRow(s);
      if (mr2) where.append(mr2);
      if (s.map?.current === 'backyard' || !s.map) where.append(this.signalRow(s));
    } else {
      where.append(el('b', 'Map'));
      const name = s.map?.list.find((m) => m.id === s.map!.current)?.name ?? '';
      where.append(el('div', name, 'plan-now'));
      if (s.map?.current === 'backyard' && s.signal) where.append(el('div', 'Radio range is on: stay near the base or a Relay.', 'note'));
      if (s.map?.copyable && this.actions.editCopy) {
        const copyT = el('button', 'Edit a copy', 'ghost');
        copyT.addEventListener('click', () => this.actions.editCopy!());
        where.append(copyT);
      }
    }
    root.append(where);

    // What the room plays: the host picks; Start when everyone is ready.
    const what = el('div', '', 'sect');
    what.append(el('b', inLobby ? 'Next up' : 'Playing'));
    const plans: LobbyPlan[] = [{ kind: 'free' }];
    for (const r of s.races?.list ?? []) plans.push({ kind: 'race', id: r.id, mode: 'class' }, { kind: 'race', id: r.id, mode: 'mixed' });
    for (const m of s.missions?.list ?? []) plans.push({ kind: 'mission', id: m.id });
    if (isHost && inLobby && plans.length > 1) {
      const sel = el('select', '', 'plan');
      for (const p of plans) {
        const o = el('option', planLabel(p, s));
        o.value = planKey(p);
        o.selected = planKey(p) === planKey(lobby.plan);
        const need = p.kind === 'mission' ? s.missions!.list.find((m) => m.id === p.id)!.minPlayers : 0;
        if (need > s.players.length) o.textContent += ` (needs ${need})`;
        sel.append(o);
      }
      sel.addEventListener('change', () => {
        const p = plans.find((x) => planKey(x) === sel.value);
        if (p) this.actions.setPlan(p);
      });
      what.append(sel);
    } else what.append(el('div', planLabel(lobby.plan, s), 'plan-now'));

    if (inLobby) {
      const others = s.players.filter((p) => p.id !== lobby.host);
      const waiting = others.filter((p) => !lobby.ready.includes(p.id));
      if (isHost) {
        const go = el('button', waiting.length ? `Waiting for ${waiting.map((p) => p.name).join(', ')}` : 'Start', 'go');
        go.disabled = waiting.length > 0;
        go.title = others.length ? `${others.length - waiting.length} of ${others.length} ready` : 'You are on your own: start whenever you like';
        go.addEventListener('click', () => this.actions.go());
        what.append(go);
        if (others.length) what.append(el('div', `${others.length - waiting.length} of ${others.length} ready`, 'note'));
      } else {
        const me = lobby.ready.includes(selfId);
        const ready = el('button', me ? 'Ready! (click to undo)' : 'Ready', me ? 'go off' : 'go');
        ready.addEventListener('click', () => this.actions.ready(!me));
        what.append(ready, el('div', `${hostName} starts when everyone is ready.`, 'note'));
      }
      if (s.lastRace) what.append(el('div', s.lastRace, 'last'));
    } else if (isHost) {
      const back = el('button', 'Back to the lobby', 'ghost');
      back.title = 'Ends the race or mission for everyone';
      back.addEventListener('click', () => this.actions.back());
      what.append(back);
    }
    root.append(what);
    if (s.lag) root.append(el('div', `Simulated lag: ${s.lag} ms each way`, 'note'));
  }
}
