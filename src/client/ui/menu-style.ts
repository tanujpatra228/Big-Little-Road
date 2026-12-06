/**
 * The look every menu shares: panels, buttons, titles. One style sheet, added once, so the Title, Loading, Pause and
 * Controls screens (and the ones after them) look like one game.
 */
let added = false;

export function addMenuStyle(): void {
  if (added) return;
  added = true;
  const css = document.createElement('style');
  css.textContent = `
    .mscreen{position:fixed;inset:0;z-index:60;display:flex;color:#fff;font:15px/1.45 system-ui,sans-serif;text-shadow:0 1px 3px #0008}
    .mscreen.dim{background:radial-gradient(ellipse at center,#0b101680 0%,#0b1016d9 70%)}
    .mpanel{background:#10151ce6;border:1px solid #ffffff22;border-radius:16px;padding:22px 24px;backdrop-filter:blur(8px);box-shadow:0 12px 40px #0008}
    .mtitle{font:900 56px/1 system-ui,sans-serif;letter-spacing:.01em;margin:0}
    .mtitle span{color:#ffd23f}
    .msub{opacity:.8;margin:8px 0 24px;font-size:16px}
    .mh{font:800 26px/1.1 system-ui,sans-serif;margin:0 0 14px}
    .mbtns{display:flex;flex-direction:column;gap:10px;min-width:260px}
    .mbtn{font:700 17px/1 system-ui,sans-serif;color:#fff;text-align:left;background:#ffffff14;border:1px solid #ffffff26;border-radius:12px;padding:14px 18px;cursor:pointer;transition:background .12s,transform .12s,border-color .12s}
    .mbtn:hover,.mbtn:focus-visible{background:#ffffff26;border-color:#ffd23f;outline:none;transform:translateX(4px)}
    .mbtn.primary{background:#ffd23f;color:#1a1d22;border-color:#ffd23f;text-shadow:none}
    .mbtn.primary:hover,.mbtn.primary:focus-visible{background:#ffe27a}
    .mbtn small{display:block;font:500 13px/1.3 system-ui,sans-serif;opacity:.75;margin-top:4px}
    .mbtn.primary small{opacity:.8}
    .mrow{display:flex;gap:8px;align-items:center}
    .minput{font:600 15px system-ui,sans-serif;color:#fff;background:#0007;border:1px solid #ffffff33;border-radius:10px;padding:10px 12px;outline:none}
    .minput:focus{border-color:#ffd23f}
    .mnote{opacity:.65;font-size:13px}
    .mkeys{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px 26px}
    .mkeys h4{margin:0 0 6px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#ffd23f}
    .mkeys div{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:3px 0;border-bottom:1px solid #ffffff12;font-size:14px}
    kbd{font:700 12px/1 ui-monospace,monospace;background:#ffffff1f;border:1px solid #ffffff33;border-bottom-width:2px;border-radius:5px;padding:3px 6px;white-space:nowrap}
  `;
  document.head.appendChild(css);
}

export function menuButton(label: string, sub: string | null, onClick: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'mbtn primary' : 'mbtn';
  b.textContent = label;
  if (sub) {
    const s = document.createElement('small');
    s.textContent = sub;
    b.appendChild(s);
  }
  b.addEventListener('click', onClick);
  return b;
}

/** Arrow keys move between the buttons in `root`; Enter and Space press them (the browser does that for a focused button). */
export function arrowNav(root: HTMLElement): void {
  root.addEventListener('keydown', (e) => {
    if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('button:not([disabled])')].filter((b) => b.offsetParent !== null);
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.code === 'ArrowDown' ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
    buttons[i < 0 ? 0 : next]!.focus();
    e.preventDefault();
    e.stopPropagation();
  });
}

/** True while a full-screen menu (pause, controls, title) is showing, so game keys such as Tab leave it alone. */
export function menuOpen(): boolean {
  for (const el of document.querySelectorAll<HTMLElement>('.mscreen')) if (getComputedStyle(el).display !== 'none' && el.dataset.screen !== 'loading') return true;
  return false;
}
