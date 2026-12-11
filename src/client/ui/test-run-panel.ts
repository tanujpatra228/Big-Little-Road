import { fmtDelta } from '../../shared/ghost';
import { clock } from '../../shared/test-run';

export interface TestRunView {
  /** "Test run" on your own track, "Time trial" on one from a friend. */
  label: string;
  state: 'ready' | 'running' | 'done';
  /** Time on the clock, ms. */
  ms: number;
  taken: number;
  total: number;
  /** The best finished time on this track, ms, if there is one. */
  best: number | null;
  /** Whether finishing it proves a track you drew (so it can be shared). */
  proves: boolean;
  /** The last gate's time against the ghost, ms (negative: ahead), while it is worth showing. */
  split?: number | null;
  /** The ghost's time, ms, when a ghost is out on the track. */
  ghost?: number | null;
}

/** The little box on a drawn track: put the car on the grid, drive one lap, see the time. */
export class TestRunPanel {
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly line = document.createElement('div');
  private readonly time = document.createElement('span');
  private readonly split = document.createElement('span');
  private readonly hint = document.createElement('div');
  private readonly button = document.createElement('button');
  private lastKey = '';

  /** `edit` puts an "Edit track" (or "Edit a copy") button beside the restart: straight back to the editor. */
  constructor(onStart: () => void, edit: { label: string; go: () => void } | null = null) {
    this.root.style.cssText = 'position:fixed;left:14px;top:14px;width:250px;z-index:25;background:#10151cd9;color:#fff;border:1px solid #fff2;border-radius:10px;padding:10px 12px;font:13px/1.4 system-ui,sans-serif;display:none';
    this.title.style.cssText = 'font-weight:700;margin-bottom:2px';
    this.line.style.cssText = 'font-size:22px;font-variant-numeric:tabular-nums';
    this.split.style.cssText = 'font-size:16px;font-weight:700;margin-left:10px;padding:1px 6px;border-radius:5px';
    this.line.append(this.time, this.split);
    this.hint.style.cssText = 'opacity:.75;margin:2px 0 6px';
    this.button.type = 'button';
    this.button.style.cssText = 'font:inherit;color:#fff;background:#2f9e6b;border:0;border-radius:6px;padding:4px 10px;cursor:pointer';
    this.button.addEventListener('click', onStart);
    this.root.append(this.title, this.line, this.hint, this.button);
    if (edit) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = edit.label;
      b.title = 'Back to the editor with this track';
      b.style.cssText = 'font:inherit;color:#fff;background:#ffffff26;border:0;border-radius:6px;padding:4px 10px;cursor:pointer;margin-left:6px';
      b.addEventListener('click', edit.go);
      this.root.appendChild(b);
    }
    document.body.appendChild(this.root);
  }

  /** Pass null to hide it (a race is on, or there is no drawn track). */
  update(v: TestRunView | null): void {
    if (!v) {
      if (this.root.style.display !== 'none') this.root.style.display = 'none';
      this.lastKey = '';
      return;
    }
    const key = `${v.state}|${Math.floor(v.ms / 100)}|${v.taken}|${v.best}|${v.split ?? ''}|${v.ghost ?? ''}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.root.style.display = 'block';
    this.title.textContent = v.label;
    this.time.textContent = v.state === 'ready' && v.ms === 0 ? '0:00.0' : clock(v.ms);
    const split = v.split ?? null;
    this.split.textContent = split === null ? '' : fmtDelta(split);
    this.split.style.display = split === null ? 'none' : 'inline-block';
    this.split.style.background = split !== null && split <= 0 ? '#2f9e6bcc' : '#d0453acc';
    if (v.state === 'ready') {
      this.hint.textContent = v.ghost != null ? `Race your ghost (${clock(v.ghost)}). Drive off to start the clock.` : v.best !== null ? `Best ${clock(v.best)}. Drive off to start the clock.` : v.proves ? 'Drive once round it to prove it can be finished, then you can share it.' : 'Drive once round it for a time.';
      this.button.textContent = 'Back to the start';
    } else if (v.state === 'running') {
      this.hint.textContent = `Gate ${v.taken} of ${v.total}${v.best !== null ? `. Best ${clock(v.best)}` : ''}`;
      this.button.textContent = 'Start again';
    } else {
      this.hint.textContent = v.proves ? 'Finished. This track can be shared.' : 'Finished.';
      this.button.textContent = 'Run it again';
    }
  }
}
