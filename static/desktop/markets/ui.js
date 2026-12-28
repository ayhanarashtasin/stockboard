import { $, $$, icon, esc } from '../core.js';

export const tabs = [
  ['top', '/', 'Top'],
  ['trending', '/trending', 'Trending'],
  ['watchlist', '/watchlist', 'Watchlist'],
  ['active', '/active', 'Most Active'],
  ['sectors', '/sectors', 'Sectors'],
  ['dividends', '/dividends', 'Dividends'],
  ['recent', '/recent', 'Recently Viewed'],
  ['gainers', '/gainers', 'Gainers'],
  ['losers', '/losers', 'Losers'],
];
export const moreTabs = [
  ['overview', '/overview', 'Market Overview'],
  ['indices', '/indices', 'World Indices'],
  ['exchanges', '/exchanges', 'Exchanges'],
  ['highs', '/highs', '52-Week Highs'],
  ['lows', '/lows', '52-Week Lows'],
  ['extended', '/extended', 'Extended Hours'],
  ['news', '/news', 'Top News'],
  ['heatmap', '/heatmap', 'Heatmap'],
];
export const names = Object.fromEntries([...tabs, ...moreTabs].map(([k, , l]) => [k, l]));
export const marketRoutes = [
  [/^\/(?:stocks)?$/, './markets/index.js', { tab: 'top' }],
  [/^\/watchlists?$/, './markets/index.js', { tab: 'watchlist' }],
  [/^\/(active|gainers|losers|recent|trending|dividends|highs|lows|extended)$/, './markets/index.js'],
  [/^\/(overview|indices|exchanges|sectors|news)$/, './markets/dashboard.js'],
];

export function marketNav(tab) {
  const link = ([key, href, label]) =>
    `<a href="${href}" ${key === tab ? 'aria-current="page"' : ''}>${label}</a>`;
  const current = moreTabs.find(([key]) => key === tab);
  return `<nav class="market-nav" aria-label="Market sections"><div class="tab-track">${tabs.map(link).join('')}
    <button type="button" id="more-tabs" aria-expanded="false" class="${current ? 'current' : ''}">${current?.[2] || 'More'} ${icon('chev-down')}</button>
  </div><button type="button" class="edge-slide" aria-label="More sections">${icon('chev-right')}</button><button type="button" class="edge-slide back" aria-label="Previous sections" hidden>${icon('chev-right')}</button></nav>`;
}

export function bindNav(host, signal) {
  const row = $('.tab-track', host),
    edge = $('.edge-slide', host);
  const active = $('[aria-current],.current', row);
  if (active && active.offsetLeft + active.offsetWidth > row.clientWidth)
    row.scrollLeft = active.offsetLeft - 16;
  const back = $('.market-nav .back', host);
  const update = () => {
    edge.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
    back.hidden = row.scrollLeft < 2;
  };
  back.onclick = () =>
    row.scrollBy({ left: -row.clientWidth * 0.75, behavior: motion() ? 'smooth' : 'instant' });
  edge.onclick = () =>
    row.scrollBy({ left: row.clientWidth * 0.75, behavior: motion() ? 'smooth' : 'instant' });
  row.addEventListener('scroll', update, { signal, passive: true });
  window.addEventListener('resize', update, { signal });
  update();
  const more = $('#more-tabs', host);
  more.onclick = () =>
    popup(more, moreTabs.map(([, url, label]) => `<a href="${url}">${label}</a>`).join(''));
}

export const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
export const closeOverlays = () => {
  document.querySelectorAll('.market-modal[open]').forEach((d) => d.close());
  document.querySelector('.market-popup')?.hidePopover();
};

export function popup(button, content) {
  const existing = $('.market-popup');
  const alreadyOpen = existing?.anchor === button && existing.matches(':popover-open');
  if (existing) {
    existing.hidePopover();
    existing.remove();
  }
  if (alreadyOpen) return;
  const el = document.createElement('div');
  el.className = 'market-popup';
  el.setAttribute('popover', 'manual');
  el.anchor = button;
  el.innerHTML = content;
  document.body.append(el);
  const off = new AbortController();
  const position = () => {
    const r = button.getBoundingClientRect();
    if (!button.isConnected || r.bottom < 0 || r.top >= innerHeight) return el.hidePopover();
    const top = r.bottom + 6;
    el.style.left = Math.max(10, Math.min(innerWidth - el.offsetWidth - 10, r.left)) + 'px';
    const preferred =
      top + el.offsetHeight < innerHeight - 20 || r.top < el.offsetHeight + 10
        ? top
        : r.top - el.offsetHeight - 6;
    el.style.top = Math.max(8, Math.min(preferred, innerHeight - el.offsetHeight - 8)) + 'px';
  };
  const outside = (e) => {
    if (!el.contains(e.target) && !button.contains(e.target)) el.hidePopover();
  };
  document.addEventListener('pointerdown', outside, { signal: off.signal, capture: true });
  document.addEventListener('focusin', outside, { signal: off.signal });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        el.hidePopover();
        button.focus({ preventScroll: true });
        e.stopPropagation();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = $$('button:not([disabled],[hidden]), a', el);
        if (!items.length) return;
        e.preventDefault();
        const index = items.indexOf(document.activeElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        items[
          index < 0 ? (step === 1 ? 0 : items.length - 1) : (index + step + items.length) % items.length
        ].focus();
      }
    },
    { signal: off.signal }
  );
  el.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'closed') return;
    button.setAttribute('aria-expanded', 'false');
    off.abort();
    queueMicrotask(() => el.remove());
  });
  el.addEventListener('click', (e) => {
    if (e.target.closest('a, button') && !e.target.closest('[data-stay]')) el.hidePopover();
  });
  el.showPopover();
  button.setAttribute('aria-expanded', 'true');
  position();
  window.addEventListener('resize', position, { signal: off.signal });
  window.addEventListener('scroll', position, { signal: off.signal, capture: true, passive: true });
  return el;
}

export function modal(title, body, footer = '', kind = '') {
  const el = document.createElement('dialog');
  el.className = 'market-modal ' + kind;
  el.setAttribute('aria-labelledby', 'modal-heading');
  el.innerHTML = `<form>
    <header><h2 id="modal-heading">${title}</h2><button type="button" data-close aria-label="Close">${icon('x')}</button></header>
    <div class="modal-body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}
  </form>`;
  document.body.append(el);
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === el) el.close();
  });
  el.addEventListener('close', () => el.remove(), { once: true });
  el.showModal();
  return el;
}

export function options(values, selected, first) {
  const all = first ? [['', first], ...values] : values;
  return all
    .map((o) => {
      const [v, name] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(name)}</option>`;
    })
    .join('');
}

export function marketLoading() {
  return `<div class="market loading" role="status"><span class="sr">Loading stock prices</span>
    <div class="shine loading-nav"></div><div class="loading-cards">${'<div class="shine"></div>'.repeat(4)}</div>
    <div class="shine loading-line"></div>${'<div class="shine loading-row"></div>'.repeat(9)}</div>`;
}

export function snapshotNote(data) {
  if (!data?.updated || Date.now() / 1000 - data.updated < 1800) return '';
  const when = new Date(data.updated * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `<span class="snapshot" title="Rankings and fundamentals may be older than displayed quotes">Rankings saved ${when}</span>`;
}

const marks = { NASDAQ: 'N', NYSE: '', LSE: 'L', TSE: 'JP' };
export const exchangeMark = (ex) =>
  ex
    ? `<i class="exchange-mark ${Object.hasOwn(marks, ex) ? ex : 'other'}">${esc(marks[ex] ?? ex.slice(0, 1))}</i>`
    : icon('globe');
