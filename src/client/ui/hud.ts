import { keyFor } from '../keymap-store';
import { SURFACE_NAMES } from '../../shared/surfaces';
import { CARS, type CarRole } from '../../shared/cars';
import type { Vehicle } from '../physics/vehicle';
import { speedText, type Units } from '../settings';

export class Hud {
  private readonly root = document.createElement('div');
  private readonly speed = document.createElement('div');
  private readonly info = document.createElement('div');
  private readonly banner = document.createElement('div');
  private readonly sound = document.createElement('div');
  private readonly prompt = document.createElement('div');
  private readonly toastEl = document.createElement('div');
  private readonly nitroBar = document.createElement('div');
  private readonly nitroFill = document.createElement('i');
  private readonly nitroLabel = document.createElement('div');
  private readonly gearBox = document.createElement('div');
  private readonly teamBox = document.createElement('div');
  private readonly stuckBox = document.createElement('div');
  private readonly holdBox = document.createElement('div');
  private teamKey = '';
  private readonly signalBox = document.createElement('div');
  private readonly signalBars: HTMLElement[] = [];
  private readonly signalText = document.createElement('span');
  private toastTimer = 0;
  /** Set while a teammate is flipping us back over, to replace the usual flipped message. */
  rescueText: string | null = null;
  private audioState = '';
  private infoText = '';

  /**
   * The in-game overlay, in fixed zones: the car (speed, nitro, signal, gear, which car, the ground) bottom left,
   * messages top centre, prompts bottom centre. `labels` names the cars when they are not the usual ones (the Moon's rovers).
   */
  /** Speed readout unit (Settings). */
  units: Units = 'kmh';
  private readonly fps = document.createElement('div');

  /** The small frames-per-second readout (Settings, Show FPS); null hides it. */
  setFps(n: number | null): void {
    this.fps.style.display = n === null ? 'none' : 'block';
    if (n !== null) this.fps.textContent = `${n} fps`;
  }

  constructor(private readonly labels?: Partial<Record<CarRole, string>>) {
    const css = document.createElement('style');
    css.textContent = `
      .hud{position:fixed;inset:0;pointer-events:none;font:14px/1.35 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000a}
      .hud .fps{position:absolute;top:58px;right:20px;font:600 12px/1 ui-monospace,monospace;opacity:.7;display:none}
      .hud .speed{position:relative;line-height:1;font-size:44px;font-weight:700}
      .hud .speed small{font-size:16px;font-weight:500;opacity:.85;margin-left:6px}
      .hud .info{position:relative;opacity:.9}
      .hud .banner{position:absolute;top:30%;left:50%;transform:translateX(-50%);font-size:26px;font-weight:700;text-align:center;display:none}
      .hud .cluster{position:absolute;left:20px;bottom:20px;display:flex;flex-direction:column;align-items:flex-start;gap:7px}
      .hud .info b{font-weight:700}
      .hud .info b::before{content:'';display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:var(--car,#fff);box-shadow:0 0 0 2px #0006}
      .hud .toast{position:absolute;top:16px;left:50%;transform:translateX(-50%) scale(.9);text-align:center;background:#10151ce6;border:2px solid #ffd23f;border-radius:16px;padding:12px 26px;opacity:0;transition:opacity .25s,transform .25s}
      .hud .toast.show{opacity:1;transform:translateX(-50%) scale(1)}
      .hud .toast b{display:block;font-size:24px;color:#ffd23f}
      .hud .toast span{font-size:14px;opacity:.9}
      .hud .nitro{position:relative;width:150px;height:10px;border-radius:999px;background:#0008;border:1px solid #fff4;overflow:hidden}
      .hud .nitro i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff7a1a,#ffd23f);transform-origin:left;transition:background .2s}
      .hud .nitro.low i{background:#e0412f}
      .hud .nitro.team i{background:linear-gradient(90deg,#2bb3ff,#7ef0d8)}
      .hud .nitro.team.run i{background:linear-gradient(90deg,#7ef0d8,#e6fff8)}
      .hud .signal{position:relative;display:none;align-items:flex-end;gap:8px;font-size:11px;font-weight:600;letter-spacing:.04em}
      .hud .signal .bars{display:flex;align-items:flex-end;gap:2px;height:18px}
      .hud .signal .bars i{display:block;width:5px;border-radius:1px;background:#fff3}
      .hud .signal .bars i.on{background:var(--sc,#6dff9e)}
      .hud .signal.weak{--sc:#ffc247}
      .hud .signal.lost{--sc:#ff5a4d}
      .hud .signal.lost .txt{animation:sigblink .8s steps(2) infinite}
      @keyframes sigblink{50%{opacity:.35}}
      .hud .gear{position:relative;display:none;font-size:11px;font-weight:700;letter-spacing:.05em;background:#000a;padding:3px 10px;border-radius:999px;border:1px solid #fff4}
      .hud .gear.low{border-color:#ffd23f;color:#ffd23f}
      .hud .hold{position:absolute;top:58%;left:50%;transform:translateX(-50%);font-size:16px;font-weight:700;text-align:center;background:#12202ae6;border:2px solid #7fc4ff;color:#d8eeff;border-radius:14px;padding:8px 18px;min-width:200px;overflow:hidden}
      .hud .hold i{position:absolute;left:0;bottom:0;height:5px;background:#7fc4ff;width:0}
      .hud .stuck{position:absolute;top:22%;left:50%;transform:translateX(-50%);display:none;font-size:20px;font-weight:700;text-align:center;background:#3b2412e6;border:2px solid #c9964f;color:#ffd9a0;border-radius:14px;padding:8px 20px;max-width:80vw}
      .hud .teamlinks{position:relative;display:none;flex-direction:column;gap:2px;font-size:11px;font-weight:600}
      .hud .teamlinks span{background:#000a;padding:2px 9px;border-radius:999px;border:1px solid #fff3;width:max-content}
      .hud .teamlinks span.weak{border-color:#ffc247;color:#ffc247}
      .hud .teamlinks span.lost{border-color:#ff5a4d;color:#ff5a4d;animation:sigblink .8s steps(2) infinite}
      .hud .nitrolabel{position:relative;font-size:11px;font-weight:600;letter-spacing:.04em;opacity:.9;display:none}
      .hud .nitro.run i{background:linear-gradient(90deg,#ffd23f,#fff3b0)}
      .hud .prompt{position:absolute;left:50%;bottom:70px;transform:translateX(-50%);font-size:15px;font-weight:600;background:#000a;padding:7px 16px;border-radius:999px;display:none}
      .hud .sound{position:absolute;left:50%;bottom:112px;transform:translateX(-50%);font-size:13px;opacity:.85;background:#0006;padding:5px 12px;border-radius:999px}
    `;
    document.head.appendChild(css);
    this.root.className = 'hud';
    this.speed.className = 'speed';
    this.info.className = 'info';
    this.banner.className = 'banner';
    this.sound.className = 'sound';
    this.prompt.className = 'prompt';
    this.toastEl.className = 'toast';
    this.nitroBar.className = 'nitro';
    this.nitroBar.title = 'Nitro (Shift)';
    this.nitroBar.append(this.nitroFill);
    this.nitroLabel.className = 'nitrolabel';
    this.gearBox.className = 'gear';
    this.teamBox.className = 'teamlinks';
    this.stuckBox.className = 'stuck';
    this.holdBox.className = 'hold';
    this.holdBox.style.display = 'none';
    this.signalBox.className = 'signal';
    const bars = document.createElement('span');
    bars.className = 'bars';
    [7, 11, 15, 19].forEach((h) => {
      const b = document.createElement('i');
      b.style.height = `${h}px`;
      bars.appendChild(b);
      this.signalBars.push(b);
    });
    this.signalText.className = 'txt';
    this.signalBox.append(bars, this.signalText);
    // The car, bottom left, as one stack: whatever is hidden leaves no gap.
    const cluster = document.createElement('div');
    cluster.className = 'cluster';
    cluster.append(this.teamBox, this.gearBox, this.signalBox, this.nitroLabel, this.nitroBar, this.info, this.speed);
    this.fps.className = 'fps';
    this.root.append(cluster, this.banner, this.sound, this.prompt, this.toastEl, this.stuckBox, this.holdBox, this.fps);
    document.body.appendChild(this.root);
  }

  /** A celebratory message for a few seconds. */
  toast(title: string, sub = '', ms = 4200): void {
    this.toastEl.replaceChildren();
    const b = document.createElement('b');
    b.textContent = title;
    const s = document.createElement('span');
    s.textContent = sub;
    this.toastEl.append(b, s);
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  /** Your teammates' radio links (empty hides it). Redraws only when something changed. */
  setTeamLinks(links: ReadonlyArray<{ name: string; strength: number; lost: boolean }>): void {
    const key = links.map((l) => `${l.name}:${l.lost ? 'x' : Math.round(l.strength * 20)}`).join('|');
    if (key === this.teamKey) return;
    this.teamKey = key;
    this.teamBox.style.display = links.length ? 'flex' : 'none';
    this.teamBox.replaceChildren(
      ...links.map((l) => {
        const el = document.createElement('span');
        el.className = l.lost ? 'lost' : l.strength < 0.5 ? 'weak' : '';
        el.textContent = l.lost ? `${l.name}: NO SIGNAL` : `${l.name}: ${Math.round(l.strength * 100)}%`;
        return el;
      }),
    );
  }

  /** The ring while R is held for the respawn, 0 to 1; 0 hides it. */
  setRespawnHold(p: number): void {
    this.holdBox.style.display = p > 0 ? 'block' : 'none';
    if (p > 0) {
      this.holdBox.replaceChildren(`Hold ${keyFor('reset')}: restart the map`);
      const bar = document.createElement('i');
      bar.style.width = `${Math.round(p * 100)}%`;
      this.holdBox.append(bar);
    }
  }

  /** The mud trap's message (sinking, stuck), or null to hide it. */
  setStuck(text: string | null): void {
    this.stuckBox.style.display = text ? 'block' : 'none';
    if (text) this.stuckBox.textContent = text;
  }

  /** The gear badge: null hides it (the Scout has no low range). */
  setGear(text: string | null, low = false): void {
    this.gearBox.style.display = text ? 'block' : 'none';
    if (text) {
      this.gearBox.textContent = text;
      this.gearBox.classList.toggle('low', low);
    }
  }

  /** A contextual action hint near the bottom of the screen, or hidden when null. */
  setPrompt(text: string | null): void {
    this.prompt.style.display = text ? 'block' : 'none';
    if (text) this.prompt.textContent = text;
  }

  /**
   * In a room the nitro bar is the TEAM battery: tinted blue-green and labelled, with how many cars are
   * draining it right now. Pass null when playing alone (the personal tank).
   */
  setTeamBattery(boosters: number | null): void {
    const team = boosters !== null;
    this.nitroBar.classList.toggle('team', team);
    this.nitroBar.title = team ? 'Team battery, shared by everyone in the room (Shift to boost)' : 'Nitro (Shift)';
    this.nitroLabel.style.display = team ? 'block' : 'none';
    if (team) this.nitroLabel.textContent = boosters > 0 ? `TEAM BATTERY · ${boosters} boosting` : 'TEAM BATTERY';
  }

  /**
   * The radio link, shown only while the room's radio range is on (pass null otherwise). Four bars for
   * strength, green when good, amber when the controls lag, red and blinking when cut off.
   */
  setSignal(s: { strength: number; quality: 'good' | 'weak' | 'lost'; lag: number } | null): void {
    this.signalBox.style.display = s ? 'flex' : 'none';
    if (!s) return;
    this.signalBox.classList.toggle('weak', s.quality === 'weak');
    this.signalBox.classList.toggle('lost', s.quality === 'lost');
    const filled = s.quality === 'lost' ? 0 : Math.max(1, Math.ceil(s.strength * 4 - 1e-9));
    this.signalBars.forEach((b, i) => b.classList.toggle('on', i < filled));
    this.signalText.textContent =
      s.quality === 'lost' ? 'NO SIGNAL: the car cannot drive. Bring a Relay closer, or get towed by the Hauler' : s.quality === 'weak' ? `SIGNAL WEAK: controls lag ${Math.round(s.lag * 1000)} ms` : 'SIGNAL';
  }

  /** Shows a hint until the browser lets audio start, and a note when muted. */
  setAudio(state: 'locked' | 'on' | 'muted'): void {
    if (state === this.audioState) return;
    this.audioState = state;
    this.sound.style.display = state === 'on' ? 'none' : 'block';
    this.sound.textContent = state === 'locked' ? 'Press any key to turn on sound' : `Sound off (${keyFor('mute')} to turn on)`;
  }

  update(v: Vehicle, role: CarRole): void {
    // Toy-scale numbers: show units/s * 3.6 so top speeds read like km/h.
    const sp = speedText(v.speed, this.units);
    this.speed.innerHTML = `${sp.value}<small>${sp.unit}</small>`;
    // Which car you are in and the ground under it: the four car buttons used to say the first.
    const car = this.labels?.[role] ?? CARS[role].label;
    const info = `${car}|${SURFACE_NAMES[v.surface]}${v.grounded === 0 ? ' (airborne)' : ''}`;
    if (info !== this.infoText) {
      this.infoText = info;
      const [name, ground] = info.split('|');
      const b = document.createElement('b');
      b.textContent = name!;
      this.info.replaceChildren(b, ` · ${ground}`);
      this.info.style.setProperty('--car', `#${CARS[role].color.toString(16).padStart(6, '0')}`);
    }
    this.nitroFill.style.transform = `scaleX(${v.nitro.level.toFixed(3)})`;
    this.nitroBar.classList.toggle('run', v.nitro.active);
    this.nitroBar.classList.toggle('low', v.nitro.level < 0.2);
    if (v.isFlipped) {
      this.banner.style.display = 'block';
      this.banner.textContent = this.rescueText ?? `Flipped. Tap ${keyFor('reset')}, or a teammate who drives up to you can roll you back over`;
    } else {
      this.banner.style.display = 'none';
    }
  }
}
