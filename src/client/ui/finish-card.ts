/** One way on from a finished lap: its label, and what it does. The first is the main one (and takes the focus). */
export interface FinishAction {
  label: string;
  go: () => void;
}

export interface FinishView {
  title: string;
  /** The time, big. */
  time: string;
  /** A small badge beside the time: the gap to the ghost, say. Green when `good`. */
  badge?: { text: string; good: boolean } | null;
  body: string;
  actions: FinishAction[];
}

/**
 * The card at the end of a time trial: the time, how it went, and the ways on (run it again, another car, another
 * map). Escape or a click outside closes it, to keep driving round.
 */
export class FinishCard {
  private readonly back = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly time = document.createElement('div');
  private readonly badge = document.createElement('span');
  private readonly body = document.createElement('p');
  private readonly row = document.createElement('div');

  constructor() {
    const b = this.back;
    b.dataset.ui = 'finish-card';
    b.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:#05080c8c;font:15px/1.45 system-ui,sans-serif';
    const card = document.createElement('div');
    card.setAttribute('role', 'dialog');
    card.style.cssText = 'width:min(460px,calc(100vw - 32px));background:#141b24;color:#fff;border:1px solid #ffd23f88;border-radius:16px;padding:22px 24px;box-shadow:0 20px 60px #000a;text-align:center';
    this.title.style.cssText = 'margin:0 0 6px;font-size:24px;color:#ffd23f';
    this.time.style.cssText = 'font-size:34px;font-weight:700;font-variant-numeric:tabular-nums;margin:4px 0;display:flex;align-items:center;justify-content:center;gap:10px';
    this.badge.style.cssText = 'font-size:16px;padding:2px 8px;border-radius:6px';
    this.body.style.cssText = 'margin:6px 0 16px;opacity:.85';
    this.row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
    card.append(this.title, this.time, this.body, this.row);
    b.appendChild(card);
    b.addEventListener('pointerdown', (e) => {
      if (e.target === b) this.hide();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.visible) {
        e.stopPropagation();
        this.hide();
      }
    }, true);
    document.body.appendChild(b);
  }

  get visible(): boolean {
    return this.back.style.display !== 'none';
  }

  show(v: FinishView): void {
    this.title.textContent = v.title;
    const t = document.createElement('span');
    t.textContent = v.time;
    this.time.replaceChildren(t);
    if (v.badge) {
      this.badge.textContent = v.badge.text;
      this.badge.style.background = v.badge.good ? '#2f9e6bcc' : '#d0453acc';
      this.time.append(this.badge);
    }
    this.body.textContent = v.body;
    const buttons = v.actions.map((a, i) => {
      const x = document.createElement('button');
      x.type = 'button';
      x.textContent = a.label;
      x.style.cssText = `font:inherit;font-weight:700;color:#fff;background:${i === 0 ? '#2f9e6b' : '#3a4656'};border:0;border-radius:10px;padding:10px 18px;cursor:pointer`;
      x.addEventListener('click', () => {
        this.hide();
        a.go();
      });
      return x;
    });
    this.row.replaceChildren(...buttons);
    this.back.style.display = 'flex';
    buttons[0]?.focus();
  }

  hide(): void {
    this.back.style.display = 'none';
  }
}
