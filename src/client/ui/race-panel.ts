import type { RaceView } from '../game/race';
import { CARS } from '../../shared/cars';
import { fleetCars, fleetOf } from '../../shared/fleets';
import { mapById } from '../../shared/maps';
import { isSprint } from '../../shared/races';

/** m:ss.t */
export const fmtTime = (ms: number): string => {
  const t = Math.max(0, Math.round(ms / 100));
  const m = Math.floor(t / 600);
  const s = Math.floor((t % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`;
};

const ordinal = (n: number): string => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

/**
 * The race on screen: the lights and countdown, the clock with your lap and place, a standings board,
 * and, when the race is over, a results card (with the class-adjusted score in a mixed race).
 */
export class RacePanel {
  private readonly root = document.createElement('div');
  private readonly count = document.createElement('div');
  private readonly clock = document.createElement('div');
  private readonly lap = document.createElement('div');
  private readonly board = document.createElement('div');
  private readonly card = document.createElement('div');
  private boardSig = '';
  private cardSig = '';

  /** Buttons for the results card in place of "Close results" (a solo race: race again, easier, harder). */
  actions: (() => Array<{ label: string; go: () => void }>) | null = null;

  constructor(private readonly onClose: () => void) {
    const css = document.createElement('style');
    css.textContent = `
      .race{position:fixed;left:14px;top:14px;width:250px;z-index:25;background:#10151cd9;color:#fff;border:1px solid #fff2;border-radius:10px;padding:10px 12px;font:13px/1.4 system-ui,sans-serif;display:none;pointer-events:none}
      .race.on{display:block}
      .race .big{font:700 22px/1.1 system-ui,sans-serif}
      .race .clock{font:600 20px ui-monospace,Menlo,Consolas,monospace;margin:2px 0}
      .race .sub{opacity:.75;font-size:12px}
      .race .row{display:flex;gap:6px;align-items:baseline;margin:2px 0}
      .race .row.you{color:#ffd23f;font-weight:700}
      .race .row .p{width:22px;opacity:.7}
      .race .row .n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .race .row .l{opacity:.7;font:12px ui-monospace,monospace}
      .racecount{position:fixed;left:50%;top:26%;transform:translateX(-50%);z-index:36;font:800 120px/1 system-ui,sans-serif;color:#fff;text-shadow:0 4px 24px #000a;opacity:0;pointer-events:none;transition:opacity .15s}
      .racecount.on{opacity:1}
      .racecount.go{color:#6dff9e}
      .raceresult{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:37;background:#10151cf5;color:#fff;border:2px solid #ffd23f;border-radius:16px;padding:16px 24px;font:14px/1.5 system-ui,sans-serif;display:none;min-width:360px}
      .raceresult.on{display:block}
      .raceresult h3{margin:0 0 8px;font-size:20px;color:#ffd23f;text-align:center}
      .raceresult table{border-collapse:collapse;width:100%}
      .raceresult th{font-weight:600;opacity:.6;text-align:right;font-size:12px;padding:2px 6px}
      .raceresult td{padding:3px 6px;text-align:right;font-variant-numeric:tabular-nums}
      .raceresult th:nth-child(2),.raceresult td:nth-child(2){text-align:left}
      .raceresult tr.you td{color:#ffd23f;font-weight:700}
      .raceresult button{font:inherit;color:#fff;background:#3a7bd5;border:0;border-radius:8px;padding:6px 14px;cursor:pointer;margin:10px 0 0}
      .raceresult .note{opacity:.65;font-size:12px;margin-top:6px}
    `;
    document.head.appendChild(css);
    this.root.className = 'race';
    this.count.className = 'racecount';
    this.card.className = 'raceresult';
    this.clock.className = 'clock';
    this.lap.className = 'big';
    this.root.append(this.lap, this.clock, this.board);
    document.body.append(this.root, this.count, this.card);
    this.card.addEventListener('keydown', (e) => e.stopPropagation());
  }

  update(view: RaceView | null): void {
    if (!view) {
      this.root.classList.remove('on');
      this.count.classList.remove('on');
      this.card.classList.remove('on');
      this.boardSig = this.cardSig = '';
      return;
    }
    // A solo race (it has its own buttons) shows the results the moment you cross the line; rivals still out there fill in live.
    const over = view.phase === 'finished' || (!!this.actions && !!view.me?.finished);
    this.root.classList.toggle('on', !over);
    // The lights.
    const c = view.count;
    this.count.classList.toggle('on', c !== null && !over);
    this.count.classList.toggle('go', c === 0);
    this.count.textContent = c === null ? '' : c === 0 ? 'GO!' : c > 3 ? 'Ready' : String(c);
    if (c !== null && c > 3) this.count.style.fontSize = '64px';
    else this.count.style.fontSize = '120px';

    const me = view.me;
    this.lap.textContent = isSprint(view.def) ? `${view.def.name}${me?.finished ? ' (done)' : ''}` : me ? `Lap ${me.finished ? view.def.laps : me.lap} / ${view.def.laps}${me.finished ? ' (done)' : ''}` : `${view.def.name}`;
    this.clock.textContent = `${fmtTime(view.clockMs)}${me && me.penaltyMs ? `  +${(me.penaltyMs / 1000).toFixed(0)} s` : ''}`;
    const sig = view.rows.map((r) => `${r.id}:${r.place}:${r.lap}:${r.finished ? 1 : 0}:${r.role}`).join('|') + (me ? `:${me.lapMs ?? ''}:${me.bestMs ?? ''}:${me.carChange ?? 'x'}` : '');
    if (sig !== this.boardSig) {
      this.boardSig = sig;
      this.board.replaceChildren();
      for (const r of view.rows) {
        const row = document.createElement('div');
        row.className = r.you ? 'row you' : 'row';
        const p = document.createElement('span');
        p.className = 'p';
        p.textContent = ordinal(r.place);
        const n = document.createElement('span');
        n.className = 'n';
        n.textContent = r.name;
        const l = document.createElement('span');
        l.className = 'l';
        l.textContent = r.finished ? 'done' : isSprint(view.def) ? 'racing' : `L${r.lap}`;
        row.append(p, n, l);
        this.board.append(row);
      }
      if (me) {
        const note = document.createElement('div');
        note.className = 'sub';
        note.textContent = `${me.lapMs !== null ? `Last ${fmtTime(me.lapMs)}` : 'No lap yet'}${me.bestMs !== null ? `   Best ${fmtTime(me.bestMs)}` : ''}   R: back to the last gate (+5 s)${me.carChange === null ? '' : me.carChange === 0 ? '   1 2 3: change car (ready)' : `   car change in ${me.carChange} s`}`;
        this.board.append(note);
      }
    }
    this.renderResults(view, over);
  }

  private renderResults(view: RaceView, over: boolean): void {
    this.card.classList.toggle('on', over);
    if (!over) {
      this.cardSig = '';
      return;
    }
    const sig = view.rows.map((r) => `${r.id}:${r.place}:${r.lap}:${r.totalMs}:${r.bestMs}:${r.penaltyMs}`).join('|') + view.phase;
    if (sig === this.cardSig) return;
    const first = this.cardSig === '';
    this.cardSig = sig;
    this.card.replaceChildren();
    const h = document.createElement('h3');
    h.textContent = `${view.def.name}: results`;
    const table = document.createElement('table');
    const head = document.createElement('tr');
    const cols = view.mode === 'mixed' ? ['', 'Driver', 'Car', 'Time', 'Best lap', 'Score'] : ['', 'Driver', 'Time', 'Best lap', 'Resets'];
    for (const c of cols) {
      const th = document.createElement('th');
      th.textContent = c;
      head.append(th);
    }
    table.append(head);
    for (const r of view.rows) {
      const tr = document.createElement('tr');
      if (r.you) tr.className = 'you';
      const cells = [
        ordinal(r.place),
        r.name,
        ...(view.mode === 'mixed' ? [fleetCars(fleetOf(mapById(view.def.map)))[r.role].label.split(' (')[0]!] : []),
        r.totalMs !== null ? fmtTime(r.totalMs) : view.phase === 'finished' ? 'did not finish' : isSprint(view.def) ? 'still racing' : `on lap ${r.lap} / ${view.def.laps}`,
        r.bestMs !== null ? fmtTime(r.bestMs) : '-',
        view.mode === 'mixed' ? (r.scoreMs !== null ? fmtTime(r.scoreMs) : '-') : r.penaltyMs ? `${r.penaltyMs / 5000}` : '0',
      ];
      for (const c of cells) {
        const td = document.createElement('td');
        td.textContent = c;
        tr.append(td);
      }
      table.append(tr);
    }
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = view.mode === 'mixed' ? 'Mixed race: the score is time scaled to each car class, so every class races its own pace. Resets add 5 s each.' : 'Resets add 5 s each.';
    const buttons = (this.actions?.() ?? [{ label: 'Close results', go: () => this.onClose() }]).map((a, i) => {
      const b = document.createElement('button');
      b.textContent = a.label;
      if (i > 0) b.style.cssText = 'margin-left:8px;background:#ffffff22';
      b.addEventListener('click', () => a.go());
      return b;
    });
    this.card.append(h, table, note, ...buttons);
    // Rivals still out there update the card as they cross the line; only its first showing takes the focus.
    if (first) buttons[0]?.focus();
  }
}
