import { clock } from '../../shared/test-run';

export interface ValidatedView {
  /** The lap just driven, ms. */
  ms: number;
  /** True the first time this exact track was finished: the track has just been validated. */
  first: boolean;
  /** Your best on this track, ms. */
  best: number;
}

/**
 * The prompt after you finish a lap of your own drawn track: the track is validated, it can be shared, and two ways
 * on: back to the editor, or save and leave for My tracks (the track is saved as you draw, so that is just leaving).
 * Escape or a click outside closes it, to keep driving.
 */
export class ValidatedPrompt {
  private readonly back = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly body = document.createElement('p');
  private readonly time = document.createElement('div');

  constructor(onEdit: () => void, onExit: () => void) {
    const b = this.back;
    b.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:#05080ca6;font:15px/1.45 system-ui,sans-serif';
    const card = document.createElement('div');
    card.setAttribute('role', 'dialog');
    card.style.cssText = 'width:min(440px,90vw);background:#141b24;color:#fff;border:1px solid #57d36b88;border-radius:16px;padding:22px 24px;box-shadow:0 20px 60px #000a;text-align:center';
    this.title.style.cssText = 'margin:0 0 6px;font-size:24px;color:#8be59b';
    this.time.style.cssText = 'font-size:34px;font-weight:700;font-variant-numeric:tabular-nums;margin:4px 0';
    this.body.style.cssText = 'margin:6px 0 16px;opacity:.85';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
    const mk = (text: string, bg: string, go: () => void): HTMLButtonElement => {
      const x = document.createElement('button');
      x.type = 'button';
      x.textContent = text;
      x.style.cssText = `font:inherit;font-weight:700;color:#fff;background:${bg};border:0;border-radius:10px;padding:10px 18px;cursor:pointer`;
      x.addEventListener('click', go);
      return x;
    };
    row.append(mk('Back to edit', '#3a4656', onEdit), mk('Save and exit', '#2f9e6b', onExit));
    card.append(this.title, this.time, this.body, row);
    b.appendChild(card);
    b.addEventListener('pointerdown', (e) => {
      if (e.target === b) this.hide();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.visible) this.hide();
    });
    document.body.appendChild(b);
  }

  get visible(): boolean {
    return this.back.style.display !== 'none';
  }

  show(v: ValidatedView): void {
    this.title.textContent = v.first ? 'Track validated!' : 'Lap done';
    this.time.textContent = clock(v.ms);
    this.body.textContent = v.first
      ? 'You drove the whole track, so it works. Now you can share it and play it later with your friends.'
      : `Your best is ${clock(v.best)}. This track is still ready to share and play with friends.`;
    this.back.style.display = 'flex';
  }

  hide(): void {
    this.back.style.display = 'none';
  }
}
