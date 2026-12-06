import { ITEMS, TOOL_KEY_LABELS, type ItemKind, type Stock } from '../../shared/toolbox';

/**
 * The tools on offer, as small tiles at the bottom right above the key hints: a coloured dot, the
 * name, and how many are left (x2). Only the kinds the mission uses are shown. With two kinds the
 * number keys choose between them and the chosen tile is outlined; with one there is nothing to choose.
 */
export class ToolTiles {
  private readonly root = document.createElement('div');
  private last = '';

  constructor(private readonly onPick: (index: number) => void) {
    const css = document.createElement('style');
    css.textContent = `
      .tooltiles{position:fixed;right:16px;bottom:150px;display:flex;flex-direction:column;align-items:flex-end;gap:5px;z-index:10;font:600 11px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000a;pointer-events:none}
      .tooltiles .tile{display:flex;align-items:center;gap:7px;background:#10151c99;border:1.5px solid transparent;padding:5px 9px 5px 6px;border-radius:999px;pointer-events:auto;cursor:pointer}
      .tooltiles .tile.sel{border-color:#ffd23f}
      .tooltiles .tile.none{opacity:.45}
      .tooltiles .dot{width:12px;height:12px;border-radius:50%;background:var(--c)}
      .tooltiles .n{font-weight:800}
      .tooltiles kbd{font:700 10px/1 ui-monospace,monospace;background:#ffffff26;border-radius:4px;padding:2px 5px}
      .tooltiles .tip{opacity:.65;font-weight:500;padding-right:4px}
    `;
    document.head.appendChild(css);
    this.root.className = 'tooltiles';
    this.root.style.display = 'none';
    document.body.appendChild(this.root);
  }

  /** Redraws only when something changed. `visible` is false where tools are no use. */
  update(offered: readonly ItemKind[], stock: Stock, selected: ItemKind, visible: boolean): void {
    const d = visible ? 'flex' : 'none';
    if (this.root.style.display !== d) this.root.style.display = d;
    const key = offered.map((k) => `${k}${stock[k]}`).join(',') + `|${selected}`;
    if (key === this.last) return;
    this.last = key;
    const many = offered.length > 1;
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.textContent = 'E drop  ·  X pick up';
    const tiles = offered.map((k, i) => {
      const t = document.createElement('div');
      t.className = `tile${many && k === selected ? ' sel' : ''}${stock[k] <= 0 ? ' none' : ''}`;
      t.style.setProperty('--c', '#' + ITEMS[k].color.toString(16).padStart(6, '0'));
      t.innerHTML = `${many ? `<kbd>${TOOL_KEY_LABELS[i] ?? ''}</kbd>` : ''}<span class="dot"></span><span>${ITEMS[k].label}</span><span class="n">x${stock[k]}</span>`;
      t.onclick = () => this.onPick(i);
      return t;
    });
    this.root.replaceChildren(tip, ...tiles);
  }
}
