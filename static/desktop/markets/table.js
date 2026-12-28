import {
  $,
  esc,
  icon,
  logo,
  loadSparklines,
  sparkSvg,
  say,
  starBtn,
  stockUrl,
  download,
  toUsd,
  prefs,
  mergeQuote,
} from '../core.js';
import { columns, cell } from './columns.js';
import { metric, stockLabel } from './data.js';
import { stockPrice } from './highlights.js';
import { bindDetails } from './details.js';
import { stockActions } from './watch.js';
import { options } from './ui.js';
import { sizeOptions } from './filters.js';

const fixed = { star: ['', 40], rank: ['#', 46], name: ['Name', 270], price: ['Price', 112] };
const meta = (id) => fixed[id] || columns[id];
const nativePrices = new Set(['price', 'low', 'high', 'high52w', 'low52w', 'ath', 'atl', 'extPrice']);
const changesOnTick = new Set([
  'high',
  'low',
  'extPrice',
  'extChg',
  'shares',
  'sharesVol',
  'highDistance',
  'lowDistance',
  'range',
]);
const numeric = (id) => !['star', 'name', 'rank'].includes(id);
const digits = (n) => n.toLocaleString('en-US');

function heading(id, sort, desc) {
  const [title, , , hint] = meta(id);
  const content = id === 'star' ? '<span class="sr">Watchlist</span>' : title;
  const active = sort === id;
  const label = hint ? `<span class="info-tip">${icon('info')}</span>${content}` : content;
  return `<th class="col-${id} ${numeric(id) ? 'num' : ''}" scope="col" ${active ? `aria-sort="${desc ? 'descending' : 'ascending'}"` : ''}>
    ${['star', 'chart'].includes(id) ? label : `<button type="button" data-sort="${id}" ${hint ? `data-explain="${esc(hint)}" aria-description="${esc(hint)}"` : ''}>${label}${id === 'rank' && !active ? '' : '<i></i>'}</button>`}
  </th>`;
}

function nameCell(r) {
  return `<div class="stock-identity"><a href="${stockUrl(r)}" title="${esc(r.name + ' · ' + r.tv)}">
    ${logo(r.logo, r.sym)}<b>${esc(stockLabel(r))}</b><span>${esc(r.sym)}</span></a>
    <button data-actions="${esc(r.tv)}" aria-label="Actions for ${esc(r.sym)}" title="Add to portfolio, alerts or watchlist" aria-expanded="false">Add</button></div>`;
}
const session = (r) => (r.status === 'pre_market' ? 'PRE' : r.status === 'post_market' ? 'AH' : '');
function row(r, ids) {
  return `<tr data-stock="${esc(r.tv)}">
    <td class="col-star">${starBtn(r)}</td>
    <td class="col-rank">${r.rank ?? '—'}</td>
    <td class="col-name">${nameCell(r)}</td>
    <td class="num col-price"><small>${session(r)}</small>${stockPrice(r)}</td>
    ${ids.map((id) => `<td class="num col-${id}">${cell(r, id)}</td>`).join('')}</tr>`;
}
function pagination(length, state) {
  const { size, page } = state,
    total = Math.ceil(length / size);
  const nums = new Set([0, total - 1]);
  const from = Math.max(0, Math.min(page - 2, total - 6));
  for (let i = from; i < Math.min(from + 6, total); i++) nums.add(i);
  const pages = [...nums].sort((a, b) => a - b);
  const nav =
    total <= 1
      ? ''
      : `<nav aria-label="Stock rankings pages">
    <button data-page="${page - 1}" aria-label="Previous page" ${!page ? 'disabled' : ''}>${icon('chev-right')}</button>
    ${pages.map((p, i) => `${i && pages[i - 1] < p - 1 ? '<span>…</span>' : ''}<button data-page="${p}" ${p === page ? 'aria-current="page"' : ''}>${p + 1}</button>`).join('')}
    <button data-page="${page + 1}" aria-label="Next page" ${page + 1 >= total ? 'disabled' : ''}>${icon('chev-right')}</button>
  </nav>`;
  return `<div class="market-pager"><span>${length ? `Showing ${digits(page * size + 1)} – ${digits(Math.min(length, (page + 1) * size))} of ${digits(length)}` : 'No results'}</span>${nav}
    <label><select aria-label="Show rows">${options(
      sizeOptions.map((n) => [n, `Show ${n}`]),
      size
    )}</select></label></div>`;
}

// Give the name column elastic space, with a small horizontal scroll only on narrow screens.
export function mountTable(host, state, signal, onChange) {
  let currentRows, sparks, header, scrollbox;
  let frame, liveCols, rowElements;
  const hideDetails = bindDetails(host, (tv) => currentRows?.get(tv), signal);
  function pin() {
    if (!scrollbox || !header) return;
    const box = scrollbox.getBoundingClientRect();
    const y = Math.max(0, Math.min(-box.top, box.height - header.clientHeight));
    header.style.transform = `translateY(${y}px)`;
    header.classList.toggle('pinned', y > 0);
  }
  const schedule = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        pin();
      });
  };
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  signal.addEventListener(
    'abort',
    () => {
      sparks?.abort();
      cancelAnimationFrame(frame);
    },
    { once: true }
  );
  host.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('button');
      if (btn) {
        if (btn.dataset.actions) return stockActions(btn, currentRows.get(btn.dataset.actions));
        if (btn.dataset.sort) {
          const key = btn.dataset.sort;
          state.desc =
            state.sort === key ? !state.desc : numeric(key) && !['ex', 'country', 'sector'].includes(key);
          state.sort = key;
          state.page = 0;
          say(`Sorted by ${meta(key)[0]}, ${state.desc ? 'descending' : 'ascending'}`);
          const left = scrollbox.scrollLeft;
          onChange();
          scrollbox.scrollLeft = left;
          if (e.detail === 0) $(`[data-sort="${key}"]`, host)?.focus({ preventScroll: true });
        } else if (btn.dataset.page != null) {
          state.page = +btn.dataset.page;
          onChange();
          host.scrollIntoView({ block: 'start' });
        } else if (btn.hasAttribute('data-reset')) onChange('reset');
        return;
      }
      if (e.target.closest('a') || window.getSelection()?.toString()) return;
      const link = e.target.closest('tr[data-stock]')?.querySelector('.stock-identity a');
      if (link) {
        if (e.ctrlKey || e.metaKey) window.open(link.href, '_blank', 'noopener');
        else link.click();
      }
    },
    { signal }
  );
  host.addEventListener(
    'change',
    (e) => {
      if (e.target.matches('select')) {
        state.size = +e.target.value;
        state.page = 0;
        onChange();
        host.scrollIntoView({ block: 'start' });
      }
    },
    { signal }
  );
  function render(rows, caption, empty) {
    hideDetails();
    const { cols, size, sort, desc } = state;
    state.page = Math.max(0, Math.min(Math.ceil(rows.length / size) - 1, state.page));
    const visible = rows.slice(state.page * size, (state.page + 1) * size);
    currentRows = new Map(visible.map((r) => [r.tv, r]));
    const ids = [...Object.keys(fixed), ...cols];
    const native = prefs.currency() === 'native';
    const widths = ids.map((k) => Math.max(meta(k)[1], native && nativePrices.has(k) ? 146 : 0));
    liveCols = cols.filter((k) => changesOnTick.has(k));
    const total = widths.reduce((a, b) => a + b, 0);
    const left = scrollbox?.scrollLeft || 0;
    host.innerHTML = `<div class="rank-scroll" tabindex="0" role="region" aria-label="Scrollable stock prices">
      <table class="rankings" style="min-width:${Math.round(total * 0.947)}px">
      <caption class="sr">${esc(caption)}</caption>
      <colgroup>${widths.map((w) => `<col style="width:${(100 * w) / total}%">`).join('')}</colgroup>
      <thead><tr>${ids.map((id) => heading(id, sort, desc)).join('')}</tr></thead>
      <tbody>${visible.map((r) => row(r, cols)).join('')}</tbody>
      </table></div>
      ${visible.length ? '' : `<div class="table-empty">${empty}</div>`}${pagination(rows.length, state)}`;
    rowElements = new Map(Array.from($('tbody', host).rows, (el) => [el.dataset.stock, el]));
    scrollbox = $('.rank-scroll', host);
    header = $('thead', host);
    scrollbox.scrollLeft = left;
    pin();
    sparks?.abort();
    sparks = new AbortController();
    if (cols.includes('chart')) {
      const batch = sparks.signal;
      const refresh = (tv, pts) => {
        const r = currentRows.get(tv);
        if (!r || batch.aborted || pts.length < 2) return;
        const slot = $(`[data-spark="${CSS.escape(tv)}"]`, host);
        if (slot) slot.innerHTML = sparkSvg(pts, r.chg7d ?? r.chg);
      };
      void loadSparklines([...currentRows.keys()], refresh, batch);
    }
    return visible;
  }
  function update(t, source) {
    const r = currentRows.get(t.s);
    if (!r) return;
    if (r !== source) mergeQuote(r, t);
    const el = rowElements.get(t.s);
    const badge = $('.col-price small', el);
    if (badge.textContent !== session(r)) badge.textContent = session(r);
    for (const id of liveCols) {
      const target = $('.col-' + id, el);
      const next = cell(r, id);
      if (target.lastPaint !== next) {
        target.innerHTML = next;
        target.lastPaint = next;
      }
    }
  }
  return { render, update };
}

export function exportTable(rows, cols) {
  const ids = cols.filter((k) => k !== 'chart');
  const head = [
    'Rank',
    'Symbol',
    'Company',
    'Exchange',
    'Currency',
    'Price (native)',
    'Price (USD)',
    'Session',
    ...ids.map(
      (k) =>
        ({ eps: 'EPS (USD)', mcap: 'Market Cap (USD)', vol: 'Volume (1d, USD)', range: '52W Range (%)' })[
          k
        ] || columns[k][0]
    ),
  ];
  download(
    `stocks-${new Date().toISOString().slice(0, 10)}.csv`,
    head,
    rows.map((r) => [
      r.rank,
      r.sym,
      r.name,
      r.ex,
      r.cur,
      r.price,
      toUsd(r.price, r.cur),
      r.status,
      ...ids.map((k) => metric(r, k)),
    ])
  );
}
