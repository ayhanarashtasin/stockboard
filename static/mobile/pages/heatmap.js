import {$, $$, esc, board, live, price} from '../lib.js';
import {defaultAppBar} from '../app.js';

function layout(items, x, y, w, h) {
  const out = [];
  let rest = items.slice(), left = rest.reduce((s, i) => s + i.v, 0);
  while (rest.length && w > 0 && h > 0) {
    const side = Math.min(w, h), k = (w * h) / left;
    let row = [], sum = 0, worst = Infinity;
    while (rest.length) {
      const v = rest[0].v, s = sum + v, a = s * k;
      const hi = Math.max(...row.map(i => i.v), v) * k;
      const lo = Math.min(...row.map(i => i.v), v) * k;
      const bad = Math.max((side * side * hi) / (a * a), (a * a) / (side * side * lo));
      if (row.length && bad > worst) break;
      worst = bad; sum = s; row.push(rest.shift());
    }
    const t = (sum * k) / side;
    let at = 0;
    for (const i of row) {
      const len = (i.v * k) / t;
      out.push(w >= h ? {...i, x, y: y + at, w: t, h: len} : {...i, x: x + at, y, w: len, h: t});
      at += len;
    }
    if (w >= h) { x += t; w -= t; } else { y += t; h -= t; }
    left -= sum;
  }
  return out;
}

const tileColor = (c, max) => {
  if (c == null) return '#4b5563';
  const k = Math.min(1, Math.abs(c) / max);
  return c >= 0 ? `hsl(157 ${54 + 24 * k}% ${38 - 10 * k}%)` : `hsl(357 ${62 + 22 * k}% ${46 - 8 * k}%)`;
};

export default async function (main, _, signal) {
  document.title = 'Stock Heatmap | StockBoard';
  defaultAppBar('Heatmap');
  const b = await board();
  if (signal.aborted) return;

  let tf = 'chg', count = 60, scope = 'all';
  main.innerHTML = `<div class="container">
    <div class="pill-bar" style="padding-top:10px">
      <button type="button" class="pill active" data-tf="chg">Live 24h</button>
      <button type="button" class="pill" data-tf="chg1h">1h</button>
      <button type="button" class="pill" data-tf="chg7d">7d</button>
      <button type="button" class="pill" data-tf="chg30d">30d</button>
      <span class="spacer"></span>
      <button type="button" class="pill" data-sc="all">All</button>
      <button type="button" class="pill" data-sc="us">US</button>
      <button type="button" class="pill" data-sc="global">Global</button>
    </div>
    <div class="map" id="hm"></div>
  </div>`;

  const map = $('#hm', main);
  const draw = () => {
    $$('[data-tf]', main).forEach(x => x.classList.toggle('active', x.dataset.tf === tf));
    $$('[data-sc]', main).forEach(x => x.classList.toggle('active', x.dataset.sc === scope));
    const max = {chg: 4, chg1h: 1.5, chg7d: 10, chg30d: 18}[tf] || 4;
    const rows = b.rows
      .filter(r => r.mcap > 0 && (scope === 'all' || (scope === 'us' ? r.isUs : !r.isUs)))
      .slice(0, count);
    const w = map.clientWidth || 360, h = map.clientHeight || 440;
    map.innerHTML = layout(rows.map(r => ({r, v: r.mcap})), 0, 0, w, h).map(({r, x, y, w: tw, h: th}) => {
      const c = r[tf];
      const sz = Math.min(tw / 4.2, th / 2.5, 28);
      const txt = c == null ? '--' : (c > 0 ? '+' : '') + c.toFixed(2) + '%';
      return `<a href="/stocks/${encodeURIComponent(r.tv)}" data-t="${esc(r.tv)}" title="${esc(r.name)} ${price(r.price, r.cur)} ${txt}" style="left:${x}px;top:${y}px;width:${tw}px;height:${th}px;background:${tileColor(c, max)}">
        ${sz >= 8 ? `<b style="font-size:${sz}px">${esc(r.sym)}</b>${sz >= 10.5 ? `<span style="font-size:${Math.max(9.5, sz * 0.62)}px;opacity:.95">${txt}</span>` : ''}` : ''}
      </a>`;
    }).join('');
    live(rows.map(r => r.tv), tf === 'chg' ? t => {
      const el = $(`[data-t="${CSS.escape(t.s)}"]`, map);
      if (!el || t.c == null) return;
      el.style.background = tileColor(t.c, max);
      const sp = $('span', el);
      if (sp) sp.textContent = (t.c > 0 ? '+' : '') + t.c.toFixed(2) + '%';
    } : null);
  };

  $$('[data-tf]', main).forEach(btn => btn.onclick = () => { tf = btn.dataset.tf; draw(); });
  $$('[data-sc]', main).forEach(btn => btn.onclick = () => { scope = btn.dataset.sc; draw(); });
  let last = 0;
  const ro = new ResizeObserver(() => {
    const k = map.clientWidth * 1e4 + map.clientHeight;
    if (k !== last) { last = k; draw(); }
  });
  ro.observe(map);
  signal.addEventListener('abort', () => ro.disconnect());
}
