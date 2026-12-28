import { $, $$, chg, esc, icon, short, fmtMoney, sparkSvg, store } from '../core.js';
import { metric, position } from './data.js';
import { modal, options } from './ui.js';
import { shareCount } from './details.js';
import { stockChange } from './highlights.js';

const number = (v) => (v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const rate = (v) => (v == null ? '—' : number(v) + '%');
const stockValue = (r, k) => (r[k] == null ? '—' : fmtMoney(r[k], r.cur));
const range = (r) => {
  const pct = position(r);
  if (pct == null) return '—';
  return `<div class="stock-range"><span>${Math.round(pct)}%</span>
    <div><i style="left:${pct}%"></i></div></div>`;
};

export const columns = {
  chg1h: ['1h %', 78],
  chg: ['1d %', 83, stockChange, 'Change from the prior close, including available extended hours'],
  chg7d: ['7d %', 84],
  chg30d: ['30d %', 98],
  chg90d: ['90d %', 100],
  chg1y: ['1y %', 110],
  chgYtd: ['YTD %', 110],
  mcap: ['Market Cap', 148, (r) => short(r.mcap), 'Company market capitalization in USD'],
  vol: ['Volume (1d)', 153, (r) => short(r.vol), 'Value traded during the latest session in USD'],
  shares: ['Shares Out.', 177, shareCount, 'Total shares outstanding'],
  range: ['52W Range', 113, range, 'Position between the 52-week low and high'],
  chart: [
    '7d Price %',
    104,
    (r) =>
      `<a class="spark-link" href="/stocks/${encodeURIComponent(r.tv)}?range=7D" aria-label="${esc(r.sym)} 7 day chart" data-spark="${esc(r.tv)}">${sparkSvg(null, r.chg7d)}</a>`,
  ],
  ex: ['Exchange', 136, (r) => esc(r.ex)],
  sector: [
    'Sector',
    214,
    (r) => `<span title="${esc(r.sector)}" class="clip-sector">${esc(r.sector || 'Other')}</span>`,
  ],
  country: ['Country', 190, (r) => esc(r.country || '—')],
  sharesVol: ['Share Volume', 137, (r) => short(r.sharesVol, '')],
  pe: ['P/E', 106, (r) => number(r.pe), 'Trailing price-to-earnings ratio'],
  divYield: ['Div. Yield', 114, (r) => rate(r.divYield), 'Annual dividend yield'],
  eps: ['EPS', 122, (r) => (r.eps == null ? '—' : fmtMoney(r.eps)), 'Trailing earnings per share in USD'],
  beta: ['Beta', 80, (r) => number(r.beta)],
  ratio: [
    'Vol / MCap',
    126,
    (r) => rate(metric(r, 'ratio')),
    'Traded value as a percentage of market capitalization',
  ],
  high52w: ['52W High', 124, (r) => stockValue(r, 'high52w')],
  low52w: ['52W Low', 124, (r) => stockValue(r, 'low52w')],
  high: ['Day High', 124, (r) => stockValue(r, 'high')],
  low: ['Day Low', 124, (r) => stockValue(r, 'low')],
  ath: ['All-Time High', 204, (r) => stockValue(r, 'ath')],
  atl: ['All-Time Low', 158, (r) => stockValue(r, 'atl')],
  highDistance: ['From 52W High', 141],
  lowDistance: ['From 52W Low', 141],
  extChg: ['Ext. %', 94, (r) => chg(r.extChg)],
  extPrice: ['Ext. Price', 124, (r) => stockValue(r, 'extPrice')],
};
export const cell = (r, k) => columns[k][2]?.(r) ?? chg(metric(r, k));
const groups = {
  Price: ['high', 'low', 'high52w', 'low52w', 'ath', 'atl', 'extPrice'],
  'Price Change': [
    'chg1h',
    'chg',
    'chg7d',
    'chg30d',
    'chg90d',
    'chg1y',
    'chgYtd',
    'extChg',
    'highDistance',
    'lowDistance',
  ],
  'Market Cap': ['mcap', 'shares'],
  Volume: ['vol', 'sharesVol', 'ratio'],
  Fundamentals: ['pe', 'eps', 'divYield', 'beta'],
  Company: ['ex', 'country', 'sector'],
  Charts: ['range', 'chart'],
};
const presets = {
  Classic: ['chg1h', 'chg', 'chg7d', 'mcap', 'vol', 'shares', 'range', 'chart'],
  Performance: ['chg1h', 'chg', 'chg7d', 'chg30d', 'chg90d', 'chgYtd', 'chg1y', 'chart'],
  Fundamentals: ['chg', 'mcap', 'vol', 'pe', 'eps', 'divYield', 'beta', 'range'],
  Compact: ['chg', 'chg7d', 'mcap', 'vol', 'chart'],
};
const layouts = {
  dividends: ['divYield', 'pe', 'chg', 'chg7d', 'mcap', 'vol', 'range', 'chart'],
  extended: ['extPrice', 'extChg', 'chg', 'mcap', 'vol', 'chart'],
  highs: ['high52w', 'highDistance', 'chg', 'chg7d', 'mcap', 'vol', 'chart'],
  lows: ['low52w', 'lowDistance', 'chg', 'chg7d', 'mcap', 'vol', 'chart'],
};
const key = (tab) => 'desktop-columns-' + (Object.hasOwn(layouts, tab) ? tab : 'default');
export function chosen(tab) {
  const saved = store.get(key(tab));
  if (
    Array.isArray(saved) &&
    saved.length &&
    saved.length <= 12 &&
    saved.every((k) => Object.hasOwn(columns, k))
  )
    return [...new Set(saved)];
  return layouts[tab] || presets.Classic;
}
export function columnEditor(tab, active, apply) {
  const layout = layouts[tab] ? { [tab[0].toUpperCase() + tab.slice(1)]: layouts[tab], ...presets } : presets;
  let selection = [...active],
    dragged;
  const el = modal(
    'Choose up to <b id="chosen-count"></b> metrics',
    `
    <p>Choose the metrics to display. Drag or use the arrow keys to reorder them.</p>
    <div class="layout-actions"><select aria-label="Column layout">${options(Object.keys(layout), '')}<option disabled>Custom</option></select>
      <button type="button" id="restore-cols">${icon('reset')} Restart</button></div>
    <div class="order-list" aria-label="Selected metrics"></div>
    <div class="metric-list">${Object.entries(groups)
      .map(
        ([name, ids]) =>
          `<div><span>${name}</span><section>${ids.map((id) => `<button type="button" data-metric="${id}">${id === 'chart' ? '7d Chart' : columns[id][0]}<i>${icon('x')}</i></button>`).join('')}</section></div>`
      )
      .join('')}</div>`,
    '<button type="button" data-close>Cancel</button><button class="primary" type="submit">Apply Changes</button>',
    'choose-columns'
  );
  const order = $('.order-list', el),
    preset = $('select', el);
  function draw() {
    $('#chosen-count', el).textContent = selection.length + '/12';
    preset.value = Object.keys(layout).find((k) => layout[k].join() === selection.join()) || 'Custom';
    order.innerHTML = selection
      .map(
        (k, i) =>
          `<button type="button" draggable="true" data-pos="${i}" title="Drag or press ← or → to move. Click to remove."><b>${i + 1}</b>${k === 'chart' ? '7d Chart' : columns[k][0]}${icon('drag')}</button>`
      )
      .join('');
    $$('[data-metric]', el).forEach((b) => {
      const on = selection.includes(b.dataset.metric);
      b.setAttribute('aria-pressed', on);
      b.disabled = !on && selection.length === 12;
    });
    $('button[type=submit]', el).disabled = !selection.length;
  }
  function move(from, to) {
    if (to < 0 || to >= selection.length || from === to || !Number.isInteger(from)) return;
    selection.splice(to, 0, selection.splice(from, 1)[0]);
    draw();
    order.children[to].focus({ preventScroll: true });
  }
  order.ondragstart = (e) => {
    dragged = +e.target.closest('button').dataset.pos;
    e.dataTransfer.setData('text/plain', String(dragged));
    e.dataTransfer.effectAllowed = 'move';
  };
  order.ondragover = (e) => {
    if (dragged != null) e.preventDefault();
  };
  order.ondrop = (e) => {
    e.preventDefault();
    move(dragged, +(e.target.closest('button')?.dataset.pos ?? selection.length - 1));
    dragged = null;
  };
  order.ondragend = () => {
    dragged = null;
  };
  order.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const pos = +e.target.dataset.pos;
    move(pos, pos + (e.key === 'ArrowLeft' ? -1 : 1));
  };
  order.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      selection.splice(+b.dataset.pos, 1);
      draw();
    }
  };
  $('.metric-list', el).onclick = (e) => {
    const k = e.target.closest('button')?.dataset.metric;
    if (!k) return;
    if (selection.includes(k)) selection = selection.filter((id) => id !== k);
    else if (selection.length < 12) selection.push(k);
    draw();
  };
  preset.onchange = () => {
    selection = [...layout[preset.value]];
    draw();
  };
  $('#restore-cols', el).onclick = () => {
    selection = [...(layouts[tab] || presets.Classic)];
    draw();
  };
  $('form', el).onsubmit = (e) => {
    e.preventDefault();
    if (!selection.length) return;
    store.set(key(tab), selection);
    el.close();
    apply(selection);
  };
  draw();
}
