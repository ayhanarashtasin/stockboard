import {
  $,
  $$,
  esc,
  board,
  live,
  fmtMoney,
  short,
  seg,
  onSeg,
  stockUrl,
  logo,
  icon,
  watchlists,
  addRows,
  toast,
} from '../lib.js';
import { options } from '../markets/ui.js';
import { rankRows, baseSort } from '../markets/data.js';
import { unique } from '../markets/filters.js';

export function layout(items, x, y, w, h) {
  const out = [];
  let rest = items.slice(),
    left = rest.reduce((s, i) => s + i.v, 0);
  while (rest.length && w > 0 && h > 0) {
    const side = Math.min(w, h),
      k = (w * h) / left;
    let row = [],
      sum = 0,
      worst = 1 / 0;
    while (rest.length) {
      const v = rest[0].v,
        s = sum + v,
        a = s * k,
        hi = Math.max(...row.map((i) => i.v), v) * k,
        lo = Math.min(...row.map((i) => i.v), v) * k,
        bad = Math.max((side * side * hi) / (a * a), (a * a) / (side * side * lo));
      if (row.length && bad > worst) break;
      worst = bad;
      sum = s;
      row.push(rest.shift());
    }
    const t = (sum * k) / side;
    let at = 0;
    for (const i of row) {
      const len = (i.v * k) / t;
      out.push(w >= h ? { ...i, x, y: y + at, w: t, h: len } : { ...i, x: x + at, y, w: len, h: t });
      at += len;
    }
    if (w >= h) {
      x += t;
      w -= t;
    } else {
      y += t;
      h -= t;
    }
    left -= sum;
  }
  return out;
}
export function color(c, max) {
  if (c == null || Math.abs(c) < 0.005) return '#7f8ba2';
  const k = Math.min(1, Math.abs(c) / max);
  return c >= 0 ? `hsl(158 ${38 + 54 * k}% ${47 - 14 * k}%)` : `hsl(354 ${57 + 27 * k}% ${66 - 14 * k}%)`;
}

const formatChange = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + '%');
const views = [
  ['top', 'All Stocks'],
  ['trending', 'Trending'],
  ['gainers', 'Gainers'],
  ['losers', 'Losers'],
  ['active', 'Most Active'],
  ['dividends', 'Dividends'],
  ['watchlist', 'Watchlist'],
];
const spans = [
  ['chg1h', '1h'],
  ['chg', '1d'],
  ['chg7d', '7d'],
  ['chg30d', '30d'],
  ['chg1y', '1y'],
];
const limits = { chg1h: 1.5, chg: 4, chg7d: 10, chg30d: 20, chg1y: 55 };

function tile({ r, x, y, w, h }, by, max, pct) {
  const s = Math.min((w - 6) / Math.max(3, r.sym.length * 0.72), h / 3, 52);
  const value = formatChange(r[by]);
  const label = esc(r.name) + ' ' + value;
  return `<a href="${stockUrl(r)}" data-t="${esc(r.tv)}" aria-label="${label}"
    style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color(r[by], max)};--font:${Math.max(8, s)}px">
    ${s >= 8 ? `<b>${esc(r.sym)}</b>` : ''}
    ${s >= 21 && w > 94 ? `<span class="tile-price">${fmtMoney(r.price, r.cur)}</span>` : ''}
    ${s >= 11 ? `<span class="tile-change">${value}</span>` : ''}
    ${s >= 28 && h > 115 ? `<span class="tile-weight">Weight ${pct.toFixed(2)}%</span>` : ''}
  </a>`;
}

export default async function heatmap(main, _, signal) {
  document.title = 'Stock Heatmap | StockMarketCap';
  let b = await board();
  if (signal.aborted) return;
  let n = '100',
    by = 'chg',
    view = 'top',
    size = 'mcap',
    rows = [],
    max = limits[by],
    values = new Map(),
    hovered;
  const opts = new URLSearchParams(location.search);
  if (views.some(([id]) => id === opts.get('view'))) view = opts.get('view');
  main.innerHTML = `<div class="map-page">
    <div class="pagehead"><h1>Today’s Stock Heatmap</h1><p>Compare company size and trading volume. Color shows the percentage change over the selected period.</p></div>
    <div class="map-tabs" role="group" aria-label="Stock groups">${views.map(([id, label]) => `<button data-view="${id}" aria-pressed="${id === view}">${label}</button>`).join('')}</div>
    <div class="map-controls">
      <select class="f" id="map-size" aria-label="Tile size"><option value="mcap">By Market Cap</option><option value="vol">By Volume</option></select>
      <select class="f" id="map-sector" aria-label="Sector">${options(unique(b.rows, 'sector'), opts.get('sector'), 'All Sectors')}</select>
      ${seg('period', spans, by)}${seg(
        'amount',
        [
          ['50', 'Top 50'],
          ['100', 'Top 100'],
          ['200', 'Top 200'],
        ],
        n
      )}
      <button class="map-enlarge">${icon('expand')}Fullscreen</button></div>
    <div class="map-frame"><div class="map"></div><div class="map-hover" hidden></div></div>
    <div class="map-key"></div></div>`;
  const page = $('.map-page', main),
    map = $('.map', main),
    tip = $('.map-hover', main),
    sector = $('#map-sector', main);
  const hide = () => {
    hovered = null;
    tip.hidden = true;
  };
  const show = () => {
    if (!hovered) return;
    const r = values.get(hovered.dataset.t);
    if (!r) return;
    tip.innerHTML = `<header>${logo(r.logo, r.sym)}<b>${esc(r.name)}</b><small>${esc(r.ex)} · ${esc(r.sym)}</small></header>
      <div>Price <b>${fmtMoney(r.price, r.cur)}</b></div>
      <div>Change <b class="${r[by] > 0 ? 'up' : r[by] < 0 ? 'down' : ''}">${formatChange(r[by])}</b></div>
      <div>Market cap <b>${short(r.mcap)}</b></div><div>Daily volume <b>${short(r.vol)}</b></div>`;
    tip.hidden = false;
  };
  const move = (el, x, y) => {
    if (!el) return hide();
    if (hovered !== el) {
      hovered = el;
      show();
    }
    tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - tip.offsetWidth - 12)) + 'px';
    tip.style.top =
      (y + tip.offsetHeight + 48 > innerHeight ? Math.max(8, y - tip.offsetHeight - 10) : y + 14) + 'px';
  };
  map.onpointermove = (e) => move(e.target.closest('[data-t]'), e.clientX, e.clientY);
  map.onpointerleave = hide;
  map.onfocusin = (e) => {
    const rect = e.target.getBoundingClientRect();
    move(e.target.closest('[data-t]'), rect.left + rect.width / 2, rect.top + rect.height / 2);
  };
  map.onfocusout = hide;
  window.addEventListener('scroll', hide, { signal, passive: true });

  function draw() {
    hide();
    const total = rows.reduce((sum, r) => sum + r[size], 0);
    map.innerHTML =
      layout(
        rows.map((r) => ({ r, v: r[size] })),
        0,
        0,
        map.clientWidth,
        map.clientHeight
      )
        .map((t) => tile(t, by, max, (t.r[size] / total) * 100))
        .join('') ||
      `<div class="msg">No stocks in this view. <a href="${view === 'watchlist' ? '/watchlist' : '/'}">Browse stocks</a></div>`;
  }
  function refresh() {
    max = limits[by];
    const pool =
      view === 'watchlist'
        ? watchlists
            .active()
            .items.map((tv) => b.byTv.get(tv))
            .filter(Boolean)
        : b.rows;
    const [sort, desc] = baseSort[view];
    rows = rankRows(pool, view, { sector: sector.value }, sort, desc)
      .filter((r) => r[size] > 0)
      .slice(0, +n)
      .sort((a, b) => b[size] - a[size]);
    values = new Map(rows.map((r) => [r.tv, r]));
    draw();
    $('.map-key', page).innerHTML =
      `<span>${rows.length} stocks</span>${[-1, -0.5, -0.25, 0, 0.25, 0.5, 1].map((k) => `<b style="background:${color(k * max, max)}">${+(k * max).toFixed(2)}%</b>`).join('')}<span>${size === 'vol' ? 'Volume' : 'Market cap'} weighted</span>`;
    live(
      rows.map((r) => r.tv),
      (t) => {
        const r = values.get(t.s);
        if (!r) return;
        const el = $(`[data-t="${CSS.escape(t.s)}"]`, map);
        if (!el) return;
        if (t.p != null) {
          r.price = t.p;
          const amount = $('.tile-price', el);
          if (amount) amount.textContent = fmtMoney(r.price, r.cur);
        }
        if (t.c != null && by === 'chg') {
          r.chg = t.c;
          el.style.background = color(t.c, max);
          const pct = $('.tile-change', el);
          if (pct) pct.textContent = formatChange(t.c);
          el.setAttribute('aria-label', r.name + ' ' + formatChange(t.c));
        }
        if (hovered === el) show();
      }
    );
  }
  async function fill() {
    if (view === 'watchlist') await addRows(b, watchlists.active().items);
    if (!signal.aborted) refresh();
  }
  function updateView() {
    fill().catch(() => {
      if (!signal.aborted) toast('Could not refresh the heatmap. Try again.');
    });
  }
  $('.map-tabs', page).onclick = (e) => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    view = btn.dataset.view;
    $$('[data-view]', page).forEach((x) => x.setAttribute('aria-pressed', btn === x));
    updateView();
  };
  sector.onchange = refresh;
  $('#map-size', page).onchange = (e) => {
    size = e.target.value;
    refresh();
  };
  onSeg(main, 'period', (v) => {
    by = v;
    refresh();
  });
  onSeg(main, 'amount', (v) => {
    n = v;
    refresh();
  });
  const toggle = $('.map-enlarge', page);
  toggle.onclick = () => {
    const full = page.classList.toggle('expanded');
    toggle.innerHTML = full ? icon('x') + 'Exit fullscreen' : icon('expand') + 'Fullscreen';
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && page.classList.contains('expanded') && !$('dialog[open]')) toggle.click();
    },
    { signal }
  );
  document.addEventListener('currency', draw, { signal });
  document.addEventListener(
    'watchlist',
    () => {
      if (view === 'watchlist') updateView();
    },
    { signal }
  );
  const ro = new ResizeObserver(draw);
  ro.observe(map);
  const timer = setInterval(async () => {
    if (document.hidden) return;
    try {
      b = await board(true);
      if (!signal.aborted) await fill();
    } catch {
      /* Keep the last snapshot. */
    }
  }, 120000);
  signal.addEventListener('abort', () => {
    ro.disconnect();
    clearInterval(timer);
  });
  await fill();
}
