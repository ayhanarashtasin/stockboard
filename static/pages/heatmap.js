import {$, $$, esc, board, live, price, seg, onSeg} from '../lib.js';
// Squarified treemap: tiles stay close to square so labels fit.
function layout(items, x, y, w, h) {
  const out = []; let rest = items.slice(), left = rest.reduce((s, i) => s + i.v, 0);
  while (rest.length && w > 0 && h > 0) {
    const side = Math.min(w, h), k = w * h / left; let row = [], sum = 0, worst = 1/0;
    while (rest.length) { const v = rest[0].v, s = sum + v, a = s * k, hi = Math.max(...row.map(i => i.v), v) * k, lo = Math.min(...row.map(i => i.v), v) * k, bad = Math.max(side * side * hi / (a * a), a * a / (side * side * lo)); if (row.length && bad > worst) break; worst = bad; sum = s; row.push(rest.shift()); }
    const t = sum * k / side; let at = 0;
    for (const i of row) { const len = i.v * k / t; out.push(w >= h ? {...i, x, y: y + at, w: t, h: len} : {...i, x: x + at, y, w: len, h: t}); at += len; }
    if (w >= h) { x += t; w -= t; } else { y += t; h -= t; } left -= sum;
  }
  return out;
}
const color = (c, max) => { if (c == null) return '#786d5f'; const k = Math.min(1, Math.abs(c) / max); return c >= 0 ? `hsl(173 ${18 + 50 * k}% ${34 - 7 * k}%)` : `hsl(16 ${22 + 42 * k}% ${40 - 3 * k}%)`; };
export default async function (main, _, signal) {
  document.title = 'Heatmap | StockBoard';
  const b = await board(); if (signal.aborted) return; let n = '100', by = 'chg';
  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>Heatmap</h1><p>Tile size shows market value. Teal is up, rust is down.</p></div><div class="filters">${seg('by', [['chg', 'Today'], ['chg7d', '7 days'], ['chg1h', '1 hour']], by)}${seg('n', [['50', 'Top 50'], ['100', 'Top 100'], ['200', 'Top 200']], n)}</div><div class="map"></div></div>`;
  const map = $('.map', main);
  const draw = () => {
    const rows = b.rows.filter(r => r.mcap > 0).sort((a, c) => c.mcap - a.mcap).slice(0, +n), max = {chg: 4, chg7d: 10, chg1h: 1.5}[by];
    map.innerHTML = layout(rows.map(r => ({r, v: r.mcap})), 0, 0, map.clientWidth, map.clientHeight).map(({r, x, y, w, h}) => { const c = r[by], s = Math.min(w / 4.6, h / 2.6, 34), txt = c == null ? '--' : (c > 0 ? '+' : '') + c.toFixed(2) + '%';
      return `<a href="/stocks/${encodeURIComponent(r.slug)}" data-t="${r.iid ?? ''}" title="${esc(r.name)} ${price(r.price)} ${txt}" aria-label="${esc(r.name)} ${txt}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color(c, max)}">${s >= 8 ? `<b style="font-size:${s}px">${esc(r.sym)}</b>${s >= 11 ? `<span style="font-size:${Math.max(10, s * .6)}px">${txt}</span>` : ''}` : ''}</a>`; }).join('');
    live(rows.map(r => r.iid), by === 'chg' ? t => { const e = $(`[data-t="${t.i}"]`, map); if (!e || t.c == null) return; e.style.background = color(t.c, max); const s = $('span', e); if (s) s.textContent = (t.c > 0 ? '+' : '') + t.c.toFixed(2) + '%'; } : null);
  };
  onSeg(main, 'by', v => { by = v; draw(); }); onSeg(main, 'n', v => { n = v; draw(); });
  let last = 0; const ro = new ResizeObserver(() => { const k = map.clientWidth * 1e4 + map.clientHeight; if (k !== last) { last = k; draw(); } }); ro.observe(map); signal.addEventListener('abort', () => ro.disconnect());
}
